import React, { useLayoutEffect, useRef, useState } from 'react'

import Dialog from '../../Dialog'
import ImageBackdrop from '../../ImageBackdrop'
import InstantOnboardingScreen from './InstantOnboardingScreen'
import OnboardingScreen from './OnboardingScreen'
import useInstantOnboarding from '../../../hooks/useInstantOnboarding'
import { getConfiguredAccounts } from '../../../backend/account'
import { BackendRemote, EffectfulBackendActions } from '../../../backend-com'
import useDialog from '../../../hooks/dialog/useDialog'
import AlertDialog from '../../dialogs/AlertDialog'
import { unknownErrorToString } from '@deltachat-desktop/shared/unknownErrorToString'
import { getLogger } from '@deltachat-desktop/shared/logger'

const log = getLogger('renderer/components/WelcomeScreen')

type Props = {
  selectedAccountId: number
  onUnSelectAccount: () => Promise<void>
  onExitWelcomeScreen: () => Promise<void>
}

/**
 * Welcomescreen is shown to users when they start the app
 * for the first time or when they have no configured accounts
 */

export default function WelcomeScreen({ selectedAccountId, ...props }: Props) {
  const {
    resetInstantOnboarding,
    showInstantOnboarding,
    startInstantOnboardingFlow,
  } = useInstantOnboarding()
  const [hasConfiguredAccounts, setHasConfiguredAccounts] = useState(false)
  const { openDialog } = useDialog()
  const isClosingRef = useRef(false)

  useLayoutEffect(() => {
    // On a fresh DC start we will not have any yet.
    const checkAccounts = async () => {
      const accounts = await getConfiguredAccounts()
      if (accounts.length > 0) {
        setHasConfiguredAccounts(true)
      }
    }

    checkAccounts()
  }, [])

  /**
   * cancel the account creation process and call
   * onExitWelcomeScreen
   */
  const onClose = async () => {
    // Removing the account can take several seconds (core retries),
    // during which further clicks or Escape presses must be ignored.
    if (isClosingRef.current) {
      return
    }
    isClosingRef.current = true
    try {
      let removeError: unknown
      try {
        const acInfo = await BackendRemote.rpc.getAccountInfo(selectedAccountId)
        if (acInfo.kind === 'Unconfigured') {
          await props.onUnSelectAccount()
          await EffectfulBackendActions.removeAccount(selectedAccountId)
        }
      } catch (error) {
        // Leaving must not depend on the removal: e.g. on Windows the account
        // folder can be locked, and staying here would leave the user stuck
        // without any selected account.
        log.error('failed to remove unconfigured account', error)
        removeError = error
      }
      await props.onExitWelcomeScreen()
      if (removeError !== undefined) {
        openDialog(AlertDialog, {
          message: unknownErrorToString(removeError),
          cb: () => {},
        })
      }
    } finally {
      isClosingRef.current = false
    }
  }

  return (
    <ImageBackdrop variant='welcome'>
      <Dialog
        fixed
        width={400}
        canEscapeKeyClose={hasConfiguredAccounts}
        backdropDragAreaOnTauriRuntime
        canOutsideClickClose={false}
        onClose={onClose}
        dataTestid='onboarding-dialog'
        allowDefaultFocus={true}
      >
        {!showInstantOnboarding ? (
          <OnboardingScreen
            onNextStep={() => startInstantOnboardingFlow()}
            selectedAccountId={selectedAccountId}
            hasConfiguredAccounts={hasConfiguredAccounts}
            onClose={onClose}
            {...props}
          />
        ) : (
          <InstantOnboardingScreen
            selectedAccountId={selectedAccountId}
            onCancel={() => resetInstantOnboarding()}
          />
        )}
      </Dialog>
    </ImageBackdrop>
  )
}
