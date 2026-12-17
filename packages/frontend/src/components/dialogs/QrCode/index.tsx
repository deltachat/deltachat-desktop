import React, { useState, useRef, useLayoutEffect, useCallback } from 'react'
import classNames from 'classnames'

import Dialog, {
  DialogBody,
  DialogContent,
  DialogFooter,
  FooterActions,
} from '../../Dialog'
import FooterActionButton from '../../Dialog/FooterActionButton'
import { QrReader, QrCodeScanRef } from '../../QrReader'

import { BackendRemote } from '../../../backend-com'
import { getLogger } from '@deltachat-desktop/shared/logger'

import useContextMenu from '../../../hooks/useContextMenu'
import useProcessQr from '../../../hooks/useProcessQr'
import useTranslationFunction from '../../../hooks/useTranslationFunction'
import { selectedAccountId } from '../../../ScreenController'

import useDialog from '../../../hooks/dialog/useDialog'
import type { DialogProps } from '../../../contexts/DialogContext'
import useAlertDialog from '../../../hooks/dialog/useAlertDialog'
import useToast from '../../../hooks/useToast'
import QrCodeCopyConfirmationDialog from '../QrCodeCopyConfirmationDialog'
import { useRpcFetch } from '../../../hooks/useFetch'
import { SCAN_CONTEXT_TYPE } from '../../../hooks/useProcessQr'

import styles from './styles.module.scss'

const log = getLogger('renderer/dialogs/QrCode')

export const qrDialogClassName = styles.qrDialog

type Props = {
  selectScan?: true
  qrCode: string
  scanContext: SCAN_CONTEXT_TYPE
}

/**
 * dialog showing 2 components in two tabs:
 * one that displays a qr code and one that
 * provides a QR code reader
 */
export default function QrCode({
  selectScan,
  qrCode,
  scanContext,
  onClose,
}: Props & DialogProps) {
  const tx = useTranslationFunction()
  const [showQrCode, setShowQrCode] = useState(!selectScan)

  const displaynameFetch = useRpcFetch(
    BackendRemote.rpc.getConfig,
    window.__selectedAccountId
      ? [window.__selectedAccountId, 'displayname']
      : null
  )
  if (displaynameFetch?.result?.ok === false) {
    log.error(displaynameFetch.result.err)
  }
  const selfName =
    (displaynameFetch?.result?.ok ? displaynameFetch.result.value : null) ||
    tx('unnamed')

  return (
    <Dialog
      onClose={onClose}
      dataTestid='qr-dialog'
      noTopPadding
      className={qrDialogClassName}
    >
      <div className='qr-code-switch'>
        <button
          type='button'
          className={classNames({ active: showQrCode })}
          onClick={() => setShowQrCode(true)}
          data-testid='qr-show'
        >
          {tx('qrshow_title')}
        </button>
        <button
          type='button'
          className={classNames({ active: !showQrCode })}
          onClick={() => setShowQrCode(false)}
          data-testid='show-qr-scan'
        >
          {tx('qrscan_title')}
        </button>
      </div>
      {showQrCode && (
        <QrCodeShowQrInner
          description={
            displaynameFetch?.loading
              ? ''
              : tx('qrshow_join_contact_hint', [selfName])
          }
          qrCode={qrCode}
          onClose={onClose}
        />
      )}
      {!showQrCode && (
        <QrCodeScanQrInner onClose={onClose} scanContext={scanContext} />
      )}
    </Dialog>
  )
}

