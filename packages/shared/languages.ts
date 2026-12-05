export type Language = {
  locale: string
  name: string
  dir: 'ltr' | 'rtl'
}

export type RawLanguageList = {
  [locale: string]: string | { name: string; dir?: 'ltr' | 'rtl' }
}

/**
 * Turns the content of `_locales/_languages.json` into a list sorted by name.
 * Languages whose name contains a `*` are not ready yet and are left out.
 */
export function parseLanguageList(
  rawLanguageList: RawLanguageList
): Language[] {
  return Object.keys(rawLanguageList)
    .map(locale => {
      const raw = rawLanguageList[locale]!
      const data = typeof raw === 'string' ? { name: raw } : raw
      return {
        locale: locale,
        name: data.name,
        dir: data.dir || 'ltr',
      }
    })
    .filter(({ name }) => name.indexOf('*') === -1)
    .sort(({ name: name1 }, { name: name2 }) => (name1 > name2 ? 1 : -1))
}
