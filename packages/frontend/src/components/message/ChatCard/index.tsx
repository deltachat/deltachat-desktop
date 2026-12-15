import React, { useEffect, useMemo, useRef } from 'react'
import type { T } from '@deltachat/jsonrpc-client'
import asyncThrottle from '@jcoreio/async-throttle'

import { BackendRemote, onDCEvent } from '../../../backend-com'
import { useFetch, useRpcFetch } from '../../../hooks/useFetch'
import useTranslationFunction from '../../../hooks/useTranslationFunction'
import { getContactStatusLine } from '../../../utils/contactFreshness'
import { Avatar } from '../../Avatar'
import Button from '../../Button'
import { useGroupActions } from '../../dialogs/ViewGroup'
import useOpenChatProfileDialog from '../../../hooks/dialog/useOpenChatProfileDialog'
import { parseAndRenderMessage } from '../MessageParser'

import styles from './styles.module.css'

type Props = {
  accountId: number
  chat: T.FullChat
}

export function shouldShowChatCard(
  chat: Pick<
    T.FullChat,
    'chatType' | 'isEncrypted' | 'isSelfTalk' | 'isDeviceChat'
  >
): boolean {
  return (
    chat.isEncrypted &&
    !chat.isSelfTalk &&
    !chat.isDeviceChat &&
    chat.chatType !== 'Mailinglist'
  )
}

/** Avatar, name and subtitle, which open the chat's profile. */
function ProfileButton({
  accountId,
  chat,
  subtitle,
}: Props & { subtitle: string | null }) {
  const openChatProfileDialog = useOpenChatProfileDialog()
  return (
    <button
      type='button'
      className={styles.chatCardProfileButton}
      onClick={() => openChatProfileDialog(accountId, chat)}
    >
      <Avatar
        displayName={chat.name}
        avatarPath={chat.profileImage}
        color={chat.color}
        freshness={chat.freshness}
        className={styles.chatCardAvatar}
        // The name is displayed right below.
        aria-hidden={true}
      />
      <span id='chat-card-name' className={styles.chatCardName}>
        {chat.name}
      </span>
      {subtitle && <span className={styles.chatCardSummary}>{subtitle}</span>}
    </button>
  )
}

/** Introduces the chat, shown above its very first message. */
export function ChatCard({
  accountId,
  chat,
  messageListRef,
}: Props & { messageListRef: React.RefObject<HTMLDivElement | null> }) {
  const ref = useRef<HTMLElement>(null)
  useStickToBottomOnResize(ref, messageListRef)

  return (
    <section
      ref={ref}
      className={styles.chatCard}
      aria-labelledby='chat-card-name'
    >
      {chat.chatType === 'Single' ? (
        <ContactDetails accountId={accountId} chat={chat} />
      ) : (
        <GroupDetails accountId={accountId} chat={chat} />
      )}
    </section>
  )
}

function ContactDetails({ accountId, chat }: Props) {
  const tx = useTranslationFunction()
  const contactId: number | undefined = chat.contactIds[0]

  const contactFetch = useRpcFetch(
    BackendRemote.rpc.getContact,
    contactId != undefined ? [accountId, contactId] : null
  )
  const refreshContact = contactFetch?.refresh
  useEffect(() => {
    if (refreshContact == undefined) {
      return
    }
    return onDCEvent(
      accountId,
      'ContactsChanged',
      ({ contactId: changedId }) => {
        if (changedId == null || changedId === contactId) {
          refreshContact()
        }
      }
    )
  }, [accountId, contactId, refreshContact])
  const contact = contactFetch?.lingeringResult?.ok
    ? contactFetch.lingeringResult.value
    : null

  const sharedChats = useSharedChats(accountId, chat.id, contactId)

  // We can't have seen a contact who has not accepted our invite yet.
  const isPendingInvite = !chat.canSend && !chat.isContactRequest
  const statusLine =
    contact && (contact.isBlocked || !isPendingInvite)
      ? getContactStatusLine(contact, tx, false)
      : null

  return (
    <>
      <ProfileButton accountId={accountId} chat={chat} subtitle={statusLine} />
      {sharedChats && (
        <p className={styles.chatCardSummary}>
          {sharedChatsText(sharedChats, tx)}
        </p>
      )}
      {contact && <Description text={contact.status} />}
    </>
  )
}

type SharedChats = { firstName: string | null; total: number }

function sharedChatsText(
  { firstName, total }: SharedChats,
  tx: ReturnType<typeof useTranslationFunction>
): string {
  if (firstName == null) {
    return tx('chat_card_no_shared_chats')
  }
  const others = total - 1
  return others === 0
    ? tx('chat_card_shared_chats', firstName)
    : tx('chat_card_shared_chats_and_more', [firstName, String(others)], {
        quantity: others,
      })
}

async function fetchSharedChats(
  accountId: number,
  chatId: number,
  contactId: number
): Promise<SharedChats> {
  const chatIds = (
    await BackendRemote.rpc.getChatlistEntries(accountId, null, null, contactId)
  ).filter(id => id !== chatId)
  if (chatIds.length === 0) {
    return { firstName: null, total: 0 }
  }
  const { name } = await BackendRemote.rpc.getBasicChatInfo(
    accountId,
    chatIds[0]
  )
  return { firstName: name, total: chatIds.length }
}

