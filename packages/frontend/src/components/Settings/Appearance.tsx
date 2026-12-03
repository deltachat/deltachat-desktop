import React, { useContext, useEffect, useState } from 'react'

import { ThemeManager } from '../../ThemeManager'
import { runtime } from '@deltachat-desktop/runtime-interface'
import {
  DesktopSettingsType,
  RC_Config,
  Theme,
} from '@deltachat-desktop/shared/shared-types'
import {
  DesktopSettingsStoreInstance,
  SettingsStoreState,
} from '../../stores/settings'
import { getLogger } from '@deltachat-desktop/shared/logger'
import SettingsSelector from './SettingsSelector'
import DesktopSettingsSwitch from './DesktopSettingsSwitch'
import SmallSelectDialog, { SelectDialogOption } from '../SmallSelectDialog'
import SettingsHeading from './SettingsHeading'
import { DialogContent } from '../Dialog'
import useTranslationFunction from '../../hooks/useTranslationFunction'
import useDialog from '../../hooks/dialog/useDialog'
import { LastUsedSlot, rememberLastUsedPath } from '../../utils/lastUsedPaths'
import Icon from '../Icon'
import Callout from '../Callout'
import { mouseEventToPosition } from '../../utils/mouseEventToPosition'
import { getBackgroundImageStyle } from '../message/MessageListAndComposer'
import { IMAGE_EXTENSIONS } from '@deltachat-desktop/shared/constants'
import {
  parseLanguageList,
  RawLanguageList,
} from '@deltachat-desktop/shared/languages'
import rawLanguageList from '../../../../../_locales/_languages.json'
import { languageChangedInSettings } from './reloadAfterLanguageChange'
import { I18nContext } from '../../contexts/I18nContext'

const log = getLogger('renderer/settings/appearance')

type Props = {
  rc: RC_Config
  desktopSettings: DesktopSettingsType
  settingsStore: SettingsStoreState
}

export default function Appearance({
  rc,
  desktopSettings,
  settingsStore,
}: Props) {
  const { activeTheme } = desktopSettings
  const { openDialog } = useDialog()
  const [availableThemes, setAvailableThemes] = useState<Theme[]>([])
  const tx = useTranslationFunction()
  const isBrowser = runtime.getRuntimeInfo().target === 'browser'
  const isTauri = runtime.getRuntimeInfo().target === 'tauri'
  const isMac = runtime.getRuntimeInfo().isMac

  useEffect(() => {
    ;(async () => {
      const availableThemes = await runtime.getAvailableThemes()

      setAvailableThemes(
        availableThemes.filter(
          t => !t.is_prototype || t.address === activeTheme || rc.devmode
        )
      )
    })()
  }, [rc.devmode, activeTheme])

  const setTheme = async (theme: string) => {
    if (await setThemeFunction(theme)) {
      DesktopSettingsStoreInstance.effect.set('activeTheme', theme)
      await ThemeManager.refresh()
    }
  }

  const onCancel = async () => setTheme(activeTheme)
  const onSelect = setTheme

  const onOpenSelectThemeDialog = async () => {
    const values: SelectDialogOption[] = [
      ['system', tx('automatic')],
      ...availableThemes.map(({ address, name, is_prototype }: Theme) => {
        return [
          address,
          `${name}${address.startsWith('custom') ? ' (Custom)' : ''}${
            is_prototype ? ' (prototype)' : ''
          }`,
        ] as SelectDialogOption
      }),
    ]

    openDialog(SmallSelectDialog, {
      values,
      initialSelectedValue: activeTheme,
      title: tx('pref_theme'),
      onSelect,
      onCancel,
    })
  }

  const shortCurrentValue = () => {
    if (activeTheme === 'system') {
      return tx('automatic')
    }
    const theme = availableThemes.find(
      ({ address }: { address: string }) => address === activeTheme
    )
    if (!theme) return tx('loading')

    return theme.name
  }

  return (
    <>
      <SettingsSelector
        onClick={onOpenSelectThemeDialog}
        currentValue={shortCurrentValue()}
      >
        {tx('pref_theme')}
      </SettingsSelector>
      {/* the browser target can't switch the language at runtime */}
      {!isBrowser && <SettingsLanguage desktopSettings={desktopSettings} />}
      <SettingsHeading>{tx('pref_background')}</SettingsHeading>
      <DialogContent>
        <BackgroundSelector
          desktopSettings={desktopSettings}
          onChange={(val: string) => {
            val.startsWith('#')
              ? DesktopSettingsStoreInstance.effect.set(
                  'chatViewBgImg',
                  `color: ${val}`
                )
              : DesktopSettingsStoreInstance.effect.set('chatViewBgImg', val)
          }}
        />
      </DialogContent>
      <br />
      <br />
      <SettingsTrayIcon settingsStore={settingsStore} />
      <DesktopSettingsSwitch
        settingsKey='useSystemUIFont'
        label={tx('pref_use_system_ui_font')}
        callback={() => ThemeManager.refresh()}
      />
      {/* on macOS the menu bar can not be hidden */}
      {!isMac && (
        <DesktopSettingsSwitch
          settingsKey='hideMenuBar'
          label={tx('pref_hide_menu_bar')}
          disabled={isBrowser || isTauri}
          disabledValue={false}
        />
      )}
    </>
  )
}

