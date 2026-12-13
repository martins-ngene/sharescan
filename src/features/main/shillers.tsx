import type { ShillerProfile } from '@sharescan/sdk'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { withDeviceClient } from '../api/device-client'
import { CoinGecko, colors, Copy, Icon, relativeTime, Search, signedPercent } from './ui'

function EmptyShillers({ searching }: { searching: boolean }) {
  return (
    <View style={styles.empty}>
      <View style={styles.emptyRing}>
        <Icon name="shiller-empty-track" />
        <View style={styles.center}>
          <Icon name="shiller-empty-ring" />
        </View>
        <View style={styles.center}>
          <Copy strong size={20}>
            —
          </Copy>
        </View>
      </View>
      <Copy size={20} strong style={{ marginTop: 23 }}>
        {searching ? 'No accounts found' : 'No track records yet'}
      </Copy>
      <Copy color={colors.copy} style={styles.emptyCopy}>
        {searching
          ? 'Try a different account handle.'
          : 'Scores are built only from real shares. The first ones appear 24 hours after people start sharing tokens to ShareScan.'}
      </Copy>
      {!searching && (
        <View style={styles.explainer}>
          <Copy size={11} color={colors.muted}>
            HOW A SCORE IS BUILT
          </Copy>
          {[
            ['01', colors.purple, 'You share a post; we note who posted the address'],
            ['02', colors.blue, '24 hours later we check its price and liquidity'],
            ['03', colors.green, 'Each account’s score updates from those results'],
          ].map(([step, color, label]) => (
            <View key={step} style={[styles.explainerRow, step === '01' && { minHeight: 61 }]}>
              <Copy size={12} color={color}>
                {step}
              </Copy>
              <Copy size={13} color={colors.copy} style={{ flex: 1, maxWidth: step === '01' ? 253 : undefined }}>
                {label}
              </Copy>
            </View>
          ))}
          <View style={styles.attribution}>
            <CoinGecko prefix="Outcomes priced with " />
          </View>
        </View>
      )}
    </View>
  )
}

function Profile({
  profile,
  onVerdict,
  onFlag,
}: {
  profile: ShillerProfile
  onVerdict: (mint: string) => void
  onFlag: (profile: ShillerProfile) => void
}) {
  const tint =
    profile.score == null
      ? colors.purple
      : profile.score < 50
        ? colors.pink
        : profile.score < 70
          ? colors.amber
          : colors.green
  return (
    <>
      <View style={styles.profileHeader}>
        <View style={styles.score}>
          {tint === colors.pink ? <Icon name="score-ring" /> : <View style={[styles.ring, { borderColor: tint }]} />}
          <View style={styles.center}>
            <Copy size={28} strong>
              {profile.score ?? '–'}
            </Copy>
            <Copy size={10} color={colors.dim}>
              /100
            </Copy>
          </View>
        </View>
        <View style={{ flex: 1 }}>
          <Copy size={22} strong numberOfLines={2}>
            {profile.label.startsWith('@') ? profile.label : `@${profile.handle}`}
          </Copy>
          <View style={styles.labels}>
            <Copy size={11} color={colors.muted} style={styles.tag}>
              {profile.kind === 'x' ? 'X ACCOUNT' : profile.kind === 'telegram' ? 'TELEGRAM' : 'ACCOUNT'}
            </Copy>
            <Copy size={11} color={tint} style={[styles.tag, { backgroundColor: tint + '24' }]}>
              {profile.scoreLabel}
            </Copy>
          </View>
          <Copy size={13} color={colors.copy} style={{ lineHeight: 18, marginTop: 8 }}>
            {profile.summary}
          </Copy>
        </View>
      </View>
      <View style={styles.stats}>
        {[
          { label: 'TOKENS SHARED', value: profile.tokensShared, color: colors.white },
          { label: 'DOWN 50%+ IN\n24H', value: profile.down50Count, color: colors.pink },
          {
            label: 'MEDIAN 24H',
            value: profile.median24hPct == null ? '–' : signedPercent(profile.median24hPct),
            color: tint,
          },
        ].map(({ label, value, color }) => (
          <View key={label} style={styles.stat}>
            <Copy size={23} strong color={color}>
              {value}
            </Copy>
            <Copy size={10} color={colors.muted}>
              {label}
            </Copy>
          </View>
        ))}
      </View>
      <Copy strong size={15} style={{ marginTop: 20, marginBottom: 6 }}>
        Shared tokens · 24h after
      </Copy>
      {profile.shares.map((share, i) => {
        const pct = share.change24hPct
        const tint = pct != null && pct >= 0 ? colors.green : colors.pink
        return (
          <Pressable
            key={`${share.mint}-${share.sharedAt}-${i}`}
            accessibilityRole="button"
            onPress={() => onVerdict(share.mint)}
            style={styles.shareRow}
          >
            <View style={[styles.dot, { backgroundColor: tint }]} />
            <Copy style={{ flex: 1 }} numberOfLines={1}>
              {share.token.name}
            </Copy>
            <Copy size={share.pending ? 11 : 13} color={share.pending ? colors.dim : tint}>
              {share.pending ? `pending · ${relativeTime(share.sharedAt)} ago` : pct == null ? '–' : signedPercent(pct)}
            </Copy>
          </Pressable>
        )
      })}
      <View style={styles.flags}>
        <View style={styles.flagAvatars}>
          <Icon name="flag-purple" />
          <View style={styles.overlap}>
            <Icon name="flag-blue" />
          </View>
          <View style={styles.overlap}>
            <Icon name="flag-green" />
          </View>
        </View>
        <View style={{ flex: 1 }}>
          <Copy strong size={13}>
            {profile.onchainFlags} on-chain flags
          </Copy>
          <Copy size={13} color={colors.muted}>
            {profile.seekerGenesisFlags} from Seeker Genesis holders
          </Copy>
        </View>
        <Pressable accessibilityRole="button" style={styles.flag} onPress={() => onFlag(profile)}>
          <Copy strong size={13}>
            Flag
          </Copy>
        </Pressable>
      </View>
      <Copy color={colors.dim} size={11} style={styles.profileFooter}>
        Built only from real ShareScan shares. Outcomes priced with CoinGecko data.
      </Copy>
    </>
  )
}

