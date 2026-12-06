import React, { useCallback, useEffect, useMemo, useState } from 'react'

import AbsolutePositioningHelper from '../AbsolutePositioningHelper'
import OutsideClickHelper from '../OutsideClickHelper'
import ReactionsShortcutBar from '.'

import type { PropsWithChildren } from 'react'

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

  const showReactionsBar = useCallback((args: ShowReactionBar) => {
    setBarArgs(args)
  }, [])

  const hideReactionsBar = useCallback(() => {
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

  return (
    <ReactionsBarContext.Provider value={value}>
      <AbsolutePositioningHelper
        x={barArgs ? barArgs.x : 0}
        y={barArgs ? barArgs.y : 0}
      >
        {barArgs !== null && (
          <OutsideClickHelper onClick={hideReactionsBar}>
            <ReactionsShortcutBar
              key={barArgs.messageId}
              messageId={barArgs.messageId}
              myReaction={barArgs.myReaction}
              onClick={hideReactionsBar}
            />
          </OutsideClickHelper>
        )}
      </AbsolutePositioningHelper>
      {children}
    </ReactionsBarContext.Provider>
  )
}
