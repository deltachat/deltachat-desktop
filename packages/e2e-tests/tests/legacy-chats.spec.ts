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
    const message = page.getByLabel('Messages').getByText(text)

    await message.click({ button: 'right' })
    await expectMenuItems(['Forward'], ['Reply', 'Pin', 'React', 'Edit'])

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
