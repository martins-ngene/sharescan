import { Image } from 'expo-image'
import { useEffect, useRef, useState } from 'react'
import Animated, {
  ZoomIn,
  FadeIn,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import { Alert, Linking, StyleSheet, View } from 'react-native'
import * as Clipboard from 'expo-clipboard'
import { shortAddress } from '@sharescan/sdk'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Button, colors, Copy, Icon } from '../main/ui'
import { withDeviceClient } from '../api/device-client'
import { registerPushAfterWatch } from './notifications'
import { formatError } from '../../utils/format-error'
import { haptic } from '../motion/haptics'
import { motion, useMotion } from '../motion/motion'

/**
 * Slide to swap: the thumb drags with rubber-band resistance; past 80% it snaps to the end
 * (rigid buzz), morphs into a pending pill over 300 ms, then asks the wallet to sign.
 */
export function SwipeApproval({ disabled, onApprove }: { disabled: boolean; onApprove: () => void }) {
  const animate = useMotion()
  const [width, setWidth] = useState(0)
  const [pending, setPending] = useState(false)
  const start = useRef(0)
  const drag = useRef(0)
  const offset = useSharedValue(0)
  const morph = useSharedValue(0)
  const travel = Math.max(1, width - 53)
  const knob = useAnimatedStyle(() => ({
    left: 4 + offset.value * (1 - morph.value),
    width: 48 + Math.max(0, width - 8 - 48) * morph.value,
  }))
  const label = useAnimatedStyle(() => ({ opacity: 1 - Math.min(1, offset.value / (travel * 0.6)) }))
  const approve = () => {
    setPending(true)
    haptic('rigid')
    if (!animate) {
      morph.value = 1
      onApprove()
      return
    }
    offset.value = withTiming(travel, { duration: 120 })
    morph.value = withDelay(
      120,
      withTiming(1, { duration: motion.swapMorph }, (finished) => {
        if (finished) runOnJS(onApprove)()
      }),
    )
  }
  const release = () => {
    if (drag.current >= travel * 0.8) approve()
    else offset.value = animate ? withSpring(0, motion.sheetSpring) : 0
  }
  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel="Slide to swap"
      accessibilityState={{ disabled }}
      accessibilityActions={[{ name: 'activate', label: 'Approve in wallet' }]}
      onAccessibilityAction={({ nativeEvent }) => {
        if (!disabled && nativeEvent.actionName === 'activate')
          Alert.alert('Approve in wallet?', 'Review the amounts before signing.', [
            { text: 'Cancel' },
            { text: 'Continue', onPress: onApprove },
          ])
      }}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={[s.slider, disabled && !pending && { opacity: 0.5 }]}
    >
      <Animated.View style={label}>
        <Copy strong>Slide to swap</Copy>
      </Animated.View>
      <Animated.View
        style={[s.knob, knob]}
        onStartShouldSetResponder={() => !disabled && !pending}
        onResponderGrant={(event) => {
          start.current = event.nativeEvent.pageX
          drag.current = 0
        }}
        onResponderMove={(event) => {
          drag.current = Math.min(travel, Math.max(0, event.nativeEvent.pageX - start.current))
          // Rubber band: the thumb lags the finger early on and catches up near the end.
          const ratio = drag.current / travel
          offset.value = travel * ratio * (1 - 0.25 * (1 - ratio))
        }}
        onResponderRelease={release}
        onResponderTerminationRequest={() => false}
        onResponderTerminate={() => {
          offset.value = animate ? withSpring(0, motion.sheetSpring) : 0
        }}
      >
        {pending ? (
          <View style={s.pending}>
            <Copy strong color={colors.black}>
              Pending · check your wallet
            </Copy>
          </View>
        ) : (
          <>
            <Image source={require('../../assets/sharing/success-fill.svg')} style={{ width: 48, height: 48 }} />
            <Image
              source={require('../../assets/sharing/slide-chevron.svg')}
              style={{ position: 'absolute', width: 7.41421, height: 12 }}
            />
          </>
        )}
      </Animated.View>
    </View>
  )
}

