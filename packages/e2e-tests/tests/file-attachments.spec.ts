import { expect, type Page } from '@playwright/test'
import path from 'path'

import {
  createProfiles,
  User,
  loadExistingProfiles,
  deleteAllProfiles,
  reloadPage,
  test,
  switchToProfile,
  getUser,
  createChat,
} from '../playwright-helper.js'

/**
 * E2E tests for file attachments:
 * - Send image attachment
 * - Send file attachment (zip)
 * - Send contact as vCard
 * - Play audio in the global player and jump to its message
 * - Keep position and speed set on an audio player before playing it
 */

test.describe.configure({
  mode: 'serial',
})

expect.configure({ timeout: 5_000 })
test.setTimeout(60_000)

let existingProfiles: User[] = []

const numberOfProfiles = 2

let page: Page

const fixturesPath = path.join(import.meta.dirname, '..', 'fixtures')
const imagePath = path.join(fixturesPath, 'Deltachat-Logo.png')
const zipPath = path.join(fixturesPath, 'test.zip')
const audioPath = path.join(fixturesPath, 'test-audio.ogg')

test.beforeAll(async ({ browser }) => {
  const contextForProfileCreation = await browser.newContext()
  const pageForProfileCreation = await contextForProfileCreation.newPage()

  await reloadPage(pageForProfileCreation)

  existingProfiles =
    (await loadExistingProfiles(pageForProfileCreation)) ?? existingProfiles

  await createProfiles(
    numberOfProfiles,
    existingProfiles,
    pageForProfileCreation,
    browser.browserType().name()
  )

  const userA = getUser(0, existingProfiles)
  const userB = getUser(1, existingProfiles)

  await createChat(
    userA,
    userB,
    pageForProfileCreation,
    browser.browserType().name()
  )

  await contextForProfileCreation.close()
  page = await browser.newPage()
  await reloadPage(page)
})

test.afterEach(async () => {
  // Pressing Escape a bunch of times should reset the UI state
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('Escape')
  }
})

test.afterAll(async ({ browser }) => {
  await page?.close()

  const context = await browser.newContext()
  const pageForProfileDeletion = await context.newPage()
  await reloadPage(pageForProfileDeletion)
  await deleteAllProfiles(pageForProfileDeletion, existingProfiles)
  await context.close()
})

test('send image attachment', async () => {
  const userA = getUser(0, existingProfiles)
  const userB = getUser(1, existingProfiles)

  await switchToProfile(page, userA.id)

  // Open chat with userB
  await page
    .locator('.chat-list .chat-list-item')
    .filter({ hasText: userB.name })
    .click()

  const fileChooserPromise = page.waitForEvent('filechooser')
  // Open attachment menu and select image
  await page.getByTestId('open-attachment-menu').click()
  await page.getByRole('menuitem', { name: 'Image' }).click()

  const fileChooser = await fileChooserPromise
  await fileChooser.setFiles(imagePath)

  // Wait for the attachment to appear in the draft/composer
  const attachmentDraftPreview = page.locator(
    '.attachment-quote-section .message-attachment-media .attachment-content'
  )
  await expect(attachmentDraftPreview).toBeVisible()
  await expect(
    page.locator('textarea.create-or-edit-message-input')
  ).toBeFocused()
  // Send the message
  await page.locator('button.send-button').click()

  // Verify the image message appears in the chat
  const imageMessage = page.locator('.message.outgoing').last()
  await expect(imageMessage).toBeVisible()
  await expect(
    imageMessage.locator('.msg-body img.attachment-content')
  ).toBeVisible()

  // Verify userB receives the message
  await switchToProfile(page, userB.id)
  await page
    .locator('.chat-list .chat-list-item')
    .filter({ hasText: userA.name })
    .click()

  const receivedImageMessage = page.locator('.message.incoming').last()
  await expect(receivedImageMessage).toBeVisible()
  await expect(
    receivedImageMessage.locator('.msg-body img.attachment-content')
  ).toBeVisible()
})

