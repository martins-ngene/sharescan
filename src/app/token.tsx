import { Image } from 'expo-image'
import { StatusBar } from 'expo-status-bar'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState, type ComponentRef } from 'react'
import { Pressable, ScrollView, StyleSheet, View } from 'react-native'
import * as Clipboard from 'expo-clipboard'
import { shortAddress, type ChartRange } from '@sharescan/sdk'
import { Art } from '../features/flow/art'
import { withDeviceClient } from '../features/api/device-client'
import { registerPushAfterWatch } from '../features/flow/notifications'
import { flyToWatch } from '../features/motion/flight'
import { haptic } from '../features/motion/haptics'
import { useMotion } from '../features/motion/motion'
import { RollingText } from '../features/motion/widgets'
import { Avatar, Button, CoinGecko, colors, Copy, Risk, signedPercent } from '../features/main/ui'
import { Sheet } from '../features/main/sheet'
import { VerdictContent } from '../features/scan/verdict-content'
import { FlagAction, SellAction } from '../features/main/wallet-actions'
import { formatError } from '../utils/format-error'

export default function Token() {
  const { mint, action } = useLocalSearchParams<{ mint: string; action?: string }>()
  const router = useRouter()
  const cache = useQueryClient()
  const [range, setRange] = useState<ChartRange>('1d')
  const [panel, setPanel] = useState<'verdict' | 'swap' | 'sell' | 'flag' | null>(
    action === 'sell_now' ? 'sell' : action === 'rescan' ? 'verdict' : null,
  )
  const [signing, setSigning] = useState(false)
  const [width, setWidth] = useState(0)
  const [copied, setCopied] = useState(false)
  const token = useQuery({
    queryKey: ['token', mint],
    queryFn: () => withDeviceClient((api) => api.getToken(mint)),
    enabled: !!mint,
  })
  const chart = useQuery({
    queryKey: ['chart', mint, range],
    queryFn: () => withDeviceClient((api) => api.getChart(mint, range)),
    enabled: !!mint,
  })
  const verdict = useQuery({
    queryKey: ['verdict', mint, action],
    queryFn: () => withDeviceClient((api) => api.getVerdict(mint, action === 'rescan')),
    enabled: panel === 'verdict' || panel === 'flag' || panel === 'swap',
  })
  const animate = useMotion()
  const watchButton = useRef<ComponentRef<typeof View>>(null)
  const watch = useMutation({
    mutationFn: () =>
      withDeviceClient(async (api) => {
        if (token.data?.watching) await api.unwatch(mint)
        else {
          await api.watch(mint)
          haptic('light')
          registerPushAfterWatch()
          if (animate)
            watchButton.current?.measureInWindow((x, y, width, height) =>
              flyToWatch({ x: x + width / 2, y: y + height / 2, label: '$' + (token.data?.token.symbol ?? '') }),
            )
        }
      }),
    onSuccess: () =>
      Promise.all(['token', 'watchlist', 'summary'].map((key) => cache.invalidateQueries({ queryKey: [key] }))),
  })
  const data = token.data
  const market = data?.market
  const points = chart.data?.points.map((p) => p.price).filter(Number.isFinite) ?? []
  const low = Math.min(...points)
  const spread = Math.max(...points) - low
  const plot = points.map((p, i) => ({
    x: (i * width) / Math.max(1, points.length - 1),
    y: 110 - (spread ? (p - low) / spread : 0.5) * 96,
  }))
  function back() {
    if (router.canGoBack()) router.back()
    else router.replace('/')
  }
  return (
    <View style={s.screen}>
      <StatusBar hidden style="light" />
      <ScrollView contentContainerStyle={s.content}>
        <View style={s.row}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back"
            onPress={back}
            style={{ width: 43, height: 43, alignItems: 'center', justifyContent: 'center' }}
          >
            <Image source={require('../assets/scan-errors/token-back.svg')} style={{ width: 43, height: 43 }} />
            <Image
              source={require('../assets/scan-errors/token-chevron.svg')}
              style={{ position: 'absolute', width: 5.60948, height: 9.33334 }}
            />
          </Pressable>
          {data && <Avatar small symbol={data.token.symbol} imageUrl={data.token.imageUrl} />}
          <View style={{ flex: 1 }}>
            <Copy strong size={16}>
              {data?.token.name ?? 'Token details'}
            </Copy>
            {!!mint && (
              <Copy size={12} color={colors.muted}>
                {data ? '$' + data.token.symbol + ' · ' : ''}
                {shortAddress(mint)}
              </Copy>
            )}
          </View>
          <Pressable
            accessibilityLabel="Copy token address"
            style={s.copy}
            onPress={() => {
              if (mint) void Clipboard.setStringAsync(mint).then(() => setCopied(true))
            }}
          >
            {copied ? <Copy color={colors.green}>✓</Copy> : <Art name="copy" width={11.25} height={12.5} />}
          </Pressable>
        </View>
        {token.isPending && <Copy color={colors.muted}>Loading token…</Copy>}
        {token.error && (
          <Copy color={colors.pink} onPress={() => void token.refetch()}>
            {formatError(token.error)} · Retry
          </Copy>
        )}
        {data && market && (
          <>
            <View style={{ marginTop: 24 }}>
              <RollingText strong size={40} value={money(market.priceUsd)} />
              <Copy color={colors.muted}>
                {market.priceChange24hPct == null ? (
                  '24h change unavailable'
                ) : (
                  <>
                    <Copy color={market.priceChange24hPct < 0 ? colors.pink : colors.green}>
                      {signedPercent(market.priceChange24hPct)}
                    </Copy>{' '}
                    past 24h
                  </>
                )}
              </Copy>
            </View>
            <View style={s.chart} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
              {[20, 65, 110].map((top) => (
                <View key={top} style={[s.grid, { top }]} />
              ))}
              {plot.slice(1).map((end, i) => {
                const start = plot[i]!
                const dx = end.x - start.x
                const dy = end.y - start.y
                const length = Math.hypot(dx, dy)
                return (
                  <View
                    key={i}
                    style={{
                      position: 'absolute',
                      left: (start.x + end.x - length) / 2,
                      top: (start.y + end.y) / 2,
                      width: length + 0.5,
                      height: 2,
                      backgroundColor: i < plot.length / 3 ? colors.purple : colors.green,
                      transform: [{ rotate: Math.atan2(dy, dx) + 'rad' }],
                    }}
                  />
                )
              })}
              {plot.length < 2 && (
                <Copy style={{ textAlign: 'center', marginTop: 56 }} color={colors.muted}>
                  {chart.isPending ? 'Loading chart…' : 'Chart unavailable'}
                </Copy>
              )}
            </View>
            <View style={[s.row, s.ranges]}>
              {(['1h', '6h', '1d', '1w'] as const).map((value) => (
                <Pressable
                  key={value}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: range === value }}
                  onPress={() => setRange(value)}
                  style={[s.range, range === value && { backgroundColor: '#20202c' }]}
                >
                  <Copy size={12} strong={range === value} color={range === value ? colors.white : colors.muted}>
                    {value.toUpperCase()}
                  </Copy>
                </Pressable>
              ))}
            </View>
            <Pressable style={[s.row, s.verdict]} onPress={() => setPanel('verdict')}>
              {data.verdict && <Risk level={data.verdict.level} score={data.verdict.score} />}
              <Copy style={{ flex: 1 }} numberOfLines={1} color={colors.copy}>
                {data.verdict?.headline || 'Assess token risk'}
              </Copy>
              <Copy strong color={colors.green}>
                Verdict
              </Copy>
            </Pressable>
            <View style={s.metrics}>
              {[
                ['Liquidity', money(market.liquidityUsd, true)],
                ['Top 10', market.top10HolderPct == null ? '—' : market.top10HolderPct.toFixed(0) + '%'],
                ['1h buys', market.buys1h],
                ['1h sells', market.sells1h],
                ['Pool age', market.poolAgeSeconds == null ? '—' : Math.floor(market.poolAgeSeconds / 86400) + ' days'],
                ['Main pool', market.mainPool?.name],
              ].map(([label, value]) => (
                <View key={label} style={s.metric}>
                  <Copy size={12} color={colors.muted}>
                    {label}
                  </Copy>
                  {label === 'Liquidity' && value ? (
                    <RollingText strong size={13} value={String(value)} />
                  ) : (
                    <Copy strong size={13} style={{ flexShrink: 1 }} numberOfLines={1}>
                      {value ?? '—'}
                    </Copy>
                  )}
                </View>
              ))}
            </View>
          </>
        )}
      </ScrollView>
      {data && (
        <View style={s.footer}>
          {!!watch.error && <Copy color={colors.pink}>{formatError(watch.error)}</Copy>}
          <View style={s.row}>
            <View style={{ flex: 1 }} ref={watchButton}>
              <Button
                secondary
                label={data.watching ? 'Watching' : 'Watch token'}
                disabled={watch.isPending}
                onPress={() => watch.mutate()}
              />
            </View>
            <Pressable accessibilityRole="button" onPress={() => setPanel('swap')} style={s.swap}>
              <Art name="swap-gradient" width={166} height={52} style={{ position: 'absolute' }} />
              <Copy strong color="#000">
                Swap
              </Copy>
            </Pressable>
          </View>
          <CoinGecko prefix="Price, chart and pool data by " url={data.attribution.url} />
        </View>
      )}
      {panel && (
        <Sheet closeDisabled={signing} onClose={() => setPanel(null)}>
          {panel === 'swap' || panel === 'sell' ? (
            <SellAction
              mint={mint}
              buy={panel === 'swap'}
              risk={verdict.data?.level ?? data?.verdict?.level}
              onSigning={setSigning}
            />
          ) : panel === 'flag' && data ? (
            <FlagAction token={data.token} sourceHandle={verdict.data?.source?.handle} onSigning={setSigning} />
          ) : verdict.data ? (
            <VerdictContent verdict={verdict.data} onSwap={() => setPanel('swap')} onFlag={() => setPanel('flag')} />
          ) : (
            <Copy>{verdict.error ? formatError(verdict.error) : 'Checking token…'}</Copy>
          )}
        </Sheet>
      )}
    </View>
  )
}
function money(value: number | null, compact = false) {
  return value == null
    ? '—'
    : '$' +
        value.toLocaleString(
          'en-US',
          compact ? { notation: 'compact', maximumFractionDigits: 2 } : { maximumSignificantDigits: 5 },
        )
}
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000' },
  content: { padding: 18, paddingTop: 24, gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  copy: {
    width: 41,
    height: 41,
    borderRadius: 22,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chart: { height: 150, marginTop: 8 },
  grid: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: colors.border },
  ranges: { padding: 5, borderRadius: 13, backgroundColor: colors.card },
  range: { flex: 1, padding: 8, alignItems: 'center', borderRadius: 10 },
  verdict: { padding: 12, borderRadius: 16, backgroundColor: '#0c1713', borderWidth: 1, borderColor: '#15382b' },
  metrics: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    backgroundColor: colors.card,
    borderRadius: 12,
    overflow: 'hidden',
  },
  metric: {
    width: '50%',
    minHeight: 38,
    borderWidth: 0.5,
    borderColor: colors.border,
    padding: 9,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 5,
  },
  footer: { padding: 18, alignItems: 'stretch', gap: 10 },
  swap: { width: 166, height: 52, alignItems: 'center', justifyContent: 'center' },
})