const enum SetBackgroundAction {
  default,
  defaultColor,
  customImage,
  presetImage,
  customColor,
}

function BackgroundSelector({
  onChange,
  desktopSettings,
}: {
  onChange: (value: string) => void
  desktopSettings: DesktopSettingsType
}) {
  // the #color-input element is located in index.html outside of react
  const colorInput = document.getElementById('color-input') as HTMLInputElement

  useEffect(() => {
    colorInput.oninput = (ev: any) => onChange(ev.target.value)
    return () => {
      colorInput.oninput = null
    }
  }, [onChange, colorInput])

  const openColorInput = (
    ev: React.MouseEvent<HTMLButtonElement, MouseEvent>
  ) => {
    // opens the color input and sets its offset so it lines up with the button
    if (colorInput) {
      const eventPos = mouseEventToPosition(ev)
      const y =
        (eventPos.y || 0) -
        (Number(window.getComputedStyle(colorInput).height.replace('px', '')) ||
          0)
      colorInput.setAttribute(
        'style',
        `position:absolute;top:${y}px;left:${eventPos.x}px;`
      )
      if (desktopSettings?.chatViewBgImg?.startsWith('color: ')) {
        // eslint-disable-next-line react-hooks/immutability
        colorInput.value = desktopSettings?.chatViewBgImg.slice(7) || ''
      }
      setTimeout(() => colorInput.click(), 0)
      if (colorInput.value) {
        onChange(colorInput.value)
      }
    }
  }

  const onButton = async (
    type: SetBackgroundAction,
    ev: React.MouseEvent<HTMLButtonElement, MouseEvent>
  ) => {
    const { defaultPath, setLastPath } = await rememberLastUsedPath(
      LastUsedSlot.BackgroundImage
    )
    let url
    switch (type) {
      case SetBackgroundAction.default:
        onChange('')
        break
      case SetBackgroundAction.defaultColor:
        onChange('var(--chatViewBg)')
        break
      case SetBackgroundAction.customImage:
        url = (
          await runtime.showOpenFileDialog({
            title: 'Select Background Image',
            filters: [
              { name: tx('images'), extensions: IMAGE_EXTENSIONS },
              { name: 'All Files', extensions: ['*'] },
            ],
            properties: ['openFile'],
            defaultPath,
          })
        )[0]
        if (!url) {
          break
        }
        if (runtime.getRuntimeInfo().target !== 'browser') {
          setLastPath(url)
        }
        DesktopSettingsStoreInstance.effect.set(
          'chatViewBgImg',
          await runtime.saveBackgroundImage(url, false)
        )
        if (runtime.getRuntimeInfo().target === 'browser') {
          // browser implementation of showOpenFileDialog created a temp file that we can now remove again
          runtime.removeTempFile(url)
        }
        break
      case SetBackgroundAction.presetImage:
        DesktopSettingsStoreInstance.effect.set(
          'chatViewBgImg',
          await runtime.saveBackgroundImage(
            (ev.target as any).dataset.url,
            true
          )
        )
        break
      case SetBackgroundAction.customColor:
        openColorInput(ev)
        break
      default:
        // eslint-disable-next-line no-console
        console.error("this shouldn't happen")
    }
  }

  const tx = useTranslationFunction()
  return (
    <div>
      <div className={'bg-option-wrap'}>
        <div
          style={getBackgroundImageStyle(desktopSettings)}
          aria-label={tx('a11y_background_preview_label')}
          className={'background-preview'}
        />
        <div className={'background-options'}>
          <button
            type='button'
            onClick={onButton.bind(null, SetBackgroundAction.default)}
            style={{
              backgroundImage: 'var(--chatViewBgImgPath)',
              backgroundColor: 'var(--chatViewBg)',
              backgroundSize: '400%',
            }}
            aria-label={tx('pref_background_default')}
          />
          <button
            type='button'
            onClick={onButton.bind(null, SetBackgroundAction.defaultColor)}
            style={{ backgroundColor: 'var(--chatViewBg)' }}
            aria-label={tx('pref_background_default_color')}
          />
          <button
            type='button'
            onClick={onButton.bind(null, SetBackgroundAction.customImage)}
            className='custom-image'
            aria-label={tx('pref_background_custom_image')}
          >
            <Icon
              icon='image_outline'
              size={36}
              coloring='appearanceSelector'
            />
          </button>
          <button
            type='button'
            onClick={onButton.bind(null, SetBackgroundAction.customColor)}
            className='custom-color'
            aria-label={tx('pref_background_custom_color')}
          >
            <Icon icon='palette' size={36} coloring='appearanceSelector' />
          </button>
        </div>
      </div>
      <div className={'background-default-images'}>
        {[
          'flower.webp',
          'bee.webp',
          'wheat.webp',
          'mm-1.webp',
          'mm-2.webp',
          'lake-tekapo.jpg',
          'nz-beach.webp',
          'petito-moreno.webp',
        ].map(elem => (
          <button
            type='button'
            onClick={onButton.bind(null, SetBackgroundAction.presetImage)}
            style={{
              backgroundImage: `url(./images/backgrounds/thumb/${elem})`,
            }}
            key={elem}
            data-url={elem}
          />
        ))}
      </div>
    </div>
  )
}

