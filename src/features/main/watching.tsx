import type { WatchItem } from '@sharescan/sdk'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { Alert, Pressable, StyleSheet, View } from 'react-native'
import { withDeviceClient } from '../api/device-client'
import { formatError } from '../../utils/format-error'
import { Avatar, Button, CoinGecko, colors, Copy, Icon, relativeTime, signedPercent } from './ui'

export function useWatchlist(enabled = true) {
  return useQuery({
    queryKey: ['watchlist'],
    queryFn: () => withDeviceClient((api) => api.getWatchlist()),
    enabled,
    refetchInterval: 60_000,
  })
}

function Sparkline({ values, color }: { values: number[]; color: string }) {
  const data = values.filter(Number.isFinite)
  if (data.length < 2) return null
  const min = Math.min(...data)
  const range = Math.max(...data) - min
  const points = data.map((value, i) => ({
    x: (i * 78) / (data.length - 1),
    y: range ? 23 - ((value - min) / range) * 22 : 12,
  }))
  return (
    <View accessibilityLabel="Price history" style={{ width: 80, height: 24 }}>
      {points.slice(1).map((end, i) => {
        const start = points[i]!
        const dx = end.x - start.x
        const dy = end.y - start.y
        const length = Math.hypot(dx, dy)
        return (
          <View
            key={i}
            style={{
              position: 'absolute',
              left: (end.x + start.x - length) / 2,
              top: (end.y + start.y) / 2,
              width: length + 0.7,
              height: 1.7,
              backgroundColor: color,
              transform: [{ rotate: `${Math.atan2(dy, dx)}rad` }],
            }}
          />
        )
      })}
    </View>
  )
}

function WatchRow({
  item,
  index,
  onPress,
  onUnwatch,
  liquidity,
  sell,
}: {
  item: WatchItem
  index: number
  onPress: () => void
  onUnwatch: () => void
  liquidity: number
  sell: string
}) {
  const priceColor =
    item.priceChange24hPct == null ? colors.copy : item.priceChange24hPct < 0 ? colors.pink : colors.green
  const chips = [
    {
      label: `LIQ −${liquidity}%${item.triggered.includes('liquidity_drop') ? ' · TRIGGERED' : ''}`,
      tint: item.triggered.includes('liquidity_drop') ? colors.pink : undefined,
    },
    {
      label: `SELL > ${sell}${item.triggered.includes('large_sell') ? ' · TRIGGERED' : ''}`,
      tint: item.triggered.includes('large_sell') ? colors.pink : undefined,
    },
  ]
  if (item.notifyOnRoute)
    chips.push({ label: 'ROUTE ALERT', tint: item.triggered.includes('route_available') ? colors.green : undefined })
  if (item.holding) chips.push({ label: `HOLDING ${item.holding}`, tint: colors.green })
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      onLongPress={onUnwatch}
      accessibilityActions={[{ name: 'remove', label: 'Remove from watchlist' }]}
      onAccessibilityAction={({ nativeEvent }) => {
        if (nativeEvent.actionName === 'remove') onUnwatch()
      }}
      style={styles.card}
    >
      <View style={styles.row}>
        <Avatar symbol={item.token.symbol} imageUrl={item.token.imageUrl} index={index + 1} />
        <View style={styles.token}>
          <Copy strong size={15} numberOfLines={1}>
            {item.token.name}
          </Copy>
          <Copy color={colors.muted} size={12}>
            {item.priceUsd == null
              ? 'Price unavailable'
              : `$${item.priceUsd.toLocaleString('en-US', { maximumSignificantDigits: 4, maximumFractionDigits: 12 })}`}
          </Copy>
        </View>
        <Sparkline values={item.sparkline} color={priceColor} />
        <Copy strong size={14} color={priceColor} style={{ minWidth: 57, textAlign: 'right' }}>
          {item.priceChange24hPct == null ? '–' : signedPercent(item.priceChange24hPct)}
        </Copy>
      </View>
      {(!!item.triggered.length || item.holding || item.notifyOnRoute) && (
        <View style={styles.chips}>
          {chips.map(({ label, tint }) => (
            <View key={label} style={[styles.chip, tint && { backgroundColor: tint + '1a' }]}>
              <Copy size={11} color={tint ?? colors.muted}>
                {label}
              </Copy>
            </View>
          ))}
        </View>
      )}
    </Pressable>
  )
}

