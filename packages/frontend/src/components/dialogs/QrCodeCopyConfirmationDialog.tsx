import React from 'react'

import Dialog, {
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  FooterActionButton,
  FooterActions,
} from '../Dialog'
import Button from '../Button'
import MailtoDialog from './MailtoDialog'
import { runtime } from '@deltachat-desktop/runtime-interface'
import useDialog from '../../hooks/dialog/useDialog'
import useToast from '../../hooks/useToast'
import useTranslationFunction from '../../hooks/useTranslationFunction'

import type { DialogProps } from '../../contexts/DialogContext'

type Props = {
  message: string
  content: string
  /** called after the content was copied, forwarded or sent, e.g. to close the parent dialog */
  doneCb?: () => void
  cancelCb?: () => void
}

export default function QrCodeCopyConfirmationDialog({
  onClose,
  message,
  content,
  doneCb,
  cancelCb,
}: DialogProps & Props) {
  const tx = useTranslationFunction()
  const { openDialog } = useDialog()
  const showToast = useToast()

  const onDone = () => {
    doneCb && doneCb()
    onClose()
  }

  const onCopy = async () => {
    await runtime.writeClipboardText(content)
    showToast(tx('copied_to_clipboard'))
    onDone()
  }

  const onForward = () => {
    onDone()
    openDialog(MailtoDialog, { messageText: content })
  }

  const onEmail = () => {
    runtime.openLink(`mailto:?body=${encodeURIComponent(content)}`)
    onDone()
  }

  const onCancel = () => {
    cancelCb && cancelCb()
    onClose()
  }

  return (
    <Dialog
      onClose={onClose}
      canEscapeKeyClose={true}
      canOutsideClickClose={true}
    >
      <DialogHeader title={tx('share_invite_link')} />
      <DialogBody>
        <DialogContent>
          <p>{message}</p>
          <div className='copy-content-preview'>{content}</div>
          <div className='share-invite-link-buttons'>
            <Button onClick={onCopy} data-testid='confirm-qr-code'>
              {tx('menu_copy_to_clipboard')}
            </Button>
            <Button onClick={onForward}>{tx('forward_via_deltachat')}</Button>
            <Button onClick={onEmail}>{tx('send_via_email')}</Button>
            {runtime.shareText && runtime.getRuntimeInfo().isMac && (
              <Button onClick={() => runtime.shareText?.(content)}>
                {tx('share_via_other_apps')}
              </Button>
            )}
          </div>
        </DialogContent>
      </DialogBody>
      <DialogFooter>
        <FooterActions>
          <FooterActionButton onClick={onCancel}>
            {tx('close')}
          </FooterActionButton>
        </FooterActions>
      </DialogFooter>
    </Dialog>
  )
}
