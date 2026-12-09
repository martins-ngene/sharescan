import type { Config } from './config'
import type { Db } from './db'
import { TtlCache } from './cache'
import { CoinGeckoClient } from './services/coingecko'
import { JupiterClient } from './services/jupiter'
import { PushService } from './services/push'
import { SolanaRpc } from './services/solana-rpc'

/** Everything a route or worker needs. Built once at startup; swap pieces in tests. */
export interface AppContext {
  config: Config
  db: Db
  coingecko: CoinGeckoClient
  jupiter: JupiterClient
  /** Mainnet RPC: mints, holdings, Seeker Genesis Token. */
  rpc: SolanaRpc
  /** RPC of the cluster the flags program lives on. */
  flagsRpc: SolanaRpc
  push: PushService
  cache: TtlCache
}

export function createContext(config: Config, db: Db): AppContext {
  return {
    config,
    db,
    coingecko: new CoinGeckoClient(config),
    jupiter: new JupiterClient(config),
    rpc: new SolanaRpc(config.SOLANA_RPC_URL, 'solana-rpc'),
    flagsRpc: new SolanaRpc(config.FLAGS_RPC_URL, 'flags-rpc'),
    push: new PushService(config),
    cache: new TtlCache(),
  }
}
