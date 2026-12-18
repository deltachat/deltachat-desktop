import { copyFile, writeFile, mkdir, rm, readFile } from 'fs/promises'
import {
  app as rawApp,
  clipboard,
  ClipboardItem,
  dialog,
  nativeImage,
  shell,
  ShareMenu,
  NativeImage,
  systemPreferences,
} from 'electron'
import path, {
  basename,
  extname,
  join,
  posix,
  sep,
  dirname,
  normalize,
} from 'path'
import { inspect } from 'util'
import { platform } from 'os'
import {
  default as fs,
  existsSync,
  copyFileSync,
  mkdirSync,
  linkSync,
} from 'fs'
import { versions } from 'process'
import { fileURLToPath } from 'url'

import { getLogger } from '@deltachat-desktop/shared/logger.js'
import {
  getTempDir,
  getAccountsPath,
  getLogsPath,
  htmlDistDir,
  INTERNAL_TMP_DIR_NAME,
} from './application-constants.js'
import { LogHandler } from '@deltachat-desktop/shared/log-handler.js'
import { ExtendedAppMainProcess } from './types.js'
import * as mainWindow from './windows/main.js'
import { openHelpWindow } from './windows/help.js'
import { DesktopSettings } from './desktop_settings.js'
import { getConfigPath } from './application-constants.js'
import {
  DesktopSettingsType,
  RuntimeInfo,
} from '@deltachat-desktop/shared/shared-types.js'
import { set_has_unread, updateTrayIcon } from './tray.js'
import { openHtmlEmailWindow } from './windows/html_email.js'
import { refresh } from './menu.js'
import { applyNativeThemeSource } from './themes.js'
import { appx, mapPackagePath } from './isAppx.js'
import DeltaChatController, {
  getRPCServerPath2,
} from './deltachat/controller.js'
import { BuildInfo } from './get-build-info.js'
import { updateContentProtectionOnAllActiveWindows } from './content-protection.js'
import { MediaType, type Runtime } from '@deltachat-desktop/runtime-interface'
import { applyAutostart, getAutostartState } from './autostart.js'
import {
  startHandlingIncomingVideoCalls,
  startOutgoingVideoCall,
  openIncomingVideoCallWindow,
} from './windows/video-call.js'
import {
  initIpc as notificationsInitIpc,
  onUnreadCountChanged as notificationsOnUnreadCountChanged,
} from './notifications.js'
import { initIpc as translationsInitIpc, tx } from './load-translations.js'
import { initIpc as themesInitIpc } from './themes.js'
import { appName } from '@deltachat-desktop/shared/constants.js'
import DCWebxdc from './deltachat/webxdc.js'
import { onFrontendReady } from './open_url.js'
import { onInitialized } from './jsonrpcRemoteInitializedP.js'
import { markAsDownloaded } from './mark-as-downloaded.js'

const __dirname = dirname(fileURLToPath(import.meta.url))

const log = getLogger('main/ipc')

const app = rawApp as ExtendedAppMainProcess

let dcController: typeof DeltaChatController.prototype
export function getDCJsonrpcRemote() {
  return dcController.jsonrpcRemote
}

