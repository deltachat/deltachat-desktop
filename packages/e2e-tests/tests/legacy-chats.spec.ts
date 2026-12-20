import { expect, type Page } from '@playwright/test'

import {
  importDummyProfileFromBackup,
  deleteSelectedProfile,
  reloadPage,
  test,
  selectChat,
} from '../playwright-helper.js'

/**
 * Chats from before core removed unencrypted messaging,
 * see fixtures/README.md
 */

test.describe.configure({
  mode: 'serial',
})

expect.configure({ timeout: 5_000 })
test.setTimeout(30_000)

let page: Page

const legacySingleChat = 'Bob Legacy'
const legacyGroup = 'Legacy Ad-hoc Group'
const legacyMailingList = 'Legacy Mailing List'
// Has the same address as the address-contact of `legacySingleChat`
const encryptedSingleChat = 'Bob Encrypted'
const encryptedGroup = 'Encrypted Group'

test.beforeAll(async ({ browser }) => {
  page = await browser.newPage()
  await reloadPage(page)
  await importDummyProfileFromBackup(page, 'legacy-unencrypted-backup.tar')
})

test.afterAll(async ({ browser }) => {
  await page?.close()

  const context = await browser.newContext()
  const pageForProfileDeletion = await context.newPage()
  await reloadPage(pageForProfileDeletion)
  await deleteSelectedProfile(pageForProfileDeletion)
  await context.close()
})

for (const chatName of [legacySingleChat, legacyGroup, legacyMailingList]) {
  test(`legacy chat "${chatName}" is read-only`, async () => {
    await selectChat(page, chatName)
    await expect(
      page.getByRole('region', { name: 'Write a message' })
    ).not.toBeVisible()
  })
}

for (const chatName of [encryptedSingleChat, encryptedGroup]) {
  test(`encrypted chat "${chatName}" stays writable`, async () => {
    await selectChat(page, chatName)
    await expect(
      page.getByRole('region', { name: 'Write a message' })
    ).toBeVisible()
  })
}

test('legacy and encrypted chat with the same address stay separate', async () => {
  const messages = page.getByLabel('Messages')

  await selectChat(page, legacySingleChat)
  await expect(
    messages.getByText('Incoming from Bob', { exact: true })
  ).toBeVisible()
  await expect(
    messages.getByText('Incoming from encrypted Bob', { exact: true })
  ).toHaveCount(0)

  await selectChat(page, encryptedSingleChat)
  await expect(
    messages.getByText('Incoming from encrypted Bob', { exact: true })
  ).toBeVisible()
  await expect(
    messages.getByText('Incoming from Bob', { exact: true })
  ).toHaveCount(0)
})

async function expectMenuItems(
  present: string[],
  absent: string[]
): Promise<void> {
  const menu = page.getByRole('menu')
  await expect(menu).toBeVisible()
  for (const name of present) {
    await expect(
      menu.getByRole('menuitem', { name, exact: true })
    ).toBeVisible()
  }
  for (const name of absent) {
    await expect(
      menu.getByRole('menuitem', { name, exact: true })
    ).not.toBeVisible()
  }
  await page.keyboard.press('Escape')
  await expect(menu).not.toBeVisible()
}

for (const groupName of [legacyGroup, legacyMailingList]) {
  test(`legacy group "${groupName}" offers no write actions in its menu`, async () => {
    await selectChat(page, groupName)
    await page.getByRole('button', { name: 'Main Menu' }).click()
    await expectMenuItems(
      ['Archive Chat', 'Mute Notifications', 'Delete Chat'],
      ['Leave Group', 'Disappearing Messages', 'Clone Chat']
    )
  })

  test(`legacy group "${groupName}" profile cannot be edited`, async () => {
    // The chat list context menu offers no "View Profile" for groups
    // one isn't a member of, but the chat header does
    await selectChat(page, groupName)
    await page.getByRole('button', { name: 'Edit Group' }).click()

    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText(groupName)
    await expect(dialog.getByText('Add Members')).not.toBeVisible()
    await expect(dialog.getByText('QR Invite Code')).not.toBeVisible()

    await dialog.getByRole('button', { name: 'More Options' }).click()
    await expectMenuItems(['Encryption Info'], ['Edit', 'Clone Chat'])

    await page.keyboard.press('Escape')
    await expect(dialog).not.toBeVisible()
  })
}

const legacyMessages = [
  { chatName: legacySingleChat, text: 'Incoming from Bob' },
  { chatName: legacySingleChat, text: 'Outgoing to Bob' },
  { chatName: legacyGroup, text: 'Incoming from Carol' },
  { chatName: legacyGroup, text: 'Outgoing to the group' },
  { chatName: legacyMailingList, text: 'Incoming from the mailing list' },
]

for (const { chatName, text } of legacyMessages) {
  test(`message "${text}" in legacy chat offers no write actions`, async () => {
    await selectChat(page, chatName)
    const message = page.getByLabel('Messages').getByText(text, { exact: true })

    await message.click({ button: 'right' })
    await expectMenuItems(
      ['Forward'],
      ['Reply', 'Pin', 'React', 'Edit', 'Resend']
    )

    await message.click({ button: 'right' })
    await page.getByRole('menuitem', { name: 'Delete Message' }).click()
    const dialog = page.getByRole('dialog')
    await expect(
      dialog.getByRole('button', { name: 'Delete for Me' })
    ).toBeVisible()
    await expect(
      dialog.getByRole('button', { name: 'Delete for Everyone' })
    ).not.toBeVisible()
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(dialog).not.toBeVisible()
  })
}

