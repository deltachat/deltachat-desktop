import { getLogger } from '@deltachat-desktop/shared/logger'
import { BackendRemote } from './backend-com'
import { DragRegionOverlay, printCallCounterResult } from './debug-tools'
import { runtime } from '@deltachat-desktop/runtime-interface'

const log = getLogger('renderer/experiments')

class Experimental {
  help() {
    // eslint-disable-next-line no-console
    console.log(`
These functions are highly experimental, use at your own risk.
- getAllAccounts() // list all accounts

only for debugging:
- testErrorLogging()
- getContextEmitters()
- printCallCounterResult() // for profiling you can track what is called how often with 'countCall(label: string)'
- .rpc // only available in devmode, gives full access to jsonrpc
- .runtime // only available in devmode, gives full access to runtime
- showDragAreas() // toggle drag region overlay
    `)
  }
  constructor() {
    window.exp = this
  }

  testErrorLogging() {
    log.debug(new Error('a test error - should be logged to logfile'))
    throw new Error('a test error - should be caught and logged to logfile')
  }

  getContextEmitters() {
    return (BackendRemote as any).contextEmitters
  }

  printCallCounterResult() {
    printCallCounterResult()
  }

  get rpc() {
    if (!runtime.getRC_Config().devmode) {
      throw new Error(
        "you need to enable devmode to access this. This is dangerous don't continue if you don't know what you are doing."
      )
    }
    return BackendRemote.rpc
  }

  get runtime() {
    if (!runtime.getRC_Config().devmode) {
      throw new Error(
        "you need to enable devmode to access this. This is dangerous don't continue if you don't know what you are doing."
      )
    }
    return runtime
  }

  dragRegionOverlay?: DragRegionOverlay
  showDragAreas() {
    if (!this.dragRegionOverlay) {
      this.dragRegionOverlay = new DragRegionOverlay()
    }
    this.dragRegionOverlay.toggle()
  }
}

export const exp = new Experimental()