/** returns shutdown function */
export function init(
  mainWindowIpc: Electron.BrowserWindow['webContents']['ipc'],
  cwd: string,
  logHandler: LogHandler
) {
  let rpcServerPath: string | undefined
  const ipc = mainWindowIpc

  try {
    rpcServerPath = getRPCServerPath2()
    dcController = new DeltaChatController(cwd, rpcServerPath, ipc)
  } catch (error) {
    log.critical(
      `Fatal: The ${appName} Module couldn't be loaded. Please check if all dependencies for deltachat-core are installed!`,
      error,
      rpcServerPath
    )
    // eslint-disable-next-line no-console
    console.error(
      `Fatal: The ${appName} Module couldn't be loaded. Please check if all dependencies for deltachat-core are installed!`,
      error,
      rpcServerPath
    )

    dialog.showErrorBox(
      'Fatal Error',
      `The ${appName} Module couldn't be loaded.
  Please check if all dependencies for deltachat-core are installed!
  The Log file is located in this folder: ${getLogsPath()}\n
  ${rpcServerPath}\n
  ${error instanceof Error ? error.message : inspect(error, { depth: null })}`
    )

    rawApp.exit(1)
  }

  new DCWebxdc(dcController.jsonrpcRemote, ipc)

  ipc.once('ipcReady', _e => {
    app.ipcReady = true
    app.emit('ipcReady')
  })

  ipc.once('frontendReady', onFrontendReady)

  ipc.on('handleLogMessage', (_e, channel, level, stacktrace, ...args) =>
    logHandler.log(channel, level, stacktrace, ...args)
  )

  ipc.on('ondragstart', (event, filePath, realName) => {
    let tmpFilePath = filePath
    let tmpDir: string | undefined
    if (realName && realName !== '') {
      tmpDir = join(getTempDir(), `drag-${Date.now()}`)
      mkdirSync(tmpDir, { recursive: true })
      tmpFilePath = join(tmpDir, basename(realName))
      try {
        linkSync(filePath, tmpFilePath)
      } catch {
        copyFileSync(filePath, tmpFilePath)
      }
    }
    // Not awaited to not delay the drag start. It is done long before the
    // user drops the file, which is when the target app copies the file.
    void markAsDownloaded(tmpFilePath)
    let icon: NativeImage
    try {
      icon = nativeImage.createFromPath(
        join(htmlDistDir(), 'images/electron-file-drag-out.png')
      )
      if (icon.isEmpty()) {
        throw new Error('load failed')
      }
    } catch (error) {
      log.warn('drag out icon could not be loaded', error)
      // create dummy black image
      const size = 64 ** 2 * 4
      const buffer = Buffer.alloc(size)
      for (let i = 0; i < size; i += 4) {
        buffer[i] = 0
        buffer[i + 1] = 0
        buffer[i + 2] = 0
        buffer[i + 3] = 255
      }
      icon = nativeImage.createFromBitmap(buffer, { height: 64, width: 64 })
    }

    event.sender.startDrag({
      file: tmpFilePath,
      icon,
    })
    if (tmpDir) {
      const dirToRemove = tmpDir
      setTimeout(() => {
        rm(dirToRemove, { recursive: true }).catch(err =>
          log.debug('drag tmp dir cleanup: already removed or failed', err)
        )
      }, 30_000)
    }
  })

  ipc.on('help', async (_ev, locale, anchor?: string) => {
    await openHelpWindow(locale, anchor)
  })

  ipc.on('reload-main-window', () => {
    if (!mainWindow.window) {
      throw new Error('window does not exist, this should never happen')
    }
    mainWindow.window.webContents.reload()
  })

  ipc.on('get-log-path', ev => {
    ev.returnValue = logHandler.logFilePath()
  })
  ipc.handle('read-current-log', async () => {
    return readFile(logHandler.logFilePath(), 'utf-8')
  })

  ipc.on('get-config-path', ev => {
    ev.returnValue = getConfigPath().split(sep).join(posix.sep)
  })

  ipc.on('get-rc-config', ev => {
    ev.returnValue = app.rc
  })

  ipc.on('get-runtime-info', ev => {
    const info: RuntimeInfo = {
      isMac: platform() === 'darwin',
      isAppx: appx,
      target: 'electron',
      versions: [
        { label: 'electron', value: versions.electron },
        { label: 'node', value: versions.node },
      ],
      runningUnderARM64Translation: app.runningUnderARM64Translation,
      rpcServerPath,
      buildInfo: BuildInfo,
      isContentProtectionSupported:
        platform() === 'darwin' || platform() === 'win32',
    }
    ev.returnValue = info
  })

  ipc.on('app-get-path', (ev, arg) => {
    ev.returnValue = app.getPath(arg)
  })

  notificationsInitIpc(ipc)
  translationsInitIpc(ipc)
  themesInitIpc(ipc)

  /**
   * https://www.electronjs.org/docs/latest/api/system-preferences#systempreferencesgetmediaaccessstatusmediatype-windows-macos
   */
  ipc.handle('checkMediaAccess', (_ev, mediaType: MediaType) => {
    if (!systemPreferences.getMediaAccessStatus) {
      return new Promise(resolve => {
        resolve('unknown')
      })
    }
    if (mediaType === 'camera') {
      return systemPreferences.getMediaAccessStatus('camera')
    } else if (mediaType === 'microphone') {
      return systemPreferences.getMediaAccessStatus('microphone')
    } else {
      throw new Error('checkMediaAccess: unsupported media type')
    }
  })

  /**
   * https://www.electronjs.org/docs/latest/api/system-preferences#systempreferencesaskformediaaccessmediatype-macos
   */
  ipc.handle(
    'askForMediaAccess',
    (_ev, mediaType: MediaType): Promise<boolean | undefined> => {
      if (systemPreferences.askForMediaAccess) {
        if (mediaType === 'camera') {
          return systemPreferences.askForMediaAccess('camera')
        } else if (mediaType === 'microphone') {
          return systemPreferences.askForMediaAccess('microphone')
        }
      }
      return new Promise(resolve => {
        resolve(undefined)
      })
    }
  )

  ipc.handle('fileChooser', async (_ev, options) => {
    if (!mainWindow.window) {
      throw new Error('window does not exist, this should never happen')
    }
    const returnValue = await dialog.showOpenDialog(mainWindow.window, options)
    mainWindow.window.filePathWhiteList.push(...returnValue.filePaths)
    return returnValue
  })

  let lastSaveDialogLocation: string | undefined = undefined
  ipc.handle(
    'saveFile',
    async (_ev, pathToSource: string, filename: string) => {
      if (!mainWindow.window) {
        throw new Error('window does not exist, this should never happen')
      }

      let base_path = lastSaveDialogLocation || app.getPath('downloads')

      if (!existsSync(base_path)) {
        base_path = app.getPath('downloads')
      }

      const { canceled, filePath } = await dialog.showSaveDialog(
        mainWindow.window,
        {
          defaultPath: join(base_path, filename),
        }
      )

      if (!canceled && filePath) {
        try {
          await copyFile(pathToSource, filePath)
          await markAsDownloaded(filePath)
        } catch (error: any) {
          if (error.code == 'EACCES') {
            dialog.showErrorBox(
              'Permission Error',
              `Cannot write in this folder. You don't have write permission`
            )
          } else {
            dialog.showErrorBox(
              'Unhandled Error',
              `Cannot copy file. Error: ${error}`
            )
          }
        }
        lastSaveDialogLocation = path.dirname(filePath)
      }
    }
  )
  // Mostly a copy-paste of `saveFile` above.
  ipc.handle(
    'saveFiles',
    async (_ev, ...args: Parameters<Runtime['downloadFiles']>) => {
      const files = args[0]

      if (!mainWindow.window) {
        throw new Error('window does not exist, this should never happen')
      }

      let base_path = lastSaveDialogLocation || app.getPath('downloads')

      if (!existsSync(base_path)) {
        base_path = app.getPath('downloads')
      }

      const { canceled, filePaths } = await dialog.showOpenDialog(
        mainWindow.window,
        {
          // As of writing, `saveFiles` is only used for "export attachments".
          title: tx('menu_export_attachments'),
          defaultPath: base_path,
          buttonLabel: tx('save'),
          properties: ['openDirectory', 'createDirectory'],
        }
      )

      if (filePaths.length > 1) {
        log.warn(
          'saveFiles: got multiple paths from the dialog, will use just the first one',
          filePaths
        )
      }

      const dir = filePaths[0]
      if (canceled || !dir) {
        return
      }

      lastSaveDialogLocation = dir

      const promises = files.map(async f => {
        const { pathToSource, filename: _filename } = f
        const filename = path.basename(_filename)
        if (filename !== _filename) {
          log.warn(
            `filename passed to saveFiles by front-end is not just a file name: "${_filename}", sanitized to "${filename}"`
          )
        }

        const { name, ext } = path.parse(filename)

        for (let i = 0; ; i++) {
          const dest = path.join(
            dir,
            i === 0 ? filename : `${name} (${i})${ext}`
          )

          try {
            await copyFile(pathToSource, dest, fs.constants.COPYFILE_EXCL)
            await markAsDownloaded(dest)
            break // success
          } catch (error) {
            if (
              !(error instanceof Error) ||
              !('code' in error) ||
              error.code !== 'EEXIST'
            ) {
              throw error
            }

            // Sanity check, so the loop is not technically potentially endless.
            if (i >= 999_999_999) {
              throw new Error(
                `could not find an unoccupied name for file after ${i} attempts`,
                {
                  cause: error,
                }
              )
            }
          }
        }
      })

      const errors = (await Promise.allSettled(promises))
        .filter(r => r.status !== 'fulfilled')
        .map(r => r.reason)
      if (errors.length !== 0) {
        dialog.showErrorBox(
          'Unhandled Error',
          `Cannot copy files (${errors.length}/${promises.length} failed). Error: ${errors[0]}`
        )
      }
    }
  )

  ipc.handle('get-desktop-settings', async _ev => {
    return DesktopSettings.state
  })

  ipc.handle(
    'set-desktop-setting',
    async (
      _ev,
      key: keyof DesktopSettingsType,
      value: string | number | boolean | undefined
    ) => {
      DesktopSettings.update({ [key]: value })

      if (key === 'minimizeToTray') {
        updateTrayIcon()
      } else if (key === 'contentProtectionEnabled') {
        updateContentProtectionOnAllActiveWindows(Boolean(value))
      } else if (key === 'autostartElectron') {
        try {
          await applyAutostart(Boolean(value))
        } catch (error) {
          log.error('Failed to apply autostart setting', error)
        }
      } else if (key === 'hideMenuBar') {
        mainWindow.applyHideMenuBar(Boolean(value))
        // Refresh menu to update checkbox state when changed from Settings UI
        refresh()
      } else if (key === 'activeTheme') {
        await applyNativeThemeSource(String(value))
      }

      return true
    }
  )

  ipc.handle('get-autostart-state', () => {
    return getAutostartState()
  })

  ipc.handle('app.setBadgeCountAndTrayIconIndicator', (_, count: number) => {
    app.setBadgeCount(count)
    set_has_unread(count !== 0)
    notificationsOnUnreadCountChanged(count)
  })

  ipc.handle('app.writeTempFileFromBase64', (_ev, name, content) =>
    writeTempFileFromBase64(name, content)
  )
  ipc.handle('app.writeTempFile', (_ev, name, content) =>
    writeTempFile(name, content)
  )
  ipc.handle('app.copyFileToInternalTmpDir', (_ev, name, pathToFile) => {
    return copyFileToInternalTmpDir(name, pathToFile)
  })
  ipc.handle('app.removeTempFile', (_ev, path) => removeTempFile(path))
  ipc.handle('app.deleteSticker', (_ev, path) => deleteSticker(path))

  ipc.handle('electron.shell.openExternal', (_ev, url) => {
    if (
      url.toLowerCase().startsWith('http:') ||
      url.toLowerCase().startsWith('https:') ||
      url.toLowerCase().startsWith('mailto:')
    ) {
      shell.openExternal(url)
    } else {
      log.error('tried to open a non http/https/mailto external link', {
        url,
      })
    }
  })

  ipc.handle('shareUrl', (_ev, url: string) => {
    new ShareMenu({ urls: [url] }).popup()
  })

  ipc.handle('electron.shell.openPath', (_ev, path) => {
    // map sandbox path if on Windows
    return shell.openPath(mapPackagePath(path))
  })
  ipc.handle('electron.clipboard.readText', () => {
    return clipboard.readText()
  })
  ipc.handle('electron.clipboard.readImage', async () => {
    for (const item of await clipboard.read()) {
      const type = item.types.find(t => t.startsWith('image/'))
      if (type == undefined) {
        continue
      }

      const blob = await item.getType(type)
      if (!(blob instanceof Blob)) {
        log.warn(
          `clipboard item "${type}" is not a Blob, ignoring this item and proceeding`
        )
        continue
      }

      const base64 = Buffer.from(await blob.arrayBuffer()).toString('base64')
      return `data:${type};base64,${base64}`
    }
    return null
  })
  ipc.handle('electron.clipboard.writeText', (_ev, text) => {
    return clipboard.writeText(text)
  })
  ipc.handle('electron.clipboard.writeImage', (_ev, path) => {
    const png = nativeImage.createFromPath(path).toPNG()
    return clipboard.write([
      new ClipboardItem({
        'image/png': new Blob([new Uint8Array(png)], { type: 'image/png' }),
      }),
    ])
  })

  ipc.handle(
    'saveBackgroundImage',
    async (_ev, file: string, isDefaultPicture: boolean) => {
      const originalFilePath = !isDefaultPicture
        ? file
        : join(htmlDistDir(), 'images/backgrounds/', file)

      const bgDir = join(getConfigPath(), 'background')
      await rm(bgDir, { recursive: true, force: true })
      await mkdir(bgDir, { recursive: true })
      const fileName = `background_${Date.now()}` + extname(originalFilePath)
      const newPath = join(getConfigPath(), 'background', fileName)
      try {
        await copyFile(originalFilePath, newPath)
      } catch (error) {
        log.error('BG-IMG Copy Failed', error)
        throw error
      }
      return `img: ${fileName.replace(/\\/g, '/')}`
    }
  )

  ipc.handle(
    'openMessageHTML',
    async (
      _ev,
      accountId: number,
      messageId: number,
      isContactRequest: boolean,
      subject: string,
      sender: string,
      sentTime: string,
      content: string
    ) => {
      openHtmlEmailWindow(
        accountId,
        messageId,
        isContactRequest,
        subject,
        sender,
        sentTime,
        content
      )
    }
  )

  ipc.handle(
    'startOutgoingVideoCall',
    (
      _ev,
      accountId: number,
      chatId: number,
      param: { startWithCameraEnabled: boolean }
    ) => {
      startOutgoingVideoCall(accountId, chatId, param)
    }
  )
  ipc.handle(
    'openIncomingVideoCallWindow',
    (_ev, ...args: Parameters<Runtime['openIncomingVideoCallWindow']>) => {
      openIncomingVideoCallWindow(...args)
    }
  )
  const stopHandlingIncomingVideoCalls = startHandlingIncomingVideoCalls(
    dcController.jsonrpcRemote
  )

  onInitialized(dcController.jsonrpcRemote)
  // the shutdown function
  return () => {
    stopHandlingIncomingVideoCalls()
    dcController.jsonrpcRemote.rpc.stopIoForAllAccounts()
  }
}

