import { expect, type Page } from '@playwright/test'

import {
  clickThroughTestIds,
  createNewProfile,
  deleteAllProfiles,
  getAccountCreationLink,
  loadExistingProfiles,
  reloadPage,
  test,
} from '../playwright-helper.js'

test.afterEach(async ({ page }) => {
  await reloadPage(page)
  await deleteAllProfiles(page, await loadExistingProfiles(page))
})

async function expectProfileInSettings(
  page: Page,
  name: string,
  isTeamProfile: boolean
) {
  await page.getByTestId('open-settings-button').click()
  await expect(page.getByTestId('profile-display-name')).toHaveText(name)
  await expect(
    page.getByTestId('edit-profile-button').getByText('Team', { exact: true })
  ).toHaveCount(isTeamProfile ? 1 : 0)
}

test('only profiles created as team profile are team profiles', async ({
  page,
  browserName,
}) => {
  test.setTimeout(120_000)
  if (browserName.toLowerCase().indexOf('chrom') > -1) {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  }
  await reloadPage(page)
  const existingProfiles = await loadExistingProfiles(page)

  await createNewProfile(page, 'Alice', existingProfiles.length === 0)
  await expectProfileInSettings(page, 'Alice', false)
  await page.getByRole('button', { name: 'Close' }).click()

  await clickThroughTestIds(page, [
    'add-account-button',
    'create-account-button',
  ])
  await page.getByRole('button', { name: 'More Options' }).click()
  await page.getByRole('menuitem', { name: 'Create Team Profile' }).click()
  await page
    .getByTestId('confirm-dialog')
    .getByRole('button', { name: 'Create Team Profile' })
    .click()
  await expect(
    page.getByRole('heading', { name: 'Create Team Profile' })
  ).toBeVisible()

  const link = await getAccountCreationLink()
  await page.evaluate(text => navigator.clipboard.writeText(text), link)
  await clickThroughTestIds(page, ['scan-qr-login', 'paste'])
  await expect(page.getByTestId('qrscan-dialog')).not.toBeVisible()
  await page.locator('#displayName').fill('Support')
  await page.getByTestId('login-button').click()

  await expectProfileInSettings(page, 'Support', true)
})