export function Shillers({
  handle,
  onSelect,
  onBack,
  onVerdict,
  onFlag,
}: {
  handle: string | null
  onSelect: (handle: string) => void
  onBack: () => void
  onVerdict: (mint: string) => void
  onFlag: (profile: ShillerProfile) => void
}) {
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim().replace(/^@/, '')), 300)
    return () => clearTimeout(timer)
  }, [search])
  const list = useQuery({
    queryKey: ['shillers', query],
    queryFn: () => withDeviceClient((api) => api.searchShillers(query || undefined)),
    enabled: !handle,
  })
  const profile = useQuery({
    queryKey: ['shiller', handle],
    queryFn: () => withDeviceClient((api) => api.getShiller(handle!)),
    enabled: !!handle,
  })
  if (handle)
    return (
      <>
        <View style={styles.profileTitle}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back to Shillers"
            onPress={onBack}
            style={styles.back}
          >
            <Icon name="back-button" />
            <View style={styles.center}>
              <Icon name="back-icon" />
            </View>
          </Pressable>
          <Copy size={12} color={colors.muted}>
            SHILLER SCORE
          </Copy>
        </View>
        {profile.isPending && <Copy color={colors.muted}>Loading profile…</Copy>}
        {profile.isError && (
          <Copy accessibilityRole="button" onPress={() => void profile.refetch()} color={colors.pink}>
            Profile unavailable. Tap to retry.
          </Copy>
        )}
        {profile.data && <Profile profile={profile.data} onVerdict={onVerdict} onFlag={onFlag} />}
      </>
    )
  return (
    <>
      <Copy size={30} strong style={{ marginBottom: 8 }}>
        Shiller Score
      </Copy>
      <View style={{ flexDirection: 'row' }}>
        <Search
          accessibilityLabel="Search account handles"
          value={search}
          onChangeText={setSearch}
          returnKeyType="search"
          onSubmitEditing={() => setQuery(search.trim().replace(/^@/, ''))}
        />
      </View>
      {list.isPending && (
        <Copy color={colors.muted} style={{ marginTop: 20 }}>
          Loading scores…
        </Copy>
      )}
      {list.isError && (
        <Copy
          accessibilityRole="button"
          onPress={() => void list.refetch()}
          color={colors.pink}
          style={{ marginTop: 20 }}
        >
          Scores unavailable. Tap to retry.
        </Copy>
      )}
      {list.isSuccess && !list.data.items.length && <EmptyShillers searching={!!query} />}
      {list.data?.items.map((item) => (
        <Pressable
          key={item.handle}
          accessibilityRole="button"
          style={[styles.explainerRow, { marginTop: 8 }]}
          onPress={() => onSelect(item.handle)}
        >
          <Copy size={20} color={colors.green} strong>
            {item.score ?? '–'}
          </Copy>
          <View style={{ flex: 1 }}>
            <Copy strong>{item.label || `@${item.handle}`}</Copy>
            <Copy size={12} color={colors.muted}>
              {item.tokensShared} shared
            </Copy>
          </View>
          <Copy size={11} color={colors.muted}>
            {item.scoreLabel}
          </Copy>
        </Pressable>
      ))}
    </>
  )
}

const styles = StyleSheet.create({
  empty: { alignItems: 'center', marginTop: 35 },
  emptyRing: { width: 84, height: 84 },
  center: { ...StyleSheet.absoluteFill, justifyContent: 'center', alignItems: 'center' },
  emptyCopy: { maxWidth: 300, textAlign: 'center', marginTop: 14, lineHeight: 21 },
  explainer: { alignSelf: 'stretch', gap: 6, marginTop: 16 },
  explainerRow: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 44,
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    backgroundColor: colors.card,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: colors.border,
  },
  attribution: { marginTop: 12, alignItems: 'center' },
  profileTitle: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 20 },
  back: { width: 43, height: 43 },
  profileHeader: { flexDirection: 'row', alignItems: 'center', gap: 20, paddingHorizontal: 4, marginBottom: 16 },
  score: { width: 84, height: 84 },
  ring: { ...StyleSheet.absoluteFill, borderWidth: 8, borderRadius: 42 },
  labels: { gap: 5, flexDirection: 'row', flexWrap: 'wrap', marginTop: 2 },
  tag: { paddingHorizontal: 6, paddingVertical: 3, backgroundColor: '#17171f', borderRadius: 5 },
  stats: { flexDirection: 'row', justifyContent: 'space-between', gap: 7 },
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
  shareRow: {
    minHeight: 39,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  flags: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    minHeight: 80,
    marginTop: 10,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  flagAvatars: { flexDirection: 'row' },
  overlap: { marginLeft: -13 },
  flag: { borderWidth: 1, borderColor: '#2b2b38', borderRadius: 12, padding: 11, backgroundColor: '#17171f' },
  profileFooter: { textAlign: 'center', lineHeight: 16, marginTop: 16, paddingHorizontal: 24 },
})
