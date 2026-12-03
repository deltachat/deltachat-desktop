import React, { useContext } from 'react'
import styles from './styles.module.scss'
import useTranslationFunction from '../../hooks/useTranslationFunction'
import { MediaPlayerMutexContext } from '../../contexts/MediaPlayerMutexContext'
import Icon from '../Icon'
import {
  NextVoiceMessagePlayerContext,
  type AudioMessageInfo,
} from '../../contexts/NextVoiceMessagePlayerContext'
import { useRpcFetch } from '../../hooks/useFetch'
import { BackendRemote } from '../../backend-com'
import useMessage from '../../hooks/chat/useMessage'
import { selectedAccountId } from '../../ScreenController'
import { saveLastChatId } from '../../backend/chat'
import { getAuthorName } from '../message/Message'

export function GlobalVoiceMessagePlayer() {
  const tx = useTranslationFunction()

  const mediaPlayerMutexCtx = useContext(MediaPlayerMutexContext)
  const nextVoiceMessagePlayerCtx = useContext(NextVoiceMessagePlayerContext)

  if (mediaPlayerMutexCtx.currentSrc == null) {
    return null
  }

  return (
    <section className={styles.root} aria-label={tx('audio')}>
      {nextVoiceMessagePlayerCtx.currMessage != null && (
        <SenderButton currMessage={nextVoiceMessagePlayerCtx.currMessage} />
      )}
      <div
        className={styles.audioElContainer}
        ref={el => {
          if (el == undefined) {
            return
          }
          // Don't append if already appended.
          // Otherwise the submenus of the audio element would close,
          // e.g. "playback rate".
          if (el.contains(mediaPlayerMutexCtx.audioElement)) {
            return
          }
          el.append(mediaPlayerMutexCtx.audioElement)
        }}
      />
      <button
        className={styles.closeButton}
        type='button'
        aria-label={tx('close')}
        onClick={() => {
          mediaPlayerMutexCtx.stop()
          // Functionality-wise this is not necessary, but let's do it
          // for good measure.
          nextVoiceMessagePlayerCtx.setCurrMessage(null)
        }}
      >
        <Icon className={styles.closeButtonIcon} icon={'cross'} size={26} />
      </button>
    </section>
  )
}

function SenderButton({ currMessage }: { currMessage: AudioMessageInfo }) {
  const tx = useTranslationFunction()
  const { jumpToMessage } = useMessage()

  const { accountId, chatId, messageId } = currMessage
  const messageFetch = useRpcFetch(BackendRemote.rpc.getMessage, [
    accountId,
    messageId,
  ])
  const message = messageFetch.result?.ok ? messageFetch.result.value : null

  const showInChat = async () => {
    if (accountId === selectedAccountId()) {
      jumpToMessage({
        accountId,
        msgId: messageId,
        msgChatId: chatId,
        focus: false,
        scrollIntoViewArg: { block: 'center' },
      })
      return
    }

    // `selectAccount` opens the last used chat of the account,
    // so make that the chat of the message.
    await saveLastChatId(accountId, chatId)
    await window.__selectAccount(accountId)
    window.__internal_jump_to_message_asap = {
      accountId,
      chatId,
      jumpToMessageArgs: [
        {
          msgId: messageId,
          focus: false,
          scrollIntoViewArg: { block: 'center' },
        },
      ],
    }
    window.__internal_check_jump_to_message?.()
  }

  return (
    <button
      type='button'
      className={styles.senderButton}
      title={tx('show_in_chat')}
      onClick={showInChat}
    >
      {message != null &&
        getAuthorName(message.sender.displayName, message.overrideSenderName)}
    </button>
  )
}
