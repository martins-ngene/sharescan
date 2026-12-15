import type { FindingId, FindingSeverity, Verdict } from '@sharescan/sdk'
import { Image } from 'expo-image'
import { useEffect, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, {
  FadeIn,
  FadeInDown,
  FadeOut,
  ZoomIn,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated'
import { Art } from '../flow/art'
import { colors, Copy } from '../main/ui'
import { haptic } from '../motion/haptics'
import { motion, useMotion } from '../motion/motion'

const rows: { label: string; ids: FindingId[] }[] = [
  { label: 'Authority', ids: ['freeze_authority', 'mint_authority', 'authorities'] },
  { label: 'Holders', ids: ['holder_concentration'] },
  { label: 'Liquidity', ids: ['liquidity', 'no_pool', 'honeypot'] },
  { label: 'Pool age', ids: ['pool_age'] },
  { label: 'Trades', ids: ['sell_pressure', 'community_flags'] },
]
const rank: Record<FindingSeverity, number> = { ok: 0, warn: 1, critical: 2 }

function outcome(verdict: Verdict, ids: FindingId[]): FindingSeverity {
  return verdict.findings
    .filter((finding) => ids.includes(finding.id))
    .reduce<FindingSeverity>(
      (worst, finding) => (rank[finding.severity] > rank[worst] ? finding.severity : worst),
      'ok',
    )
}

function Shimmer({ animate }: { animate: boolean }) {
  const opacity = useSharedValue(1)
  useEffect(() => {
    if (!animate) return
    opacity.value = withRepeat(withTiming(0.35, { duration: 600 }), -1, true)
    return () => cancelAnimation(opacity)
  }, [animate, opacity])
  const style = useAnimatedStyle(() => ({ opacity: opacity.value }))
  return <Animated.View exiting={animate ? FadeOut.duration(120) : undefined} style={[s.skeleton, style]} />
}

function Result({ severity, animate }: { severity: FindingSeverity; animate: boolean }) {
  return (
    <Animated.View entering={animate ? ZoomIn.duration(motion.scanRow) : undefined}>
      {severity === 'critical' ? (
        <View style={s.critical}>
          <Copy strong size={12} color="#190c10">
            !
          </Copy>
        </View>
      ) : severity === 'warn' ? (
        <Art name="warning" width={20} height={18} />
      ) : (
        <Art name="check" width={9.43576} height={7.68953} />
      )}
    </Animated.View>
  )
}

/**
 * Five check rows that shimmer while the scan runs. When the verdict arrives each row resolves
 * into a tick or warning (80 ms stagger, 240 ms each, soft tick per row), then `onDone` hands over
 * to the verdict.
 */
export function SharedProgress({
  subtitle,
  result,
  onDone,
}: {
  subtitle: string
  result?: Verdict
  onDone?: () => void
}) {
  const animate = useMotion()
  const [started] = useState(Date.now)
  const [elapsed, setElapsed] = useState(0)
  const [resolved, setResolved] = useState(0)
  useEffect(() => {
    if (result) return
    const timer = setInterval(() => setElapsed((Date.now() - started) / 1000), 150)
    return () => clearInterval(timer)
  }, [started, result])
  useEffect(() => {
    if (!result) return
    if (!animate) {
      const timer = setTimeout(() => onDone?.(), 0)
      return () => clearTimeout(timer)
    }
    const timers = rows.map((_, index) =>
      setTimeout(() => {
        setResolved(index + 1)
        haptic('soft')
      }, index * motion.scanStagger),
    )
    // Let the last row finish its 240 ms resolve, then hold briefly before the verdict.
    timers.push(setTimeout(() => onDone?.(), (rows.length - 1) * motion.scanStagger + motion.scanRow + 260))
    return () => timers.forEach(clearTimeout)
  }, [result, animate, onDone])
  const active = result ? -1 : Math.floor(elapsed / 0.65) % rows.length
  return (
    <View style={s.content} accessibilityLabel="Scanning shared token">
      <View style={s.row}>
        <View style={s.orbit}>
          <Image source={require('../../assets/sharing/scan-orbit.svg')} style={{ width: 47, height: 47 }} />
          <Image
            source={require('../../assets/sharing/scan-sweep.svg')}
            style={{
              width: 18,
              height: 20,
              position: 'absolute',
              top: 4,
              left: 23,
              transform: [{ rotate: elapsed * 100 + 'deg' }],
            }}
          />
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <Copy size={17} strong>
            Scanning token
          </Copy>
          <Copy color={colors.muted} size={12}>
            {subtitle}
          </Copy>
        </View>
      </View>
      {rows.map(({ label, ids }, index) => {
        const done = !!result && index < (animate ? resolved : rows.length)
        const severity = result ? outcome(result, ids) : 'ok'
        return (
          <Animated.View
            key={label}
            entering={animate ? FadeInDown.delay(index * motion.scanStagger).duration(motion.scanRow) : undefined}
            style={[s.row, s.card, !done && index > active && !result && { opacity: 0.55 }]}
          >
            <View
              style={[
                s.dot,
                index === active && { backgroundColor: '#125941' },
                done && { backgroundColor: 'transparent' },
              ]}
            >
              {done && <Result severity={severity} animate={animate} />}
            </View>
            <Copy style={{ flex: 1 }}>{label}</Copy>
            {done ? (
              <Animated.View entering={animate ? FadeIn.duration(motion.scanRow) : undefined}>
                <Copy
                  size={11}
                  color={severity === 'ok' ? colors.green : severity === 'warn' ? colors.amber : colors.pink}
                >
                  {severity === 'ok' ? 'clear' : severity === 'warn' ? 'warning' : 'critical'}
                </Copy>
              </Animated.View>
            ) : index === active ? (
              <Copy size={11} color={colors.green}>
                scanning
              </Copy>
            ) : (
              <Shimmer animate={animate} />
            )}
          </Animated.View>
        )
      })}
      <View style={s.footer}>
        <View style={s.track}>
          <View style={{ width: result ? 219.469 : Math.min(219.469, 18 + elapsed * 90), overflow: 'hidden' }}>
            <Image
              source={require('../../assets/sharing/progress-gradient.svg')}
              style={{ width: 219.469, height: 4 }}
            />
          </View>
        </View>
        <View style={s.row}>
          <Copy size={11} color={colors.dim} style={{ flex: 1 }}>
            Reading on-chain data · Data by CoinGecko
          </Copy>
          <Copy size={11} color={colors.dim}>
            {elapsed.toFixed(1)}s
          </Copy>
        </View>
      </View>
    </View>
  )
}
const s = StyleSheet.create({
  content: { minHeight: 488, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  orbit: { width: 47, height: 47 },
  card: { height: 52, paddingHorizontal: 14, borderRadius: 16, backgroundColor: '#13131b' },
  dot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#232330',
    alignItems: 'center',
    justifyContent: 'center',
  },
  critical: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.pink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skeleton: { height: 10, width: 56, borderRadius: 6, backgroundColor: '#21212b' },
  footer: { marginTop: 'auto', gap: 12, paddingTop: 20 },
  track: { height: 4, borderRadius: 3, backgroundColor: '#20202b', overflow: 'hidden' },
})
