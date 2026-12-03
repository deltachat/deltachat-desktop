import { useEffect } from 'react'

import { runtime } from '@deltachat-desktop/runtime-interface'
import useDialog from '../../hooks/dialog/useDialog'

/**
 * The locale the UI had before the first language change,
 * i.e. the language of strings that are cached outside of the i18n context.
 */
let localeOfCachedStrings: string | null = null
let reloadPending = false
let noDialogsOpen = false

function reloadIfIdle() {
  if (reloadPending && noDialogsOpen) {
    reloadPending = false
    runtime.reloadWebContent()
  }
}

/**
 * Call after the language was changed in the UI. The window then gets
 * reloaded as soon as no dialog is open anymore, so that no cached strings in
 * the old language survive (skipped when the user went back to the original
 * language in the meantime)
 *
 * Waiting for all dialogs (not only the settings) to be closed matters
 * because some settings actions close the settings and open another dialog,
 * e.g. the log or the "add second device" dialog.
 */
export function languageChanged(previousLocale: string, newLocale: string) {
  localeOfCachedStrings ??= previousLocale
  reloadPending = newLocale !== localeOfCachedStrings
  reloadIfIdle()
}

/**
 * Called on welcome screen instead {@link languageChanged} since
 * nothing that caches strings has been rendered yet. No reload is
 * needed and everything rendered from now on uses `newLocale`
 */
export function languageChangedWithoutCachedStrings(newLocale: string) {
  localeOfCachedStrings = newLocale
  reloadPending = false
}

/**
 * Must be used exactly once, inside of `DialogContextProvider`.
 */
export function useReloadAfterLanguageChange() {
  const { hasOpenDialogs } = useDialog()
  useEffect(() => {
    noDialogsOpen = !hasOpenDialogs
    reloadIfIdle()
  }, [hasOpenDialogs])
}
