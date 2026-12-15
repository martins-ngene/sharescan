import { registerWatchNotifications } from '../flow/notifications'
import { useRouter } from 'expo-router'
import { shortAddress } from '@sharescan/sdk'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Pressable, StyleSheet, View } from 'react-native'
import { withDeviceClient } from '../api/device-client'
import { formatError } from '../../utils/format-error'
import { getPreference, setPreference } from './preferences'
import { Avatar, Button, CoinGecko, colors, Copy, Icon, Risk } from './ui'
import Animated, { SlideInLeft } from 'react-native-reanimated'
import { motion, useMotion } from '../motion/motion'
import { useTypeOut } from '../motion/widgets'

function usd(value: number) {
  return value.toLocaleString('en-US', { style: 'currency', currency: 'USD' })
}

function Toggle({
  label,
  value,
  disabled,
  onChange,
}: {
  label: string
  value: boolean
  disabled?: boolean
  onChange: (value: boolean) => void
}) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      onPress={() => onChange(!value)}
      hitSlop={8}
      style={[styles.toggle, disabled && { opacity: 0.5 }]}
    >
      {value && <Icon name="toggle-on" />}
      <View style={[styles.toggleThumb, value ? { right: 3 } : { left: 3 }]}>
        <Icon name="toggle-thumb" />
      </View>
    </Pressable>
  )
}

