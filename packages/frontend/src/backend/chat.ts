import { BackendRemote } from '../backend-com'
import { clearNotificationsForChat } from '../system-integration/notifications'

import { C } from '@deltachat/jsonrpc-client'

export async function saveLastChatId(accountId: number, chatId: number | null) {
  await BackendRemote.rpc.setConfig(
    accountId,
    'ui.lastchatid',
    chatId == null ? null : `${chatId}`
  )
}

export async function getLastChatId(accountId: number): Promise<number | null> {
  const chatId = await BackendRemote.rpc.getConfig(accountId, 'ui.lastchatid')

  if (typeof chatId === 'string') {
    return parseInt(chatId, 10)
  }

  return null
}

export function marknoticedChat(accountId: number, chatId: number) {
  // Mark all messages in chat as "seen" in core backend
  BackendRemote.rpc.marknoticedChat(accountId, chatId)

  // We could `debouncedUpdateBadgeCounter()` here,
  // but it's not necessary, because we listen for `MsgsNoticed` anyway,
  // and this function doesn't actually always affect
  // the badge counter, e.g. when all messages in the chat are already noticed.

  // Remove potential system notifications for this chat
  clearNotificationsForChat(accountId, chatId)
}

export async function createChatByContactId(
  accountId: number,
  contactId: number
): Promise<number> {
  return await BackendRemote.rpc.createChatByContactId(accountId, contactId)
}

/**
 * Helper method to determine the chat id of the "Device Messages" read-only chat.
 *
 * Note that there's currently no API to retrieve this id from the backend, this
 * is why we're iterating over all currently available chats instead.
 */
export async function getDeviceChatId(
  accountId: number
): Promise<number | null> {
  // This assumes that the chat with `C.DC_CONTACT_ID_DEVICE`
  // is actually a one-to-one chat.
  const chatId = await BackendRemote.rpc.getChatIdByContactId(
    accountId,
    C.DC_CONTACT_ID_DEVICE
  )

  return chatId
}