export function QrCodeShowQrInner({
  qrCode,
  description,
  onClose,
}: {
  qrCode: string
  description: string
  onClose: () => void
}) {
  const tx = useTranslationFunction()
  const { openDialog } = useDialog()
  const showToast = useToast()

  const onCopy = () => {
    // Pop up confirmation dialog when clicked instead of copying the link directly
    openDialog(QrCodeCopyConfirmationDialog, {
      message: tx('share_invite_link_explain'),
      content: qrCode,
      copyCb: () => {
        showToast(tx('copied_to_clipboard'))
        onClose()
      },
      // no cancelCb; skip closing the window, maybe the user wants to use the QR code after all
    })
  }

  const accountId = selectedAccountId()
  const qrCodeSvgFetch = useRpcFetch(BackendRemote.rpc.createQrSvg, [
    accountId,
    qrCode,
  ])
  const qrCodeSVG = qrCodeSvgFetch.result?.ok
    ? qrCodeSvgFetch.result.value
    : null

  const [svgUrl, setSvgUrl] = useState<string | undefined>(undefined)
  const svgUrlRef = useRef(svgUrl)

  useLayoutEffect(() => {
    if (qrCodeSVG) {
      try {
        const url = URL.createObjectURL(
          new Blob([qrCodeSVG], { type: 'image/svg+xml' })
        )
        // setState inside an effect is needed here since
        // Blob URL creation requires an effect for cleanup
        // and another render is needed to display the QR code image
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setSvgUrl(url)
        svgUrlRef.current = url
        return () => URL.revokeObjectURL(url)
      } catch (error) {
        setSvgUrl(undefined)
        log.error('error creating blob url for qrcode', error)
        log.info('loading svg failed, falling back to old rendering method')
        // TODO is this error handling needed?
      }
    }
  }, [qrCodeSVG])

  const processQr = useProcessQr()

  const imageContextMenu = useContextMenu([
    {
      label: tx('withdraw_qr_code'),
      action: () =>
        processQr(
          accountId,
          qrCode,
          SCAN_CONTEXT_TYPE.DEFAULT, // no need to set a specific context here
          onClose
        ),
      dataTestid: 'withdraw-qr-code',
    },
    {
      label: tx('menu_copy_image_to_clipboard'),
      action: async () => {
        if (svgUrlRef.current) {
          const img = document.createElement('img')
          img.src = svgUrlRef.current
          // wait for image to load
          await new Promise(resolve => {
            img.onload = resolve
          })
          const canvas = document.createElement('canvas')
          canvas.height = 512
          canvas.width = 512
          const context = canvas.getContext('2d')
          context?.drawImage(img, 0, 0, canvas.width, canvas.height)
          canvas.toBlob(function (blob) {
            if (blob) {
              const item = new ClipboardItem({ 'image/png': blob })
              navigator.clipboard.write([item])
            }
          }, 'image/png')
        }
      },
    },
  ])

  return (
    <>
      <DialogBody className={styles.showQrBody}>
        <DialogContent className={styles.showQrContent} allowTopPadding>
          <p className={styles.description}>{description}</p>
          {svgUrl ? (
            <img
              className={styles.qrImage}
              src={svgUrl}
              alt={tx('qr_code')}
              onContextMenu={imageContextMenu}
              aria-haspopup='menu'
              tabIndex={0}
              data-testid='qr-code-image'
            />
          ) : (
            <div className={styles.qrImage} />
          )}
          <p className={styles.cantScan}>
            {tx('qrshow_cant_scan_code')}
            <br />
            <button
              type='button'
              className={styles.copyLinkButton}
              onClick={onCopy}
              data-testid='copy-qr-code'
            >
              {tx('share_invite_link')}
            </button>
          </p>
        </DialogContent>
      </DialogBody>
      <DialogFooter>
        <FooterActions>
          <FooterActionButton onClick={onClose} data-testid='close'>
            {tx('close')}
          </FooterActionButton>
        </FooterActions>
      </DialogFooter>
    </>
  )
}

export function QrCodeScanQrInner({
  onClose,
  scanContext,
}: React.PropsWithChildren<{
  onClose: () => void
  scanContext: SCAN_CONTEXT_TYPE
}>) {
  const tx = useTranslationFunction()
  const accountId = selectedAccountId()
  const processQr = useProcessQr()
  const processingQrCode = useRef(false)
  const openAlertDialog = useAlertDialog()
  const qrReaderRef = useRef<QrCodeScanRef | null>(null)

  const onDone = useCallback(() => {
    onClose()
    processingQrCode.current = false
  }, [onClose])

  const handleError = useCallback(
    (error: any) => {
      const errorMessage = error?.message || error.toString()
      openAlertDialog({
        message: `${tx('qrscan_failed')} ${errorMessage}`,
      })
    },
    [openAlertDialog, tx]
  )
  const handleScan = useCallback(
    async (data: string) => {
      if (data && !processingQrCode.current) {
        processingQrCode.current = true
        try {
          await processQr(accountId, data, scanContext, onDone)
        } catch (error: any) {
          log.errorWithoutStackTrace('QrReader process error: ', error)
          handleError(error)
        }
        processingQrCode.current = false
      } else if (processingQrCode.current === true) {
        log.debug('Already processing a qr code')
      }
    },
    [accountId, processQr, onDone, handleError, scanContext]
  )

  const pasteClipboard = useCallback(async () => {
    if (qrReaderRef.current) {
      qrReaderRef.current.handlePasteFromClipboard()
    }
  }, [])

  return (
    <>
      <DialogBody>
        <QrReader
          onScanSuccess={handleScan}
          onError={handleError}
          ref={qrReaderRef}
        />
      </DialogBody>
      <DialogFooter>
        <FooterActions align='spaceBetween'>
          <FooterActionButton onClick={pasteClipboard} data-testid='paste'>
            {tx('global_menu_edit_paste_desktop')}
          </FooterActionButton>
          <FooterActionButton onClick={onClose} data-testid='close'>
            {tx('close')}
          </FooterActionButton>
        </FooterActions>
      </DialogFooter>
    </>
  )
}
