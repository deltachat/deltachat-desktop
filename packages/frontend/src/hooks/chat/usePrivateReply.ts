import { useCallback } from 'react'

import useChat from './useChat'
import useAlertDialog from '../dialog/useAlertDialog'
import useTranslationFunction from '../useTranslationFunction'
import { BackendRemote } from '../../backend-com'
import { createChatByContactId } from '../../backend/chat'

import type { T } from '@deltachat/jsonrpc-client'

export type PrivateReply = (
  accountId: number,
  message: T.Message
) => Promise<void>

export default function usePrivateReply() {
  const { selectChat } = useChat()
  const openAlertDialog = useAlertDialog()
  const tx = useTranslationFunction()

  return useCallback<PrivateReply>(
    async (accountId, message) => {
      const quotedMessageId = message.id
      const contactId = message.fromId

      const existingChatId = await BackendRemote.rpc.getChatIdByContactId(
        accountId,
        contactId
      )
      // `getChatIdByContactId` doesn't return the blocked 1:1 chat
      // of a blocked contact, but such a chat may exist.
      const isNewChat =
        existingChatId === null &&
        !(await BackendRemote.rpc.getContact(accountId, contactId)).isBlocked

      // Also accepts a contact request or unblocks an existing chat.
      const chatId = await createChatByContactId(accountId, contactId)

      // The 1:1 chat with a sender without a key (e.g. from an old
      // unencrypted group) can't be written to.
      if (!(await BackendRemote.rpc.canSend(accountId, chatId))) {
        if (isNewChat) {
          await BackendRemote.rpc.deleteChat(accountId, chatId)
        }
        await openAlertDialog({ message: tx('cannot_send_to_chat') })
        return
      }

      // retrieve existing draft to append the quotedMessageId
      const oldDraft = await BackendRemote.rpc.getDraft(accountId, chatId)
      await BackendRemote.rpc.miscSetDraft(
        accountId,
        chatId,
        oldDraft?.text || null,
        oldDraft?.file || null,
        oldDraft?.fileName || null,
        quotedMessageId,
        'Text'
      )

      selectChat(accountId, chatId)
    },
    [selectChat, openAlertDialog, tx]
  )
}