/** @returns `null` while loading */
function useSharedChats(
  accountId: number,
  chatId: number,
  contactId: number | undefined
): SharedChats | null {
  const sharedChatsFetch = useFetch(
    useMemo(() => asyncThrottle(fetchSharedChats, 500), []),
    contactId != undefined ? [accountId, chatId, contactId] : null
  )

  const refresh = sharedChatsFetch?.refresh
  useEffect(() => {
    if (refresh == undefined) {
      return
    }
    const cleanup = [
      onDCEvent(accountId, 'ChatlistChanged', refresh),
      // E.g. when a shared chat gets renamed, or its members change.
      onDCEvent(accountId, 'ChatModified', refresh),
    ]
    return () => cleanup.forEach(off => off())
  }, [accountId, refresh])

  return sharedChatsFetch?.lingeringResult?.ok
    ? sharedChatsFetch.lingeringResult.value
    : null
}

function GroupDetails({ accountId, chat }: Props) {
  const tx = useTranslationFunction()

  const descriptionFetch = useRpcFetch(BackendRemote.rpc.getChatDescription, [
    accountId,
    chat.id,
  ])
  const refreshDescription = descriptionFetch.refresh
  useEffect(
    () =>
      onDCEvent(accountId, 'ChatModified', ({ chatId }) => {
        if (chatId === chat.id) {
          refreshDescription()
        }
      }),
    [accountId, chat.id, refreshDescription]
  )
  const description = descriptionFetch.lingeringResult?.ok
    ? descriptionFetch.lingeringResult.value
    : null

  const {
    allowEdit: canEditGroup,
    showEditDialog,
    showAddMemberDialog,
    showQRDialog,
  } = useGroupActions(accountId, chat, description)

  const isGroup = chat.chatType === 'Group'
  const isOwnChannel = chat.chatType === 'OutBroadcast'
  const allowEdit = canEditGroup && (isGroup || isOwnChannel)

  return (
    <>
      <ProfileButton
        accountId={accountId}
        chat={chat}
        subtitle={groupSummary(chat, tx)}
      />
      {description?.trim() ? (
        <Description text={description} />
      ) : (
        description != null &&
        allowEdit && (
          <button
            type='button'
            className={styles.chatCardSetDescription}
            onClick={() => showEditDialog({ focusDescription: true })}
          >
            {tx('chat_card_set_description')}
          </button>
        )
      )}
      {isGroup && (
        <p className={styles.chatCardHint}>{tx('chat_card_group_explain')}</p>
      )}
      {isOwnChannel && (
        <p className={styles.chatCardHint}>{tx('chat_card_channel_explain')}</p>
      )}
      {allowEdit && (
        <div className={styles.chatCardActions}>
          {isGroup && (
            <Button onClick={showAddMemberDialog}>
              {tx('group_add_members')}
            </Button>
          )}
          <Button onClick={showQRDialog}>
            {tx('invite_via_link_or_qr_code')}
          </Button>
        </div>
      )}
    </>
  )
}

function groupSummary(
  chat: T.FullChat,
  tx: ReturnType<typeof useTranslationFunction>
): string {
  const count = chat.contactIds.length
  if (chat.chatType === 'Group') {
    // The members are unknown e.g. while we're still joining.
    return count > 1 || chat.selfInGroup
      ? `${tx('tab_group')} · ${tx('n_members', String(count), { quantity: count })}`
      : tx('tab_group')
  }
  // Only the owner of a channel knows its subscribers.
  return chat.chatType === 'OutBroadcast'
    ? `${tx('channel')} · ${tx('n_recipients', String(count), { quantity: count })}`
    : tx('channel')
}

function Description({ text }: { text: string }) {
  const trimmed = text.trim()
  if (trimmed === '') {
    return null
  }
  return (
    <div className={styles.chatCardDescription} dir='auto'>
      {parseAndRenderMessage(trimmed, false, 0)}
    </div>
  )
}

/**
 * The card's contents get loaded after the message list has been scrolled to
 * the bottom. Browsers don't apply scroll anchoring when the scroll offset is 0,
 * so a short chat would end up not being scrolled to the bottom
 * when the card grows.
 */
function useStickToBottomOnResize(
  cardRef: React.RefObject<HTMLElement | null>,
  messageListRef: React.RefObject<HTMLDivElement | null>
) {
  useEffect(() => {
    const card = cardRef.current
    const messageList = messageListRef.current
    if (!card || !messageList) {
      return
    }

    const isAtBottom = () =>
      messageList.scrollHeight -
        messageList.scrollTop -
        messageList.clientHeight <=
      10
    let wasAtBottom = isAtBottom()
    const onScroll = () => {
      wasAtBottom = isAtBottom()
    }
    const observer = new ResizeObserver(() => {
      if (wasAtBottom) {
        messageList.scrollTop = messageList.scrollHeight
      }
    })

    messageList.addEventListener('scroll', onScroll, { passive: true })
    observer.observe(card)
    return () => {
      messageList.removeEventListener('scroll', onScroll)
      observer.disconnect()
    }
  }, [cardRef, messageListRef])
}
