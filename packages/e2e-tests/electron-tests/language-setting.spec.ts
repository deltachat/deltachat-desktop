/**
 * Changing the language in Settings → Appearance applies it right away
 * and reloads the window only once no dialog is open anymore.
 *
 * Electron only: the browser target can't switch the language at runtime,
 * so it doesn't show the setting.
 *
 * Works offline: the profile is restored from a backup.
 */
import { test, expect, type Page } from '@playwright/test'
import { join } from 'node:path'

import { DeltaChatElectron, attachLogsOnFailure } from '../electron-helper.js'

const fixturesPath = join(import.meta.dirname, '..', 'fixtures')

test.describe.configure({ mode: 'serial' })

let dc: DeltaChatElectron
let page: Page

/**
 * A reload of the main window discards this marker,
 * so it tells whether a reload happened since it was set.
 */
async function setReloadMarker() {
  await dc.evalInMainWorld('window.__e2eReloadMarker = true')
}
async function hasReloadMarker() {
  return (
    (await dc.evalInMainWorld<boolean | undefined>(
      'window.__e2eReloadMarker'
    )) === true
  )
}

/** The dialog whose header shows `heading`, as several can be open at once. */
function dialogWithHeading(heading: string) {
  return page
    .getByRole('dialog')
    .filter({ has: page.getByRole('heading', { name: heading }) })
}

async function openAppearanceSettings(labels: {
  settings: string
  appearance: string
}) {
  await page.getByRole('button', { name: labels.settings }).click()
  await page.getByRole('button', { name: labels.appearance }).click()
  await expect(
    page.getByRole('heading', { name: labels.appearance })
  ).toBeVisible()
}

/** Closes the settings section dialog and then the main settings dialog. */
async function closeSettings(labels: {
  section: string
  settings: string
  close: string
}) {
  await dialogWithHeading(labels.section)
    .getByRole('button', { name: labels.close })
    .click()
  await dialogWithHeading(labels.settings)
    .getByRole('button', { name: labels.close })
    .click()
}

async function chooseLanguage(languageButtonLabel: string, language: string) {
  // the button's name also contains the current value
  await page
    .getByRole('button', { name: new RegExp(`^${languageButtonLabel}`) })
    .click()
  await page.getByRole('radio', { name: language, exact: true }).check()
  await page.getByRole('button', { name: 'OK' }).click()
}

test.beforeAll(async () => {
  dc = await DeltaChatElectron.launch({ name: 'language-setting' })
  page = dc.mainWindow

  await dc.mockOpenDialog([join(fixturesPath, 'dummy-account-backup.tar')])
  await page.getByRole('button', { name: 'I Already Have a Profile' }).click()
  await page.getByRole('button', { name: 'Restore from Backup' }).click()
  await expect(page.getByRole('button', { name: 'New Chat' })).toBeVisible()
})

test.afterEach(() => attachLogsOnFailure(dc))

test.afterAll(async () => {
  await attachLogsOnFailure(dc)
  await dc?.close()
})

test('switching back to the original language needs no reload', async () => {
  await setReloadMarker()
  await openAppearanceSettings({
    settings: 'Settings',
    appearance: 'Appearance',
  })
  await expect(
    page.getByRole('button', { name: 'Language System default' })
  ).toBeVisible()

  await chooseLanguage('Language', 'Deutsch')
  // applied to the open dialog right away, without a reload
  await expect(page.getByRole('heading', { name: 'Darstellung' })).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Sprache Deutsch' })
  ).toBeVisible()
  expect(await hasReloadMarker()).toBe(true)

  await chooseLanguage('Sprache', 'English')
  await expect(page.getByRole('heading', { name: 'Appearance' })).toBeVisible()

  await closeSettings({
    section: 'Appearance',
    settings: 'Settings',
    close: 'Close',
  })
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'New Chat' })).toBeVisible()
  expect(await hasReloadMarker()).toBe(true)
})

test('the window reloads once the settings are closed', async () => {
  await setReloadMarker()
  await openAppearanceSettings({
    settings: 'Settings',
    appearance: 'Appearance',
  })

  await chooseLanguage('Language', 'Deutsch')
  await expect(page.getByRole('heading', { name: 'Darstellung' })).toBeVisible()
  expect(await hasReloadMarker()).toBe(true)

  await closeSettings({
    section: 'Darstellung',
    settings: 'Einstellungen',
    close: 'Schließen',
  })
  await expect.poll(hasReloadMarker).toBe(false)
  await expect(page.getByRole('button', { name: 'Neuer Chat' })).toBeVisible()

  // the choice is stored, so it is still selected after the reload
  await openAppearanceSettings({
    settings: 'Einstellungen',
    appearance: 'Darstellung',
  })
  await expect(
    page.getByRole('button', { name: 'Sprache Deutsch' })
  ).toBeVisible()
  await closeSettings({
    section: 'Darstellung',
    settings: 'Einstellungen',
    close: 'Schließen',
  })
})

test('the reload waits for a dialog opened from the settings', async () => {
  await setReloadMarker()
  await openAppearanceSettings({
    settings: 'Einstellungen',
    appearance: 'Darstellung',
  })

  // the app is launched with an English system language
  await chooseLanguage('Sprache', 'Systemstandard')
  await expect(page.getByRole('heading', { name: 'Appearance' })).toBeVisible()

  // "View Log" closes the "Advanced" section and opens the log dialog
  // on top of the settings
  await dialogWithHeading('Appearance')
    .getByRole('button', { name: 'Close' })
    .click()
  await page.getByRole('button', { name: 'Advanced' }).click()
  await page.getByRole('button', { name: 'View Log' }).click()
  await expect(page.getByRole('heading', { name: 'Log' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Advanced' })).toHaveCount(0)
  expect(await hasReloadMarker()).toBe(true)

  await dialogWithHeading('Log').getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('heading', { name: 'Log' })).toHaveCount(0)
  expect(await hasReloadMarker()).toBe(true)

  await dialogWithHeading('Settings')
    .getByRole('button', { name: 'Close' })
    .click()
  await expect.poll(hasReloadMarker).toBe(false)
  await expect(page.getByRole('button', { name: 'New Chat' })).toBeVisible()
})

// The name of the "Saved Messages" chat is a core stock string,
// which the frontend caches outside of the i18n context.
test('chat names from the core are translated after the reload', async () => {
  const chatListEntry = (name: string) =>
    page.getByRole('tab', { name: new RegExp(`^${name}`) })
  await expect(chatListEntry('Saved Messages')).toBeVisible()

  await setReloadMarker()
  await openAppearanceSettings({
    settings: 'Settings',
    appearance: 'Appearance',
  })
  await chooseLanguage('Language', 'Deutsch')
  await closeSettings({
    section: 'Darstellung',
    settings: 'Einstellungen',
    close: 'Schließen',
  })
  await expect.poll(hasReloadMarker).toBe(false)

  await expect(chatListEntry('Gespeicherte Nachrichten')).toBeVisible()
  await expect(chatListEntry('Saved Messages')).toHaveCount(0)

  await setReloadMarker()
  await openAppearanceSettings({
    settings: 'Einstellungen',
    appearance: 'Darstellung',
  })
  await chooseLanguage('Sprache', 'Systemstandard')
  await closeSettings({
    section: 'Appearance',
    settings: 'Settings',
    close: 'Close',
  })
  await expect.poll(hasReloadMarker).toBe(false)

  await expect(chatListEntry('Saved Messages')).toBeVisible()
})
