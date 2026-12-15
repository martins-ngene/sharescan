import { getSharedPayloads, clearSharedPayloads } from 'expo-sharing'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { parseSharedText, shortAddress, type Verdict } from '@sharescan/sdk'
import { useCallback, useEffect, useRef, useState } from 'react'
import { BackHandler, Platform, StyleSheet, View } from 'react-native'
import { StatusBar } from 'expo-status-bar'
import { withDeviceClient } from '../features/api/device-client'
import { Sheet } from '../features/main/sheet'
import { Copy, colors } from '../features/main/ui'
import { FlagAction, SellAction } from '../features/main/wallet-actions'
import { ScanError } from '../features/scan/scan-error'
import { SharedProgress } from '../features/scan/shared-progress'
import { VerdictContent } from '../features/scan/verdict-content'
import { haptic } from '../features/motion/haptics'

export default function Shared() {
  const { delivery } = useLocalSearchParams<{ delivery?: string }>()
  return <ShareDelivery key={delivery ?? 'direct'} native={!!delivery} />
}

function ShareDelivery({ native }: { native: boolean }) {
  const router = useRouter()
  const cache = useQueryClient()
  const [text, setText] = useState('')
  const [verdict, setVerdict] = useState<Verdict>()
  const [panel, setPanel] = useState<'verdict' | 'swap' | 'flag'>('verdict')
  const [signing, setSigning] = useState(false)
  const [confirmed, setConfirmed] = useState(false)
  const [readError, setReadError] = useState<Error>()
  // The scan rows resolve one by one before the verdict replaces them.
  const [revealed, setRevealed] = useState(false)
  const reveal = useCallback(() => setRevealed(true), [])
  const started = useRef(false)
  const { mutate, error, isPending } = useMutation({
    mutationFn: (value: string) => {
      const parsed = parseSharedText(value)
      if (!parsed.ok) throw new Error('No Solana address found.')
      return withDeviceClient((api) =>
        api.scan(
          value.length <= 10000 ? { text: value } : { address: parsed.address, source: parsed.source ?? undefined },
        ),
      )
    },
    onSuccess: ({ verdict: result }) => {
      setVerdict(result)
      for (const key of ['scans', 'summary', 'shillers']) void cache.invalidateQueries({ queryKey: [key] })
    },
  })
  useEffect(() => {
    let active = true
    queueMicrotask(() => {
      if (!active) return
      if (started.current) return
      started.current = true
      try {
        const value = native
          ? getSharedPayloads()
              .filter((item) => item.shareType === 'text' || item.shareType === 'url')
              .map((item) => item.value)
              .filter(Boolean)
              .join('\n')
              .trim()
          : ''
        if (native) clearSharedPayloads()
        haptic('light')
        if (!value) {
          setReadError(new Error('No Solana address found.'))
          return
        }
        setText(value)
        mutate(value)
      } catch {
        setReadError(new Error('No Solana address found.'))
      }
    })
    return () => {
      active = false
    }
  }, [native, mutate])
  function close() {
    if (signing) return
    if (panel !== 'verdict') {
      setPanel('verdict')
      return
    }
    if (native && Platform.OS === 'android') {
      router.replace('/')
      BackHandler.exitApp()
    } else if (router.canGoBack()) router.back()
    else router.replace('/')
  }
  const parsed = parseSharedText(text)
  const source = verdict?.source ?? (parsed.ok ? parsed.source : null)
  const subtitle = [parsed.ok ? shortAddress(parsed.address) : null, source?.label ? 'via ' + source.label : null]
    .filter(Boolean)
    .join(' · ')
  const failure = readError ?? error
  return (
    <View style={s.screen}>
      <StatusBar hidden style="light" />
      {!!text && (
        <View style={s.post}>
          <Copy strong>{source?.label ?? 'Shared text'}</Copy>
          {source?.kind === 'telegram' && (
            <Copy size={11} color={colors.muted}>
              Telegram
            </Copy>
          )}
          <Copy numberOfLines={4} color={colors.copy}>
            {text}
          </Copy>
        </View>
      )}
      <Sheet
        onClose={close}
        closeDisabled={signing}
        hideClose={
          (!!failure && !isPending && !verdict) ||
          (!!verdict && revealed && panel === 'verdict' && !signing && !confirmed)
        }
      >
        {verdict && revealed ? (
          panel === 'flag' ? (
            <FlagAction token={verdict.token} sourceHandle={source?.handle} onSigning={setSigning} />
          ) : panel === 'swap' ? (
            <SellAction mint={verdict.token.mint} buy risk={verdict.level} shared onSigning={setSigning} />
          ) : (
            <VerdictContent
              verdict={verdict}
              shared
              onClose={close}
              swapOnly={signing || confirmed}
              onSwap={() => setPanel('swap')}
              onFlag={() => setPanel('flag')}
              swapContent={
                verdict.level === 'LOW' ? (
                  <SellAction
                    mint={verdict.token.mint}
                    buy
                    risk={verdict.level}
                    shared
                    onConfirmed={() => setConfirmed(true)}
                    onSigning={setSigning}
                  />
                ) : undefined
              }
            />
          )
        ) : failure && !isPending ? (
          <ScanError
            key={text}
            error={failure}
            text={text}
            onRetry={(value) => {
              setReadError(undefined)
              setText(value)
              mutate(value)
            }}
            onClose={close}
          />
        ) : (
          <SharedProgress subtitle={subtitle} result={verdict} onDone={reveal} />
        )}
      </Sheet>
    </View>
  )
}
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000' },
  post: { padding: 18, paddingTop: 25, gap: 5, opacity: 0.6 },
})
