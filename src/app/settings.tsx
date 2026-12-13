import { StatusBar } from 'expo-status-bar'
import { useRouter } from 'expo-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import type { AlertSettings } from '@sharescan/sdk'
import { Alert, Linking, ScrollView, StyleSheet, Switch, Pressable, View } from 'react-native'
import type { ReactNode } from 'react'
import { withDeviceClient } from '../features/api/device-client'
import { getPreference, setPreference } from '../features/main/preferences'
import { colors, Copy, Icon } from '../features/main/ui'
import { registerWatchNotifications } from '../features/flow/notifications'
import { formatError } from '../utils/format-error'

type Preference = Parameters<typeof getPreference>[0]
function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: 4 }}>
      <Copy size={11} color={colors.muted}>
        {title}
      </Copy>
      <View style={s.card}>{children}</View>
    </View>
  )
}
function Row({
  label,
  value,
  onPress,
  children,
  hint,
}: {
  label: string
  value?: string
  onPress?: () => void
  children?: ReactNode
  hint?: string
}) {
  const content = (
    <>
      <View style={{ flex: 1, gap: 3 }}>
        <Copy>{label}</Copy>
        {hint && (
          <Copy color={colors.muted} size={12}>
            {hint}
          </Copy>
        )}
      </View>
      {children ?? (
        <Copy color={colors.muted} size={13}>
          {value}
        </Copy>
      )}
    </>
  )
  return onPress ? (
    <Pressable accessibilityRole="button" style={s.row} onPress={onPress}>
      {content}
    </Pressable>
  ) : (
    <View style={s.row}>{content}</View>
  )
}
export default function Settings() {
  const router = useRouter()
  const cache = useQueryClient()
  const { chain } = useMobileWallet()
  const alerts = useQuery({ queryKey: ['alert-settings'], queryFn: () => withDeviceClient((api) => api.getSettings()) })
  const prefs = useQuery({
    queryKey: ['settings-preferences'],
    queryFn: async () =>
      Object.fromEntries(
        await Promise.all(
          (['amount', 'slippage', 'riskLock', 'haptics', 'animations'] as const).map(async (key) => [
            key,
            await getPreference(key),
          ]),
        ),
      ),
  })
  const update = useMutation({
    mutationFn: async (patch: Partial<AlertSettings>) => {
      if (patch.pushEnabled === true) await registerWatchNotifications()
      return withDeviceClient((api) => api.updateSettings(patch))
    },
    onSuccess: (data) => cache.setQueryData(['alert-settings'], data),
  })
  const local = useMutation({
    mutationFn: ({ key, value }: { key: Preference; value: string }) => setPreference(key, value),
    onSuccess: async (_, input) => {
      cache.setQueryData(['preference', input.key], input.value)
      await cache.invalidateQueries({ queryKey: ['settings-preferences'] })
    },
  })
  const data = alerts.data
  const pref = prefs.data
  const choose = (title: string, options: [string, () => void][]) =>
    Alert.alert(
      title,
      undefined,
      options.map(([text, onPress]) => ({ text, onPress })),
      { cancelable: true },
    )
  const choice = (title: string, key: Preference, options: [string, string][]) =>
    choose(
      title,
      options.map(([label, value]) => [label, () => local.mutate({ key, value })]),
    )
  const toggle = (key: 'riskLock' | 'haptics', label: string) => (
    <Switch
      accessibilityLabel={label}
      value={pref?.[key] !== 'false'}
      disabled={!pref || local.isPending}
      onValueChange={(value) => local.mutate({ key, value: String(value) })}
      trackColor={{ true: colors.green }}
      thumbColor="#111"
    />
  )
  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content}>
      <StatusBar hidden style="light" />
      <View style={s.header}>
        <Pressable accessibilityLabel="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}>
          <Icon name="back-button" />
        </Pressable>
        <Copy strong size={28}>
          Settings
        </Copy>
      </View>
      <Section title="WATCH ALERTS">
        <Row label="Push alerts">
          <Switch
            accessibilityLabel="Push alerts"
            value={data?.pushEnabled ?? false}
            disabled={!data || update.isPending}
            onValueChange={(value) => update.mutate({ pushEnabled: value })}
            trackColor={{ true: colors.green }}
            thumbColor="#111"
          />
        </Row>
        <Row label="Lock-screen alert preview" onPress={() => router.push('/alert-preview')} value="›" />
        {data?.pushEnabled && (
          <Row label="Register this device" value="›" onPress={() => update.mutate({ pushEnabled: true })} />
        )}
        <Row
          label="Liquidity drops by"
          value={data ? data.liquidityDropPct + '%' : '—'}
          onPress={
            data
              ? () =>
                  choose(
                    'Liquidity drops by',
                    [20, 30, 50].map((value) => [value + '%', () => update.mutate({ liquidityDropPct: value })]),
                  )
              : undefined
          }
        />
        <Row
          label="Single sell larger than"
          value={data ? '$' + data.largeSellUsd.toLocaleString('en-US') : '—'}
          onPress={
            data
              ? () =>
                  choose(
                    'Single sell larger than',
                    [1000, 5000, 10000].map((value) => [
                      '$' + value.toLocaleString('en-US'),
                      () => update.mutate({ largeSellUsd: value }),
                    ]),
                  )
              : undefined
          }
        />
        <Row
          label="Quiet hours"
          value={data?.quietHours ? data.quietHours.start + '–' + data.quietHours.end : 'Off'}
          onPress={
            data
              ? () =>
                  choose('Quiet hours', [
                    ['Off', () => update.mutate({ quietHours: null })],
                    [
                      '00:00–07:00',
                      () =>
                        update.mutate({
                          quietHours: {
                            start: '00:00',
                            end: '07:00',
                            tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
                          },
                        }),
                    ],
                    [
                      '22:00–07:00',
                      () =>
                        update.mutate({
                          quietHours: {
                            start: '22:00',
                            end: '07:00',
                            tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
                          },
                        }),
                    ],
                  ])
              : undefined
          }
        />
      </Section>
      <Section title="SWAPS">
        <Row
          label="Default amount"
          value={(pref?.amount ?? '0.5') + ' SOL'}
          onPress={() =>
            choice('Default amount', 'amount', [
              ['0.1 SOL', '0.1'],
              ['0.5 SOL', '0.5'],
              ['1 SOL', '1'],
            ])
          }
        />
        <Row
          label="Slippage"
          value={Number(pref?.slippage ?? 50) / 100 + '%'}
          onPress={() =>
            choice('Slippage', 'slippage', [
              ['0.1%', '10'],
              ['0.5%', '50'],
              ['1%', '100'],
            ])
          }
        />
        <Row label="3-second lock on high risk" hint="Pauses before you can swap">
          {toggle('riskLock', 'High risk swap lock')}
        </Row>
      </Section>
      <Section title="FEEL">
        <Row label="Haptics">{toggle('haptics', 'Haptics')}</Row>
        <Row
          label="Animations"
          value={pref?.animations === 'false' ? 'Off' : 'Follow system'}
          onPress={() =>
            choice('Animations', 'animations', [
              ['Follow system', 'system'],
              ['Off', 'false'],
            ])
          }
        />
      </Section>
      <Section title="ABOUT">
        <Row label="Market and token data" onPress={() => void Linking.openURL('https://www.coingecko.com/en/api')}>
          <Copy color={colors.green}>CoinGecko</Copy>
        </Row>
        <Row label="Version" value={'1.0.0 · ' + chain.replace('solana:', '')} />
      </Section>
      {(update.error || local.error || alerts.error || prefs.error) && (
        <Copy accessibilityRole="alert" color={colors.pink}>
          {formatError(update.error ?? local.error ?? alerts.error ?? prefs.error)}
        </Copy>
      )}
    </ScrollView>
  )
}
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000' },
  content: { padding: 18, paddingTop: 24, gap: 16 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  card: {
    borderWidth: 1,
    borderRadius: 17,
    borderColor: colors.border,
    backgroundColor: colors.card,
    paddingHorizontal: 12,
  },
  row: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
})
