import { expect, type Page } from '@playwright/test'

import {
  getUser,
  createProfiles,
  deleteProfile,
  deleteAllProfiles,
  switchToProfile,
  User,
  loadExistingProfiles,
  clickThroughTestIds,
  openReactionsBar,
  reloadPage,
  sendMessage,
  test,
  selectChat,
} from '../playwright-helper.js'

/**
 * This test suite covers basic functionalities like
 * creating profiles based on DCACCOUNT qr code
 * - invite a user
 * - start a chat
 * - send, edit, delete messages
 * - load and send webxdc app
 * - delete profile
 *
 * creating and deleting profiles also happens in
 * other tests in beforAll and afterAll so if this
 * test fails the other ones will also
 */

test.describe.configure({
  mode: 'serial',
})

let existingProfiles: User[] = []

const numberOfProfiles = 2

// https://playwright.dev/docs/next/test-retries#reuse-single-page-between-tests
let page: Page

test.beforeAll(async ({ browser, isChatmail }) => {
  console.log(
    `Running tests with ${isChatmail ? 'chatmail' : 'plain email'} profiles`
  )

  const contextForProfiles = await browser.newContext()
  const pageForProfiles = await contextForProfiles.newPage()

  await reloadPage(pageForProfiles)

  existingProfiles =
    (await loadExistingProfiles(pageForProfiles)) ?? existingProfiles

  await contextForProfiles.close()
  page = await browser.newPage()
  await reloadPage(page)
})

test.afterEach(async () => {
  // Pressing Escape a bunch of times should reset the UI state,
  // so there is no need to reload the page.
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('Escape')
  }
})

// We have the "delete profiles" test, but it won't run
// if some other test fails, so let's ensure to deleteAllProfiles still.
test.afterAll(async ({ browser }) => {
  await page?.close()

  const context = await browser.newContext()
  const pageForProfileDeletion = await context.newPage()
  await reloadPage(pageForProfileDeletion)
  existingProfiles =
    (await loadExistingProfiles(pageForProfileDeletion)) ?? existingProfiles
  await deleteAllProfiles(pageForProfileDeletion, existingProfiles)
  await context.close()
})

test('create profiles', async ({ browserName, isChatmail }) => {
  test.setTimeout(120_000)
  await createProfiles(
    numberOfProfiles,
    existingProfiles,
    page,
    browserName,
    isChatmail
  )
  expect(existingProfiles.length).toBe(numberOfProfiles)
})

test('check "New Email" option presence', async ({ isChatmail }) => {
  await page.locator('#new-chat-button').click()

  await expect(page.getByRole('button', { name: 'New Group' })).toBeVisible()

  // Since we're on a Chatmail server, this button is not supposed to be shown.
  const newEmailButton = page.getByRole('button', { name: 'New Email' })
  if (isChatmail) {
    await expect(newEmailButton).not.toBeVisible()
    // Same button, but double-check, by ID.
    await expect(page.locator('#newemail')).not.toBeVisible({ timeout: 1 })
  } else {
    await expect(newEmailButton).toBeVisible()
  }

  await page.getByRole('dialog').press('Escape')
})

test('start chat with user', async ({ browserName }) => {
  if (browserName.toLowerCase().indexOf('chrom') > -1) {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  }
  const userA = getUser(0, existingProfiles)
  const userB = getUser(1, existingProfiles)
  await switchToProfile(page, userA.id)
  // copy invite link from user A
  await clickThroughTestIds(page, [
    'qr-scan-button',
    'copy-qr-code',
    'confirm-qr-code',
  ])

  await switchToProfile(page, userB.id)
  // paste invite link in account of userB
  await clickThroughTestIds(page, ['qr-scan-button', 'show-qr-scan', 'paste'])
  const confirmDialog = page.getByTestId('confirm-start-chat')
  await expect(confirmDialog).toContainText(userA.name)

  await page.getByTestId('confirm-start-chat').getByTestId('confirm').click()
  const chatListItem = page
    .locator('.chat-list .chat-list-item')
    .filter({ hasText: userA.name })
    .first()
  await expect(chatListItem).toBeVisible()
})

