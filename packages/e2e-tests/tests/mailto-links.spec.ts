import { expect, type Page } from '@playwright/test'

import {
  importDummyProfileFromBackup,
  deleteSelectedProfile,
  reloadPage,
  test,
  createDummyChat,
  selectChat,
} from '../playwright-helper.js'

test.describe.configure({
  mode: 'serial',
})

expect.configure({ timeout: 5_000 })
test.setTimeout(30_000)

let page: Page

const chatName = 'Mailto chat'
const targetChatName = 'Mailto target chat'

test.beforeAll(async ({ browser }) => {
  page = await browser.newPage()
  await reloadPage(page)
  await importDummyProfileFromBackup(page)
  await createDummyChat(page, targetChatName)
  await createDummyChat(page, chatName)
})

test.afterAll(async ({ browser }) => {
  await page?.close()

  const context = await browser.newContext()
  const pageForProfileDeletion = await context.newPage()
  await reloadPage(pageForProfileDeletion)
  await deleteSelectedProfile(pageForProfileDeletion)
  await context.close()
})

async function sendAndClickLink(messageText: string, linkName: string) {
  await selectChat(page, chatName)
  await page.locator('.create-or-edit-message-input').fill(messageText)
  await page.getByRole('button', { name: 'Send' }).click()
  await page
    .getByLabel('Messages')
    .getByRole('link', { name: linkName, exact: true })
    .last()
    .click()
}

test('clicking an email address copies it', async () => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await sendAndClickLink('write to someone@example.org', 'someone@example.org')

  await expect(page.getByText('Copied to clipboard.')).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    'someone@example.org'
  )
  await expect(page.getByRole('dialog')).not.toBeVisible()
})

test('mailto link with only an address does not start a chat', async () => {
  const link = 'mailto:someone@example.org'
  await sendAndClickLink(`open ${link}`, link)

  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('To establish end-to-end-encryption')
  await dialog.getByRole('button', { name: 'OK' }).click()
  await expect(dialog).not.toBeVisible()
})

test('mailto link with body asks for a chat to put the draft into', async () => {
  const link = 'mailto:someone@example.org?body=Hello%20there'
  await sendAndClickLink(`open ${link}`, link)

  const dialog = page.getByRole('dialog')
  await expect(
    dialog.getByText('Select chat to send the message to')
  ).toBeVisible()
  await dialog.getByText(targetChatName).click()
  await expect(dialog).not.toBeVisible()

  await expect(page.locator('.create-or-edit-message-input')).toHaveValue(
    'Hello there'
  )
  await expect(
    page
      .getByLabel('Chats')
      .getByRole('tablist')
      .getByRole('tab', { selected: true })
  ).toContainText(targetChatName)
})
