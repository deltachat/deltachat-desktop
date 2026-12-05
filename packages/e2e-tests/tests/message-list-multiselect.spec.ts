import { expect, type Locator, type Page } from '@playwright/test'
import path from 'path'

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

// As of writing we use the same code for managing multiselect
// in both the message list and the chat list.
// These tests have mostly been copy-pasted from `chat-list-multiselet.spec.ts`.

expect.configure({ timeout: 5_000 })
test.setTimeout(30_000)

// https://playwright.dev/docs/next/test-retries#reuse-single-page-between-tests
let page: Page
const textarea = () => page.locator('textarea.create-or-edit-message-input')
function getMessageText(i: number) {
  return `Some message ${i}`
}
const makeMessageRegex = (messageNum: number) =>
  new RegExp(`Some message ${messageNum}(?!\\d)`)
const getMessage = (messageNum: number) =>
  page
    .getByRole('list', { name: 'Messages' })
    .getByRole('listitem')
    .locator('.message')
    .filter({ hasText: new RegExp(`Some message ${messageNum}(?!\\d)`) })

const expectSelectedMessages = async (messageNums: number[]) => {
  await expect(
    page
      .getByRole('list', { name: 'Messages' })
      .getByRole('listitem')
      .locator('[aria-selected="true"]')
  ).toHaveText(messageNums.map(n => makeMessageRegex(n)))
}
const expectMessages = async (messageNums: number[]) => {
  await expect(
    page
      .getByRole('list', { name: 'Messages' })
      .getByRole('listitem')
      .filter({ hasText: 'Some message' })
  ).toHaveText(messageNums.map(n => makeMessageRegex(n)))
}

const fixturesPath = path.join(import.meta.dirname, '..', 'fixtures')
const imagePath = path.join(fixturesPath, 'Deltachat-Logo.png')
const attachImage = async () => {
  const fileChooserPromise = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Attach' }).click()
  await page.getByRole('menuitem', { name: 'Image' }).click()
  const fileChooser = await fileChooserPromise
  await fileChooser.setFiles(imagePath)
  await expect(
    page.getByRole('region', { name: 'Write a message' }).getByRole('img')
  ).toBeVisible()
}

test.beforeAll(async ({ browser }) => {
  page = await browser.newPage()
  await reloadPage(page)
  await importDummyProfileFromBackup(page)

  await createDummyChat(page, 'Some chat')
  await selectChat(page, 'Some chat')

  for (let i = 1; i <= 9; i++) {
    await textarea().fill(getMessageText(i))
    if (i === 6) {
      await attachImage()
    }
    await textarea().press('ControlOrMeta+Enter')
    await expect(textarea()).toBeEmpty()
  }
  await expectMessages([1, 2, 3, 4, 5, 6, 7, 8, 9])
})

test.afterAll(async ({ browser }) => {
  await page?.close()

  const context = await browser.newContext()
  const pageForProfileDeletion = await context.newPage()
  await reloadPage(pageForProfileDeletion)
  await deleteSelectedProfile(pageForProfileDeletion)
  await context.close()
})

test.describe('Ctrl + Click', () => {
  test('add messages to selection', async () => {
    await getMessage(8).click()
    await expectSelectedMessages([])
    await getMessage(5).click({
      modifiers: ['ControlOrMeta'],
    })
    await expectSelectedMessages([5])
    await getMessage(3).click({
      modifiers: ['ControlOrMeta'],
    })
    await getMessage(1).click({
      modifiers: ['ControlOrMeta'],
    })
    await expectSelectedMessages([1, 3, 5])
  })

  test('remove messages from selection', async () => {
    await getMessage(5).click({
      modifiers: ['ControlOrMeta'],
    })
    await expectSelectedMessages([1, 3])
    await getMessage(3).click({
      modifiers: ['ControlOrMeta'],
    })
    await expectSelectedMessages([1])
    await getMessage(1).click({
      modifiers: ['ControlOrMeta'],
    })
    await expectSelectedMessages([])
  })

  test('Ctrl + Space', async () => {
    await expectSelectedMessages([])

    await getMessage(4).click()
    await page.keyboard.press('ControlOrMeta+Space')
    await expectSelectedMessages([4])

    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ControlOrMeta+Space')
    await expectSelectedMessages([4, 5])
    await page.keyboard.press('ControlOrMeta+Space')
    await expectSelectedMessages([4])
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ControlOrMeta+Space')
    await expectSelectedMessages([4, 6])
  })
})

