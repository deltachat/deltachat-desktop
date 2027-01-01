import { createWriteStream } from 'fs'
import { join } from 'path'
import { readdir, lstat, unlink } from 'fs/promises'
import { stdout, stderr } from 'process'
import { getLogger, LogHandlerFunction } from './logger.js'

stdout.on('error', () => {})
stderr.on('error', () => {})
// ^ Without this, the app will run into infinite exceptions
// when it can't write to stdout or stderr

function generateLogFileName(logsDir: string) {
  const d = new Date()
  function pad(number: number) {
    return number < 10 ? '0' + number : number
  }
  const fileName = [
    `${d.getFullYear()}-`,
    `${pad(d.getMonth() + 1)}-`,
    `${pad(d.getDate())}-`,
    `${pad(d.getHours())}-`,
    `${pad(d.getMinutes())}-`,
    `${pad(d.getSeconds())}`,
    '.log',
  ].join('')
  return join(logsDir, fileName)
}

function formatLine(
  timestamp: string,
  channel: string,
  level: string,
  values: any[]
) {
  const line = [timestamp, fillString(channel, 22), level].concat(
    values.map(value => {
      try {
        return JSON.stringify(value)
      } catch {
        return '[unserializable]'
      }
    })
  )
  return `${line.join('\t')}\n`
}

const RETRY_INTERVAL_MS = 10_000

/**
 * Never throws or emits unhandled errors when the logfile can't be written.
 *
 * A failed write (e.g. disk full) destroys the underlying stream.
 * Lines logged until `RETRY_INTERVAL_MS` has passed are dropped,
 * then the file is reopened in append mode,
 * so logging resumes once the problem is resolved.
 */
export function createLogHandler(logsDir: string) {
  const fileName = generateLogFileName(logsDir)
  let failedAt: number | null = null
  let droppedLines = 0
  let ended = false

  const open = (flags: 'w' | 'a') => {
    const newStream = createWriteStream(fileName, { flags })
    newStream.on('error', err => {
      if (failedAt === null) {
        // eslint-disable-next-line no-console
        console.error(
          `Failed to write to logfile (${fileName}), retrying in ${RETRY_INTERVAL_MS}ms:`,
          err.message
        )
      }
      failedAt = Date.now()
    })
    return newStream
  }

  let stream = open('w')

  const write = (line: string) => {
    if (failedAt !== null) {
      if (Date.now() - failedAt < RETRY_INTERVAL_MS) {
        droppedLines++
        return
      }
      failedAt = null
      stream = open('a')
      // Lines that were buffered in the stream when it failed are lost
      // without being counted, hence "at least".
      // The leading newline terminates a line that was only partially written.
      const reported = droppedLines
      stream.write(
        '\n' +
          formatLine(new Date().toISOString(), 'logger', 'WARNING', [
            [],
            `Could not write to logfile, at least ${reported} log lines were dropped`,
          ]),
        err => {
          if (!err) {
            droppedLines -= reported
          }
        }
      )
    }
    if (stream.destroyed) {
      // a write failed, the 'error' event is about to be emitted
      droppedLines++
      return
    }
    stream.write(line)
  }

  // eslint-disable-next-line no-console
  console.log(`Logfile: ${fileName}`)
  return {
    /**
     * Internal log handler. Do not call directly!
     * @param channel The part/module where the message was logged from, e.g. 'main/deltachat'
     * @param level DEBUG, INFO, WARNING, ERROR or CRITICAL
     * @param stacktrace Stack trace if WARNING, ERROR or CRITICAL
     * @param ...args Variadic parameters. Stringified before logged to file
     */
    log: ((
      channel: string,
      level: string,
      stacktrace: any[],
      ...args: any[]
    ) => {
      if (!ended) {
        write(
          formatLine(new Date().toISOString(), channel, level, [
            stacktrace,
            ...args,
          ])
        )
      } else {
        // eslint-disable-next-line no-console
        console.warn('tried to log something after logger shut down', {
          channel,
          level,
          args,
          stacktrace,
        })
      }
    }) as LogHandlerFunction,
    end: () => {
      ended = true
      stream.end()
    },
    logFilePath: () => fileName,
  }
}
export type LogHandler = ReturnType<typeof createLogHandler>

export async function cleanupLogFolder(logsDir: string) {
  const log = getLogger('logger/log-cleanup')

  const logDirContent = await readdir(logsDir)
  const filesWithDates = await Promise.all(
    logDirContent.map(async logFileName => ({
      filename: logFileName,
      mtime: (await lstat(join(logsDir, logFileName))).mtime.getTime(),
    }))
  )

  const sortedFiles = filesWithDates.sort((a, b) => a.mtime - b.mtime)

  if (sortedFiles.length > 10) {
    // remove latest 10 logs from list
    sortedFiles.splice(sortedFiles.length - 11)

    const fileCount = await Promise.all(
      sortedFiles.map(({ filename }) => unlink(join(logsDir, filename)))
    )

    log.info(`Successfuly deleted ${fileCount.length} old logfiles`)
  } else {
    log.debug('Nothing to do (not more than 10 logfiles to delete)')
  }
}

function fillString(string: string, n: number) {
  if (string.length < n) {
    return string + ' '.repeat(n - string.length)
  }
  return string
}
