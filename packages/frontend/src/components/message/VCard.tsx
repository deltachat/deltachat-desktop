import React from 'react'
import styles from './styles.module.scss'
import classNames from 'classnames'
import { T } from '@deltachat/jsonrpc-client'
import { BackendRemote } from '../../backend-com'
import { selectedAccountId } from '../../ScreenController'
import { createChatByContactId } from '../../backend/chat'
import useChat from '../../hooks/chat/useChat'
import useTranslationFunction from '../../hooks/useTranslationFunction'
import useConfirmationDialog from '../../hooks/dialog/useConfirmationDialog'
import useDialog from '../../hooks/dialog/useDialog'
import EstablishEncryptionDialog from '../dialogs/EstablishEncryptionDialog'
import { CssWithAvatarColor } from '../Avatar'
import { avatarInitial } from '@deltachat-desktop/shared/avatarInitial'

/**
 * displays a VCard attachement with avatar, mail & name
 * onClick imports VCard and creates chat
 * (only first if multiple contacts are included in VCard)
 *
 * A chat can only be started if the VCard contains a valid key,
 * otherwise the user is told how to establish encryption.
 */
export default function VCardComponent({
  message,
  tabindexForInteractiveContents,
}: {
  message: T.Message
  tabindexForInteractiveContents: -1 | 0
}) {
  const { selectChat } = useChat()
  const accountId = selectedAccountId()
  const openConfirmationDialog = useConfirmationDialog()
  const { openDialog } = useDialog()
  const tx = useTranslationFunction()
  if (!message.vcardContact) {
    return null
  }
  const { displayName, key } = message.vcardContact
  const startChatWithContact = async () => {
    if (!key) {
      openDialog(EstablishEncryptionDialog)
      return
    }
    const confirmed = await openConfirmationDialog({
      message: tx('ask_start_chat_with', displayName),
      confirmLabel: tx('ok'),
    })
    if (!confirmed) {
      return
    }
    const contactIds = await BackendRemote.rpc.importVcard(
      accountId,
      message.file ?? '' // vCard messages always have a file property
    )
    // core imports a contact without key if the key can't be decoded
    const contact = await BackendRemote.rpc.getContact(accountId, contactIds[0])
    if (!contact.isKeyContact) {
      openDialog(EstablishEncryptionDialog)
      return
    }
    const chatId = await createChatByContactId(accountId, contact.id)
    selectChat(selectedAccountId(), chatId)
  }
  return (
    <VisualVCardComponent
      onClick={startChatWithContact}
      tabindexForInteractiveContents={tabindexForInteractiveContents}
      vcardContact={message.vcardContact}
    />
  )
}

export function VisualVCardComponent({
  vcardContact,
  onClick,
  tabindexForInteractiveContents,
}: {
  vcardContact: NonNullable<T.Message['vcardContact']>
  onClick?: () => void
  tabindexForInteractiveContents?: -1 | 0
}) {
  const { profileImage, color, displayName, addr } = vcardContact
  const initial = avatarInitial(displayName, addr)

  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag
      type='button'
      onClick={onClick}
      tabIndex={tabindexForInteractiveContents}
      className={styles.vcard}
    >
      <div
        className={classNames('avatar', styles.avatar)}
        aria-label={displayName}
      >
        {profileImage ? (
          <img
            alt=''
            className='content'
            src={'data:image/jpeg;base64,' + profileImage}
          />
        ) : (
          <div
            className='content'
            style={{ '--local-avatar-color': color } as CssWithAvatarColor}
          >
            {initial}
          </div>
        )}
      </div>
      <div className={styles.contactInfo}>
        <div className={styles.displayName} title={displayName}>
          {displayName}
        </div>
      </div>
    </Tag>
  )
}