/**
 * user A sends two messages to user B
 */
test('send message', async () => {
  const userA = existingProfiles[0]
  const userB = existingProfiles[1]
  // prepare last open chat for receiving user
  await switchToProfile(page, userB.id)
  // the chat that receives the message should not be selected
  // when profile is selected
  await page
    .locator('.chat-list .chat-list-item')
    .filter({ hasText: 'Saved Messages' })
    .click()
  await switchToProfile(page, userA.id)
  await page
    .locator('.chat-list .chat-list-item')
    .filter({ hasText: userB.name })
    .click()

  const messageText = `Hello ${userB.name}!`
  await page.locator('.create-or-edit-message-input').fill(messageText)
  await page.locator('button.send-button').click()

  const badgeNumber = page
    .getByTestId(`account-item-${userB.id}`)
    .locator('.styles_module_accountBadgeIcon')
  const sentMessageText = page
    .locator(`.message.outgoing`)
    .last()
    .locator('.msg-body .text')
  await expect(sentMessageText).toHaveText(messageText)
  await expect(badgeNumber).toHaveText('1')

  await page.locator('.create-or-edit-message-input').fill(`${messageText} 2`)
  await page.locator('button.send-button').click()

  await expect(sentMessageText).toHaveText(messageText + ' 2')
  await expect(badgeNumber).toHaveText('2')

  await switchToProfile(page, userB.id)
  const chatListItem = page
    .locator('.chat-list .chat-list-item')
    .filter({ hasText: userB.name })
  await expect(
    chatListItem.locator('.chat-list-item-message .text')
  ).toHaveText(messageText + ' 2')
  await expect(
    chatListItem
      .locator('.chat-list-item-message')
      .locator('.fresh-message-counter')
  ).toHaveText('2')
  await chatListItem.click()
  const receivedMessageText = page
    .locator(`.message.incoming`)
    .first()
    .locator(`.msg-body .text`)
  await expect(receivedMessageText).toHaveText(messageText)
})

test('message menu items presence', async () => {
  const userA = existingProfiles[0]
  const userB = existingProfiles[1]
  await switchToProfile(page, userA.id)
  await page
    .locator('.chat-list .chat-list-item')
    .filter({ hasText: userB.name })
    .click()

  const someRegularOutgoingMessage = page
    .getByLabel('Messages')
    .getByText('Hello')
    .first()
  await someRegularOutgoingMessage.click({ button: 'right' })
  await expect(page.getByRole('menu').getByRole('menuitem')).toHaveText([
    'Reply',
    'Forward',
    'Save Message',
    'Pin',
    'React',
    'Edit',
    'Copy Text',
    'Resend',
    'Info',
    'Delete Message',
  ])
  await page.keyboard.press('Escape')

  const someInfoMessage = page
    .getByLabel('Messages')
    .getByText('Messages are end-to-end encrypted')
    .first()
  await someInfoMessage.click({ button: 'right' })
  await expect(page.getByRole('menu').getByRole('menuitem')).toHaveText([
    'Forward',
    'Copy Text',
    'Info',
    'Delete Message',
  ])
  await page.keyboard.press('Escape')
})

test('React to a message', async () => {
  const userB = existingProfiles[1]!
  await selectChat(page, userB.name)
  const someMessage = page.getByLabel('Messages').getByText('Hello').first()
  const reactionsBar = await openReactionsBar(page, someMessage)
  await expect(reactionsBar.getByRole('menuitemradio').first()).toBeFocused()

  await page.keyboard.press('Escape')
  await expect(
    page.getByRole('menu').getByRole('menuitemradio')
  ).not.toBeVisible()

  // Open again with Ctrl + R
  await page.keyboard.press('ControlOrMeta+R')
  await expect(reactionsBar.getByRole('menuitemradio').first()).toBeFocused()

  const chatList = page.getByLabel('Chats').getByRole('tablist')
  await expect(chatList).not.toContainText('You reacted')
  await page.getByRole('menuitemradio', { name: '❤️' }).click()

  await expect(chatList).toContainText('You reacted ❤️ to "Hello')
  await page.keyboard.press('ControlOrMeta+R')
  await expect(page.getByRole('menuitemradio', { name: '❤️' })).toBeChecked()

  await page.getByRole('menuitemradio', { name: '❤️' }).click()
  await expect(chatList).not.toContainText('You reacted')
})

