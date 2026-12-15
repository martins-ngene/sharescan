import '../global.css'
import { ScanReminders } from '../features/scan/scan-reminders'
import { NotificationRoutes } from '../features/flow/notifications'
import { FlightLayer } from '../features/motion/flight'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Slot } from 'expo-router'
import {
  AppIdentity,
  createSolanaDevnet,
  createSolanaLocalnet,
  createSolanaMainnet,
  MobileWalletProvider,
} from '@wallet-ui/react-native-kit'
import { NetworkProvider } from '../features/network/network-provider'

// Localnet: run `npx solana-mobile@latest localnet` to start it and forward it to the device.
const configuredCluster = process.env.EXPO_PUBLIC_SOLANA_CLUSTER
const networks = [
  configuredCluster === 'mainnet-beta'
    ? createSolanaMainnet('https://api.mainnet-beta.solana.com')
    : createSolanaDevnet(),
  createSolanaLocalnet({ url: 'http://localhost:8899' }),
]
export const identity: AppIdentity = { name: 'Sharescan' }
const queryClient = new QueryClient()

export default function Layout() {
  return (
    <QueryClientProvider client={queryClient}>
      <NetworkProvider
        networks={networks}
        render={({ selectedNetwork }) => (
          <MobileWalletProvider cluster={selectedNetwork} identity={identity}>
            <Slot />
            <NotificationRoutes />
            <ScanReminders />
            <FlightLayer />
          </MobileWalletProvider>
        )}
      />
    </QueryClientProvider>
  )
}
