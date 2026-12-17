import {
  AutostartState,
  DcNotification,
  DcOpenWebxdcParameters,
  DesktopSettingsType,
  RC_Config,
  RuntimeInfo,
  RuntimeOpenDialogOptions,
  Theme,
} from '@deltachat-desktop/shared/shared-types.js'
import { LocaleData } from '@deltachat-desktop/shared/localize.js'
import { BaseDeltaChat } from '@deltachat/jsonrpc-client'

import type { getLogger as getLoggerFunction } from '@deltachat-desktop/shared/logger.js'
import type { setLogHandler as setLogHandlerFunction } from '@deltachat-desktop/shared/logger.js'

export type MediaType = 'microphone' | 'camera'
export type MediaAccessStatus =
  | 'not-determined'
  | 'granted'
  | 'denied'
  | 'restricted'
  | 'unknown'

export type DropListener = {
  /** element that gets compared against the event target,
  either by bounds or by event target path */
  elementRef: { current: HTMLElement | null } // I don't want to import add react to dependencies just for this
  handler: (paths: string[]) => void
}

/**
 * Offers an abstraction Layer to make it easier to capsulate
 * context specific functions (like electron, browser, tauri, etc)
 */
export interface Runtime {
  emitUIFullyReady(): void
  emitUIReady(): void
  createDeltaChatConnection(
    callCounterFunction: (label: string) => void
  ): BaseDeltaChat<any>
  /**
   * open html message, in dedicated window or in system browser
   * @param subject subject of the email (or start of message, if we don't have a subject?)
   * @param sender sender display name
   * @param content content of the html mail
   */
  openMessageHTML(
    accountId: number,
    messageId: number,
    isContactRequest: boolean,
    subject: string,
    sender: string,
    sentTime: string,
    content: string
  ): void

  getDesktopSettings(): Promise<DesktopSettingsType>
  setDesktopSetting(
    key: keyof DesktopSettingsType,
    value: string | number | boolean | undefined
  ): Promise<void>
  onDesktopSettingChanged:
    | (<T extends keyof DesktopSettingsType>(
        key: T,
        value: DesktopSettingsType[T]
      ) => void)
    | undefined

  /**
   * initializes runtime stuff
   * - sets the LogHandler
   * - event listeners on runtime events
   */
  initialize(
    setLogHandler: typeof setLogHandlerFunction,
    getLogger: typeof getLoggerFunction
  ): Promise<void>
  reloadWebContent(): void
  openLogFile(): void
  readCurrentLog(): Promise<string>
  getCurrentLogLocation(): string
  /** Opens the help window at the specified anchor.
   *  Anchor needs to be written without the prefixed `#` */
  openHelpWindow(anchor?: string): void
  /**
   * get the commandline arguments
   */
  getRC_Config(): RC_Config
  /**
   * get the additional info about the runtime
   */
  getRuntimeInfo(): RuntimeInfo
  /**
   * Opens a link in a new Window or in the Browser
   * @param link
   */
  openLink(
    link: `http:${string}` | `https:${string}` | `mailto:${string}`
  ): void
  showOpenFileDialog(options: RuntimeOpenDialogOptions): Promise<string[]>
  downloadFile(pathToSource: string, filename: string): Promise<void>
  downloadFiles(
    files: Array<{ pathToSource: string; filename: string }>
  ): Promise<void>
  transformBlobURL(blob: string): string
  transformStickerURL(sticker_path: string): string
  /** Moves a sticker file to the system trash. The path must be an absolute
   * filesystem path inside the user's sticker folder. */
  deleteSticker(stickerPath: string): Promise<void>
  readClipboardText(): Promise<string>
  /**
   * @returns promise that resolves into base64 encoded image string
   * or null when no image was given from clipboard
   */
  readClipboardImage(): Promise<string | null>
  writeClipboardText(text: string): Promise<void>
  writeClipboardImage(path: string): Promise<void>
  getAppPath(name: RuntimeAppPath): Promise<string>
  /** @param contactId focus the map on the last location of this contact */
  openMapsWebxdc(accountId: number, chatId?: number, contactId?: number): void
  /** return value is error (this comes from electron: TODO convert to real error) */
  openPath(path: string): Promise<string>
  getConfigPath(): string // TODO: rename -> this is for app data directory, it should include the scheme - seems to be only used for bg path right now

