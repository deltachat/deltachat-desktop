import { useCallback } from 'react'

import ConfirmationDialog from '../../components/dialogs/ConfirmationDialog'
import useDialog from '../dialog/useDialog'
import EstablishEncryptionDialog from '../../components/dialogs/EstablishEncryptionDialog'
import useTranslationFunction from '../useTranslationFunction'
import { createChatByContactId, getChatInfoByEmail } from '../../backend/chat'

import type { T } from '@deltachat/jsonrpc-client'

type ChatId = T.FullChat['id']

export type CreateChatByEmail = (
  accountId: number,
  email: string
) => Promise<ChatId | null>

/**
 * Creates a new chat with given email address and returns chat id.
 *
 * A chat can only be created with an already known contact, because only
 * those have an encryption key. For an unknown address the user is told
 * how to establish encryption and null is returned.
 *
 * In case a chat with the contact does not exist yet the user will be
 * prompted with a confirmation dialogue. In case the user aborts the
 * action null is returned.
 */
export default function useCreateChatByEmail(): CreateChatByEmail {
  const tx = useTranslationFunction()
  const { openDialog } = useDialog()

  const createChatByEmail = useCallback(
    async (accountId: number, email: string) => {
      const { chatId, contactId } = await getChatInfoByEmail(accountId, email)
      if (chatId) {
        return chatId
      }

      if (!contactId) {
        openDialog(EstablishEncryptionDialog)
        return null
      }

      const continueProcess = await new Promise((resolve, _reject) => {
        openDialog(ConfirmationDialog, {
          message: tx('ask_start_chat_with', email),
          confirmLabel: tx('ok'),
          cb: resolve,
        })
      })

      if (!continueProcess) {
        return null
      }

      return await createChatByContactId(accountId, contactId)
    },
    [openDialog, tx]
  )

  return createChatByEmail
}
