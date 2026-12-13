import { beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app'
import { TtlCache } from '../src/cache'
import { loadConfig } from '../src/config'
import type { AppContext } from '../src/context'
import { openDb } from '../src/db'
import { ApiError } from '../src/errors'
import { runWatchCycle } from '../src/workers/watch'

const MINT = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU'
const POOL = '5ffNQh2vGtw8iH1jQxJ1Gv5q7z3n6bW8kPq2yYbDQh2v'

function fakeContext() {
  let reserve = '120000'
  const pushed: unknown[] = []
  const config = loadConfig({ COINGECKO_API_KEY: 'test', DATABASE_PATH: ':memory:', RATE_LIMIT_PER_MINUTE: '1000' })
  const ctx = {
    config,
    db: openDb(':memory:'),
    cache: new TtlCache(),
    coingecko: {
      configured: true,
      tokenInfo: async () => ({
        address: MINT,
        name: 'BonkAI',
        symbol: 'BKAI',
        holders: { count: 900, distribution_percentage: { top_10: '61.2' } },
        mint_authority: 'no',
        freeze_authority: 'yes',
        gt_score: 30,
      }),
      tokenData: async () => ({
        address: MINT,
        name: 'BonkAI',
        symbol: 'BKAI',
        price_usd: '0.000412',
        total_reserve_in_usd: '18400',
      }),
      tokenPools: async () => [
        {
          address: POOL,
          name: 'BKAI / SOL',
          pool_created_at: new Date(Date.now() - 47 * 60_000).toISOString(),
          reserve_in_usd: reserve,
          transactions: { h1: { buys: 214, sells: 389 } },
          price_change_percentage: { h24: '-12.5', m5: '-2.1' },
          dexId: 'raydium',
          baseTokenAddress: MINT,
          quoteTokenAddress: 'So11111111111111111111111111111111111111112',
        },
      ],
      pool: async () => null,
      poolOhlcv: async () => [
        [1765300000, 1, 1, 1, 0.0005, 10],
        [1765296400, 1, 1, 1, 0.0004, 10],
      ],
      poolTrades: async () => [
        {
          tx_hash: 'sig1',
          tx_from_address: 'seller',
          kind: 'sell',
          volume_in_usd: '7200',
          block_timestamp: new Date(Date.now() + 1000).toISOString(),
          from_token_address: MINT,
          to_token_address: 'So11111111111111111111111111111111111111112',
        },
      ],
      simplePrices: async (mints: string[]) =>
        new Map(mints.map((m) => [m, { priceUsd: 0.0004, change24hPct: -10, totalReserveUsd: 18400 }])),
      tokensMulti: async () => new Map(),
    },
    jupiter: {
      quote: async () => {
        throw new ApiError('NO_ROUTE', "Jupiter can't find a pool deep enough to trade this token yet.")
      },
      hasRoute: async () => false,
    },
    rpc: {
      getMintInfo: async () => ({
        programId: 'x',
        mintAuthority: null,
        freezeAuthority: 'Creator1111',
        decimals: 6,
        supply: '1',
        extensions: [],
      }),
      getTokenAccounts: async () => [],
      holdsSeekerGenesisToken: async () => false,
    },
    flagsRpc: { getProgramAccounts: async () => [] },
    push: {
      send: async (messages: unknown[]) => {
        pushed.push(...messages)
        return { deadTokens: [] }
      },
    },
  } as unknown as AppContext
  return { ctx, pushed, setReserve: (v: string) => (reserve = v) }
}

describe('HTTP API', () => {
  let env: ReturnType<typeof fakeContext>
  let app: ReturnType<typeof createApp>
  let token: string

  const call = (method: string, path: string, body?: unknown, auth = true) =>
    app.request(path, {
      method,
      headers: { 'content-type': 'application/json', ...(auth ? { authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    })

  beforeEach(async () => {
    env = fakeContext()
    app = createApp(env.ctx)
    const res = await call(
      'POST',
      '/v1/devices',
      { platform: 'android', expoPushToken: 'ExponentPushToken[abc]' },
      false,
    )
    expect(res.status).toBe(201)
    token = ((await res.json()) as { token: string }).token
  })

  it('rejects protected routes without a device token', async () => {
    const res = await call('GET', '/v1/watchlist', undefined, false)
    expect(res.status).toBe(401)
    expect(await res.json()).toMatchObject({ error: { code: 'UNAUTHORIZED' } })
  })

  it('scans shared text into a HIGH verdict and records the share', async () => {
    const res = await call('POST', '/v1/scans', { text: `aped this CA: ${MINT} https://x.com/cryptoalpha_/status/1` })
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      verdict: { level: string; source: { label: string }; findings: { id: string }[]; attribution: { text: string } }
    }
    expect(body.verdict.level).toBe('HIGH')
    expect(body.verdict.source.label).toBe('@cryptoalpha_')
    expect(body.verdict.findings[0]!.id).toBe('freeze_authority')
    expect(body.verdict.attribution.text).toBe('Data by CoinGecko')

    const summary = await (await call('GET', '/v1/me/summary')).json()
    expect(summary).toEqual({ scansThisWeek: 1, highRiskSkipped: 1, watching: 0 })
    const shiller = await (await call('GET', '/v1/shillers/cryptoalpha_')).json()
    expect(shiller).toMatchObject({ handle: 'cryptoalpha_', tokensShared: 1, scoreLabel: 'NEW' })
  })

  it('returns NO_SOLANA_ADDRESS for an EVM address', async () => {
    const res = await call('POST', '/v1/scans', { text: 'gem 0x71C7656EC7ab88b098defB751B7401B5f6d8976F' })
    expect(res.status).toBe(422)
    expect(await res.json()).toMatchObject({ error: { code: 'NO_SOLANA_ADDRESS', details: { reason: 'evm_address' } } })
  })

  it('maps a missing Jupiter route to NO_ROUTE', async () => {
    const res = await call(
      'GET',
      `/v1/swap/quote?inputMint=So11111111111111111111111111111111111111112&outputMint=${MINT}&amount=500000000&slippageBps=50`,
    )
    expect(res.status).toBe(422)
    expect(await res.json()).toMatchObject({ error: { code: 'NO_ROUTE' } })
  })

  it('serves a chart oldest-first', async () => {
    const body = (await (await call('GET', `/v1/tokens/${MINT}/chart?range=1d`)).json()) as { points: { t: number }[] }
    expect(body.points.map((p) => p.t)).toEqual([1765296400, 1765300000])
  })

  it('watches a token, fires liquidity and large-sell alerts, and pushes them', async () => {
    expect((await call('PUT', `/v1/watchlist/${MINT}`, {})).status).toBe(200)
    await call('PUT', '/v1/settings', { liquidityDropPct: 30, largeSellUsd: 5000 })
    env.setReserve('70000') // 120K -> 70K = -42%
    env.ctx.cache.delete(`pools:${MINT}`)
    const created = await runWatchCycle(env.ctx)
    expect(created).toBe(2)
    const alerts = (await (await call('GET', '/v1/alerts')).json()) as {
      items: { type: string; title: string; body: string }[]
    }
    expect(alerts.items.map((a) => a.type).sort()).toEqual(['large_sell', 'liquidity_drop'])
    expect(alerts.items.find((a) => a.type === 'liquidity_drop')!.title).toBe('BonkAI liquidity down 42%')
    expect(alerts.items.find((a) => a.type === 'large_sell')!.body).toBe('One wallet sold $7.2K. Price moved −2.1%.')
    expect(env.pushed).toHaveLength(2)

    // Same conditions again: no duplicate alerts.
    expect(await runWatchCycle(env.ctx)).toBe(0)

    const list = (await (await call('GET', '/v1/watchlist')).json()) as {
      items: { triggered: string[]; sparkline: number[] }[]
    }
    expect(list.items[0]!.triggered.sort()).toEqual(['large_sell', 'liquidity_drop'])
    expect(list.items[0]!.sparkline).toEqual([0.0004, 0.0005])
  })

  it('fires one route-available alert once Jupiter can route the token', async () => {
    expect((await call('PUT', `/v1/watchlist/${MINT}`, { notifyOnRoute: true })).status).toBe(200)
    const routeAlerts = async () =>
      ((await (await call('GET', '/v1/alerts')).json()) as { items: { type: string; title: string }[] }).items.filter(
        (a) => a.type === 'route_available',
      )

    await runWatchCycle(env.ctx)
    expect(await routeAlerts()).toHaveLength(0)

    env.ctx.jupiter.hasRoute = async () => true
    await runWatchCycle(env.ctx)
    const alerts = await routeAlerts()
    expect(alerts).toHaveLength(1)
    expect(alerts[0]!.title).toBe('BKAI is tradable now')
    expect(env.pushed).toContainEqual(
      expect.objectContaining({ categoryId: 'route_alert', title: 'BKAI is tradable now' }),
    )

    // The watch is disarmed after it fires.
    await runWatchCycle(env.ctx)
    expect(await routeAlerts()).toHaveLength(1)
    const list = (await (await call('GET', '/v1/watchlist')).json()) as { items: { notifyOnRoute: boolean }[] }
    expect(list.items[0]!.notifyOnRoute).toBe(false)
  })

  it('validates settings', async () => {
    const res = await call('PUT', '/v1/settings', { quietHours: { start: '25:00', end: '07:00', tz: 'Africa/Lagos' } })
    expect(res.status).toBe(400)
    const ok = await call('PUT', '/v1/settings', { quietHours: { start: '00:00', end: '07:00', tz: 'Africa/Lagos' } })
    expect(await ok.json()).toMatchObject({ pushEnabled: true, liquidityDropPct: 30, largeSellUsd: 5000 })
  })
})