test('React to a saved message', async () => {
  const userB = existingProfiles[1]
  await selectChat(page, userB.name)
  await page
    .getByLabel('Messages')
    .getByText('Hello')
    .first()
    .click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Save Message' }).click()

  await selectChat(page, 'Saved Messages')
  const savedMessage = page
    .getByRole('list', { name: 'Messages' })
    .getByRole('listitem')
    .filter({ hasText: `Hello ${userB.name}!` })
  await savedMessage.hover()
  await expect(
    savedMessage.getByRole('button', { name: 'Show in Chat' })
  ).toBeVisible()
  await savedMessage.getByRole('button', { name: 'React' }).click()
  await page
    .getByRole('menu', { name: 'React' })
    .getByRole('menuitemradio', { name: '❤️' })
    .click()
  await expect(savedMessage).toContainText('❤️')

  // other tests select the chat by filtering for userB.name,
  // so "Saved Messages" must not show this message in its summary
  await savedMessage.getByText('Hello').click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Delete Message' }).click()
  await page.getByTestId('delete_for_me').click()
  await expect(savedMessage).toHaveCount(0)
  await expect(
    page.getByLabel('Chats').getByRole('tab', { name: 'Saved Messages' })
  ).not.toContainText(userB.name)
})

/**
 * user A deletes one message for himself
 */
test('delete message', async () => {
  const userA = existingProfiles[0]
  const userB = existingProfiles[1]
  await switchToProfile(page, userA.id)
  await page
    .locator('.chat-list .chat-list-item')
    .filter({ hasText: userB.name })
    .click()
  await page.locator('.message-wrapper').last().hover()
  const menuButtons = page.locator('.styles_module_shortcutMenuButton')
  await expect(menuButtons.last()).toBeVisible()
  await menuButtons.last().click()
  await page.locator('.dc-context-menu button').last().click()
  const deleteButton = page.getByTestId('delete_for_me')
  await expect(deleteButton).toBeVisible()
  await deleteButton.click()
  await switchToProfile(page, userB.id)
  await page
    .locator('.chat-list .chat-list-item')
    .filter({ hasText: userA.name })
    .click()
  await expect(page.locator('.message.incoming')).toHaveCount(2)
})

/**
 * user A deletes one message for all
 */
test('delete message for all', async () => {
  const userA = existingProfiles[0]
  const userB = existingProfiles[1]
  await switchToProfile(page, userA.id)
  await page
    .locator('.chat-list .chat-list-item')
    .filter({ hasText: userB.name })
    .click()
  await page.locator('.message-wrapper').last().hover()
  const menuButtons = page.locator('.styles_module_shortcutMenuButton')
  await expect(menuButtons.last()).toBeVisible()
  await menuButtons.last().click()
  await page.locator('.dc-context-menu button').last().click()
  const deleteButton = page.getByTestId('delete_for_everyone')
  await expect(deleteButton).toBeVisible()
  await deleteButton.click()
  await switchToProfile(page, userB.id)
  await page
    .locator('.chat-list .chat-list-item')
    .filter({ hasText: userA.name })
    .click()
  await expect(page.locator('.message.incoming')).toHaveCount(1)
})

/**
 * user A sends and edits a message
 */
