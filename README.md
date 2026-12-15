# ShareScan

**Check before you ape.** See a Solana contract address on X or Telegram,
long-press the post, share it to ShareScan, and get a plain-language risk
verdict alongside a preview of the shared text. Then swap through your wallet, watch the
token for liquidity pulls and big sells, or walk away and flag the account that
shilled it, on Solana.

Built for the Solana Mobile track of the Long Tail hackathon (Seeker, Android).
All code in this repository was written during the hackathon, from 9 December 2026.

## Try it in two minutes

1. On an Android phone, download and install
   [ShareScan-v1.0.0.apk](https://github.com/martins-ngene/sharescan/releases/download/v1.0.0/ShareScan-v1.0.0.apk)
   (allow installs from your browser when asked). It talks to the deployed
   backend, so there is nothing to run.
2. Skip the wallet step if you like. Scanning works without a wallet.
3. Copy a post that contains a Solana token address, such as
   `CA: EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm`, and share it to ShareScan
   from X, Telegram or any app. Or tap Scan, choose Paste, and check it.
4. Read the verdict, open the flags, and watch the token. More tested addresses,
   from low to high risk, are under [Test addresses](#test-addresses).
5. To swap or flag, connect a wallet that supports Mobile Wallet Adapter. Flags
   are written to the `sharescan_flags` program on devnet.

Watch the [three-minute demo](https://youtu.be/UZTDw-nt8cU) to see the whole flow.

> Frontend engineers: start with [HANDSHAKE.md](HANDSHAKE.md). It maps every
> design screen to an endpoint, shows the wallet flows and lists open assumptions.

## Current status

Audit date: **2026-12-13**. The current app targets Android. See the [frontend integration status](HANDSHAKE.md#integration-status) for route and configuration details. Track remaining work in [todo.md](todo.md).

| Area                              | Implemented and verified                                                                                                                                                                                              |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Onboarding and wallet connection  | Splash, walkthrough and optional wallet connection. Android Fake Wallet approval and entry into Home were exercised.                                                                                                  |
| Scan and Android sharing          | Manual entry, camera UI, gallery QR decoding and Android text/URL shares. Live High and Low verdicts rendered from warm shares. An Ethereum share showed the correct error from a cold start in a local embedded APK. |
| Home, token details and watchlist | Live scan history, token details, chart ranges, verdicts, watch/unwatch, watch alerts and settings UI. A live scan appeared in Recent scans and adding it to Watching was verified.                                   |
| Shiller Score and holdings        | Search, profile, shared-token outcomes and holdings screens. Live test-wallet holdings returned HTTP 200. Populated Shiller layouts were checked with temporary display data.                                         |
| Swaps                             | Jupiter quote and no-route UI, wallet approval, high-risk guard and confirmed receipt UI.                                                                                                                             |
| Community flags                   | Flag form, memo preview and wallet signing code. App and backend flags configuration use devnet.                                                                                                                      |
| Watch notifications               | Backend alert worker, in-app lock-screen preview, Expo push registration, and tapping an alert opens the token. The preview displayed real watchlist alerts.                                                          |
| Build and deployment              | Local debug and embedded Android APKs built. App typecheck and lint passed. Backend typecheck and all 24 tests passed.                                                                                                |

Local configuration uses `.env` for the app API URL and signing cluster, and `backend/.env` for provider credentials. The local API health check reported **CoinGecko Pro**, **keyless Jupiter**, and **devnet flags**. Keyless mode confirms configuration selection. It does not verify that a Jupiter quote or swap succeeds. Push is configured for EAS project `@martins_ngene/sharescan` with Android package `com.martinsngene.sharescan`: `eas.json` has development, preview (APK) and production profiles pointing at the Fly backend, the FCM V1 service account key is stored in EAS credentials, and `google-services.json` (gitignored) reaches cloud builds through the `GOOGLE_SERVICES_JSON` EAS file variable read by `app.config.js`. For a local build, put Firebase's `google-services.json` in the repo root. Device delivery is not verified yet.

## Repository

| Path                               | What                                                                                         |
| ---------------------------------- | -------------------------------------------------------------------------------------------- |
| `src/`                             | Expo / React Native app (Expo Router, Uniwind), from the official `expo-kit-anchor` template |
| `packages/sdk/`                    | `@sharescan/sdk`: shared API types, typed client, address parser, swap helpers               |
| `backend/`                         | API server: CoinGecko and Jupiter proxy, verdict engine, watch alerts, Shiller Score         |
| `anchor/programs/sharescan_flags/` | Solana program storing community token flags                                                 |
| `anchor/src/client/flags/`         | Generated typed program client plus transaction helpers                                      |

## Documentation

| Doc                                                                                        | For                                                                                                                         |
| ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| This README                                                                                | What ShareScan is, how it fits together, setup and deploy                                                                   |
| [HANDSHAKE.md](HANDSHAKE.md)                                                               | Frontend contract: screen-to-endpoint map, HTTP API, errors, swap and flag wallet flows, program accounts, open assumptions |
| [`packages/sdk/src/types.ts`](packages/sdk/src/types.ts)                                   | Every request and response shape, with comments (the source of truth)                                                       |
| [`backend/.env.example`](backend/.env.example), [`.env.example`](.env.example)             | Every config value, with what it does                                                                                       |
| [`backend/src/domain/risk.ts`](backend/src/domain/risk.ts)                                 | How the risk score and findings are computed                                                                                |
| [`backend/src/domain/shillers.ts`](backend/src/domain/shillers.ts)                         | How the Shiller Score is computed                                                                                           |
| [`anchor/programs/sharescan_flags/src/lib.rs`](anchor/programs/sharescan_flags/src/lib.rs) | The on-chain flags program                                                                                                  |

## Architecture

```
 Android share sheet / QR / paste
              │ text or address
              ▼
   ┌──────────────────────┐   HTTPS + device token    ┌────────────────────────────┐
   │  Expo app (src/)     │ ────────────────────────▶ │  backend/ (Hono, Node 22)  │
   │  @sharescan/sdk      │ ◀──────────────────────── │  SQLite, 60 s watch worker │
   │  MWA (wallet-ui)     │                           └─────┬───────────┬──────────┘
   └──────────┬───────────┘                                 │           │
              │ sign and send                      CoinGecko onchain   Jupiter, Solana RPC,
              ▼                                    (key stays here)    Expo push
   Wallet (Seed Vault, Phantom, Fake Wallet)
              │
              ▼
   Solana: Jupiter swaps, sharescan_flags program
```

### How it works

1. **Scan.** The app sends shared text or an address to `POST /v1/scans`. The
   backend pulls the address and the poster's handle out of the text, then reads
   CoinGecko (token data, security info, pools) and the mint account on chain in
   parallel, plus any community flags from the `sharescan_flags` program.
2. **Verdict.** A deterministic engine turns those facts into a 0 to 100 risk
   score, a LOW / MEDIUM / HIGH level, a one-line headline and plain-language
   findings (freeze authority, holder concentration, pool age, liquidity, sell
   pressure, flags).
3. **Act.** Swap: the backend gets a Jupiter quote and builds the unsigned
   transaction, and the wallet signs and sends it over Mobile Wallet Adapter.
   Watch: a worker checks watched tokens every 60 seconds and pushes alerts for
   liquidity drops, large sells, or a swap route opening. Walk away: the user
   signs a flag into the `sharescan_flags` program, which every ShareScan user
   then sees.
4. **Shiller Score.** Each share records who posted the address and the price.
   24 hours later the backend prices it again, and each account's score is
   built from those outcomes and the on-chain flags that name it.

Secrets (CoinGecko key, Jupiter key, RPC URL) live only in `backend/.env`. The
APK holds no keys, only a per-device token the backend issues.

## Setup

Requirements: Node 22.13+, Android Studio or a Seeker, and for program work Rust
(plus the Solana and Anchor CLIs to deploy).

```bash
npm install
test -f .env || cp .env.example .env
test -f backend/.env || cp backend/.env.example backend/.env
```

Set `COINGECKO_API_KEY` and the matching `COINGECKO_API_PLAN` in `backend/.env`. On the Android emulator, set `EXPO_PUBLIC_SHARESCAN_API_URL=http://10.0.2.2:8787`. Set the host LAN address for a physical device on the same network, or `https://sharescan-api.fly.dev` to use the deployed API. Keep provider keys out of `EXPO_PUBLIC_*` settings.

Run the backend:

```bash
cd backend && npm install && npm run dev
```

Run the app on an emulator or device:

```bash
npm run android
```

After changing an Expo config plugin or native dependency, regenerate and rebuild the Android app. Use an embedded build to test sharing into a stopped app without Metro.

Install the [Fake Wallet](https://github.com/solana-mobile/mobile-wallet-adapter/releases)
on the emulator to test connect and sign.

### The Solana program

```bash
npm run anchor:test:unit   # Rust unit tests, no Solana CLI needed
npm run idl:flags          # rebuild the IDL with cargo only, then regenerate the TS client
npm run anchor:test        # full localnet tests (needs Solana + Anchor CLIs)
```

**Live on devnet:** [`6ZWRPxEsosgpJMrNECEbmWfcR89Tic94zs7qohbLQgDG`](https://explorer.solana.com/address/6ZWRPxEsosgpJMrNECEbmWfcR89Tic94zs7qohbLQgDG?cluster=devnet)
(devnet build, which also accepts empty accounts as mints so you can test without creating tokens).

Deploying to devnet needs Agave (Solana CLI) 4.4+, Anchor 1.2.2 and a funded devnet wallet.
Devnet only accepts new programs in the SBPFv3 format, which older toolchains cannot build
(the deploy fails with "Detected sbpf_version required by the executable which are not enabled").

```bash
cd anchor && anchor build -- --features devnet && anchor program deploy --provider.cluster devnet
```

The program keypair lives in `anchor/target/deploy/sharescan_flags-keypair.json`.
It is gitignored. Back it up somewhere safe: losing it means a new program id.

### Backend deploy

The backend is a long-running Node process (it polls watched tokens every 60
seconds), so host it where a process can stay up with a small disk.

**Live:** <https://sharescan-api.fly.dev> ([health](https://sharescan-api.fly.dev/health)).
Fly.io app `sharescan-api` in `fra` (Frankfurt): one `shared-cpu-1x` 256 MB machine kept
running, with the 1 GB volume `sharescan_data` mounted at `/data` for SQLite.
[`fly.toml`](fly.toml) sits at the repo root because the Dockerfile needs
`packages/sdk` in its build context.

```bash
# from the repo root, logged in with `fly auth login`
grep -vE '^(PORT|HOST|DATABASE_PATH|TRUST_PROXY)=' backend/.env | fly secrets import   # first time, or when keys change
fly deploy
curl https://sharescan-api.fly.dev/health
```

Keep it at exactly one machine: SQLite has a single writer, and the volume
belongs to one machine. Do not `fly scale count` above 1.

To run the same image elsewhere (a VM, Railway, Render), use Docker Compose:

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
  and watch alerts as push notifications that open the token when tapped.

## What you can scan

ShareScan checks **Solana token mint addresses**. You can give it one in four ways:

| Input                                                                        | Example                                                                       |
| ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| A raw mint address, pasted on Home                                           | `JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN`                                 |
| A post or message that contains one, shared from X, Telegram or any app      | `CA: EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm wif is going to the moon`   |
| A token page link from DEX Screener, pump.fun, Solscan or Birdeye            | `https://dexscreener.com/solana/EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm` |
| A QR code, from the camera or a photo, holding an address or a `solana:` URI | `solana:JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN`                          |

When the shared text also has an X or Telegram post link, ShareScan records who
shilled the token, and that handle gets a Shiller Score once the 24-hour outcome
settles. For example:
`https://x.com/cryptoalpha/status/123 new gem CA: EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm`.

What ShareScan rejects:

- Ethereum and other EVM addresses (`0x…`). It says it only checks Solana tokens.
- Tickers on their own, such as `$BONK`. There is no address to check.
- Solana addresses that are not token mints, such as a wallet, or a mint
  CoinGecko does not know. It answers "We couldn't find a Solana token at this address."

### Test addresses

Checked against the deployed backend on 15 December 2026.

| Expected verdict | Token                                    | Mint                                           |
| ---------------- | ---------------------------------------- | ---------------------------------------------- |
| Low              | Jupiter (JUP)                            | `JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN`  |
| Low              | Bonk                                     | `DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263` |
| Low              | dogwifhat (WIF)                          | `EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm` |
| Low              | Wrapped SOL                              | `So11111111111111111111111111111111111111112`  |
| Medium           | ZAZU (new pool, thin liquidity)          | `EP2mcpWheUEJ3rcbE4iMJAvcD5BJyhEUjGfVvRKkJVUf` |
| High             | FIGHT (top 10 hold 100%, tiny liquidity) | `eyyTtzVN1DnB2gAgNBi9bi41qHUtjQSwngFQkDxi73Y`  |
| High             | FPP (top 10 hold 100%, tiny liquidity)   | `25RtSN13ustbrQKC76DUVzfTuvYe18WEnq7fVJoApump` |

The low-risk tokens are established and stay stable. Medium and high verdicts
come from brand-new pools and change as they age, gain liquidity or die. To find
fresh ones, take a token from a new pool on DEX Screener or pump.fun. Verdicts
are live, so the score can differ from this table.

## Screenshots

Stills from the [demo video](https://youtu.be/UZTDw-nt8cU), recorded on an Android phone against the live backend.

| From a post to a verdict                                                        | A low-risk verdict                                                     | A high-risk verdict                                                                                       |
| ------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| ![How ShareScan works: share, scan, verdict](docs/screenshots/how-it-works.jpg) | ![Bonk comes back low risk, 26](docs/screenshots/low-risk-verdict.jpg) | ![Pump Is Life comes back high risk, 70, with two critical flags](docs/screenshots/high-risk-verdict.jpg) |

## APK and demo

- **Android APK:** [ShareScan-v1.0.0.apk](https://github.com/martins-ngene/sharescan/releases/download/v1.0.0/ShareScan-v1.0.0.apk) from the [v1.0.0 release](https://github.com/martins-ngene/sharescan/releases/tag/v1.0.0). Devnet build, using the deployed backend at `https://sharescan-api.fly.dev`. Download it on an Android phone and allow installs from your browser.
- **Demo video:** [youtu.be/UZTDw-nt8cU](https://youtu.be/UZTDw-nt8cU)

To build it yourself, see [Setup](#setup). Local build outputs are under `android/app/build/outputs/apk/`.

## License

Apache 2.0 (from the template), see [LICENSE](LICENSE).
