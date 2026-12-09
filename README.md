# ShareScan

**Check before you ape.** See a Solana contract address on X or Telegram,
long-press the post, share it to ShareScan, and get a plain-language risk
verdict on top of the app you're in. Then swap through your wallet, watch the
token for liquidity pulls and big sells, or walk away and flag the account that
shilled it, on Solana.

Built for the Solana Mobile track of the Long Tail hackathon (Seeker, Android).
All code in this repository was written during the hackathon, from 9 December 2026.

> Frontend engineers: start with [HANDSHAKE.md](HANDSHAKE.md). It maps every
> design screen to an endpoint, shows the wallet flows and lists open assumptions.

## Repository

| Path                               | What                                                                                         |
| ---------------------------------- | -------------------------------------------------------------------------------------------- |
| `src/`                             | Expo / React Native app (Expo Router, Uniwind), from the official `expo-kit-anchor` template |
| `packages/sdk/`                    | `@sharescan/sdk`: shared API types, typed client, address parser, swap helpers               |
| `backend/`                         | API server: CoinGecko and Jupiter proxy, verdict engine, watch alerts, Shiller Score         |
| `anchor/programs/sharescan_flags/` | Solana program storing community token flags                                                 |
| `anchor/src/client/flags/`         | Generated typed program client plus transaction helpers                                      |

## Setup

Requirements: Node 22.13+, Android Studio or a Seeker, and for program work Rust
(plus the Solana and Anchor CLIs to deploy).

```bash
npm install
cp .env.example .env                 # app config, no secrets
cp backend/.env.example backend/.env # CoinGecko key and other secrets go here only
```

Run the backend:

```bash
cd backend && npm install && npm run dev
```

Run the app on an emulator or device:

```bash
npm run android
```

Install the [Fake Wallet](https://github.com/solana-mobile/mobile-wallet-adapter/releases)
on the emulator to test connect and sign.

### The Solana program

```bash
npm run anchor:test:unit   # Rust unit tests, no Solana CLI needed
npm run idl:flags          # rebuild the IDL with cargo only, then regenerate the TS client
npm run anchor:test        # full localnet tests (needs Solana + Anchor CLIs)
```

Deploying to devnet (needs the Solana and Anchor CLIs and a funded devnet wallet):

```bash
cd anchor && anchor build -- --features devnet && anchor program deploy --provider.cluster devnet
```

The program keypair lives in `anchor/target/deploy/sharescan_flags-keypair.json`.
It is gitignored. Back it up somewhere safe: losing it means a new program id.

### Backend deploy

The backend is a long-running Node process (it polls watched tokens every 60
seconds), so host it where a process can stay up with a small disk: Railway,
Fly.io or Render, with a volume mounted at `/data`.

```bash
docker compose up -d --build   # reads backend/.env, stores data in a named volume
curl localhost:8787/health
```

The app itself is not containerised: judges install the APK, and the APK
talks to your deployed API through `EXPO_PUBLIC_SHARESCAN_API_URL`, which is
baked in at build time. Deploy the API before building the release APK.

Set `TRUST_PROXY=true` behind the host's proxy.

## How the CoinGecko API is used

All CoinGecko calls go through `backend/`, so the API key never ships in the APK.
The app shows "Data by CoinGecko" wherever this data appears.

| Feature                                                                            | CoinGecko endpoint (network `solana`)                     |
| ---------------------------------------------------------------------------------- | --------------------------------------------------------- |
| Verdict: price, total liquidity, name and image                                    | `/onchain/networks/solana/tokens/{address}`               |
| Verdict: mint and freeze authority, honeypot, holder count, top-10 share, GT score | `/onchain/networks/solana/tokens/{address}/info`          |
| Verdict: main pool, pool age, 1h buys and sells, 24h change                        | `/onchain/networks/solana/tokens/{address}/pools`         |
| Token chart (1H, 6H, 1D, 1W) and watchlist sparklines                              | `/onchain/networks/solana/pools/{pool}/ohlcv/{timeframe}` |
| Watch alerts: single sells above your threshold                                    | `/onchain/networks/solana/pools/{pool}/trades`            |
| Watchlist prices, wallet holdings, Shiller Score 24h outcomes                      | `/onchain/simple/networks/solana/token_price/{addresses}` |
| Wallet holdings names and images                                                   | `/onchain/networks/solana/tokens/multi/{addresses}`       |
| Resolving a DEX pair link to its token                                             | `/onchain/networks/solana/pools/{address}`                |

## How Solana Mobile is used

- **Mobile Wallet Adapter** (via `@wallet-ui/react-native-kit`) to connect, sign
  and send: Jupiter swaps built by the backend, and flag transactions for the
  `sharescan_flags` program.
- **On-chain program**: `sharescan_flags` stores one flag per wallet per token
  (reason and the shiller's handle) and per-token counts. Every ShareScan user
  reads the same flags.
- **Seeker Genesis Token**: flags from SGT holders carry a verified badge and
  weigh more in the verdict and the Shiller Score.
- **Phone-only flows**: Android share sheet as the entry point, camera QR scan,
  and push alerts with "Sell now" and "Rescan" actions.

## Screenshots

_To add: two to four screenshots or GIFs of the share-to-verdict, swap and alert flows._

## APK and demo

_To add: link to the GitHub release APK and the demo video._

## License

Apache 2.0 (from the template), see [LICENSE](LICENSE).