test.describe('Shift + Click', () => {
  test("Shift + Click on a single message doesn't select message", async () => {
    await getMessage(2).click()
    await expectSelectedMessages([])

    await getMessage(2).click({ modifiers: ['Shift'] })
    await expectSelectedMessages([])

    // But Shift + Clicking on another does work.
    await getMessage(3).click({ modifiers: ['Shift'] })
    await expectSelectedMessages([2, 3])

    await getMessage(2).click({ modifiers: ['Shift'] })
    await expectSelectedMessages([2])
    await getMessage(2).click({ modifiers: ['Shift'] })
    await expectSelectedMessages([2])

    await getMessage(2).click()
    await expectSelectedMessages([])
  })
})

test.describe('clickable elements', () => {
  let image!: Locator
  let link!: Locator
  let closeDialogButton!: Locator
  test.beforeAll(async () => {
    // Prepare a message with an image and a link.
    await attachImage()
    await textarea().fill(
      getMessageText(42) + '\nhttps://localhost/somepage.html'
    )
    await textarea().press('ControlOrMeta+Enter')

    image = getMessage(42).getByRole('img')
    link = getMessage(42).getByRole('link', {
      name: 'https://localhost/somepage.html',
    })
    closeDialogButton = page
      .getByRole('dialog')
      .getByRole('button', { name: 'Close' })
  })
  test.afterAll(async () => {
    await getMessage(2).click()
    await expectSelectedMessages([])

    await image.click({ button: 'right' })
    await page.getByRole('menuitem', { name: 'Delete' }).click()
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Delete' })
      .last()
      .click()
  })

  test("Ctrl+Click and Shift+Click don't activate clickable elements", async () => {
    await getMessage(4).click()
    await expectSelectedMessages([])

    // Normally clicking the image opens the "View Image" dialog.
    await image.click()
    await closeDialogButton.click()

    await getMessage(2).click({ modifiers: ['ControlOrMeta'] })
    await expectSelectedMessages([2])

    await link.click({ modifiers: ['ControlOrMeta'] })
    await expectSelectedMessages([2, 42])
    // If a "view image" dialog has been opened then the rest should not work,
    // because the dialog makes outside content inert.
    await image.click({ modifiers: ['ControlOrMeta'] })
    await expectSelectedMessages([2])
    await link.click({ modifiers: ['Shift'] })
    await expectSelectedMessages([42])

    await expect(closeDialogButton).not.toBeVisible()

    await image.click()
    await closeDialogButton.click()
  })

  test("normally clicking interactive element doesn't change selection", async () => {
    await getMessage(4).click()
    await expectSelectedMessages([])
    await getMessage(2).click({ modifiers: ['ControlOrMeta'] })
    await expectSelectedMessages([2])

    await image.click()
    await closeDialogButton.click()
    await expectSelectedMessages([2])

    await getMessage(42).click({ modifiers: ['ControlOrMeta'] })
    await expectSelectedMessages([2, 42])

    await image.click()
    await closeDialogButton.click()
    await expectSelectedMessages([2, 42])
  })

  test('message three-dot menu is hidden', async () => {
    await getMessage(4).click()
    await expectSelectedMessages([])

    await getMessage(2).hover()
    await expect(
      getMessage(2).getByRole('button', { name: 'Message actions' })
    ).toBeVisible()

    await getMessage(2).click({ modifiers: ['ControlOrMeta'] })
    await getMessage(4).click({ modifiers: ['ControlOrMeta'] })
    await getMessage(7).click({ modifiers: ['ControlOrMeta'] })
    await expectSelectedMessages([2, 4, 7])

    for (const i of [1, 2, 3, 4, 5]) {
      await getMessage(i).hover()
      await expect(
        getMessage(i).getByRole('button', { name: 'Message actions' })
      ).not.toBeVisible()
    }

    await page.keyboard.press('Escape')
    await expectSelectedMessages([])
  })
})