test('send file attachment', async () => {
  const userA = getUser(0, existingProfiles)
  const userB = getUser(1, existingProfiles)

  await switchToProfile(page, userA.id)

  // Open chat with userB
  await page
    .locator('.chat-list .chat-list-item')
    .filter({ hasText: userB.name })
    .click()

  const fileChooserPromise = page.waitForEvent('filechooser')

  // Open attachment menu and select file
  await page.getByTestId('open-attachment-menu').click()
  await page.getByRole('menuitem', { name: 'File' }).click()

  // Upload the zip file
  const fileChooser = await fileChooserPromise
  await fileChooser.setFiles(zipPath)

  // Wait for the file to appear in the draft/composer
  const attachmentDraftPreview = page.locator(
    '.attachment-quote-section .message-attachment-generic'
  )
  await expect(attachmentDraftPreview).toBeVisible()
  await expect(attachmentDraftPreview).toContainText('test.zip')

  await expect(
    page.locator('textarea.create-or-edit-message-input')
  ).toBeFocused()
  // Optionally add a message
  await page
    .locator('textarea.create-or-edit-message-input')
    .fill('Here is the test file')

  // Send the message
  await page.locator('button.send-button').click()

  // Verify the file message appears in the chat
  const fileMessage = page.locator('.message.outgoing').last()
  await expect(fileMessage).toBeVisible()
  await expect(fileMessage.locator('.msg-body')).toContainText('test.zip')

  // Verify userB receives the message
  await switchToProfile(page, userB.id)
  await page
    .locator('.chat-list .chat-list-item')
    .filter({ hasText: userA.name })
    .click()

  const receivedFileMessage = page.locator('.message.incoming').last()
  await expect(receivedFileMessage).toBeVisible()
  await expect(receivedFileMessage.locator('.msg-body')).toContainText(
    'test.zip'
  )
  await expect(receivedFileMessage.locator('.msg-body .text')).toContainText(
    'Here is the test file'
  )
})

test('send contact as vCard', async () => {
  const userA = getUser(0, existingProfiles)
  const userB = getUser(1, existingProfiles)

  await switchToProfile(page, userA.id)

  // Open chat with userB
  await page
    .locator('.chat-list .chat-list-item')
    .filter({ hasText: userB.name })
    .click()

  // Open attachment menu and select contact
  await page.getByTestId('open-attachment-menu').click()
  await page.getByRole('menuitem', { name: 'Contact' }).click()

  // Select "You" contact from the dialog
  const contactDialog = page.getByRole('dialog')
  await expect(contactDialog).toBeVisible()
  await contactDialog.getByRole('button', { name: 'You' }).click()

  // Wait for the contact to appear in the draft/composer
  const composerSection = page.getByRole('region', { name: 'Write a message' })
  const attachmentPreview = composerSection.getByRole('region', {
    name: 'Attachment',
  })
  await expect(attachmentPreview).toBeVisible()
  await expect(attachmentPreview).toContainText(userA.name)

  await expect(
    page.locator('textarea.create-or-edit-message-input')
  ).toBeFocused()
  // Send the message
  await page.locator('button.send-button').click()

  // Verify the contact message appears in the chat
  const contactMessage = page.locator('.message.outgoing').last()
  await expect(contactMessage).toBeVisible()
  await expect(contactMessage.locator('.msg-body')).toContainText(userA.name)

  // Verify userB receives the vCard
  await switchToProfile(page, userB.id)
  await page
    .locator('.chat-list .chat-list-item')
    .filter({ hasText: userA.name })
    .click()

  const receivedContactMessage = page.locator('.message.incoming').last()
  await expect(receivedContactMessage).toBeVisible()
  await expect(receivedContactMessage.locator('.msg-body')).toContainText(
    userA.name
  )
  await receivedContactMessage.getByRole('button', { name: userA.name }).click()
  const confirmDialog = page.getByRole('dialog')
  await expect(confirmDialog).toContainText(`Chat with ${userA.name}?`)
  await confirmDialog.getByRole('button', { name: 'OK' }).click()

  await expect(
    page
      .getByLabel('Chats')
      .getByRole('tablist')
      .getByRole('tab', { selected: true })
  ).toContainText(userA.name)
  await expect(
    page.locator('textarea.create-or-edit-message-input')
  ).toBeVisible()
})