async function setThemeFunction(address: string) {
  try {
    await runtime.setDesktopSetting('activeTheme', address)
    return true
  } catch (error) {
    log.error('set theme failed: ', error)
    return false
  }
}

const languages = parseLanguageList(rawLanguageList as RawLanguageList)

const SYSTEM_DEFAULT_LANGUAGE = 'system'

function SettingsLanguage({
  desktopSettings,
}: {
  desktopSettings: DesktopSettingsType
}) {
  const tx = useTranslationFunction()
  const { chooseLanguage } = useContext(I18nContext)
  const { openDialog } = useDialog()
  // Tauri has no notion of "system default", it always stores a locale
  const offerSystemDefault = runtime.getRuntimeInfo().target !== 'tauri'
  const useSystemDefault = offerSystemDefault && desktopSettings.locale == null
  const currentLocale = window.localeData.locale

  const currentValue = useSystemDefault
    ? tx('pref_system_default')
    : (languages.find(({ locale }) => locale === currentLocale)?.name ??
      currentLocale)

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
    // compare the locale that was actually loaded,
    // which can differ from the requested one, e.g. when it falls back to `en`
    languageChangedInSettings(currentLocale, window.localeData.locale)
  }

  const onOpenSelectLanguageDialog = () => {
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

  return (
    <SettingsSelector
      onClick={onOpenSelectLanguageDialog}
      currentValue={currentValue}
    >
      {tx('pref_language')}
    </SettingsSelector>
  )
}

function SettingsTrayIcon({
  settingsStore,
}: {
  settingsStore: SettingsStoreState
}) {
  const tx = useTranslationFunction()

  const isBrowser = runtime.getRuntimeInfo().target === 'browser'
  const disabled = settingsStore.rc.minimized || isBrowser

  return (
    <>
      <DesktopSettingsSwitch
        settingsKey='minimizeToTray'
        label={tx('pref_show_tray_icon')}
        disabled={disabled}
        disabledValue={settingsStore.rc.minimized && !isBrowser}
      />
      {settingsStore.rc.minimized && (
        <Callout>{tx('explain_desktop_minimized_disabled_tray_pref')}</Callout>
      )}
      {isBrowser && (
        <Callout>{tx('explain_desktop_browser_disabled_tray_pref')}</Callout>
      )}
    </>
  )
}