test('edit message', async () => {
  const userA = existingProfiles[0]
  const userB = existingProfiles[1]
  await switchToProfile(page, userA.id)
  await page
    .locator('.chat-list .chat-list-item')
    .filter({ hasText: userB.name })
    .click()

  const originalMessageText = `Original message textttt`
  await page.locator('.create-or-edit-message-input').fill(originalMessageText)
  await page.locator('button.send-button').click()
  const lastMessageLocator = page
    .locator(`.message.outgoing`)
    .last()
    .locator('.msg-body .text')
  await expect(lastMessageLocator).toHaveText(originalMessageText)

  await lastMessageLocator.click({ button: 'right' })
  await page.locator('[role="menuitem"]').filter({ hasText: 'Edit ' }).click()
  await expect(page.locator('.create-or-edit-message-input')).toHaveValue(
    originalMessageText
  )
  const editedMessageText = `Edited message texttttt`
  await page.locator('.create-or-edit-message-input').fill(editedMessageText)
  await page.locator('button.send-button').click()
  await expect(lastMessageLocator).toHaveText(editedMessageText)
  await expect(page.locator('body')).not.toContainText(originalMessageText)

  await switchToProfile(page, userB.id)
  await page
    .locator('.chat-list .chat-list-item')
    .filter({ hasText: userA.name })
    .click()
  const lastReceivedMessage = page
    .locator(`.message.incoming`)
    .last()
    .locator(`.msg-body .text`)
  await expect(lastReceivedMessage).toHaveText(editedMessageText)
  await expect(page.locator('body')).not.toContainText(originalMessageText)
})

test('add app from picker to chat', async () => {
  const userA = existingProfiles[0]
  const userB = existingProfiles[1]
  await switchToProfile(page, userA.id)
  const chatListItem = page
    .locator('.chat-list .chat-list-item')
    .filter({ hasText: userB.name })
  await chatListItem.click()

  await page.getByTestId('open-attachment-menu').click()
  await page.getByTestId('open-app-picker').click()
  const apps = page.locator('.styles_module_appPickerList button').first()
  await apps.waitFor({ state: 'visible' })
  const appsCount = await page
    .locator('.styles_module_appPickerList')
    .locator('button')
    .count()
  expect(appsCount).toBeGreaterThan(0)
  await page.locator('.styles_module_searchInput').fill('Cal')
  const appName = 'Calendar'
  const calendarApp = page
    .locator('.styles_module_appPickerList button')
    .getByText(appName)
    .first()
  await expect(calendarApp).toBeVisible()
  await calendarApp.click()
  const appInfoDialog = page.locator('.styles_module_dialogContent')
  await expect(appInfoDialog).toBeVisible()
  await page.getByTestId('add-app-to-chat').click()
  const appDraft = page.locator('.attachment-quote-section .text-part')
  await expect(appDraft).toContainText(appName)
  await expect(page.locator('.create-or-edit-message-input')).toBeFocused()
  await page.locator('button.send-button').click()
  const webxdcMessage = page.locator('.msg-body .webxdc')
  await expect(webxdcMessage).toContainText(appName)
})