export async function writeTempFileFromBase64(
  name: string,
  content: string
): Promise<string> {
  await mkdir(getTempDir(), { recursive: true })
  const pathToFile = join(getTempDir(), basename(name))
  log.debug(`Writing base64 encoded file ${pathToFile}`)
  await writeFile(pathToFile, Buffer.from(content, 'base64'), 'binary')
  return pathToFile
}

/**
 * this function is only needed to temporarily
 * save a VCard to attach it to a draft message
 * should be removed once composer uses draft
 * message id and set_draft_vcard can be used
 * see https://github.com/deltachat/deltachat-core-rust/pull/5677
 */
export async function writeTempFile(
  name: string,
  content: string
): Promise<string> {
  await mkdir(getTempDir(), { recursive: true })
  const pathToFile = join(getTempDir(), basename(name))
  log.debug(`Writing tmp file ${pathToFile}`)
  await writeFile(pathToFile, Buffer.from(content, 'utf8'), 'binary')
  return pathToFile
}

export async function copyFileToInternalTmpDir(
  fileName: string,
  sourcePath: string
): Promise<string> {
  const sourceFileName = basename(sourcePath)
  const sourceDir = dirname(sourcePath)
  // make sure fileName includes only a file name, no path or whatever
  fileName = basename(normalize(fileName))
  let destinationDir = join(sourceDir, '..', INTERNAL_TMP_DIR_NAME)
  if (sourceFileName !== fileName) {
    // this is the case, when we copy a file that has an identifier
    //  as name (given during the file deduplications process)
    destinationDir = join(destinationDir, sourceFileName)
  }
  await mkdir(destinationDir, { recursive: true })
  const targetPath = join(destinationDir, fileName)
  await copyFile(sourcePath, targetPath)
  await markAsDownloaded(targetPath)
  return targetPath
}

async function removeTempFile(path: string) {
  if (
    path.indexOf(rawApp.getPath('temp')) === -1 ||
    path.indexOf('..') !== -1
  ) {
    log.error(
      'removeTempFile was called with a path that is outside of the temp dir: ',
      path
    )
    throw new Error('Path is outside of the temp folder')
  }
  await rm(path)
}

async function deleteSticker(stickerPath: string) {
  const resolved = normalize(stickerPath)
  const accountsPath = getAccountsPath()
  if (
    !resolved.startsWith(accountsPath + sep) ||
    !resolved.includes('stickers')
  ) {
    log.error(
      'deleteSticker was called with a path outside of the accounts dir: ',
      stickerPath
    )
    throw new Error('Invalid sticker path')
  }
  await shell.trashItem(resolved)
}
