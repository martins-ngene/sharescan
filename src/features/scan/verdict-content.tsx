import { Image } from 'expo-image'
import { useState, type ReactNode } from 'react'
import { Art } from '../flow/art'
import { shortAddress, type Verdict } from '@sharescan/sdk'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Pressable, StyleSheet, View } from 'react-native'
import { withDeviceClient } from '../api/device-client'
import { registerPushAfterWatch } from '../flow/notifications'
import { Avatar, Button, CoinGecko, colors, Copy, Icon, Risk } from '../main/ui'
import { useWatchlist } from '../main/watching'
import { formatError } from '../../utils/format-error'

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
          {!shared && verdict.level !== 'MEDIUM' && <Risk level={verdict.level} score={verdict.score} />}
          {onClose && (
            <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={styles.dismiss}>
              <Copy size={20}>×</Copy>
            </Pressable>
          )}
        </View>
        {(shared || verdict.level === 'MEDIUM') && (
          <View style={{ alignItems: 'center', height: 146 }}>
            {verdict.level === 'MEDIUM' ? (
              <Art name="medium-gauge" width={209.777} height={111.444} />
            ) : (
              <Image
                source={
                  verdict.level === 'LOW'
                    ? require('../../assets/sharing/low-gauge.svg')
                    : require('../../assets/sharing/high-gauge.svg')
                }
                style={{ width: 209.777, height: 111.444 }}
              />
            )}
            <View style={{ position: 'absolute', top: 23, alignItems: 'center' }}>
              <Copy strong size={44}>
                {verdict.score}
              </Copy>
              <Copy size={11} color={colors.muted}>
                RISK / 100
              </Copy>
            </View>
            <View style={{ backgroundColor: tint, borderRadius: 24, paddingHorizontal: 19, paddingVertical: 6 }}>
              <Copy strong color="#000" size={13}>
                {verdict.level} RISK
              </Copy>
            </View>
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
        <View style={compact ? styles.compact : { gap: 6 }}>
          {verdict.findings.map((finding) => {
            const open = !compact && expanded === finding.id
            const ok = finding.severity === 'ok'
            const critical = finding.severity === 'critical'
            return (
              <Pressable
                key={finding.id}
                accessibilityRole="button"
                accessibilityState={{ expanded: open }}
                onPress={() => setExpanded(open ? undefined : finding.id)}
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
                  {!compact && <Copy color={colors.muted}>{open ? '⌃' : '⌄'}</Copy>}
                </View>
                {open && (
                  <Copy color={colors.copy} size={13} style={{ paddingLeft: 30, lineHeight: 18 }}>
                    {finding.detail}
                  </Copy>
                )}
              </Pressable>
            )
          })}
        </View>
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
              <Copy strong>{value}</Copy>
            </View>
          ))}
        </View>
        {onSwap &&
          !swapContent &&
          (highShare ? (
            <View style={styles.watch}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={watching ? 'Stop watching' : 'Watch token'}
                disabled={watch.isPending || !watchlist.data}
                onPress={() => watch.mutate()}
                style={styles.shareWatch}
              >
                <Image source={require('../../assets/sharing/watch-tile.svg')} style={{ width: 57, height: 53 }} />
                <View style={styles.shareWatchIcon}>
                  {watching ? (
                    <Icon name="watch-active" />
                  ) : (
                    <Image
                      source={require('../../assets/sharing/watch-icon.svg')}
                      style={{ width: 20.1888, height: 14.4833 }}
                    />
                  )}
                </View>
              </Pressable>
              <Pressable accessibilityRole="button" style={styles.ack} onPress={onSwap}>
                <Image
                  source={require('../../assets/sharing/risk-ack.svg')}
                  style={{ width: 20.7778, height: 20.7778 }}
                />
                <Copy strong color={colors.pink}>
                  I understand the risks
                </Copy>
              </Pressable>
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
          <View style={styles.watch}>
            <Icon name={watching ? 'watch-active' : 'watch-icon'} />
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