test.describe('custom app picker URL', () => {
  test.afterAll(async () => {
    // Restore the default value, so that the next time the test doesn't fail
    // because unfortunately the config file is persisted between test runs.
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press('Escape')
    }

    await page.getByRole('button', { name: 'Settings' }).click()
    await page.getByRole('button', { name: 'Advanced' }).click()
    await page.getByRole('button', { name: 'App Picker URL' }).click()
    await page.getByRole('dialog').last().getByRole('textbox').clear()
    await page.keyboard.press('Enter')

    for (let i = 0; i < 5; i++) {
      await page.keyboard.press('Escape')
    }
  })

  test('works', async () => {
    const userA = existingProfiles[0]
    const userB = existingProfiles[1]
    await switchToProfile(page, userA.id)
    await selectChat(page, userB.name)

    // It's the default URL but with different casing.
    // The behavior will remain the same network-wise,
    // but this still allows us to check that the setting change is stored
    // and that the picker still works after that.
    const newUrl = 'HTTPS://APPS.testRUN.ORG/'

    await page.getByRole('button', { name: 'Settings' }).click()
    await page.getByRole('button', { name: 'Advanced' }).click()
    const advancedDialog = page
      .getByRole('dialog')
      .filter({ hasText: 'Advanced' })
      .filter({ hasText: 'Experimental' })

    await expect(advancedDialog).not.toContainText(newUrl, {
      ignoreCase: false,
    })
    await page.getByRole('button', { name: 'App Picker URL' }).click()
    await page.getByRole('dialog').last().getByRole('textbox').fill(newUrl)
    await page.keyboard.press('Enter')
    await expect(advancedDialog).toContainText(newUrl, { ignoreCase: false })

    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')

    await page.getByRole('button', { name: 'Attach' }).click()
    await page.getByRole('menuitem', { name: 'App' }).click()
    // Narrow down the list first, and then pick the app by its name only:
    // the name of a list entry also includes the description,
    // and other apps describe themselves as poll apps as well.
    const appPicker = page.locator('.styles_module_appPickerContainer')
    await appPicker.getByPlaceholder('Search').fill('Poll')
    await appPicker
      .getByRole('button')
      .filter({ has: page.getByText('Poll', { exact: true }) })
      .first()
      .click()
    await page.getByRole('button', { name: 'Add to Chat' }).click()
    await page.getByRole('button', { name: 'Send', exact: true }).click()
    await expect(page.locator(`.message`).last()).toContainText('Poll')
  })
})

test('focuses first visible item on arrow down key on input in create chat dialog', async () => {
  const userA = existingProfiles[0]
  await switchToProfile(page, userA.id)
  await page.locator('#new-chat-button').click()
  await page.locator('dialog *:focus').waitFor({ state: 'visible' })
  // The input gets focused before the list below it is rendered.
  await page.getByRole('button', { name: 'New Contact' }).waitFor()
  await page.locator('*:focus').press('ArrowDown')

  // check if moved the focus down
  await expect(page.locator('*:focus')).toContainText('New Contact')
})

test("closing context menu with Escape doesn't close dialog", async () => {
  await page.keyboard.press('ControlOrMeta+N')
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Bob' })
    .click({ button: 'right' })
  await expect(page.getByRole('menuitem')).toHaveText([
    'View Profile',
    'Delete Contact',
  ])

  await expect(page.getByRole('menu')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).not.toBeVisible()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).not.toBeVisible()
})

test('Escape closes the chat', async () => {
  await page.getByLabel('Chats').getByRole('tab').first().click()
  await expect(
    page.locator('textarea.create-or-edit-message-input')
  ).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(
    page.locator('textarea.create-or-edit-message-input')
  ).not.toBeVisible()
  await expect(
    page.getByLabel('Chats').getByRole('tab', { selected: true })
  ).toHaveCount(0)
})
test("Escape doesn't close the chat if focus is outside chat view", async () => {
  const userB = existingProfiles[1]!
  await selectChat(page, userB.name)
  await page.getByRole('button', { name: 'New Chat' }).focus()

  await page.keyboard.press('Escape')
  await expect(
    page.locator('textarea.create-or-edit-message-input')
  ).toBeVisible()
  await expect(
    page.getByLabel('Chats').getByRole('tab', { selected: true })
  ).toHaveCount(1)
})
test('Escape closes the chat when chat header is focused', async () => {
  const userB = existingProfiles[1]!
  await selectChat(page, userB.name)
  await page.getByRole('button', { name: 'Apps & Media' }).focus()

  await page.keyboard.press('Escape')
  await expect(
    page.locator('textarea.create-or-edit-message-input')
  ).not.toBeVisible()
  await expect(
    page.getByLabel('Chats').getByRole('tab', { selected: true })
  ).toHaveCount(0)
})
test('Escape closes the chat after clicking empty space in chat header', async () => {
  const userB = existingProfiles[1]!
  await selectChat(page, userB.name)
  const appsButtonBox = await page
    .getByRole('button', { name: 'Apps & Media' })
    .boundingBox()
  expect(appsButtonBox).not.toBeNull()
  // Empty navbar space to the left of the nav buttons.
  await page.mouse.click(
    appsButtonBox!.x - 20,
    appsButtonBox!.y + appsButtonBox!.height / 2
  )
  await expect(
    page.locator('textarea.create-or-edit-message-input')
  ).not.toBeFocused()

  await page.keyboard.press('Escape')
  await expect(
    page.locator('textarea.create-or-edit-message-input')
  ).not.toBeVisible()
  await expect(
    page.getByLabel('Chats').getByRole('tab', { selected: true })
  ).toHaveCount(0)
})

