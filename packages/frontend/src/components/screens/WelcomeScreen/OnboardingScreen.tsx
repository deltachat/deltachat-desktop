import React from 'react'
import classNames from 'classnames'

import AlternativeSetupsDialog from './AlternativeSetupsDialog'
import Button from '../../Button'
import Icon from '../../Icon'
import useDialog from '../../../hooks/dialog/useDialog'
import useTranslationFunction from '../../../hooks/useTranslationFunction'
import { DialogBody, DialogContent, DialogHeader } from '../../Dialog'
import { useLanguageSelection } from '../../LanguageSelector/useLanguageSelection'

import styles from './styles.module.scss'

type Props = {
  onExitWelcomeScreen: () => Promise<void>
  onNextStep: () => void
  onUnSelectAccount: () => Promise<void>
  onClose: () => Promise<void>
  selectedAccountId: number
  hasConfiguredAccounts: boolean
}

/**
 * Sub component of WelcomeScreen shows the choice
 * to create a new account or to use an existing one
 */

export default function OnboardingScreen(props: Props) {
  const tx = useTranslationFunction()
  const { openDialog } = useDialog()
  // everything shown here uses the i18n context,
  // so no reload is needed for a new language
  const languageSelection = useLanguageSelection({ reload: false })

  const onAlreadyHaveAccount = () => {
    openDialog(AlternativeSetupsDialog, {
      selectedAccountId: props.selectedAccountId,
    })
  }

  const onSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    props.onNextStep()
  }

  return (
    <>
      <DialogHeader
        onClose={props.hasConfiguredAccounts ? props.onClose : undefined}
        title={
          props.hasConfiguredAccounts
            ? tx('add_account')
            : tx('welcome_desktop')
        }
      />
      <DialogBody>
        <DialogContent>
          <form onSubmit={onSubmit}>
            <div className={styles.welcomeScreenSection}>
              <img
                className={styles.welcomeScreenImage}
                src='./images/intro1.png'
              />
              <p className={styles.welcomeScreenTitle}>
                {tx('welcome_chat_over_email')}
              </p>
            </div>
            <div className={styles.welcomeScreenButtonGroup}>
              <Button
                type='submit'
                className={styles.welcomeScreenButton}
                styling='primary'
                data-testid='create-account-button'
              >
                {tx('onboarding_create_instant_account')}
              </Button>
              <Button
                className={styles.welcomeScreenButton}
                onClick={onAlreadyHaveAccount}
                data-testid='have-account-button'
              >
                {tx('onboarding_alternative_logins')}
              </Button>
              {/* only show language selector here on first onboarding */}
              {!props.hasConfiguredAccounts && languageSelection && (
                <Button
                  className={classNames(
                    styles.welcomeScreenButton,
                    styles.welcomeScreenLanguageButton
                  )}
                  styling='borderless'
                  onClick={languageSelection.openLanguageDialog}
                  aria-label={`${tx('pref_language')}: ${languageSelection.currentLanguageName}`}
                >
                  <Icon icon='language' coloring='currentColor' size={14} />
                  {languageSelection.currentLanguageName}
                  <Icon
                    icon='chevron-right'
                    coloring='currentColor'
                    size={14}
                    className={styles.languageChevron}
                  />
                </Button>
              )}
            </div>
            <br /> {/* space after buttons */}
          </form>
        </DialogContent>
      </DialogBody>
    </>
  )
}
