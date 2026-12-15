import { useCallback } from 'react'

import type { T } from '@deltachat/jsonrpc-client'
import MailingListProfile from '../../components/dialogs/MailingListProfile'
import useDialog from './useDialog'
import useOpenViewGroupDialog from './useOpenViewGroupDialog'
import useOpenViewProfileDialog from './useOpenViewProfileDialog'

/** Opens the profile of a chat: of its contact, group, channel or mailing list. */
export default function useOpenChatProfileDialog() {
  const { openDialog } = useDialog()
  const openViewGroupDialog = useOpenViewGroupDialog()
  const openViewProfileDialog = useOpenViewProfileDialog()

  return useCallback(
    (accountId: number, chat: T.FullChat) => {
      if (chat.chatType === 'InBroadcast' || chat.chatType === 'Mailinglist') {
        openDialog(MailingListProfile, {
          chat: chat as T.FullChat & {
            chatType: 'InBroadcast' | 'Mailinglist'
          },
          accountId,
        })
      } else if (
        chat.chatType === 'Group' ||
        chat.chatType === 'OutBroadcast'
      ) {
        openViewGroupDialog(
          chat as T.FullChat & { chatType: 'Group' | 'OutBroadcast' }
        )
      } else if (chat.contactIds[0]) {
        openViewProfileDialog(accountId, chat.contactIds[0])
      }
    },
    [openDialog, openViewGroupDialog, openViewProfileDialog]
  )
}
