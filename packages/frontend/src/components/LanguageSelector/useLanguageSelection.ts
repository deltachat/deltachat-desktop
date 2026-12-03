import { useContext } from 'react'

import { runtime } from '@deltachat-desktop/runtime-interface'
import { getLogger } from '@deltachat-desktop/shared/logger'
import {
  parseLanguageList,
  RawLanguageList,
} from '@deltachat-desktop/shared/languages'
import rawLanguageList from '../../../../../_locales/_languages.json'
import { I18nContext } from '../../contexts/I18nContext'
import useDialog from '../../hooks/dialog/useDialog'
import useTranslationFunction from '../../hooks/useTranslationFunction'
import {
  DesktopSettingsStoreInstance,
  useDesktopSettingsStore,
} from '../../stores/settings'
import SmallSelectDialog, { SelectDialogOption } from '../SmallSelectDialog'
import {
  languageChanged,
  languageChangedWithoutCachedStrings,
} from './reloadAfterLanguageChange'

const log = getLogger('renderer/language-selection')

const languages = parseLanguageList(rawLanguageList as RawLanguageList)

const SYSTEM_DEFAULT_LANGUAGE = 'system'

/**
 * State and actions for a language selector.
 *
 * Returns `null` where the language can't be changed at runtime
 * (browser target) or while the desktop settings are still loading.
 *
 * @param options.reload `false` when no strings are cached yet that
 * would need a window reload to show the new language, see
 * {@link languageChangedWithoutCachedStrings}
 */
export function useLanguageSelection({
  reload = true,
}: { reload?: boolean } = {}): {
  /** name of the current language, or "System default" */
  currentValue: string
  /**
   * name of the current language in that language,
   * also when it is only used as the system default
   */
  currentLanguageName: string
  openLanguageDialog: () => void
} | null {
  const tx = useTranslationFunction()
  const { chooseLanguage } = useContext(I18nContext)
  const { openDialog } = useDialog()
  const [desktopSettings] = useDesktopSettingsStore()

  if (runtime.getRuntimeInfo().target === 'browser' || !desktopSettings) {
    return null
  }

  const offerSystemDefault = runtime.getRuntimeInfo().target !== 'tauri'
  const useSystemDefault = offerSystemDefault && desktopSettings.locale == null
  const currentLocale = window.localeData.locale

  const currentLanguageName =
    languages.find(({ locale }) => locale === currentLocale)?.name ??
    currentLocale
  const currentValue = useSystemDefault
    ? tx('pref_system_default')
    : currentLanguageName

  const onSave = async (selected: string) => {
    if (selected === SYSTEM_DEFAULT_LANGUAGE) {
      if (useSystemDefault) return
      await runtime.setDesktopSetting('locale', undefined)
      DesktopSettingsStoreInstance.reducer.set('locale', null)
      await chooseLanguage(navigator.language.split('-')[0] || 'en')
    } else {
      if (!useSystemDefault && selected === currentLocale) return
      await runtime.setDesktopSetting('locale', selected)
      DesktopSettingsStoreInstance.reducer.set('locale', selected)
      await chooseLanguage(selected)
    }
    // use the locale that was actually loaded,
    // which can differ from the requested one, e.g. when it falls back to `en`
    if (reload) {
      languageChanged(currentLocale, window.localeData.locale)
    } else {
      languageChangedWithoutCachedStrings(window.localeData.locale)
    }
  }

  const openLanguageDialog = () => {
    const values: SelectDialogOption[] = [
      ...(offerSystemDefault
        ? [
            [
              SYSTEM_DEFAULT_LANGUAGE,
              tx('pref_system_default'),
            ] as SelectDialogOption,
          ]
        : []),
      ...languages.map(
        ({ locale, name }) => [locale, name] as SelectDialogOption
      ),
    ]
    openDialog(SmallSelectDialog, {
      values,
      initialSelectedValue: useSystemDefault
        ? SYSTEM_DEFAULT_LANGUAGE
        : currentLocale,
      title: tx('pref_language'),
      onSave: selected => {
        onSave(selected).catch(error =>
          log.error('failed to change language', error)
        )
      },
    })
  }

  return { currentValue, currentLanguageName, openLanguageDialog }
}
