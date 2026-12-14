import { expect, type BrowserContext, type Page } from '@playwright/test'

import {
  createNewProfile,
  deleteSelectedProfile,
  importDummyProfileFromBackup,
  openInstancePage,
  reloadPage,
  test,
} from '../playwright-helper.js'

/**
 * The "What's new" changelog device message is meant for users who
 * updated the app, not for profiles that were just created.
 * It is added on app start (`updateDeviceChats`), so each test
 * reloads the page to simulate an app restart.
 */

let instances: { context: BrowserContext; page: Page }[] = []
let pageA: Page
let pageB: Page

test.beforeEach(async ({ browser, browserName }) => {
  const [instanceA, instanceB] = await Promise.all([
    openInstancePage(browser, 0),
    openInstancePage(browser, 1),
  ])
  instances = [instanceA, instanceB]
  pageA = instanceA.page
  pageB = instanceB.page
  if (browserName.toLowerCase().includes('chrom')) {
    for (const { context } of instances) {
      await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    }
  }
})

test.afterEach(async () => {
  await Promise.all(
    instances.map(async ({ context, page }) => {
      await reloadPage(page)
      const chatList = page.getByRole('region', { name: 'Chats' })
      const onboarding = page.getByRole('button', {
        name: 'I Already Have a Profile',
      })
      await expect(chatList.or(onboarding).first()).toBeVisible()
      // Pages still in onboarding keep their unconfigured profile,
      // which the next test starts from.
      if (await chatList.isVisible()) {
        await deleteSelectedProfile(page)
      }
      await context.close()
    })
  )
  instances = []
})

async function expectNoChangelogAfterRestart(page: Page) {
  const chatList = page.getByRole('region', { name: 'Chats' })
  const savedMessages = chatList.getByRole('tab', { name: /^Saved Messages/ })

  await reloadPage(page)
  await expect(savedMessages).toBeVisible()
  // `updateDeviceChats` runs in the background after the profile
  // has been selected, so give it time to add the message.
  await page.waitForTimeout(2000)

  // Adding a device message to a chat that is not in the chat list yet
  // doesn't refresh the chat list, so reload again to see it.
  await reloadPage(page)
  await expect(savedMessages).toBeVisible()
  await expect(chatList.getByText("Guess what's new!")).toHaveCount(0)
}

async function importBackupAndWait(page: Page) {
  await importDummyProfileFromBackup(page)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'New Chat' })).toBeVisible()
}

test('no changelog for a profile created on this device', async () => {
  await createNewProfile(pageA, 'Alice', true, true)
  await expectNoChangelogAfterRestart(pageA)
})

test('no changelog for a profile restored from a backup', async () => {
  await importBackupAndWait(pageA)
  await expectNoChangelogAfterRestart(pageA)
})

test('no changelog for a profile added as second device', async () => {
  await importBackupAndWait(pageA)

  await pageA.getByRole('button', { name: 'Settings' }).click()
  await pageA.getByRole('button', { name: 'Add Second Device' }).click()
  await pageA
    .getByRole('dialog')
    .getByRole('button', { name: 'Continue' })
    .click()
  await expect(pageA.getByRole('dialog').getByRole('img')).toBeVisible()
  await pageA.getByRole('dialog').getByRole('button', { name: 'More' }).click()
  await pageA.getByRole('menuitem', { name: 'Copy' }).click()
  await expect(
    pageA.getByRole('status').getByText('Copied to clipboard')
  ).toBeVisible()

  await pageB.getByRole('button', { name: 'I Already Have a Profile' }).click()
  await pageB.getByRole('button', { name: 'Add as Second Device' }).click()
  await pageB
    .getByRole('dialog')
    .getByRole('button', { name: 'Settings' })
    .click()
  await pageB.getByRole('menuitem', { name: 'Paste from Clipboard' }).click()
  await pageB
    .getByRole('dialog')
    .filter({ hasText: 'Add as Second Device' })
    .getByRole('button', { name: 'Continue' })
    .click()
  await expect(pageB.getByRole('dialog')).toHaveCount(0)
  await expect(
    pageB.getByLabel('Chats').getByRole('tab', { name: 'Saved Messages' })
  ).toBeVisible()

  await expectNoChangelogAfterRestart(pageB)
})
