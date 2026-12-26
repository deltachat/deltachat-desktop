import * as linkify from 'linkifyjs'

type UrlToken = linkify.MultiToken & { hasProtocol(): boolean }

const TextToken = linkify.createTokenClass('text', {})

/**
 * linkify does not allow underscores in host names, so it would detect
 * `resolver.rs` in `dns_resolver.rs`, and `example.com` in `example.com_foo`.
 * Underscores at the edge of a word, as in `_example.com_`, don't count,
 * because they are commonly used for emphasis.
 */
function isPartOfWordWithUnderscore(
  message: string,
  start: number,
  end: number
): boolean {
  let before = start - 1
  while (message[before] === '_') {
    before--
  }
  let after = end
  while (message[after] === '_') {
    after++
  }
  return (
    (before < start - 1 && /\w/.test(message[before] ?? '')) ||
    (after > end && /\w/.test(message[after] ?? ''))
  )
}

/**
 * linkify treats closing markdown characters and "…" as part of the URL.
 * Markdown characters are valid in URLs, so they are only split off
 * if they mirror the ones directly in front of the URL.
 */
function splitOffTrailingCharacters(
  message: string,
  element: linkify.MultiToken
): linkify.MultiToken[] {
  const trimPunctuation = (text: string) => text.replace(/[.,:;!?…]+$/, '')
  const start = element.startIndex()

  // nested markers are closed in reverse order, as in `_**text**_`
  let closing = ''
  while (/[*_`~]/.test(message[start - 1 - closing.length] ?? '')) {
    closing += message[start - 1 - closing.length]
  }

  let url = trimPunctuation(element.v)
  while (closing !== '' && !url.endsWith(closing)) {
    closing = closing.slice(0, -1)
  }
  url = trimPunctuation(url.slice(0, url.length - closing.length))

  if (url === element.v) {
    return [element]
  }

  const end = start + url.length
  const trailing = new TextToken(
    message.slice(end, element.endIndex()),
    element.tk.filter(token => token.s >= end)
  )
  element.v = url
  element.tk = element.tk.filter(token => token.s < end)
  return [element, trailing]
}

/**
 * Parse message text using linkify and filter elements if needed
 *
 * @param message - The message text to parse
 * @returns Array of parsed elements or null if parsing fails
 * @throws maybe, if parsing failed. We don't expect it,
 * but must handle it gracefully.
 */
export function parseElements(message: string): linkify.MultiToken[] {
  const elements: linkify.MultiToken[] = []
  for (const element of linkify.tokenize(message)) {
    if (element.t === 'botcommand') {
      const start = element.startIndex()
      // do not render botcommands if they
      // not start at index 0 or after a space
      const char = message[start - 1]
      if (start > 0 && char && !/\s/.test(char)) {
        element.t = 'text'
      }
    }
    if (element.t === 'url') {
      if (
        !(element as UrlToken).hasProtocol() &&
        isPartOfWordWithUnderscore(
          message,
          element.startIndex(),
          element.endIndex()
        )
      ) {
        element.t = 'text'
      } else {
        elements.push(...splitOffTrailingCharacters(message, element))
        continue
      }
    }
    // here we could also disable email links in fediverse mentions
    // that have no preceeding space
    elements.push(element)
  }
  return elements
}
