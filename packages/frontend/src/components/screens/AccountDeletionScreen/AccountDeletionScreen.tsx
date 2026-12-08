import React, { Component, useEffect, useRef, useState } from 'react'
import useTranslationFunction from '../../../hooks/useTranslationFunction'
import { filesize } from 'filesize'

import Dialog, {
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  FooterActionButton,
  FooterActions,
} from '../../Dialog'

import styles from './styles.module.scss'
import { T } from '@deltachat/jsonrpc-client'
import { BackendRemote } from '../../../backend-com'
import { Screens } from '../../../ScreenController'
import { avatarInitial } from '@deltachat-desktop/shared/avatarInitial'
import { getLogger } from '@deltachat-desktop/shared/logger'
import ImageBackdrop from '../../ImageBackdrop'
import { runtime } from '@deltachat-desktop/runtime-interface'
import { unknownErrorToString } from '@deltachat-desktop/shared/unknownErrorToString'
import useDialog from '../../../hooks/dialog/useDialog'
import AlertDialog from '../../dialogs/AlertDialog'

const log = getLogger('AccountDeletionScreen')

export default function AccountDeletionScreen({
  selectedAccountId,
  onDeleteAccount,
}: {
  selectedAccountId: number
  onDeleteAccount: (accountId: number) => Promise<void>
}) {
  const tx = useTranslationFunction()
  const { openDialog } = useDialog()

  const [accountInfo, setAccountInfo] = useState<null | T.Account>()
  const [selfstatus, setSelfstatus] = useState<string | null>(null)

  useEffect(() => {
    BackendRemote.rpc.getAccountInfo(selectedAccountId).then(setAccountInfo)
  }, [selectedAccountId])

  useEffect(() => {
    if (!accountInfo || accountInfo.kind !== 'Configured') return
    BackendRemote.rpc
      .getConfig(selectedAccountId, 'selfstatus')
      .then(status => setSelfstatus(status || null))
  }, [selectedAccountId, accountInfo])

  // The removal can take several seconds (core retries). Meanwhile further
  // clicks must be ignored, and cancelling is no longer possible because
  // the account is already unselected.
  const isDeletingRef = useRef(false)

  const onDelete = async () => {
    if (isDeletingRef.current) {
      return
    }
    isDeletingRef.current = true
    try {
      await onDeleteAccount(selectedAccountId)
    } catch (error) {
      log.error('failed to remove account', error)
      openDialog(AlertDialog, {
        message: unknownErrorToString(error),
        cb: () => {},
      })
    } finally {
      isDeletingRef.current = false
    }
  }

  const onCancel = () => {
    if (!accountInfo || isDeletingRef.current) {
      return
    }
    if (accountInfo.kind === 'Configured') {
      window.__changeScreen(Screens.Main)
    } else {
      window.__changeScreen(Screens.Welcome)
    }
  }

  return (
    <div className={styles.AccountDeletionScreen}>
      <ImageBackdrop variant='deletion'>
        <Dialog
          canEscapeKeyClose={true}
          backdropDragAreaOnTauriRuntime
          fixed={true}
          onClose={onCancel}
          width={400}
          dataTestid='account-deletion-dialog'
        >
          <DialogHeader
            onClickBack={accountInfo ? onCancel : undefined}
            title={tx('delete_account')}
          />
          <DialogBody>
            <DialogContent>
              <p>{tx('delete_account_ask')}</p>
              {accountInfo?.kind == 'Configured' && (
                <div className={styles.accountCard}>
                  <div className={styles.avatar}>
                    {accountInfo.profileImage ? (
                      <img
                        className={styles.content}
                        src={runtime.transformBlobURL(accountInfo.profileImage)}
                      />
                    ) : (
                      <div
                        className={styles.content}
                        style={{ backgroundColor: accountInfo.color }}
                      >
                        {avatarInitial(
                          accountInfo.displayName || tx('unnamed')
                        )}
                      </div>
                    )}
                  </div>
                  <div className={styles.accountName}>
                    <div>
                      <b>{accountInfo.displayName || tx('unnamed')}</b>
                    </div>
                    <div>
                      {accountInfo.privateTag ||
                        (selfstatus ? selfstatus.split('\n')[0] : null)}
                    </div>
                    <div>
                      <div className={styles.accountSize}>
                        <AccountSize accountId={accountInfo.id} />
                      </div>
                    </div>
                  </div>
                </div>
              )}
              <p>
                {accountInfo &&
                  tx(
                    'delete_account_explain_with_name',
                    accountInfo.kind === 'Configured'
                      ? accountInfo.displayName || tx('unnamed')
                      : tx('unconfigured_account')
                  )}
              </p>
            </DialogContent>
          </DialogBody>
          <DialogFooter>
            <FooterActions>
              <FooterActionButton
                onClick={() => onCancel()}
                data-testid='cancel-delete-account'
              >
                {tx('cancel')}
              </FooterActionButton>
              <FooterActionButton
                styling='danger'
                onClick={onDelete}
                data-testid='delete-account'
              >
                {tx('delete')}
              </FooterActionButton>
            </FooterActions>
          </DialogFooter>
        </Dialog>
      </ImageBackdrop>
    </div>
  )
}

class AccountSize extends Component<{ accountId: number }, { size?: string }> {
  wasDestroyed = false
  state = { size: undefined }

  async update() {
    const bytes = await BackendRemote.rpc
      .getAccountFileSize(this.props.accountId)
      .catch(log.error.bind(log))
    if (!this.wasDestroyed) {
      this.setState({ size: bytes !== undefined ? filesize(bytes) : undefined })
    }
  }

  componentDidMount(): void {
    this.update()
  }

  componentWillUnmount(): void {
    this.wasDestroyed = true
  }

  render(): React.ReactNode {
    return <span>{this.state.size || '?'}</span>
  }
}
