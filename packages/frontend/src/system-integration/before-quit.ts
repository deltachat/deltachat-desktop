import { runtime } from '@deltachat-desktop/runtime-interface'
import { getLogger } from '@deltachat-desktop/shared/logger'

const log = getLogger('renderer/before-quit')

type BeforeQuitHandler = () => void | Promise<void>

const handlers = new Set<BeforeQuitHandler>()
const pendingSaves = new Set<Promise<unknown>>()

/**
 * Register a handler that gets run before the app quits,
 * e.g. to start saving pending state to the backend.
 * The host only waits for a limited time, so keep the handler short.
 *
 * @returns a function to unregister the handler
 */
export function registerBeforeQuitHandler(
  handler: BeforeQuitHandler
): () => void {
  handlers.add(handler)
  return () => {
    handlers.delete(handler)
  }
}

/**
 * Make quitting wait for `promise` to settle.
 *
 * @returns `promise` itself
 */
export function registerPendingSave<T>(promise: Promise<T>): Promise<T> {
  pendingSaves.add(promise)
  const remove = () => pendingSaves.delete(promise)
  promise.then(remove, remove)
  return promise
}

export async function runBeforeQuitHandlers(): Promise<void> {
  await Promise.all(
    [...handlers].map(async handler => {
      try {
        await handler()
      } catch (error) {
        log.error('before-quit handler failed', error)
      }
    })
  )
  // Handlers might have started new saves, so only check them now.
  await Promise.allSettled(pendingSaves)
}

export function initBeforeQuit() {
  runtime.onBeforeQuit = runBeforeQuitHandlers
}
