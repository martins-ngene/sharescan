import { parseSharedText, ShareScanApiError, shortAddress } from '@sharescan/sdk'
import { Image } from 'expo-image'
import { usePathname, useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import Animated from 'react-native-reanimated'
import { Pressable, StyleSheet, TextInput, View } from 'react-native'
import { Button, colors, Copy, regular } from '../main/ui'
import { saveScanReminder } from './scan-reminders'
import { formatError } from '../../utils/format-error'
import { haptic } from '../motion/haptics'
import { useShake } from '../motion/widgets'

const assets = {
  invalidTile: require('../../assets/scan-errors/invalid-tile.svg'),
  invalidIcon: require('../../assets/scan-errors/invalid-icon.svg'),
  offlineTile: require('../../assets/scan-errors/offline-tile.svg'),
  offlineIcon: require('../../assets/scan-errors/offline-icon.svg'),
  check: require('../../assets/scan-errors/saved-check.svg'),
  retry: require('../../assets/scan-errors/retry-icon.svg'),
  qrButton: require('../../assets/scan-errors/qr-button.svg'),
  qrIcon: require('../../assets/scan-errors/qr-icon.svg'),
}
export function ScanError({
  error,
  text,
  kind = 'manual',
  onRetry,
  onClose,
}: {
  error: Error
  text: string
  kind?: 'manual' | 'qr'
  onRetry: (value: string) => void
  onClose: () => void
}) {
  const router = useRouter()
  const pathname = usePathname()
  const parsed = parseSharedText(text)
  const invalid = !parsed.ok || (error instanceof ShareScanApiError && error.code === 'NO_SOLANA_ADDRESS')
  const unavailable =
    parsed.ok &&
    (!(error instanceof ShareScanApiError) ||
      error.status === 0 ||
      ['UPSTREAM_UNAVAILABLE', 'RATE_LIMITED', 'INTERNAL'].includes(error.code))
  const context =
    !parsed.ok && parsed.reason === 'evm_address'
      ? text
          .replace(/\b0x[a-fA-F0-9]{40}\b/, '')
          .trim()
          .slice(0, 100)
      : ''
  const [replacement, setReplacement] = useState('')
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  // Not Solana: the sheet shakes twice with an error buzz.
  const shake = useShake(invalid)
  useEffect(() => {
    if (invalid) haptic('error')
  }, [invalid])
  return (
    <Animated.View style={[s.content, { minHeight: invalid ? 420 : 465 }, shake]}>
      <View style={s.icon}>
        <Image
          source={invalid ? assets.invalidTile : assets.offlineTile}
          style={{ width: invalid ? 59 : 67, height: invalid ? 59 : 67 }}
        />
        <Image
          source={invalid ? assets.invalidIcon : assets.offlineIcon}
          style={{ position: 'absolute', width: invalid ? 20.5833 : 27.5, height: invalid ? 20.5833 : 25 }}
        />
      </View>
      <Copy strong size={22} style={s.center} accessibilityRole="header">
        {invalid ? 'No Solana address found' : "Couldn't check this token"}
      </Copy>
      <Copy color={colors.copy} style={[s.center, s.description]} accessibilityRole="alert">
        {invalid
          ? !parsed.ok && parsed.reason === 'evm_address'
            ? 'This looks like an Ethereum address. ShareScan only checks Solana tokens.'
            : 'ShareScan only checks Solana tokens. Paste a Solana contract address or scan its QR code.'
          : unavailable
            ? 'You look offline, or the data service is busy. Try again when you’re connected.'
            : formatError(error)}
      </Copy>
      {invalid ? (
        <>
          {!!text.trim() && (
            <View style={s.card}>
              <Copy size={10} color={colors.muted}>
                WHAT WE RECEIVED
              </Copy>
              <Copy
                size={13}
                color={!parsed.ok && parsed.reason === 'evm_address' ? colors.amber : colors.copy}
                numberOfLines={2}
              >
                {context ? (
                  <Copy size={13} color={colors.copy}>
                    {context}
                    {'  '}
                  </Copy>
                ) : null}
                {(!parsed.ok && parsed.received) || text.trim().slice(0, 100)}
              </Copy>
            </View>
          )}
          <View style={{ gap: 4 }}>
            <Copy color={colors.muted} size={13}>
              Paste a Solana contract address
            </Copy>
            <View style={s.row}>
              <TextInput
                accessibilityLabel="Paste a Solana contract address"
                autoCapitalize="none"
                autoCorrect={false}
                value={replacement}
                onChangeText={setReplacement}
                style={s.input}
                returnKeyType="search"
                onSubmitEditing={() => {
                  if (replacement.trim()) onRetry(replacement.trim())
                }}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Scan QR code"
                style={s.icon}
                onPress={() => {
                  onClose()
                  if (pathname !== '/scan') router.push('/scan')
                }}
              >
                <Image source={assets.qrButton} style={{ width: 49, height: 49 }} />
                <Image source={assets.qrIcon} style={{ position: 'absolute', width: 16.5, height: 16.5 }} />
              </Pressable>
            </View>
          </View>
          <View style={[s.row, s.actions]}>
            <View style={{ flex: 1 }}>
              <Button label="Close" secondary onPress={onClose} />
            </View>
            <View style={{ flex: 1 }}>
              <Button
                label="Check address"
                disabled={!replacement.trim()}
                onPress={() => onRetry(replacement.trim())}
              />
            </View>
          </View>
        </>
      ) : (
        <>
          {parsed.ok && (
            <View style={[s.card, s.row]}>
              <Image source={assets.check} style={{ width: 12.3, height: 9.70718 }} />
              <View style={{ gap: 3, flex: 1 }}>
                <Copy strong size={13}>
                  {saved ? 'Address saved' : 'Address to retry'}
                </Copy>
                <Copy size={12} color={colors.muted}>
                  {shortAddress(parsed.address)}
                  {parsed.source ? ' · via ' + parsed.source.label : ''}
                </Copy>
              </View>
            </View>
          )}
          <View style={s.actions}>
            <Pressable accessibilityRole="button" onPress={() => onRetry(text)} style={s.try}>
              <Image source={assets.retry} style={{ width: 15.15, height: 15.1562 }} />
              <Copy strong color="#000">
                Try again
              </Copy>
            </Pressable>
            {unavailable && (
              <Button
                secondary
                label={saved ? 'Reminder saved' : saving ? 'Saving…' : 'Remind me when it’s ready'}
                disabled={saved || saving}
                onPress={() => {
                  setSaving(true)
                  setSaveError('')
                  void saveScanReminder(text, kind)
                    .then(
                      () => setSaved(true),
                      (cause) => setSaveError(formatError(cause)),
                    )
                    .finally(() => setSaving(false))
                }}
              />
            )}
            {saved && (
              <Copy size={12} color={colors.muted} style={s.center}>
                ShareScan will retry while the app is open.
              </Copy>
            )}
            {!!saveError && <Copy color={colors.pink}>{saveError}</Copy>}
            <Pressable accessibilityRole="button" onPress={onClose}>
              <Copy style={s.center} color={colors.muted}>
                Close
              </Copy>
            </Pressable>
          </View>
        </>
      )}
    </Animated.View>
  )
}
const s = StyleSheet.create({
  content: { gap: 13, paddingTop: 5 },
  icon: { alignSelf: 'center', alignItems: 'center', justifyContent: 'center' },
  center: { textAlign: 'center' },
  description: { lineHeight: 20, paddingHorizontal: 16 },
  card: { backgroundColor: '#13131b', borderRadius: 15, padding: 13, gap: 7 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: {
    flex: 1,
    height: 50,
    color: colors.white,
    fontFamily: regular,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#2b2b38',
    paddingHorizontal: 12,
  },
  actions: { marginTop: 'auto', paddingTop: 26, gap: 8 },
  try: {
    minHeight: 52,
    backgroundColor: '#fff',
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
})
