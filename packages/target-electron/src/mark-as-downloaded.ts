import { writeFile } from 'fs/promises'
import { execFile } from 'child_process'
import { promisify } from 'util'
import { platform } from 'os'

import { getLogger } from '@deltachat-desktop/shared/logger.js'
import { appName } from '@deltachat-desktop/shared/constants.js'

const log = getLogger('main/mark-as-downloaded')

const execFileAsync = promisify(execFile)

/**
 * Marks a file that holds received content as downloaded from the internet,
 * so that the OS applies its own checks when the file is opened:
 * Windows SmartScreen and Office Protected View ("Mark of the Web"),
 * macOS Gatekeeper (quarantine attribute).
 * Linux has no equivalent, there this does nothing.
 *
 * Errors are logged and not thrown, because some file systems
 * (e.g. FAT/exFAT on Windows) cannot hold the mark.
 */
export async function markAsDownloaded(filePath: string): Promise<void> {
  try {
    if (platform() === 'win32') {
      // ZoneId 3 = Internet zone
      await writeFile(
        `${filePath}:Zone.Identifier`,
        '[ZoneTransfer]\r\nZoneId=3\r\n'
      )
    } else if (platform() === 'darwin') {
      // format: flags;hex unix timestamp;agent name;event uuid (optional)
      const timestamp = Math.floor(Date.now() / 1000).toString(16)
      await execFileAsync('/usr/bin/xattr', [
        '-w',
        'com.apple.quarantine',
        `0081;${timestamp};${appName};`,
        filePath,
      ])
    }
  } catch (error) {
    log.warn('could not mark file as downloaded', filePath, error)
  }
}