export function Wallet({
  address,
  animateConnect,
  onConnect,
  onDisconnect,
  onVerdict,
  pending,
}: {
  address?: string
  animateConnect?: boolean
  onConnect: () => void
  onDisconnect: () => void
  onVerdict: (mint: string) => void
  pending: boolean
}) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const animate = useMotion() && !!animateConnect
  // Avatar slides in over 320 ms, then the address types out at 55 ms a character.
  const typedAddress = useTypeOut(address ? shortAddress(address, 4, 4) : '', animate)
  const holdings = useQuery({
    queryKey: ['holdings', address],
    queryFn: () => withDeviceClient((api) => api.getHoldings(address!)),
    enabled: !!address,
    retry: false,
  })
  const settings = useQuery({
    queryKey: ['alert-settings'],
    queryFn: () => withDeviceClient((api) => api.getSettings()),
  })
  const haptics = useQuery({ queryKey: ['preference', 'haptics'], queryFn: () => getPreference('haptics') })
  const slippage = useQuery({ queryKey: ['preference', 'slippage'], queryFn: () => getPreference('slippage') })
  const updatePush = useMutation({
    mutationFn: async (pushEnabled: boolean) => {
      if (pushEnabled) await registerWatchNotifications()
      return withDeviceClient((api) => api.updateSettings({ pushEnabled }))
    },
    onSuccess: (settings) => queryClient.setQueryData(['alert-settings'], settings),
    onError: (error) => Alert.alert('Could not update alerts', formatError(error)),
  })
  const updatePreference = useMutation({
    mutationFn: ({ key, value }: { key: 'haptics' | 'slippage'; value: string }) => setPreference(key, value),
    onSuccess: (_, { key, value }) => queryClient.setQueryData(['preference', key], value),
    onError: (error) => Alert.alert('Could not save preference', formatError(error)),
  })

  return (
    <>
      <View style={styles.between}>
        {' '}
        <Copy size={30} strong style={{ marginBottom: 9 }}>
          Wallet
        </Copy>
        <Pressable accessibilityRole="button" onPress={() => router.push('/settings')}>
          <Copy color={colors.green}>Settings</Copy>
        </Pressable>
      </View>
      {address ? (
        <>
          <View style={styles.balance}>
            <View style={styles.account}>
              <Animated.View entering={animate ? SlideInLeft.duration(motion.walletSlide) : undefined}>
                <Icon name="large-wallet-avatar" />
              </Animated.View>
              <View style={{ flex: 1, gap: 3 }}>
                <Copy size={15} strong accessibilityLabel={shortAddress(address, 4, 4)}>
                  {typedAddress}
                </Copy>
                <Copy size={12} color={colors.muted}>
                  Connected via Mobile Wallet Adapter
                </Copy>
              </View>
            </View>
            {holdings.data?.seekerGenesisHolder && (
              <View style={styles.seeker}>
                <Icon name="seeker-badge" />
                <View style={{ flex: 1 }}>
                  <Copy size={13} strong>
                    Seeker Genesis holder
                  </Copy>
                  <Copy size={12} color={colors.muted}>
                    Your flags carry a verified badge
                  </Copy>
                </View>
              </View>
            )}
            <Copy size={10} color={colors.muted} style={{ marginTop: 4 }}>
              BALANCE
            </Copy>
            <View style={styles.between}>
              <Copy strong size={28}>
                {holdings.data
                  ? `${holdings.data.solBalance.toLocaleString(undefined, { maximumFractionDigits: 4 })} SOL`
                  : '— SOL'}
              </Copy>
              {holdings.data?.solValueUsd != null && (
                <Copy size={13} color={colors.muted}>
                  ≈ {usd(holdings.data.solValueUsd)}
                </Copy>
              )}
            </View>
          </View>
          <View style={[styles.between, { marginTop: 17 }]}>
            <Copy size={15} strong>
              Holdings risk
            </Copy>
            {holdings.data && !!holdings.data.highRiskCount && (
              <Copy size={11} color={colors.pink}>
                {holdings.data.highRiskCount} HIGH RISK
              </Copy>
            )}
          </View>
          {holdings.isPending && (
            <Copy color={colors.muted} style={styles.feedback}>
              Loading holdings…
            </Copy>
          )}
          {holdings.isError && (
            <Copy
              accessibilityRole="button"
              onPress={() => void holdings.refetch()}
              color={colors.pink}
              style={styles.feedback}
            >
              Holdings unavailable. Tap to retry.
            </Copy>
          )}
          {holdings.data && !holdings.data.holdings.length && (
            <Copy color={colors.muted} style={styles.feedback}>
              No token holdings found.
            </Copy>
          )}
          {holdings.data?.holdings.map((holding, index) => (
            <Pressable
              key={holding.mint}
              accessibilityRole="button"
              onPress={() => onVerdict(holding.mint)}
              style={styles.holding}
            >
              <Avatar small symbol={holding.token.symbol} imageUrl={holding.token.imageUrl} index={index} />
              <View style={{ flex: 1, gap: 2 }}>
                <Copy strong size={14} numberOfLines={1}>
                  {holding.token.name}
                </Copy>
                <Copy size={12} color={colors.muted}>
                  {holding.amount}
                  {holding.valueUsd == null ? '' : ` · ${usd(holding.valueUsd)}`}
                </Copy>
              </View>
              {holding.risk && <Risk level={holding.risk.level} />}
            </Pressable>
          ))}
        </>
      ) : (
        <View style={styles.balance}>
          <Copy size={18} strong>
            Connect a wallet
          </Copy>
          <Copy color={colors.copy}>See your token holdings and their risk levels.</Copy>
          <Button label="Connect wallet" onPress={onConnect} disabled={pending} />
        </View>
      )}
      <View style={styles.settings}>
        <View style={[styles.between, styles.setting]}>
          <Copy color={settings.isError ? colors.muted : colors.white}>Push alerts</Copy>
          <Toggle
            label="Push alerts"
            disabled={!settings.data || updatePush.isPending}
            value={settings.data?.pushEnabled ?? false}
            onChange={(value) => updatePush.mutate(value)}
          />
        </View>
        <View style={[styles.between, styles.setting]}>
          <Copy>Haptics</Copy>
          <Toggle
            label="Haptics"
            disabled={haptics.isPending || updatePreference.isPending}
            value={haptics.data !== 'false'}
            onChange={(value) => updatePreference.mutate({ key: 'haptics', value: String(value) })}
          />
        </View>
        <Pressable
          accessibilityRole="button"
          style={[styles.between, styles.setting]}
          onPress={() =>
            Alert.alert('Default slippage', 'Choose a slippage tolerance for swaps.', [
              { text: '0.1%', onPress: () => updatePreference.mutate({ key: 'slippage', value: '10' }) },
              { text: '0.5%', onPress: () => updatePreference.mutate({ key: 'slippage', value: '50' }) },
              { text: '1%', onPress: () => updatePreference.mutate({ key: 'slippage', value: '100' }) },
            ])
          }
        >
          <Copy>Default slippage</Copy>
          <Copy size={13} color={colors.muted}>
            {Number(slippage.data ?? 50) / 100}%
          </Copy>
        </Pressable>
        {address && (
          <Pressable accessibilityRole="button" disabled={pending} style={styles.disconnect} onPress={onDisconnect}>
            <Copy color={colors.pink}>Disconnect wallet</Copy>
          </Pressable>
        )}
      </View>
      {holdings.data && (
        <View style={styles.credit}>
          <CoinGecko url={holdings.data.attribution.url} />
        </View>
      )}
    </>
  )
}

const styles = StyleSheet.create({
  balance: {
    backgroundColor: colors.card,
    borderRadius: 23,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 18,
    gap: 11,
  },
  account: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingBottom: 2 },
  seeker: {
    backgroundColor: '#0c1713',
    borderWidth: 1,
    borderColor: '#15382b',
    borderRadius: 15,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    minHeight: 57,
  },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  holding: {
    flexDirection: 'row',
    minHeight: 58,
    gap: 12,
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  toggle: { width: 44, height: 26, borderRadius: 13, backgroundColor: '#35353f' },
  toggleThumb: { position: 'absolute', top: 3 },
  feedback: { marginVertical: 12 },
  settings: {
    marginTop: 15,
    paddingHorizontal: 14,
    backgroundColor: colors.card,
    borderRadius: 19,
    borderColor: colors.border,
    borderWidth: 1,
  },
  setting: { minHeight: 53, borderBottomWidth: 1, borderBottomColor: colors.border },
  disconnect: { paddingVertical: 16 },
  credit: { alignItems: 'center', marginTop: 12 },
})