test('global audio player shows sender and jumps to message', async () => {
  const userA = getUser(0, existingProfiles)
  const userB = getUser(1, existingProfiles)

  await switchToProfile(page, userA.id)
  await page
    .locator('.chat-list .chat-list-item')
    .filter({ hasText: userB.name })
    .click()

  const fileChooserPromise = page.waitForEvent('filechooser')
  await page.getByTestId('open-attachment-menu').click()
  await page.getByRole('menuitem', { name: 'File' }).click()
  const fileChooser = await fileChooserPromise
  await fileChooser.setFiles(audioPath)
  await expect(page.locator('.attachment-quote-section')).toBeVisible()
  await page.locator('button.send-button').click()
  const sentAudio = page.locator('.message.outgoing').last().locator('audio')
  await expect(sentAudio).toBeAttached()
  await sentAudio.evaluate((el: HTMLAudioElement) => {
    void el.play()
  })

  const globalPlayer = page.getByRole('region', { name: 'Audio' })
  await expect(
    globalPlayer.getByRole('button', { name: 'You', exact: true })
  ).toBeVisible()

  await switchToProfile(page, userB.id)
  await page
    .locator('.chat-list .chat-list-item')
    .filter({ hasText: userA.name })
    .click()
  const receivedAudio = page
    .locator('.message.incoming')
    .last()
    .locator('audio')
  await expect(receivedAudio).toBeAttached()
  await receivedAudio.evaluate((el: HTMLAudioElement) => {
    void el.play()
  })

  const senderButton = globalPlayer.getByRole('button', { name: userA.name })
  await expect(senderButton).toBeVisible()

  // The player keeps playing in another profile.
  await switchToProfile(page, userA.id)
  await expect(senderButton).toBeVisible()

  await senderButton.click()
  await expect(page.getByTestId(`selected-account:${userB.id}`)).toHaveCount(1)
  await expect(page.getByRole('heading', { name: 'Chat' })).toContainText(
    userA.name
  )
  await expect(
    page.locator('.message.incoming').last().locator('audio')
  ).toBeInViewport()

  await globalPlayer.getByRole('button', { name: 'Close' }).click()
  await expect(globalPlayer).toBeHidden()
})

test('audio player keeps position and speed set before playing', async () => {
  const userA = getUser(0, existingProfiles)
  const userB = getUser(1, existingProfiles)

  await switchToProfile(page, userA.id)
  await page
    .locator('.chat-list .chat-list-item')
    .filter({ hasText: userB.name })
    .click()

  const fileChooserPromise = page.waitForEvent('filechooser')
  await page.getByTestId('open-attachment-menu').click()
  await page.getByRole('menuitem', { name: 'File' }).click()
  const fileChooser = await fileChooserPromise
  await fileChooser.setFiles(audioPath)
  await expect(page.locator('.attachment-quote-section')).toBeVisible()
  await page.locator('button.send-button').click()
  const messageAudio = page.locator('.message.outgoing').last().locator('audio')
  await expect(messageAudio).toBeAttached()

  // The fixture is 10 seconds long.
  await messageAudio.evaluate(async (el: HTMLAudioElement) => {
    if (el.readyState < HTMLMediaElement.HAVE_METADATA) {
      await new Promise(r =>
        el.addEventListener('loadedmetadata', r, { once: true })
      )
    }
    el.currentTime = 4
    el.playbackRate = 1.5
    void el.play()
  })

  const globalPlayer = page.getByRole('region', { name: 'Audio' })
  const globalAudio = globalPlayer.locator('audio')
  await expect(globalAudio).toBeAttached()

  for (const audio of [globalAudio, messageAudio]) {
    await expect
      .poll(() => audio.evaluate((el: HTMLAudioElement) => el.playbackRate))
      .toBe(1.5)
    await expect
      .poll(() => audio.evaluate((el: HTMLAudioElement) => el.currentTime))
      .toBeGreaterThanOrEqual(4)
  }

  await globalPlayer.getByRole('button', { name: 'Close' }).click()
  await expect(globalPlayer).toBeHidden()
})