  // webxdc
  openWebxdc(msgId: number, params: DcOpenWebxdcParameters): void
  getWebxdcIconURL(accountId: number, msgId: number): string
  deleteWebxdcAccountData(accountId: number): Promise<void>
  closeAllWebxdcInstances(): void
  notifyWebxdcStatusUpdate(accountId: number, instanceId: number): void
  notifyWebxdcRealtimeData(
    accountId: number,
    instanceId: number,
    payload: number[]
  ): void
  notifyWebxdcMessageChanged(accountId: number, instanceId: number): void
  /** notify runtime that a webxdc instance was deleted.
   * It then closes it's window if it was open and deletes its web data (like localstorage).
   *
   * It also starts the webxdc cleanup which cleans up webxdc app data of other app instances that don't exist anymore.
   *
   * @param instanceId webxdc instance if known. The isntance id provided here is cleaned up first.
   * */
  notifyWebxdcInstanceDeleted(
    accountId: number,
    instanceId: number | null
  ): void

  /**
   * Initiates and conducts the video call fully, from start to end.
   */
  startOutgoingVideoCall(
    accountId: number,
    chatId: number,
    param: { startWithCameraEnabled: boolean }
  ): void
  openIncomingVideoCallWindow(params: {
    accountId: number
    chatId: number
    callMessageId: number
    callerWebrtcOffer: string
    startWithCameraEnabled: boolean
  }): Promise<void>

  // translations
  /**
   * @param locale when `undefined`, get the current locale.
   */
  getLocaleData(locale?: string): Promise<LocaleData>
  setLocale(locale: string): Promise<void>

  // more system integration functions:
  setBadgeCounter(value: number): void
  showNotification(data: DcNotification): void
  clearAllNotifications(): void
  clearNotificationsForAccount(accountId: number): void
  clearNotifications(accountId: number, chatId: number): void
  /** enables to set a callback (used in frontend RuntimeAdapter) */
  setNotificationCallback(
    cb: (data: { accountId: number; chatId: number; msgId: number }) => void
  ): void
  writeTempFileFromBase64(name: string, content: string): Promise<string>
  writeTempFile(name: string, content: string): Promise<string>
  /** make sure to sanitize filename to avoid stuff like ../../ */
  copyFileToInternalTmpDir(
    fileName: string,
    sourcePath: string
  ): Promise<string>
  removeTempFile(path: string): Promise<void>
  getAvailableThemes(): Promise<Theme[]>
  getActiveTheme(): Promise<{
    theme: Theme
    data: string
  } | null>
  saveBackgroundImage(file: string, isDefaultPicture: boolean): Promise<string>

  /**
   * only support this if you have a real implementation for `isDroppedFileFromOutside`
   * file is the name of the hashed file and realName is the original name of the file
   */
  onDragFileOut(file: string, realName: string | null): void
  /** Set drag listener to handle drag and drop events */
  setDropListener(onDrop: DropListener | null): void
  /** guard function that checks if it is a file from `onDragFileOut`, if so it denies the drop.
   * It checks by checking if file path contains references to the Delta Chat bob dir,
   */
  isDroppedFileFromOutside(file: string): boolean

  getAutostartState(): Promise<AutostartState>
  // callbacks to set
  onChooseLanguage: ((locale: string) => Promise<void>) | undefined
  /** backend notifies ui to reload theme,
   * either because system theme changed or the theme changed that was watched by --theme-watch  */
  onThemeUpdate: (() => void) | undefined
  onShowDialog:
    | ((kind: 'about' | 'keybindings' | 'settings') => void)
    | undefined
  onOpenQrUrl: ((url: string) => void) | undefined
  onWebxdcSendToChat:
    | ((
        file: { file_name: string; file_content: string } | null,
        text: string | null,
        account?: number
      ) => void)
    | undefined
  onResumeFromSleep: (() => void) | undefined
  onToggleNotifications: (() => void) | undefined
  /**
   * Called by the host before it quits the app, e.g. to save drafts.
   * The host waits for the returned promise, but only for a limited time.
   */
  onBeforeQuit: (() => Promise<void>) | undefined

  checkMediaAccess: (mediaType: MediaType) => Promise<MediaAccessStatus>

  // undefined if the platform does not support askForMediaAccess
  askForMediaAccess: (mediaType: MediaType) => Promise<boolean | undefined>

  /** opens the system's share menu, only implemented on macOS */
  shareText?: (text: string) => void
}

export const runtime: Runtime = (window as any).r

// delete runtime reference on window (`window.r`) so it can only be used by importing this file.
// if you need to use it to debug stuff use the reference on `window.exp.runtime` instead, which is only available in --devmode
delete (window as any).r

// copied the ones from electron
// commented out the ones that we don't use, to make it simpler to implement for other targets/runtimes
export type RuntimeAppPath =
  | 'home'
  // | 'appData'
  // | 'userData'
  // | 'sessionData'
  // | 'temp'
  // | 'exe'
  // | 'module'
  | 'desktop'
  | 'documents'
  | 'downloads'
  // | 'music'
  | 'pictures'
// | 'videos'
// | 'recent' - exists in electron, but not yet in tauri - anyways we don't use it yet
// | 'logs'
// | 'crashDumps'
