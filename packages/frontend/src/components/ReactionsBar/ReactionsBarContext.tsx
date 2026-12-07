import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'

import ReactionsShortcutBar from '.'
import { getLogger } from '@deltachat-desktop/shared/logger'

import styles from './styles.module.scss'

import type { PropsWithChildren } from 'react'

const log = getLogger('ReactionsBar')

export type ShowReactionBar = {
  messageId: number
  myReaction?: string
  x: number
  y: number
}

export type ReactionsBarValue = {
  showReactionsBar: (args: ShowReactionBar) => void
  hideReactionsBar: () => void
  isReactionsBarShown: boolean
}

export const ReactionsBarContext =
  React.createContext<ReactionsBarValue | null>(null)

export const ReactionsBarProvider = ({ children }: PropsWithChildren<{}>) => {
  const [barArgs, setBarArgs] = useState<ShowReactionBar | null>(null)
  const anchorRef = useRef<HTMLDivElement>(null)
  const popoverRef = useRef<HTMLDivElement>(null)

  const showReactionsBar = useCallback((args: ShowReactionBar) => {
    setBarArgs(args)
  }, [])

  const hideReactionsBar = useCallback(() => {
    // Properly close the popover before unmounting
    // so that the focus is properly restored. Same as in `Dialog`.
    if (popoverRef.current == null) {
      log.info(
        "cannot `hidePopover()` the reactions bar: it's already unmounted"
      )
    } else {
      popoverRef.current.hidePopover()
    }

    setBarArgs(null)
  }, [])

  const isReactionsBarShown = barArgs !== null

  const value: ReactionsBarValue = useMemo(
    () => ({
      showReactionsBar,
      hideReactionsBar,
      isReactionsBarShown,
    }),
    [showReactionsBar, hideReactionsBar, isReactionsBarShown]
  )

  useEffect(() => {
    if (barArgs == null) {
      return
    }

    const hideOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        hideReactionsBar()
        event.preventDefault()
        event.stopPropagation()
      }
    }
    // Need `capture` so that we can `stopPropagation()`
    // so that the event doesn't reach the "close chat" listener.
    // And we can't just listen on the element because `emoji-mart`
    // eats up `keydown` events...
    const options = { capture: true }
    window.addEventListener('keydown', hideOnEscape, options)
    return () => {
      window.removeEventListener('keydown', hideOnEscape, options)
    }
  }, [barArgs, hideReactionsBar])

  useLayoutEffect(() => {
    if (barArgs != null) {
      if (popoverRef.current == null) {
        log.error(
          'failed to show reactions bar: popover element is not mounted'
        )
        return
      }
      if (anchorRef.current == null) {
        log.warn(
          'cannot properly position the reactions bar: the anchor element is not mounted'
        )
      }

      popoverRef.current.showPopover({
        source: anchorRef.current ?? undefined,
      })
    }
  }, [barArgs])

  return (
    <ReactionsBarContext.Provider value={value}>
      <div
        ref={anchorRef}
        style={{
          position: 'fixed',
          inlineSize: 0,
          blockSize: 0,
          left: barArgs?.x,
          top: barArgs?.y,
        }}
      />
      <div
        ref={popoverRef}
        popover='auto'
        className={styles.reactionsBarPopover}
        // Handle light dismiss (click outside).
        onToggle={e => {
          if (e.newState === 'closed') {
            hideReactionsBar()
          }
        }}
      >
        {barArgs !== null && (
          <ReactionsShortcutBar
            key={barArgs.messageId}
            messageId={barArgs.messageId}
            myReaction={barArgs.myReaction}
            onClick={hideReactionsBar}
          />
        )}
      </div>
      {children}
    </ReactionsBarContext.Provider>
  )
}
