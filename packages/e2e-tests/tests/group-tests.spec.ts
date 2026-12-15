import { expect, type Page } from '@playwright/test'
import path from 'path'

import {
  groupName,
  userNames,
  getUser,
  createProfiles,
  switchToProfile,
  User,
  loadExistingProfiles,
  deleteAllProfiles,
  reloadPage,
  clickThroughTestIds,
  test,
  createGroupChat,
  createChat,
  selectChat,
} from '../playwright-helper.js'

test.describe.configure({
  mode: 'serial',
})

let existingProfiles: User[] = []

const numberOfProfiles = 3

const groupInviteMessage = `${userNames[0]} invited you to join this group`

// https://playwright.dev/docs/next/test-retries#reuse-single-page-between-tests
let page: Page

test.beforeAll(async ({ browser, isChatmail }) => {
  const contextForProfileCreation = await browser.newContext()
  const pageForProfileCreation = await contextForProfileCreation.newPage()
  await reloadPage(pageForProfileCreation)

  existingProfiles =
    (await loadExistingProfiles(pageForProfileCreation)) ?? existingProfiles
  test.setTimeout(120_000)

  await createProfiles(
    numberOfProfiles,
    existingProfiles,
    pageForProfileCreation,
    browser.browserType().name(),
    isChatmail
  )

  await contextForProfileCreation.close()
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

test.afterAll(async ({ browser }) => {
  await page?.close()

  const context = await browser.newContext()
  const pageForProfileDeletion = await context.newPage()
  await reloadPage(pageForProfileDeletion)
  await deleteAllProfiles(pageForProfileDeletion, existingProfiles)
  await context.close()
})

test('start chat with user', async ({ browserName }) => {
  const userA = getUser(0, existingProfiles)
  const userB = getUser(1, existingProfiles)
  await createChat(userA, userB, page, browserName)
})

test('create group', async () => {
  const userA = existingProfiles[0]
  const userB = existingProfiles[1]
  await createGroupChat(page, groupName, userA, userB)
  const badgeNumber = page
    .getByTestId(`account-item-${userB.id}`)
    .locator('.styles_module_accountBadgeIcon')
  await expect(badgeNumber).toHaveText('1')
})

test('Select group image by clicking the avatar when creating a group', async () => {
  await switchToProfile(page, existingProfiles[0].id)
  await page.locator('#new-chat-button').click()
  await page.locator('#newgroup button').click()

  const fileChooserPromise = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Select Group Image' }).click()
  const fileChooser = await fileChooserPromise
  await fileChooser.setFiles(
    path.join(import.meta.dirname, '..', 'fixtures', 'Deltachat-Logo.png')
  )
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(
    page.getByRole('button', { name: 'Select Group Image' }).locator('img')
  ).toBeVisible()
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

test('Invite existing user to group', async ({ browserName }) => {
  if (browserName.toLowerCase().indexOf('chrom') > -1) {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  }
  const userA = existingProfiles[0]
  const userB = existingProfiles[1]
  const userC = existingProfiles[2]
  await switchToProfile(page, userA.id)
  const chatListItem = page
    .locator('.chat-list .chat-list-item')
    .filter({ hasText: groupName })
  await expect(chatListItem).toBeVisible()
  await chatListItem.click()
  // copy group invite link
  await page.getByTestId('chat-info-button').click()
  await page.locator('#showqrcode button').click()
  await clickThroughTestIds(page, [
    'copy-qr-code',
    'confirm-qr-code',
    'view-group-dialog-header-close',
  ])

  // paste invite link in account of userC
  await switchToProfile(page, userC.id)
  await clickThroughTestIds(page, ['qr-scan-button', 'show-qr-scan', 'paste'])

  const confirmDialog = page.getByTestId('confirm-join-group')
  await expect(confirmDialog).toBeVisible()
  // confirm dialog should contain group name
  await expect(confirmDialog).toContainText(groupName)
  await page.getByTestId('confirm-join-group').getByTestId('confirm').click()
  const chatListGroupItem = page
    .locator('.chat-list .chat-list-item')
    .filter({ hasText: groupName })
  await expect(chatListGroupItem).toBeVisible()
  // userA invited you to group message
  await expect(
    page
      .getByRole('list', { name: 'Messages' })
      .getByRole('listitem')
      .filter({ hasText: groupInviteMessage })
  ).toBeVisible()
  const composer = page.locator('textarea.create-or-edit-message-input')
  await expect(composer).not.toBeVisible({ timeout: 1 })

  // userB has 2 new notifications now
  const badge = page
    .getByTestId(`account-item-${userB.id}`)
    .locator('.styles_module_accountBadgeIcon')
    .getByText('2')

  await expect(badge).toBeVisible()
  await expect(page.locator('.e2ee-info')).toBeVisible()
  const msg = 'Hello chat!' + Math.random()
  await composer.fill(msg)
  await page.getByRole('button', { name: 'Send' }).click()
  await expect(
    page.locator('#message-list li.message-wrapper').last()
  ).toContainText(msg)
})

test('Remove user from group', async () => {
  // user C removes user B
  const userB = existingProfiles[1]
  const userC = existingProfiles[2]
  await switchToProfile(page, userC.id)
  const chatListItem = page
    .locator('.chat-list .chat-list-item')
    .filter({ hasText: groupName })
  await expect(chatListItem).toBeVisible()
  await chatListItem.click()
  await page.getByTestId('chat-info-button').click()

  const userBRow = page
    .locator('.group-member-contact-list-wrapper .contact-list-item')
    .filter({ hasText: userB.name })
    .first()
  await userBRow.locator('button.btn-remove').click()
  await page
    .getByTestId('remove-group-member-dialog')
    .getByTestId('confirm')
    .click()
  const pastMember = page.locator('.group-member-contact-list-wrapper').nth(1)
  await expect(pastMember.locator('.contact-list-item').first()).toContainText(
    userB.name
  )
  await page.getByTestId('view-group-dialog-header-close').click()
})

test('Readd user to group', async () => {
  // user A adds user B again
  const userA = getUser(0, existingProfiles)
  const userB = getUser(1, existingProfiles)
  const userC = getUser(2, existingProfiles)
  const membersWithoutB = ['You', userC.name]
  await switchToProfile(page, userA.id)
  const chatListItem = page
    .locator('.chat-list .chat-list-item')
    .filter({ hasText: groupName })
  await expect(chatListItem).toBeVisible()
  await chatListItem.click()
  await page.getByTestId('chat-info-button').click()

  // Wait for the removal of userB in the "View Group" dialog,
  // because the "Add Members" dialog won't auto-update.
  // We probably should make it auto-updateable as well.
  const membersList = page.getByTestId('group-member-list')
  await expect(membersList.getByRole('listitem')).toHaveCount(
    membersWithoutB.length
  )
  await expect(membersList).not.toContainText(userB.name)
  for (const name of membersWithoutB) {
    await expect(membersList).toContainText(name)
  }

  await page.locator('#addmember button').click()
  const addMemberDialog = page.getByTestId('add-member-dialog')
  const userBRow = addMemberDialog
    .locator('.contact-list-item')
    .filter({ hasText: userB.name })
    .first()
  await userBRow.click()
  await expect(userBRow.locator('.checkmark')).toBeVisible()
  await addMemberDialog.getByTestId('ok').click()
  for (const name of [...membersWithoutB, userB.name]) {
    await expect(membersList).toContainText(name)
  }
  await expect(membersList.getByRole('listitem')).toHaveCount(
    membersWithoutB.length + 1
  )
  await page.getByTestId('view-group-dialog-header-close').click()
})

test('Withdraw group invite link', async ({ browserName }) => {
  if (browserName.toLowerCase().indexOf('chrom') > -1) {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  }
  const userA = existingProfiles[0]
  const userB = existingProfiles[1]
  await switchToProfile(page, userA.id)

  const chatListItem = page
    .locator('.chat-list .chat-list-item')
    .filter({ hasText: groupName })
  await expect(chatListItem).toBeVisible()
  await chatListItem.click()
  await page.getByTestId('chat-info-button').click()

  // first we remove userB
  const userBRow = page
    .locator('.group-member-contact-list-wrapper .contact-list-item')
    .filter({ hasText: userB.name })
    .first()
  await userBRow.locator('button.btn-remove').click()
  await page
    .getByTestId('remove-group-member-dialog')
    .getByTestId('confirm')
    .click()

  // copy group invite link
  await page.locator('#showqrcode button').click()
  await clickThroughTestIds(page, [
    'copy-qr-code',
    'confirm-qr-code',
    'view-group-dialog-header-close',
  ])

  // paste the group invite link into userA's QR scanner to withdraw it
  await clickThroughTestIds(page, ['qr-scan-button', 'show-qr-scan', 'paste'])

  // Confirm the withdraw dialog
  const withdrawDialog = page.getByTestId('withdraw-verify-group')
  await expect(withdrawDialog).toBeVisible()
  await expect(withdrawDialog).toContainText(groupName)
  await withdrawDialog.getByTestId('confirm').click()

  // note the withdrawn code is still in clipboard
  // now userB tries to readd himself by pasting the old invite link
  await switchToProfile(page, userB.id)
  await page.getByLabel('Chats').getByRole('tab', { name: groupName }).click()
  // Wait until we get removed from the group,
  // because scanning the invite link to a group that we're already a member of
  // might just not do anything, even if the link is revoked.
  await expect(
    page.getByRole('list', { name: 'Messages' }).getByRole('listitem').last()
  ).toContainText('You were removed by Alice')
  await clickThroughTestIds(page, ['qr-scan-button', 'show-qr-scan', 'paste'])

  const confirmJoinGroupDialog = page.getByTestId('confirm-join-group')
  await expect(confirmJoinGroupDialog).toBeVisible()
  await expect(confirmJoinGroupDialog).toContainText(groupName)
  await confirmJoinGroupDialog.getByTestId('confirm').click()
  // we paste the code twice to avoid flaky test failures
  await clickThroughTestIds(page, ['qr-scan-button', 'show-qr-scan', 'paste'])

  await expect(confirmJoinGroupDialog).toBeVisible()
  await expect(confirmJoinGroupDialog).toContainText(groupName)
  await confirmJoinGroupDialog.getByTestId('confirm').click()

  await expect(
    page
      .getByRole('list', { name: 'Messages' })
      .getByRole('listitem')
      .filter({ hasText: 'You were removed by Alice' })
  ).toBeVisible()
  await expect(
    page
      .getByRole('list', { name: 'Messages' })
      .getByRole('listitem')
      .filter({ hasText: groupInviteMessage })
  ).toBeVisible()
  // the group chat opens but composer should not be available
  // timeout to make sure (or more probable) that this is not
  // just due to a delayed response or a timing issue
  await page.waitForTimeout(3000)
  const composer = page.locator('textarea#composer-textarea')
  await expect(composer).not.toBeVisible({ timeout: 1 })
})

test('Edit group profile from context menu and rename group', async () => {
  const userA = existingProfiles[0]
  const userC = existingProfiles[2]
  await switchToProfile(page, userA.id)
  // switch to another chat
  await page.getByTestId('chat-self-talk').click()
  const chatListItem = page
    .locator('.chat-list .chat-list-item')
    .filter({ hasText: groupName })
  // open context menu of group chat
  await chatListItem.click({ button: 'right' })
  // click edit group item
  await page.getByTestId('edit-group').click({ force: true })
  // open edit group profile dialog
  await page.getByTestId('view-group-menu').click()
  await page.getByTestId('view-group-edit').click()
  await page.locator('#groupname').fill(groupName + ' edited')
  await page.getByTestId('ok').click()
  await expect(page.locator('.styles_module_displayName')).toHaveText(
    groupName + ' edited'
  )
  await page.getByTestId('view-group-dialog-header-close').click()
  await switchToProfile(page, userC.id)
  const renamedGroupchatListItem = page
    .locator('.chat-list .chat-list-item')
    .filter({ hasText: groupName + ' edited' })
  await expect(renamedGroupchatListItem).toBeVisible()
})

test('Add group description', async () => {
  const userA = existingProfiles[0]
  const userC = existingProfiles[2]
  const groupDescription = 'This is a test group description'

  await switchToProfile(page, userA.id)
  const chatListItem = page
    .locator('.chat-list .chat-list-item')
    .filter({ hasText: groupName + ' edited' })
  await expect(chatListItem).toBeVisible()
  await chatListItem.click()

  // Open group profile
  await page.getByTestId('chat-info-button').click()

  const descriptionDiv = page.getByTestId('profile-description')

  // Open edit dialog
  await page.getByTestId('view-group-menu').click()
  await page.getByTestId('view-group-edit').click()

  // Add description
  await page.locator('#description').fill(groupDescription)
  await page.getByTestId('ok').click()

  // Description should now be visible in the group profile
  await expect(descriptionDiv).toBeVisible()
  await expect(descriptionDiv).toHaveText(groupDescription)

  await page.getByTestId('view-group-dialog-header-close').click()

  // Check for system message about description change
  const infoMsg = page
    .getByRole('list', { name: 'Messages' })
    .getByRole('listitem')
    .filter({
      hasText: `You changed the chat description.`,
    })
  await expect(infoMsg).toBeVisible()

  // Clicking on the info message opens the group dialog.
  await expect(descriptionDiv).not.toBeVisible()
  await infoMsg.click()
  await expect(descriptionDiv).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(descriptionDiv).not.toBeVisible()

  // Verify other user receives notification and sees the description
  await switchToProfile(page, userC.id)

  const userCChatListItem = page
    .locator('.chat-list .chat-list-item')
    .filter({ hasText: groupName + ' edited' })
  await expect(userCChatListItem).toBeVisible()
  await userCChatListItem.click()

  // Check for system message about description change
  await expect(
    page
      .getByRole('list', { name: 'Messages' })
      .getByRole('listitem')
      .filter({
        hasText: `Chat description changed by ${userA.name}`,
      })
  ).toBeVisible()

  await page.getByTestId('chat-info-button').click()
  await expect(descriptionDiv).toBeVisible()
  await expect(descriptionDiv).toHaveText(groupDescription)
  await page.getByTestId('view-group-dialog-header-close').click()
})

test('Update group description', async () => {
  // Now let user C update the group description just
  // to make sure any user is allowed to do so
  const userA = existingProfiles[0]
  const userC = existingProfiles[2]
  const updatedDescription = 'Updated group description with new information'

  await switchToProfile(page, userC.id)
  const chatListItem = page
    .locator('.chat-list .chat-list-item')
    .filter({ hasText: groupName })
  await expect(chatListItem).toBeVisible()
  await chatListItem.click()

  // Open group profile
  await page.getByTestId('chat-info-button').click()

  // Open edit dialog
  await page.getByTestId('view-group-menu').click()
  await page.getByTestId('view-group-edit').click()

  // Update description
  const descriptionInput = page.locator('#description')
  await descriptionInput.clear()
  await descriptionInput.fill(updatedDescription)
  await page.getByTestId('ok').click()

  // Verify updated description is visible
  const descriptionDiv = page.getByTestId('profile-description')
  await expect(descriptionDiv).toBeVisible()
  await expect(descriptionDiv).toHaveText(updatedDescription)

  await page.getByTestId('view-group-dialog-header-close').click()

  // Verify other user receives notification and sees the updated description
  await switchToProfile(page, userA.id)

  const userAChatListItem = page
    .locator('.chat-list .chat-list-item')
    .filter({ hasText: groupName + ' edited' })
  await expect(userAChatListItem).toBeVisible()
  await userAChatListItem.click()
  // Check for system message about description change
  await expect(
    page
      .getByRole('list', { name: 'Messages' })
      .getByRole('listitem')
      .filter({ hasText: `Chat description changed by ${userC.name}` })
      .last()
  ).toBeVisible()

  await page.getByTestId('chat-info-button').click()
  await expect(descriptionDiv).toBeVisible()
  await expect(descriptionDiv).toHaveText(updatedDescription)
  await page.getByTestId('view-group-dialog-header-close').click()
})

test('Clear group description', async () => {
  const userA = existingProfiles[0]

  await switchToProfile(page, userA.id)
  const chatListItem = page
    .locator('.chat-list .chat-list-item')
    .filter({ hasText: groupName + ' edited' })
  await expect(chatListItem).toBeVisible()
  await chatListItem.click()

  // Open group profile
  await page.getByTestId('chat-info-button').click()

  // Description should be visible
  const descriptionDiv = page.getByTestId('profile-description')
  await expect(descriptionDiv).toBeVisible()

  // Open edit dialog
  await page.getByTestId('view-group-menu').click()
  await page.getByTestId('view-group-edit').click()

  // Clear description
  const descriptionInput = page.locator('#description')
  await descriptionInput.clear()
  await page.getByTestId('ok').click()

  // Description should not be visible anymore
  await expect(descriptionDiv).not.toBeVisible()

  await page.getByTestId('view-group-dialog-header-close').click()
})

test('Set, edit and remove group image', async () => {
  const userA = existingProfiles[0]

  await switchToProfile(page, userA.id)
  await page
    .locator('.chat-list .chat-list-item')
    .filter({ hasText: groupName + ' edited' })
    .click()
  await page.getByTestId('chat-info-button').click()

  // clicking the avatar in the edit dialog selects a new image
  await page.getByTestId('view-group-menu').click()
  await page.getByTestId('view-group-edit').click()
  const fileChooserPromise = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Change Group Image' }).click()
  const fileChooser = await fileChooserPromise
  await fileChooser.setFiles(
    path.join(import.meta.dirname, '..', 'fixtures', 'Deltachat-Logo.png')
  )
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(
    page.getByRole('button', { name: 'Remove Group Image' })
  ).toBeVisible()
  await page.getByTestId('ok').click()

  // the enlarged avatar offers to edit the group
  const groupDialog = page.getByTestId('view-group-dialog')
  await groupDialog.getByRole('button', { name: groupName + ' edited' }).click()
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  await expect(page.locator('#groupname')).toBeVisible()

  await page.getByRole('button', { name: 'Remove Group Image' }).click()
  await expect(
    page.getByRole('button', { name: 'Remove Group Image' })
  ).not.toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Change Group Image' })
  ).toBeVisible()
  await page.getByTestId('ok').click()

  await expect(groupDialog.locator('.very-large img')).not.toBeVisible()
  await page.getByTestId('view-group-dialog-header-close').click()
})

test('Go to 1:1 chat with a member', async () => {
  const userA = existingProfiles[0]
  const userB = existingProfiles[1]

  await switchToProfile(page, userA.id)
  await page.getByLabel('Chats').getByRole('tab', { name: groupName }).click()
  await page.getByTestId('chat-info-button').click()
  await page
    .getByRole('dialog')
    .getByRole('listitem')
    .getByRole('button', { name: userB.name })
    .click()
  await page
    .getByRole('dialog')
    .last()
    .getByRole('button', { name: 'Send message' })
    .click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(
    page.getByLabel('Chats').getByRole('tab', { selected: true })
  ).toContainText(userB.name)
})

test.describe('chat card', () => {
  const editedGroupName = groupName + ' edited'
  const getCard = (name: string) =>
    page.getByRole('region', { name, exact: true })

  test('add members and invite from the group card', async () => {
    const userA = existingProfiles[0]
    const userB = existingProfiles[1]
    await switchToProfile(page, userA.id)

    await selectChat(page, userB.name)
    await expect(getCard(userB.name)).toContainText('No chats in common')
    await getCard(userB.name).getByRole('button', { name: userB.name }).click()
    await expect(
      page.getByRole('dialog').getByRole('heading', { name: 'Contact' })
    ).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)

    await selectChat(page, editedGroupName)
    const card = getCard(editedGroupName)
    await expect(card).toContainText('Group · 2 members')
    await expect(card).toContainText('All members can add and remove others.')

    await card.getByRole('button', { name: editedGroupName }).click()
    await expect(page.getByTestId('view-group-dialog')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)

    await card
      .getByRole('button', { name: 'Invite via Link or QR code' })
      .click()
    await expect(page.getByTestId('group-invite-qr')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)

    await card.getByRole('button', { name: 'Add Members' }).click()
    const addMemberDialog = page.getByTestId('add-member-dialog')
    await addMemberDialog
      .locator('.contact-list-item')
      .filter({ hasText: userB.name })
      .first()
      .click()
    await addMemberDialog.getByTestId('ok').click()
    await expect(card).toContainText('Group · 3 members')

    await selectChat(page, userB.name)
    await expect(getCard(userB.name)).toContainText(
      `You are both members of ${editedGroupName}`
    )
  })

  test('set the description from the group card', async () => {
    const userA = existingProfiles[0]
    const userC = existingProfiles[2]
    const lines = Array.from({ length: 12 }, (_, i) => `Card line ${i + 1}`)
    await switchToProfile(page, userA.id)
    await selectChat(page, editedGroupName)

    const card = getCard(editedGroupName)
    await card.getByRole('button', { name: 'Add description' }).click()
    const descriptionInput = page
      .getByRole('dialog')
      .getByRole('textbox', { name: 'Description' })
    await expect(descriptionInput).toBeFocused()
    await descriptionInput.fill(lines.join('\n'))
    await page.getByTestId('ok').click()

    const description = card
      .locator('[dir="auto"]')
      .filter({ hasText: lines[0] })
    await expect(description).toBeVisible()
    await expect(
      card.getByRole('button', { name: 'Add description' })
    ).toHaveCount(0)
    // Only the first 8 of the 12 lines are shown
    const visibleRatio = await description.evaluate(
      el => el.clientHeight / el.scrollHeight
    )
    expect(visibleRatio).toBeCloseTo(8 / 12, 1)

    await switchToProfile(page, userC.id)
    await selectChat(page, editedGroupName)
    await expect(card).toContainText(lines[0])
  })

  test('is not shown in "Saved Messages"', async () => {
    await switchToProfile(page, existingProfiles[0].id)
    await page.getByTestId('chat-self-talk').click()
    await expect(
      page.getByRole('heading', { name: 'Saved Messages' })
    ).toHaveCount(1)
    await expect(getCard('Saved Messages')).toHaveCount(0)
  })
})