test('correct handling of changed profile displaynames', async () => {
  const userA = existingProfiles[0]
  const userB = existingProfiles[1]
  const newDisplayName = 'Alice Wonderland'
  await switchToProfile(page, userA.id)
  // helper function to repeatedly edit the profile name
  const editProfileName = async (name: string) => {
    await clickThroughTestIds(page, [
      'open-settings-button',
      'edit-profile-button',
    ])
    await page.getByTestId('displayname-input').fill(name)
    await clickThroughTestIds(page, ['ok', 'settings-close'])

    // send a message to user B to trigger the update in his account
    await sendMessage(page, userB.name, 'I just changed my display name!')
  }
  await editProfileName(newDisplayName)

  // now user B should see the new display name of user A
  await switchToProfile(page, userB.id)
  await expect(
    page
      .locator('.chat-list .chat-list-item')
      .filter({ hasText: newDisplayName })
  ).toBeVisible()

  // now user B edits the contact name for user A
  const contactNameGivenByMe = 'Alice (my friend)'
  // open the chat with user A
  await page
    .locator('.chat-list .chat-list-item')
    .filter({ hasText: newDisplayName })
    .click()
  const chatHeading = page.getByRole('heading', { name: 'Chat' })
  await expect(chatHeading).toContainText(newDisplayName)
  await page.getByTestId('chat-info-button').click()
  await page.locator('#view-profile-menu').click()
  await page.getByTestId('edit-contact-name').click()
  await page.getByTestId('edit-contact-name-input').fill(contactNameGivenByMe)
  await page.getByTestId('ok').click()
  await expect(page.locator('#view-profile-menu')).toBeFocused()
  await page.getByTestId('dialog-header-close').click()
  // profile shows the name I gave to the contact
  await expect(chatHeading).toContainText(contactNameGivenByMe)

  await switchToProfile(page, userA.id)
  await editProfileName('Alice Wonderland 2')
  // now user A changes the display name again
  await switchToProfile(page, userB.id)
  // but the name I gave to the contact should not be updated
  await expect(
    page
      .locator('.chat-list .chat-list-item')
      .filter({ hasText: contactNameGivenByMe })
  ).toBeVisible()
})

test('switching profile closes dialogs of the previous profile', async () => {
  const userA = getUser(0, existingProfiles)
  const userB = getUser(1, existingProfiles)
  await switchToProfile(page, userA.id)
  await selectChat(page, userB.name)

  await page.getByRole('button', { name: 'Apps & Media' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()

  // While a modal dialog is open, the account sidebar can't be clicked,
  // so call window.__selectAccount with another accountId directly
  await page.evaluate(
    accountId => (window as any).__selectAccount(Number(accountId)),
    userB.id
  )
  await expect(page.getByTestId(`selected-account:${userB.id}`)).toHaveCount(1)

  // The dialog belongs to the previous profile, so it must not stay open,
  // see https://github.com/deltachat/deltachat-desktop/issues/6602
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('delete profiles', async () => {
  if (existingProfiles.length < 1) {
    throw new Error('Not existing profiles to delete!')
  }
  for (let i = 0; i < existingProfiles.length; i++) {
    const profileToDelete = existingProfiles[i]
    const deleted = await deleteProfile(page, profileToDelete.id)
    expect(deleted).toContain(profileToDelete.name)
    if (deleted) {
      console.log(`User ${profileToDelete.name} was deleted!`)
    }
  }
})
