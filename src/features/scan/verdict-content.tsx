import { Image } from 'expo-image'
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react'
import { Art } from '../flow/art'
import { shortAddress, type Verdict } from '@sharescan/sdk'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Pressable, StyleSheet, View } from 'react-native'
import Animated, {
  FadeIn,
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import { withDeviceClient } from '../api/device-client'
import { registerPushAfterWatch } from '../flow/notifications'
import { Avatar, Button, CoinGecko, colors, Copy, Icon, Risk } from '../main/ui'
import { useWatchlist } from '../main/watching'
import { formatError } from '../../utils/format-error'
import { getPreference } from '../main/preferences'
import { DrainRing, Gauge } from '../motion/arc'
import { flyToWatch } from '../motion/flight'
import { haptic } from '../motion/haptics'
import { motion, useMotion } from '../motion/motion'
import { RollingText, useBlink } from '../motion/widgets'

const AnimatedPressable = Animated.createAnimatedComponent(Pressable)

/** Rating pill "stamp": drops in from 1.7× scale after `delay` ms, with the verdict haptic. */
function Stamp({ level, delay, children }: { level: Verdict['level']; delay: number; children: ReactNode }) {
  const animate = useMotion()
  const scale = useSharedValue(animate ? 1.7 : 1)
  const opacity = useSharedValue(animate ? 0 : 1)
  useEffect(() => {
    if (animate) {
      scale.value = withDelay(delay, withTiming(1, { duration: motion.pillDelay }))
      opacity.value = withDelay(delay, withTiming(1, { duration: motion.pillDelay / 2 }))
    }
    const timer = setTimeout(
      () => haptic(level === 'LOW' ? 'success' : level === 'MEDIUM' ? 'warning' : 'doubleHeavy'),
      animate ? delay : 0,
    )
    return () => clearTimeout(timer)
  }, [animate, delay, level, opacity, scale])
  const style = useAnimatedStyle(() => ({ opacity: opacity.value, transform: [{ scale: scale.value }] }))
  return <Animated.View style={style}>{children}</Animated.View>
}

function Chevron({ open }: { open: boolean }) {
  const animate = useMotion()
  const rotation = useSharedValue(open ? 180 : 0)
  useEffect(() => {
    rotation.value = animate ? withSpring(open ? 180 : 0, { duration: motion.flagRow }) : open ? 180 : 0
  }, [animate, open, rotation])
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${rotation.value}deg` }] }))
  return (
    <Animated.View style={style}>
      <Copy color={colors.muted}>⌄</Copy>
    </Animated.View>
  )
}

/** High-risk acknowledgement: locked while the ring drains for three seconds. */
export function RiskAck({ onPress, label = 'I understand the risks' }: { onPress: () => void; label?: string }) {
  const lock = useQuery({ queryKey: ['preference', 'riskLock'], queryFn: () => getPreference('riskLock') })
  const locking = lock.data !== 'false'
  const [unlocked, setUnlocked] = useState(false)
  useEffect(() => {
    if (lock.isPending || !locking) return
    const timer = setTimeout(() => setUnlocked(true), motion.riskLock)
    return () => clearTimeout(timer)
  }, [lock.isPending, locking])
  const ready = !lock.isPending && (!locking || unlocked)
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !ready }}
      accessibilityHint={ready ? undefined : 'Available after a three-second pause'}
      disabled={!ready}
      style={styles.ack}
      onPress={() => {
        haptic('warning')
        onPress()
      }}
    >
      {lock.isPending ? <DrainRing duration={0} /> : <DrainRing duration={locking ? motion.riskLock : 0} />}
      <Copy strong color={colors.pink} style={{ opacity: ready ? 1 : 0.6 }}>
        {label}
      </Copy>
    </Pressable>
  )
}

export function VerdictContent({
  verdict,
  onShiller,
  onSwap,
  onFlag,
  shared,
  swapContent,
  swapOnly,
  onClose,
}: {
  verdict: Verdict
  onShiller?: (handle: string) => void
  onSwap?: () => void
  onFlag?: () => void
  shared?: boolean
  swapContent?: ReactNode
  swapOnly?: boolean
  onClose?: () => void
}) {
  const [expanded, setExpanded] = useState<Verdict['findings'][number]['id'] | undefined>(verdict.findings[0]?.id)
  const queryClient = useQueryClient()
  const watchlist = useWatchlist()
  const mint = verdict.token.mint
  const watching = Boolean(watchlist.data?.items.some((item) => item.token.mint === mint))
  const animate = useMotion()
  const eye = useBlink()
  const origin = useRef<ComponentRef<typeof View>>(null)
  const watch = useMutation({
    mutationFn: async () => {
      await withDeviceClient(async (api) => {
        if (watching) await api.unwatch(mint)
        else {
          await api.watch(mint, verdict.source ? { source: verdict.source } : undefined)
          registerPushAfterWatch()
        }
      })
    },
    onSuccess: async () => {
      if (!watching) {
        // Eye blinks open, then a token chip flies to the Watch tab.
        haptic('light')
        eye.blink()
        if (animate)
          origin.current?.measureInWindow((x, y, width, height) =>
            flyToWatch({ x: x + width / 2, y: y + height / 2, label: '$' + verdict.token.symbol }),
          )
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['watchlist'] }),
        queryClient.invalidateQueries({ queryKey: ['summary'] }),
      ])
    },
  })

  const source = verdict.source
  const highShare = shared && verdict.level === 'HIGH'
  const compact = shared && verdict.level === 'LOW'
  const tint = verdict.level === 'LOW' ? colors.green : verdict.level === 'HIGH' ? colors.pink : colors.amber
  return (
    <>
      <View style={{ gap: 10, display: swapOnly ? 'none' : 'flex' }}>
        <View style={styles.header}>
          <Avatar symbol={verdict.token.symbol} imageUrl={verdict.token.imageUrl} index={1} />
          <View style={{ flex: 1, gap: 3 }}>
            <Copy size={17} strong>
              {verdict.token.name} <Copy color={colors.muted}>${verdict.token.symbol}</Copy>
            </Copy>
            <Copy size={12} color={colors.muted}>
              {shortAddress(mint)}
              {source ? ' · via ' + source.label : ''}
            </Copy>
          </View>
          {!shared && verdict.level !== 'MEDIUM' && (
            <Stamp level={verdict.level} delay={0}>
              <Risk level={verdict.level} score={verdict.score} />
            </Stamp>
          )}
          {onClose && (
            <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={styles.dismiss}>
              <Copy size={20}>×</Copy>
            </Pressable>
          )}
        </View>
        {(shared || verdict.level === 'MEDIUM') && (
          <View style={{ alignItems: 'center', height: 146 }}>
            <Gauge level={verdict.level} score={verdict.score} />
            <View style={{ position: 'absolute', top: 23, alignItems: 'center' }}>
              <RollingText strong size={44} value={String(verdict.score)} />
              <Copy size={11} color={colors.muted}>
                RISK / 100
              </Copy>
            </View>
            <Stamp level={verdict.level} delay={motion.gauge}>
              <View style={{ backgroundColor: tint, borderRadius: 24, paddingHorizontal: 19, paddingVertical: 6 }}>
                <Copy strong color="#000" size={13}>
                  {verdict.level} RISK
                </Copy>
              </View>
            </Stamp>
          </View>
        )}
        <Copy color={colors.copy} style={shared ? { textAlign: 'center', lineHeight: 19 } : undefined}>
          {verdict.headline}
        </Copy>
        {source?.handle && onShiller && (
          <Pressable accessibilityRole="button" onPress={() => onShiller(source.handle!)}>
            <Copy color={colors.green}>Shiller Score · {source.label}</Copy>
          </Pressable>
        )}
        <Animated.View
          layout={animate ? LinearTransition.springify().duration(motion.flagRow) : undefined}
          style={compact ? styles.compact : { gap: 6 }}
        >
          {verdict.findings.map((finding) => {
            const open = !compact && expanded === finding.id
            const ok = finding.severity === 'ok'
            const critical = finding.severity === 'critical'
            return (
              <AnimatedPressable
                key={finding.id}
                accessibilityRole="button"
                accessibilityState={{ expanded: open }}
                layout={animate ? LinearTransition.springify().duration(motion.flagRow) : undefined}
                onPress={() => {
                  if (compact) return
                  haptic('selection')
                  setExpanded(open ? undefined : finding.id)
                }}
                style={[
                  styles.finding,
                  compact && styles.compactFinding,
                  {
                    backgroundColor: ok ? '#0c1713' : critical ? '#190c10' : '#171209',
                    borderColor: ok ? '#15382b' : critical ? '#4e202b' : '#4b3515',
                  },
                ]}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  {critical ? (
                    <View style={styles.critical}>
                      <Copy strong color="#190c10">
                        !
                      </Copy>
                    </View>
                  ) : (
                    <Art name={ok ? 'check' : 'warning'} width={ok ? 9.43576 : 20} height={ok ? 7.68953 : 18} />
                  )}
                  <Copy strong style={{ flex: 1 }}>
                    {finding.title}
                  </Copy>
                  {!compact && <Chevron open={open} />}
                </View>
                {open && (
                  <Animated.View entering={animate ? FadeIn.duration(motion.flagRow) : undefined}>
                    <Copy color={colors.copy} size={13} style={{ paddingLeft: 30, lineHeight: 18 }}>
                      {finding.detail}
                    </Copy>
                  </Animated.View>
                )}
              </AnimatedPressable>
            )
          })}
        </Animated.View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {[
            ['PRICE', verdict.market.priceUsd == null ? '—' : '$' + verdict.market.priceUsd.toPrecision(4)],
            [
              'LIQUIDITY',
              verdict.market.liquidityUsd == null
                ? '—'
                : '$' + verdict.market.liquidityUsd.toLocaleString('en-US', { notation: 'compact' }),
            ],
            ...(highShare
              ? [
                  [
                    'TOP 10',
                    verdict.market.top10HolderPct == null ? '—' : verdict.market.top10HolderPct.toFixed(0) + '%',
                  ],
                  ['1H BUYS', String(verdict.market.buys1h ?? '—')],
                  ['1H SELLS', String(verdict.market.sells1h ?? '—')],
                  [
                    'POOL AGE',
                    verdict.market.poolAgeSeconds == null
                      ? '—'
                      : verdict.market.poolAgeSeconds < 3600
                        ? Math.floor(verdict.market.poolAgeSeconds / 60) + 'm'
                        : Math.floor(verdict.market.poolAgeSeconds / 3600) + 'h',
                  ],
                ]
              : [['1H B / S', (verdict.market.buys1h ?? '—') + ' / ' + (verdict.market.sells1h ?? '—')]]),
          ].map(([label, value]) => (
            <View
              key={label}
              style={{ flexBasis: '31%', flexGrow: 1, backgroundColor: colors.card, padding: 9, borderRadius: 12 }}
            >
              <Copy size={10} color={colors.muted}>
                {label}
              </Copy>
              {label === 'PRICE' || label === 'LIQUIDITY' ? (
                <RollingText strong value={value!} />
              ) : (
                <Copy strong>{value}</Copy>
              )}
            </View>
          ))}
        </View>
        {onSwap &&
          !swapContent &&
          (highShare ? (
            <View style={styles.watch} ref={origin}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={watching ? 'Stop watching' : 'Watch token'}
                disabled={watch.isPending || !watchlist.data}
                onPress={() => watch.mutate()}
                style={styles.shareWatch}
              >
                <Image source={require('../../assets/sharing/watch-tile.svg')} style={{ width: 57, height: 53 }} />
                <Animated.View style={[styles.shareWatchIcon, eye.style]}>
                  {watching ? (
                    <Icon name="watch-active" />
                  ) : (
                    <Image
                      source={require('../../assets/sharing/watch-icon.svg')}
                      style={{ width: 20.1888, height: 14.4833 }}
                    />
                  )}
                </Animated.View>
              </Pressable>
              <RiskAck onPress={onSwap} />
            </View>
          ) : (
            <Button label={verdict.level === 'LOW' ? 'Swap' : 'Swap with caution'} secondary onPress={onSwap} />
          ))}
        {onFlag && (
          <Copy color={colors.pink} accessibilityRole="button" onPress={onFlag}>
            Flag token
          </Copy>
        )}
        <CoinGecko url={verdict.attribution.url} />
        {!highShare && (
          <View style={styles.watch} ref={origin}>
            <Animated.View style={eye.style}>
              <Icon name={watching ? 'watch-active' : 'watch-icon'} />
            </Animated.View>
            <View style={{ flex: 1 }}>
              <Button
                secondary
                label={watch.isPending ? 'Updating watchlist…' : watching ? 'Stop watching' : 'Watch token'}
                disabled={watch.isPending || !watchlist.data}
                onPress={() => watch.mutate()}
              />
            </View>
          </View>
        )}
        {watchlist.isError && (
          <Copy accessibilityRole="button" onPress={() => void watchlist.refetch()} color={colors.pink}>
            Watchlist unavailable. Tap to retry.
          </Copy>
        )}
        {watch.error && (
          <Copy accessibilityRole="alert" color={colors.pink}>
            {formatError(watch.error)}
          </Copy>
        )}
      </View>
      {swapContent}
    </>
  )
}

const styles = StyleSheet.create({
  critical: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.pink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shareWatch: { width: 57, height: 53 },
  shareWatchIcon: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  ack: {
    flex: 1,
    minHeight: 53,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#4e202b',
    backgroundColor: '#190c10',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },

  dismiss: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compact: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  compactFinding: { width: '49%', padding: 9 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  finding: {
    borderRadius: 12,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
    gap: 5,
  },
  watch: { flexDirection: 'row', alignItems: 'center', gap: 10 },
})
