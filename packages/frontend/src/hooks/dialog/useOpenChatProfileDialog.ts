import { useCallback } from 'react'

import type { T } from '@deltachat/jsonrpc-client'
import InBroadcastProfile from '../../components/dialogs/InBroadcastProfile'
import useDialog from './useDialog'
import useOpenViewGroupDialog from './useOpenViewGroupDialog'
import useOpenViewProfileDialog from './useOpenViewProfileDialog'

/** Opens the profile of a chat: of its contact, group or channel. */
export default function useOpenChatProfileDialog() {
  const { openDialog } = useDialog()
  const openViewGroupDialog = useOpenViewGroupDialog()
  const openViewProfileDialog = useOpenViewProfileDialog()

  return useCallback(
    (accountId: number, chat: T.FullChat) => {
      if (chat.chatType === 'InBroadcast') {
        openDialog(InBroadcastProfile, {
          chat: chat as T.FullChat & { chatType: 'InBroadcast' },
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