const encryptedMessages = [
  {
    chatName: encryptedSingleChat,
    text: 'Incoming from encrypted Bob',
    present: ['Reply', 'React'],
    absent: ['Reply Privately', 'Resend'],
  },
  {
    chatName: encryptedSingleChat,
    text: 'Outgoing to encrypted Bob',
    present: ['Reply', 'Edit', 'Resend'],
    absent: ['Reply Privately'],
  },
  {
    chatName: encryptedGroup,
    text: 'Incoming from Bob in the encrypted group',
    present: ['Reply', 'Reply Privately', 'React'],
    absent: ['Resend'],
  },
  {
    chatName: encryptedGroup,
    text: 'Outgoing to the encrypted group',
    present: ['Reply', 'Edit', 'Resend'],
    absent: ['Reply Privately'],
  },
]

for (const { chatName, text, present, absent } of encryptedMessages) {
  test(`message "${text}" in encrypted chat offers write actions`, async () => {
    await selectChat(page, chatName)
    await page
      .getByLabel('Messages')
      .getByText(text, { exact: true })
      .click({ button: 'right' })
    await expectMenuItems(present, absent)
  })
}

const selectedOwnMessages = [
  {
    chatName: legacyGroup,
    texts: ['Outgoing to the group', 'Second outgoing to the group'],
    canResend: false,
  },
  {
    chatName: encryptedGroup,
    texts: [
      'Outgoing to the encrypted group',
      'Second outgoing to the encrypted group',
    ],
    canResend: true,
  },
]

for (const { chatName, texts, canResend } of selectedOwnMessages) {
  test(`selected own messages in "${chatName}" ${canResend ? 'offer' : 'offer no'} resend`, async () => {
    await selectChat(page, chatName)
    const messageList = page.getByRole('list', { name: 'Messages' })
    const getMessage = (text: string) =>
      messageList
        .getByRole('listitem')
        .locator('.message')
        .filter({ has: page.getByText(text, { exact: true }) })

    for (const text of texts) {
      await getMessage(text).click({ modifiers: ['ControlOrMeta'] })
    }
    await expect(
      messageList.getByRole('listitem').locator('[aria-selected="true"]')
    ).toHaveCount(texts.length)
    await getMessage(texts[0]).click({ button: 'right' })
    await expectMenuItems(
      canResend ? ['Forward', 'Resend', 'Delete'] : ['Forward', 'Delete'],
      canResend ? [] : ['Resend']
    )
    // Clear the selection
    await page.keyboard.press('Escape')
  })
}

const getMessageItem = (text: string) =>
  page
    .getByRole('list', { name: 'Messages' })
    .getByRole('listitem')
    .filter({ has: page.getByText(text, { exact: true }) })

test('failed message in legacy chat offers no resend in error dialog', async () => {
  await selectChat(page, legacySingleChat)
  await getMessageItem('Failed to Bob')
    .getByRole('button', { name: 'Message Info' })
    .click()

  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText(
    'Error: Number of retries exceeded the limit.'
  )
  await expect(dialog.getByRole('button', { name: 'Resend' })).toHaveCount(0)
  await dialog.getByRole('button', { name: 'OK' }).click()
  await expect(dialog).not.toBeVisible()
})

test('failed message in encrypted chat can be resent from error dialog', async () => {
  await selectChat(page, encryptedSingleChat)
  const message = getMessageItem('Failed to encrypted Bob')
  await message.getByRole('button', { name: 'Message Info' }).click()

  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText(
    'Error: Number of retries exceeded the limit.'
  )
  await dialog.getByRole('button', { name: 'Resend' }).click()
  await expect(dialog).not.toBeVisible()

  // The profile can't connect, so the message stays in "sending"
  await expect(
    message.getByRole('button', { name: 'Message Info' })
  ).toHaveCount(0)
  await expect(message.getByText('Delivery status: Sending')).toBeAttached()
})

test('private reply to a sender without key is refused', async () => {
  await selectChat(page, legacyGroup)
  await page
    .getByLabel('Messages')
    .getByText('Incoming from Carol', { exact: true })
    .click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Reply Privately' }).click()

  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('You cannot send messages to this chat.')
  await dialog.getByRole('button', { name: 'OK' }).click()
  await expect(dialog).not.toBeVisible()
  await expect(page.getByRole('heading', { name: 'Chat' })).toContainText(
    legacyGroup
  )
})

test('private reply in encrypted group opens the encrypted chat', async () => {
  const quotedText = 'Incoming from Bob in the encrypted group'
  await selectChat(page, encryptedGroup)
  await page
    .getByLabel('Messages')
    .getByText(quotedText, { exact: true })
    .click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Reply Privately' }).click()

  await expect(page.getByRole('heading', { name: 'Chat' })).toContainText(
    encryptedSingleChat
  )
  const composer = page.getByRole('region', { name: 'Write a message' })
  const quote = composer.getByRole('region', { name: 'Reply' })
  await expect(quote).toContainText(quotedText)
  await quote.getByRole('button', { name: 'Remove quote' }).click()
  await expect(quote).not.toBeVisible()
})

test('legacy chat cannot be selected as forwarding target', async () => {
  const messageText = 'Message to forward'
  await selectChat(page, 'Saved Messages')
  await page.locator('.create-or-edit-message-input').fill(messageText)
  await page.getByRole('button', { name: 'Send' }).click()

  await page
    .getByLabel('Messages')
    .getByText(messageText)
    .click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Forward' }).click()
  const forwardDialog = page.getByRole('dialog')
  await expect(forwardDialog).toContainText('Forward to')

  await forwardDialog.getByText(legacySingleChat).click()
  await expect(
    page.getByText('You cannot send messages to this chat.')
  ).toBeVisible()
})
