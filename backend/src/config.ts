import { z } from 'zod'

const bool = z
  .string()
  .optional()
  .transform((v) => v === 'true' || v === '1')

const optionalString = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() ? v.trim() : undefined))

const schema = z.object({
  PORT: z.coerce.number().int().default(8787),
  HOST: z.string().default('0.0.0.0'),
  COINGECKO_API_KEY: optionalString,
  COINGECKO_API_PLAN: z.enum(['pro', 'demo']).default('pro'),
  JUPITER_API_KEY: optionalString,
  JUPITER_API_URL: optionalString,
  SOLANA_RPC_URL: z.string().url().default('https://api.mainnet-beta.solana.com'),
  FLAGS_CLUSTER: z.enum(['devnet', 'mainnet-beta', 'localnet']).default('devnet'),
  FLAGS_RPC_URL: z.string().url().default('https://api.devnet.solana.com'),
  FLAGS_PROGRAM_ID: z.string().min(32).default('6ZWRPxEsosgpJMrNECEbmWfcR89Tic94zs7qohbLQgDG'),
  EXPO_ACCESS_TOKEN: optionalString,
  DATABASE_PATH: z.string().default('./data/sharescan.sqlite'),
  WATCH_POLL_SECONDS: z.coerce.number().int().min(15).default(60),
  SHILLER_SETTLE_POLL_SECONDS: z.coerce.number().int().min(30).default(300),
  RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).default(120),
  TRUST_PROXY: bool,
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  DISABLE_WORKERS: bool,
})

export type Config = z.infer<typeof schema>

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.safeParse(env)
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n  ')
    throw new Error(`Invalid environment:\n  ${issues}`)
  }
  return parsed.data
}

export function coingeckoBaseUrl(config: Config): string {
  return config.COINGECKO_API_PLAN === 'pro'
    ? 'https://pro-api.coingecko.com/api/v3'
    : 'https://api.coingecko.com/api/v3'
}

export function jupiterBaseUrl(config: Config): string {
  if (config.JUPITER_API_URL) return config.JUPITER_API_URL.replace(/\/+$/, '')
  return config.JUPITER_API_KEY ? 'https://api.jup.ag/swap/v1' : 'https://lite-api.jup.ag/swap/v1'
}
