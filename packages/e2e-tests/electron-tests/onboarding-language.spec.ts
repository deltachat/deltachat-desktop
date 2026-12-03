/**
 * The welcome screen offers its own language selector.
 * It applies a new language without a reload,
 * as everything shown there uses the i18n context.
 *
 * Electron only: the browser target can't switch the language at runtime,
 * so it doesn't show the selector.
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

async function chooseLanguage(
  selectorLabel: string,
  language: string,
  saveLabel: string
) {
  await page.getByRole('button', { name: selectorLabel }).click()
  await page.getByRole('radio', { name: language, exact: true }).check()
  await page.getByRole('button', { name: saveLabel }).click()
}

test.beforeAll(async () => {
  dc = await DeltaChatElectron.launch({ name: 'onboarding-language' })
  page = dc.mainWindow
  await expect(
    page.getByRole('heading', { name: 'Welcome to Delta Chat' })
  ).toBeVisible()
})

test.afterEach(() => attachLogsOnFailure(dc))

test.afterAll(async () => {
  await attachLogsOnFailure(dc)
  await dc?.close()
})

test('change the language on the welcome screen without a reload', async () => {
  // the app is launched with an English system language, the label shows
  // its name while the dialog shows that the system default is used
  await page.getByRole('button', { name: 'Language: English' }).click()
  await expect(
    page.getByRole('radio', { name: 'System default', exact: true })
  ).toBeChecked()
  await page.getByRole('button', { name: 'Cancel' }).click()

  await setReloadMarker()
  await chooseLanguage('Language: English', 'Deutsch', 'Save')

  await expect(
    page.getByRole('heading', { name: 'Willkommen bei Delta Chat' })
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Neues Profil erstellen' })
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Sprache: Deutsch' })
  ).toBeVisible()

  await chooseLanguage('Sprache: Deutsch', 'Systemstandard', 'Speichern')
  await expect(
    page.getByRole('heading', { name: 'Welcome to Delta Chat' })
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Language: English' })
  ).toBeVisible()
  expect(await hasReloadMarker()).toBe(true)
})

test('going back to the original language later in the settings reloads', async () => {
  await setReloadMarker()
  await chooseLanguage('Language: English', 'Deutsch', 'Save')
  await expect(
    page.getByRole('heading', { name: 'Willkommen bei Delta Chat' })
  ).toBeVisible()

  await dc.mockOpenDialog([join(fixturesPath, 'dummy-account-backup.tar')])
  await page
    .getByRole('button', { name: 'Ich habe bereits ein Profil' })
    .click()
  await page
    .getByRole('button', { name: 'Wiederherstellen aus Backup' })
    .click()
  await expect(page.getByRole('button', { name: 'Neuer Chat' })).toBeVisible()
  // the main screen is rendered in German from the start
  await expect(
    page.getByRole('tab', { name: /^Gespeicherte Nachrichten/ })
  ).toBeVisible()
  expect(await hasReloadMarker()).toBe(true)

  // English is the language the app was started with, but the main screen
  // has been rendered in German, so it still needs a reload
  await page.getByRole('button', { name: 'Einstellungen' }).click()
  await page.getByRole('button', { name: 'Darstellung' }).click()
  await chooseLanguage('Sprache Deutsch', 'Systemstandard', 'Speichern')
  await page
    .getByRole('dialog')
    .filter({ has: page.getByRole('heading', { name: 'Appearance' }) })
    .getByRole('button', { name: 'Close' })
    .click()
  await expect.poll(hasReloadMarker).toBe(false)
  await expect(page.getByRole('button', { name: 'New Chat' })).toBeVisible()
  await expect(page.getByRole('tab', { name: /^Saved Messages/ })).toBeVisible()
})

test('no language selector when adding another profile', async () => {
  await page.getByRole('button', { name: 'Add Profile' }).click()
  await expect(
    page.getByRole('button', { name: 'Create New Profile' })
  ).toBeVisible()
  await expect(page.getByRole('button', { name: /^Language:/ })).toHaveCount(0)
})