export function Watching({
  onRescan,
  onVerdict,
  onSell,
}: {
  onRescan: (mint: string) => void
  onVerdict: (mint: string) => void
  onSell: (mint: string) => void
}) {
  const router = useRouter()
  const client = useQueryClient()
  const watch = useWatchlist()
  const alerts = useQuery({
    queryKey: ['alerts'],
    queryFn: () => withDeviceClient((api) => api.listAlerts(1)),
    refetchInterval: 60_000,
  })
  const settings = useQuery({
    queryKey: ['alert-settings'],
    queryFn: () => withDeviceClient((api) => api.getSettings()),
  })
  const remove = useMutation({
    mutationFn: (mint: string) => withDeviceClient((api) => api.unwatch(mint)),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['watchlist'] })
      void client.invalidateQueries({ queryKey: ['summary'] })
    },
    onError: (error) => Alert.alert('Could not remove token', formatError(error)),
  })
  const items = watch.data?.items ?? []
  const latest = alerts.data?.items[0]
  const liquidity = settings.data?.liquidityDropPct ?? 30
  const sell = '$' + (settings.data?.largeSellUsd ?? 5000).toLocaleString('en-US', { notation: 'compact' })

  return (
    <>
      <View style={styles.heading}>
        <Copy size={30} strong>
          Watching
        </Copy>
        {!!items.length && (
          <View style={styles.live}>
            <Icon name="live" />
            <Copy size={11} color={colors.muted}>
              Live · every {watch.data?.pollIntervalSeconds}s
            </Copy>
          </View>
        )}
      </View>
      {watch.isPending && <Copy color={colors.muted}>Loading watchlist…</Copy>}
      {watch.isError && (
        <Copy accessibilityRole="button" onPress={() => void watch.refetch()} color={colors.pink}>
          Watchlist unavailable. Tap to retry.
        </Copy>
      )}
      {watch.isSuccess && !items.length && (
        <View style={styles.empty}>
          <View style={styles.emptyIcon}>
            <Icon name="watch-empty-tile" />
            <View style={styles.centeredIcon}>
              <Icon name="watch-empty-icon" />
            </View>
          </View>
          <Copy strong size={20} style={{ marginTop: 22 }}>
            Nothing on watch
          </Copy>
          <Copy style={styles.emptyCopy} color={colors.copy}>
            Tap the eye on any verdict. We check every {watch.data.pollIntervalSeconds} seconds and push you an alert if
            liquidity drops or a big sell hits.
          </Copy>
          <View style={styles.emptyExamples}>
            <View style={[styles.example, { minHeight: 59 }]}>
              <Copy size={12} color={colors.pink} style={styles.exampleLabel}>{`LIQ\n−${liquidity}%`}</Copy>
              <Copy size={13} color={colors.copy}>
                Liquidity leaves the pool
              </Copy>
            </View>
            <View style={styles.example}>
              <Copy size={12} color={colors.amber} style={styles.exampleLabel}>
                &gt; {sell}
              </Copy>
              <Copy size={13} color={colors.copy}>
                One wallet makes a large sell
              </Copy>
            </View>
            <View style={{ marginTop: 15 }}>
              <Button label="Scan a token" onPress={() => router.push('/scan')} />
            </View>
          </View>
        </View>
      )}
      {!!items.length && (
        <>
          {latest && (
            <View style={styles.alert}>
              <View style={styles.alertIcon}>
                <Icon name="alert-background" />
                <View style={styles.centeredIcon}>
                  <Icon name="alert-icon" />
                </View>
              </View>
              <View style={styles.token}>
                <View style={styles.heading}>
                  <Copy strong style={{ flex: 1 }}>
                    {latest.title}
                  </Copy>
                  <Copy size={11} color={colors.dim}>
                    {relativeTime(latest.createdAt)}
                  </Copy>
                </View>
                <Copy size={13} color={colors.copy} style={{ lineHeight: 18 }}>
                  {latest.body}
                </Copy>
                <View style={styles.actions}>
                  {latest.type !== 'route_available' && (
                    <Pressable accessibilityRole="button" style={styles.sell} onPress={() => onSell(latest.mint)}>
                      <Copy strong size={13} color={colors.black}>
                        Sell now
                      </Copy>
                    </Pressable>
                  )}
                  <Pressable accessibilityRole="button" style={styles.rescan} onPress={() => onRescan(latest.mint)}>
                    <Copy size={13}>Rescan</Copy>
                  </Pressable>
                </View>
              </View>
            </View>
          )}
          {items.map((item, index) => (
            <WatchRow
              key={item.token.mint}
              item={item}
              index={index}
              onPress={() => onVerdict(item.token.mint)}
              liquidity={liquidity}
              sell={sell}
              onUnwatch={() =>
                Alert.alert('Remove from watchlist?', item.token.name, [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Remove', style: 'destructive', onPress: () => remove.mutate(item.token.mint) },
                ])
              }
            />
          ))}
          <View style={styles.attribution}>
            <CoinGecko prefix="Prices and liquidity: data by " url={watch.data?.attribution.url} />
          </View>
        </>
      )}
    </>
  )
}

const styles = StyleSheet.create({
  heading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  live: { marginRight: 24, flexDirection: 'row', alignItems: 'center', gap: 8 },
  empty: { alignItems: 'center', marginTop: 110 },
  emptyIcon: { width: 99, height: 99 },
  centeredIcon: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  emptyCopy: { maxWidth: 295, marginTop: 16, lineHeight: 21, textAlign: 'center' },
  emptyExamples: { alignSelf: 'stretch', paddingHorizontal: 12, marginTop: 20, gap: 7 },
  example: {
    minHeight: 44,
    borderRadius: 16,
    padding: 14,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
  },
  exampleLabel: { width: 65 },
  card: {
    padding: 14,
    borderRadius: 18,
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth: 1,
    gap: 10,
    marginTop: 7,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  token: { flex: 1, gap: 3 },
  chips: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  chip: { backgroundColor: '#17171f', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
  alert: {
    marginTop: 10,
    marginBottom: 7,
    padding: 12,
    borderRadius: 20,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: '#55202d',
    flexDirection: 'row',
    gap: 12,
  },
  alertIcon: { width: 40, height: 40 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 4 },
  sell: { backgroundColor: '#ff496d', paddingHorizontal: 10, paddingVertical: 8, borderRadius: 11 },
  rescan: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 11, borderWidth: 1, borderColor: '#2b2b38' },
  attribution: { alignItems: 'center', marginTop: 18 },
})
