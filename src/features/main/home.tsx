import { shortAddress } from '@sharescan/sdk'
import { useQuery } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { withDeviceClient } from '../api/device-client'
import { Avatar, CoinGecko, colors, Copy, Icon, relativeTime, Risk, Search } from './ui'

export function Home({
  wallet,
  onWallet,
  onGuide,
  onScan,
  onVerdict,
}: {
  wallet?: string
  onWallet: () => void
  onGuide: () => void
  onScan: (text: string) => void
  onVerdict: (mint: string) => void
}) {
  const router = useRouter()
  const [address, setAddress] = useState('')
  const scans = useQuery({ queryKey: ['scans'], queryFn: () => withDeviceClient((api) => api.listScans()) })
  const summary = useQuery({ queryKey: ['summary'], queryFn: () => withDeviceClient((api) => api.getHomeSummary()) })
  const items = scans.data?.items ?? []
  const showStats = items.length > 0 || Boolean(summary.data?.watching)

  return (
    <>
      <View style={styles.header}>
        <View style={styles.brand}>
          <Icon name="logo" />
          <Copy strong size={20}>
            ShareScan
          </Copy>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={wallet ? 'Open wallet' : 'Connect wallet'}
          onPress={onWallet}
          style={styles.wallet}
        >
          {wallet && <Icon name="wallet-avatar" />}
          <Copy strong={!wallet} size={wallet ? 12 : 13}>
            {wallet ? shortAddress(wallet, 4, 3) : 'Connect wallet'}
          </Copy>
        </Pressable>
      </View>
      <Copy strong size={32} style={styles.title}>
        {'What are we\nchecking today?'}
      </Copy>
      <View style={styles.searchRow}>
        <Search
          accessibilityLabel="Token address or link"
          value={address}
          onChangeText={setAddress}
          returnKeyType="search"
          onSubmitEditing={() => {
            if (address.trim()) onScan(address)
          }}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Scan QR code"
          onPress={() => router.push('/scan')}
          style={styles.scanButton}
        >
          <Icon name="scan-button" />
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <View style={styles.scanButtonIcon}>
              <Icon name="qr-icon" />
            </View>
          </View>
        </Pressable>
      </View>
      {showStats && (
        <>
          <View style={styles.stats}>
            {[
              { value: summary.data?.scansThisWeek, label: 'SCANS THIS\nWEEK', color: colors.white },
              { value: summary.data?.highRiskSkipped, label: 'HIGH RISK\nSKIPPED', color: colors.pink },
              { value: summary.data?.watching, label: 'WATCHING', color: colors.green },
            ].map((stat) => (
              <View key={stat.label} style={styles.stat}>
                <Copy strong size={22} color={stat.color}>
                  {stat.value ?? '–'}
                </Copy>
                <Copy size={10} color={colors.muted}>
                  {stat.label}
                </Copy>
              </View>
            ))}
          </View>
          <View style={styles.section}>
            <Copy strong size={16}>
              Recent scans
            </Copy>
            <CoinGecko />
          </View>
          {items.map((item, index) => (
            <Pressable
              key={item.scanId}
              accessibilityRole="button"
              onPress={() => onVerdict(item.token.mint)}
              style={[styles.row, index < items.length - 1 && styles.divider]}
            >
              <Avatar symbol={item.token.symbol} imageUrl={item.token.imageUrl} index={index} gradient={index === 0} />
              <View style={styles.rowText}>
                <Copy strong size={15} numberOfLines={1}>
                  {item.token.name}
                </Copy>
                <Copy size={12} color={colors.muted} numberOfLines={1}>
                  {item.source
                    ? item.source.kind === 'manual'
                      ? item.source.label
                      : `via ${item.source.label}`
                    : 'Manual entry'}{' '}
                  · {relativeTime(item.scannedAt)}
                </Copy>
              </View>
              <Risk level={item.level} score={item.score} />
            </Pressable>
          ))}
        </>
      )}
      {scans.isPending && !showStats && (
        <Copy style={styles.feedback} color={colors.muted}>
          Loading recent scans…
        </Copy>
      )}
      {scans.isError && (
        <Copy
          accessibilityRole="button"
          onPress={() => void scans.refetch()}
          style={styles.feedback}
          color={colors.pink}
        >
          Recent scans unavailable. Tap to retry.
        </Copy>
      )}
      {scans.isSuccess && !items.length && (
        <View style={styles.empty}>
          <View style={styles.emptyTile}>
            <Icon name="scan-empty-tile" />
            <View style={styles.emptyArtwork}>
              <Icon name="scan-empty-icon" />
            </View>
            <View style={styles.emptyArtwork}>
              <Icon name="scan-empty-line" />
            </View>
          </View>
          <Copy strong size={20} style={{ marginTop: 22 }}>
            No scans yet
          </Copy>
          <Copy color={colors.copy} style={styles.emptyCopy}>
            Next time you see a contract address on X or Telegram, long-press the post and share it to ShareScan.
          </Copy>
          <Pressable accessibilityRole="button" onPress={onGuide} style={{ padding: 12, marginTop: 12 }}>
            <Copy strong color={colors.green}>
              See how it works
            </Copy>
          </Pressable>
        </View>
      )}
    </>
  )
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 43 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  wallet: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 12,
    minHeight: 42,
    borderRadius: 22,
    backgroundColor: colors.card,
    borderColor: '#2b2b38',
    borderWidth: 1,
  },
  title: { marginTop: 26, marginBottom: 8, lineHeight: 35 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  scanButton: { width: 56, height: 56 },
  scanButtonIcon: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  stats: { flexDirection: 'row', gap: 7, marginTop: 14 },
  stat: {
    flex: 1,
    minHeight: 85,
    justifyContent: 'center',
    gap: 3,
    paddingHorizontal: 12,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
  },
  section: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 24,
    marginBottom: 6,
  },
  row: { flexDirection: 'row', gap: 12, minHeight: 65, alignItems: 'center' },
  rowText: { flex: 1, gap: 3 },
  divider: { borderBottomWidth: 1, borderBottomColor: colors.border },
  feedback: { marginTop: 20, textAlign: 'center' },
  empty: { alignItems: 'center', marginTop: 123 },
  emptyTile: { width: 99, height: 99 },
  emptyArtwork: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  emptyCopy: { maxWidth: 302, textAlign: 'center', lineHeight: 21, marginTop: 16 },
})