export function SwapReceipt({
  mint,
  signature,
  paid,
  received,
  route,
  seconds,
  symbol,
}: {
  mint: string
  signature: string
  paid: string
  received: string
  route: string
  seconds: number
  symbol: string
}) {
  const cache = useQueryClient()
  const animate = useMotion()
  useEffect(() => haptic('success'), [])
  const watch = useMutation({
    mutationFn: () => withDeviceClient((api) => api.watch(mint)),
    onSuccess: async () => {
      haptic('light')
      registerPushAfterWatch()
      for (const key of ['watchlist', 'summary', 'token']) await cache.invalidateQueries({ queryKey: [key] })
    },
  })
  return (
    <View style={s.receipt}>
      <Animated.View entering={animate ? ZoomIn.duration(motion.swapMorph) : undefined} style={s.medal}>
        <Image source={require('../../assets/sharing/success-ring.svg')} style={{ width: 98, height: 98 }} />
        <Image
          source={require('../../assets/sharing/success-fill.svg')}
          style={{ position: 'absolute', width: 96, height: 96 }}
        />
        <Image
          source={require('../../assets/sharing/success-check.svg')}
          style={{ position: 'absolute', width: 30.4333, height: 23.1 }}
        />
      </Animated.View>
      <Copy strong size={26} style={s.center}>
        Swap confirmed
      </Copy>
      <Copy size={16} style={s.center} color={colors.copy}>
        {paid} →{' '}
        <Copy strong size={16}>
          {received}
        </Copy>
      </Copy>
      <Animated.View
        entering={animate ? FadeIn.delay(motion.swapMorph).duration(motion.swapMorph) : undefined}
        style={s.card}
      >
        {[
          ['Signature', shortAddress(signature)],
          ['Signed with', 'Mobile Wallet Adapter'],
          ['Route', route],
          ['Confirmed in', seconds.toFixed(2) + 's'],
        ].map(([label, value]) => (
          <View key={label} style={s.line}>
            <Copy color={colors.muted} size={13}>
              {label}
            </Copy>
            <Copy
              size={13}
              accessibilityRole={label === 'Signature' ? 'button' : undefined}
              onPress={label === 'Signature' ? () => void Clipboard.setStringAsync(signature) : undefined}
            >
              {value}
              {label === 'Signature' ? '  ⧉' : ''}
            </Copy>
          </View>
        ))}
      </Animated.View>
      <View style={[s.line, { paddingVertical: 18 }]}>
        <Icon name="watch-active" />
        <View style={{ flex: 1, gap: 4 }}>
          <Copy strong>Watch {symbol} now?</Copy>
          <Copy size={12} color={colors.muted}>
            Get alerts when your watch thresholds are reached.
          </Copy>
        </View>
      </View>
      <View style={[s.line, { marginTop: 'auto', gap: 8 }]}>
        <View style={{ flex: 1 }}>
          <Button
            secondary
            label="View on explorer"
            onPress={() => void Linking.openURL('https://explorer.solana.com/tx/' + encodeURIComponent(signature))}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Button
            label={watch.isSuccess ? 'Watching' : 'Watch token'}
            disabled={watch.isPending || watch.isSuccess}
            onPress={() => watch.mutate()}
          />
        </View>
      </View>
      {watch.error && <Copy color={colors.pink}>{formatError(watch.error)}</Copy>}
    </View>
  )
}
const s = StyleSheet.create({
  slider: {
    height: 58,
    borderRadius: 30,
    borderWidth: 1,
    borderColor: '#30303c',
    backgroundColor: '#0b0b11',
    alignItems: 'center',
    justifyContent: 'center',
  },
  knob: { position: 'absolute', top: 4, height: 48, justifyContent: 'center', alignItems: 'center' },
  pending: {
    ...StyleSheet.absoluteFill,
    borderRadius: 24,
    backgroundColor: colors.green,
    alignItems: 'center',
    justifyContent: 'center',
  },
  receipt: { gap: 14, minHeight: 590 },
  medal: { alignSelf: 'center', alignItems: 'center', justifyContent: 'center', marginVertical: 12 },
  center: { textAlign: 'center' },
  card: {
    paddingHorizontal: 13,
    backgroundColor: '#13131b',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
  },
  line: { minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
})