test('Escape unselects all', async () => {
  await getMessage(4).click()
  await expectSelectedMessages([])

  await getMessage(2).click({ modifiers: ['ControlOrMeta'] })
  await getMessage(4).click({ modifiers: ['ControlOrMeta'] })
  await getMessage(7).click({ modifiers: ['ControlOrMeta'] })
  await expectSelectedMessages([2, 4, 7])

  await page.keyboard.press('Escape')
  await expectSelectedMessages([])
  // Ensure that the chat didn't get unselected
  await expect(getMessage(7)).toBeVisible()
})

test('Click on dead space', async () => {
  await getMessage(5).click()
  await expectSelectedMessages([])

  await getMessage(5).click({
    modifiers: ['ControlOrMeta'],
  })
  await expectSelectedMessages([5])

  await getMessage(5).click({
    position: { x: 0, y: -5 },
    // Force because otherwise we get ".message-list intercepts click events"
    force: true,
    modifiers: ['ControlOrMeta'],
  })
  await expectSelectedMessages([5])
  await getMessage(5).click({
    position: { x: 0, y: -5 },
    force: true,
    modifiers: ['Shift'],
  })
  await expectSelectedMessages([5])
  await getMessage(5).click({
    position: { x: 0, y: -5 },
    force: true,
    modifiers: [],
  })
  await expectSelectedMessages([])
})

test('menu items', async () => {
  await getMessage(2).click()
  await expectSelectedMessages([])

  await getMessage(2).click({ modifiers: ['ControlOrMeta'] })
  await getMessage(7).click({ modifiers: ['ControlOrMeta'] })
  await expectSelectedMessages([2, 7])
  await getMessage(7).click({
    button: 'right',
  })

  await expect(page.getByRole('menuitem')).toHaveText([
    'Forward',
    // 'Export Attachments',
    'Resend',
    'Delete',
  ])
  await page.keyboard.press('Escape')

  // Message with an attachment
  await getMessage(6).click({ modifiers: ['ControlOrMeta'] })
  await getMessage(7).click({
    button: 'right',
  })
  await expect(page.getByRole('menuitem')).toHaveText([
    'Forward',
    'Export Attachments',
    'Resend',
    'Delete',
  ])

  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
})

test('resend several', async () => {
  const getDeliveryStatus = (messageNum: number) =>
    getMessage(messageNum)
      .getByRole('status')
      .filter({ hasText: 'Delivery status' })

  await getMessage(3).click()
  await expectSelectedMessages([])

  await getMessage(3).click({ modifiers: ['ControlOrMeta'] })
  await getMessage(8).click({ modifiers: ['ControlOrMeta'] })
  await expectSelectedMessages([3, 8])

  // Ugh, all messages are already `Delivery status: Sending`
  // because it's a no-network account.
  // await expect(getDeliveryStatus(3)).not.toContainText('Sending')
  // await expect(getDeliveryStatus(8)).not.toContainText('Sending')

  await getMessage(8).click({
    button: 'right',
  })
  await page.getByRole('menuitem', { name: 'Resend' }).click()
  await expect(getDeliveryStatus(3)).toContainText('Sending')
  await expect(getDeliveryStatus(8)).toContainText('Sending')
})

test('delete several', async () => {
  await getMessage(7).click()
  await getMessage(5).click({
    modifiers: ['Shift'],
  })
  await getMessage(2).click({
    modifiers: ['ControlOrMeta'],
  })
  await expectSelectedMessages([2, 5, 6, 7])

  await getMessage(6).click({
    button: 'right',
  })
  await page.getByRole('menuitem', { name: 'Delete' }).click()

  await expect(page.getByRole('dialog')).toContainText('Delete 4 messages?')
  await expect(page.getByRole('dialog').getByRole('button')).toHaveText([
    'Cancel',
    'Delete for Me',
    'Delete for Everyone',
  ])
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Delete for Everyone' })
    .click()
  await expectMessages([1, 3, 4, 8, 9])
  await expectSelectedMessages([])
})
