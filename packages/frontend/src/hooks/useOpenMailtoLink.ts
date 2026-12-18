import { useCallback } from 'react'

import MailtoDialog from '../components/dialogs/MailtoDialog'
import EstablishEncryptionDialog from '../components/dialogs/EstablishEncryptionDialog'
import useAlertDialog from './dialog/useAlertDialog'
import useDialog from './dialog/useDialog'
import useTranslationFunction from './useTranslationFunction'
import { getLogger } from '@deltachat-desktop/shared/logger'
import { parseMailto } from '@deltachat-desktop/shared/parse_mailto'

const log = getLogger('renderer/hooks/useOpenMailtoLink')

/**
 * Handles `mailto:` links.
 *
 * If the link contains a subject and / or body, the user is asked to select
 * a chat in which a draft message is created.
 *
 * The email address of the link is ignored, as an email address alone is not
 * enough to start an encrypted chat. If the link contains nothing but an
 * address, the user is told how to establish encryption.
 */
export default function useOpenMailtoLink() {
  const openAlertDialog = useAlertDialog()
  const tx = useTranslationFunction()
  const { openDialog } = useDialog()

  return useCallback(
    async (url: string) => {
      log.debug('processing mailto url:', url)

      try {
        const mailto = parseMailto(url)

        const messageText = mailto.subject
          ? mailto.subject + (mailto.body ? '\n\n' + mailto.body : '')
          : mailto.body

        if (messageText) {
          openDialog(MailtoDialog, { messageText })
        } else if (mailto.to) {
          openDialog(EstablishEncryptionDialog)
        }
      } catch (error) {
        log.error('mailto decoding error', error)

        await openAlertDialog({
          message: tx('mailto_link_could_not_be_decoded', url),
        })
      }
    },
    [openAlertDialog, openDialog, tx]
  )
}
