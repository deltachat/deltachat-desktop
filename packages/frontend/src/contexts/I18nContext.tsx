import { createContext } from 'react'

import { getMessageFunction } from '@deltachat-desktop/shared/localize'

export const I18nContext = createContext<{
  tx: getMessageFunction
  writingDirection: 'ltr' | 'rtl'
  /**
   * Switches the UI to `locale` without reloading the window.
   * Only components that use this context update right away,
   * cached strings elsewhere stay in the old language until the next reload.
   */
  chooseLanguage: (locale: string) => Promise<void>
}>({
  tx: key => key as any,
  writingDirection: 'ltr',
  chooseLanguage: async () => {},
})
