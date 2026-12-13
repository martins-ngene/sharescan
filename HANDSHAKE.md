# HANDSHAKE: backend, SDK and program contract for the frontend

This is the agreement between the backend/contract side (Martins) and the app
side. If something here and the code disagree, the code in
`packages/sdk/src/types.ts` wins: it is the single source of truth for every
request and response, and both the backend and the app compile against it.

Items marked **ASSUMPTION** are calls made without a final decision. Raise them
in the team chat before building on them.

---

## Integration status

Audit date: **2026-12-13**. [README](README.md#current-status) summarizes verification. Track outstanding work in [todo.md](todo.md).

| Integration                   | Current implementation                                                                                                                                       | Configuration and verification                                                                                                                                                 |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| App API and device identity   | [Device client](src/features/api/device-client.ts) registers a device token, stores it securely on native platforms, and renews it on authorization failure. | App API URL targets local development. Android scans, Watching and live holdings were exercised.                                                                               |
| Android share and scanner     | [Intent redirect](src/app/+native-intent.ts), [share route](src/app/shared.tsx), and [scanner](src/app/scan.tsx).                                            | Android text and URI-list MIME types are enabled in the Expo Sharing plugin. Warm live shares and a cold invalid-address share were verified. Gallery QR decoded successfully. |
| Results, errors and reminders | Shared verdict component, replacement address input, QR shortcut, and saved retry queue.                                                                     | The app retries queued scans while active. Reconnection delivery remains unverified. Progress rows show activity rather than individual backend check results.                 |
| Wallet, swap and flags        | Mainnet gate for Jupiter signing, confirmation after RPC confirmation, and a wallet-signed flag instruction with a memo.                                     | Local app signs on devnet. Wallet approval was tested with Fake Wallet. Live signed swaps and flags remain unverified.                                                         |
| Settings and alerts           | Device preferences, server alert thresholds and quiet hours, action routing, and an in-app alert preview.                                                    | The backend worker produced alerts shown in the preview. EAS project and FCM are configured; real push delivery and cold-start tap routing were verified on Android on 2026-12-13.                              |
| Backend runtime               | Local Hono API, CoinGecko Pro, Solana RPCs, and SQLite.                                                                                                      | Local health passed. Jupiter uses keyless configuration. Backend typecheck and 24 tests passed. Hosted at https://sharescan-api.fly.dev (Fly.io, persistent volume); public health and a DB restart check passed on 2026-12-13. Public release links are undocumented.                      |

The backend uses `SOLANA_RPC_URL` for mainnet holdings and `FLAGS_RPC_URL` plus `FLAGS_CLUSTER` for program reads. `DATABASE_PATH` selects the SQLite file. Keep `COINGECKO_API_KEY`, optional `JUPITER_API_KEY`, credentials embedded in RPC URLs, and optional `EXPO_ACCESS_TOKEN` on the backend. The optional Expo access token is for enhanced Expo push security. It does not replace the project ID or platform delivery credentials.

---

## 1. Repo layout and who owns what

| Path                                                    | What                                                                                                         | Owner    |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | -------- |
| `src/`                                                  | Expo Router app (screens, components). Scaffolded from the `expo-kit-anchor` template                        | Frontend |
| `packages/sdk/`                                         | `@sharescan/sdk`: API types, typed HTTP client, address parser, swap helpers                                 | Backend  |
| `anchor/programs/sharescan_flags/`                      | Solana program for on-chain token flags                                                                      | Backend  |
| `anchor/src/client/flags/`                              | Typed program client (Codama) plus `getFlagTokenInstructions` helpers                                        | Backend  |
| `anchor/programs/hello_world/` + `src/features/counter` | Template demo, kept so you can test connect and sign with the Fake Wallet. Delete when you no longer need it | Frontend |
| `backend/`                                              | Node API: CoinGecko and Jupiter proxy, verdicts, watch alerts, Shiller Score                                 | Backend  |

Imports in the app:

```ts
import { createShareScanClient, parseSharedText, decodeSwapTransaction, toBaseUnits } from '@sharescan/sdk'
import type { Verdict, WatchItem } from '@sharescan/sdk'
import { getFlagTokenInstructions, FLAG_ACCOUNT_SIZE } from '@project/anchor'
```

Both aliases are set in the root `tsconfig.json`.

---

## 2. Running it locally

```bash
# 1. Backend (needs Node 22.13+)
cp backend/.env.example backend/.env   # put the CoinGecko key in it
cd backend && npm install && npm run dev  # http://localhost:8787/health

# 2. App
cp .env.example .env                    # EXPO_PUBLIC_SHARESCAN_API_URL=http://10.0.2.2:8787 for the emulator
npm install && npm run android
```

`GET /health` tells you whether the CoinGecko key is set (`"coingecko": "pro"`
or `"missing-key"`).

**No API key ever goes in the app.** Anything prefixed `EXPO_PUBLIC_` ships in
the APK. The only secret-like value the app holds is the per-device token the
backend issues, which you keep in `expo-secure-store`.

---

## 3. Architecture

```
 Android share sheet / QR / paste
              │ text or address
              ▼
   ┌──────────────────────┐   HTTPS + Bearer device token   ┌────────────────────────────┐
   │  Expo app (src/)     │ ──────────────────────────────▶ │  backend (Hono, Node 22)   │
   │  @sharescan/sdk      │ ◀────────────────────────────── │  SQLite, 60s watch worker  │
   │  MWA via wallet-ui   │        JSON (types.ts)          └──────┬──────────┬──────────┘
   └──────────┬───────────┘                                        │          │
              │ signAndSendTransaction                    CoinGecko onchain   Jupiter, Solana RPC,
              ▼                                           (key server-side)   Expo push
     Wallet (Seed Vault / Phantom / Fake Wallet)
              │
              ▼
     Solana: Jupiter swap tx, sharescan_flags program
```

---

### 3.1 Scan to verdict

```mermaid
sequenceDiagram
    actor U as User
    participant A as App
    participant B as Backend
    participant CG as CoinGecko
    participant RPC as Solana RPC
    U->>A: Share post to ShareScan
    A->>B: POST /v1/scans { text }
    B->>B: parseSharedText (address + @handle)
    par in parallel
        B->>CG: token, token info, pools
        B->>RPC: mint account (authorities)
        B->>RPC: sharescan_flags accounts for mint
    end
    B->>B: assessRisk → score, level, findings
    B->>B: record scan + share (Shiller Score)
    B-->>A: { scanId, verdict }
    A-->>U: Verdict sheet (Data by CoinGecko)
```

## 4. App integration

### 4.1 Client and device token

Use `withDeviceClient` from [the device client](src/features/api/device-client.ts). It registers on demand and handles concurrent registration. The native SecureStore key is `sharescan.device-token`. The main app associates the connected wallet with the registered device through `updateDevice({ wallet })` and clears it on disconnect.

### 4.2 Push notifications

[Notification registration and routing](src/features/flow/notifications.tsx) use `expo-notifications`. Set an Expo project ID in app configuration or `EXPO_PUBLIC_EAS_PROJECT_ID`, configure FCM for Android or APNs for an iOS build, and rebuild the native app. Register the device from Settings to request permission and send the Expo push token to the backend.

- Android channel `watch-alerts` uses high importance.
- `watch_alert` exposes **Sell now** and **Rescan**. `route_alert` exposes **Rescan**.
- **To remove (decided 2026-12-13): the Sell now / Rescan notification buttons.** Why:
  - Expo push messages with a `title` and `body` arrive on Android as FCM _notification_ messages ([Expo: What you need to know](https://docs.expo.dev/push-notifications/what-you-need-to-know/), "Notification Message").
  - When the app is in the background or closed, Android draws these itself ("OS shows notification"). `expo-notifications` (58.1.11) only adds category actions when it builds the notification (`ExpoNotificationBuilder.kt`, `addActionsToBuilder`), so the buttons never appear. A test on 2026-12-13 confirmed this on Android.
  - Making them work would need data-only pushes plus a background task that draws the notification. Doze delays or drops those, and they stop after a force-stop, which is too unreliable for the demo.
  - A tap already opens the token from a cold start (verified 2026-12-13 on the preview build), and that screen has its own Sell and Rescan buttons.
  - So remove the category actions in [notifications.tsx](src/features/flow/notifications.tsx) (lines 40-56). Keep the tap-to-open routing and the buttons in the in-app alert preview.
- The payload carries `alertId`, `type`, `mint` and `categoryId`. The app validates the mint before routing. **Sell now** opens the sell flow. **Rescan** requests a fresh verdict.
- The [lock-screen preview](src/app/alert-preview.tsx) reads stored alerts from the API and can be used independently of push registration.

### 4.3 Android share intent

The `expo-sharing` plugin registers Android `ACTION_SEND` for `text/plain` and `text/uri-list`. Expo Router maps the incoming link to [the share route](src/app/shared.tsx), which consumes the native payload, validates it locally with the SDK, and sends `scan({ text })`. The backend extracts the token and the source handle when the supplied text contains a supported X or Telegram link. The app reconstructs a preview from the incoming text. Android sharing was verified in a running dev build and from a stopped embedded APK. iOS incoming sharing is outside the current configured target.

---

## 5. Screen to endpoint map

| Design screen                                | Calls                                                                                                                                                                                                                      |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Onboarding, Connect wallet, Wallet connected | MWA `connect()` from the template, then `getHoldings(address)`; the main app synchronizes the device wallet with `updateDevice({ wallet })` for "Holdings loaded" and "Seeker Genesis Token found" (`seekerGenesisHolder`) |
| Home: stats tiles                            | `getHomeSummary()` → `scansThisWeek`, `highRiskSkipped`, `watching`                                                                                                                                                        |
| Home: Recent scans                           | `listScans()`                                                                                                                                                                                                              |
| Scan QR / paste / search                     | `parseSharedText()` locally, then `scan({ address, source: { kind: 'qr' \| 'manual', label } })`                                                                                                                           |
| Scanning token (progress list)               | Single `scan()` call; animate the rows client-side while it runs (usually 1 to 2 s)                                                                                                                                        |
| Verdict sheet (LOW / MEDIUM / HIGH)          | `scan()` result `verdict`: gauge `score`, pill `level`, `headline`, expandable `findings[]` (`severity` picks icon and colour), metric tiles from `verdict.market`                                                         |
| "No Solana address found"                    | `scan()` throws `ShareScanApiError` with `code: 'NO_SOLANA_ADDRESS'`, `details.reason: 'evm_address'`, `details.received: '0x71C7…976F'`                                                                                   |
| "Couldn't check this token"                  | `ShareScanApiError` with `status: 0` or `code: 'UPSTREAM_UNAVAILABLE'`. "Remind me when it's ready" is client-side: save the address and retry while the app is active                                                     |
| Token details                                | `getToken(mint)` and `getChart(mint, '1h' \| '6h' \| '1d' \| '1w')`; the verdict pill uses `token.verdict` (null if never scanned, then call `getVerdict`)                                                                 |
| Watch button (eye)                           | `watch(mint, { source })` / `unwatch(mint)`; `TokenDetail.watching` tells you the state                                                                                                                                    |
| Watching tab                                 | `getWatchlist()` → rows with `sparkline`, `triggered` chips, `holding`; banner from `listAlerts(1)`; "Live every 60s" from `pollIntervalSeconds`                                                                           |
| Push alert lock screen                       | Sent by the backend; see 4.2                                                                                                                                                                                               |
| Swap sheet, slide to swap                    | `getSwapQuote` → `buildSwapTransaction` → MWA sign and send → `confirmSwap`; see section 7                                                                                                                                 |
| No swap route yet                            | `getSwapQuote` throws `code: 'NO_ROUTE'`. "Watch token" = `watch(mint, { notifyOnRoute: true })`; "Try 0.1 SOL" = quote again with `toBaseUnits('0.1', 9)`                                                                 |
| Swap confirmed                               | Your own state plus `confirmSwap`; "Watch SOLX now?" = `watch(mint)`                                                                                                                                                       |
| Shillers tab                                 | `searchShillers(query)`                                                                                                                                                                                                    |
| Shiller Score profile                        | `getShiller(handle)` → ring `score` (null = not enough data, show "–"), `scoreLabel` chip, `summary`, tiles, `shares[]` (`pending` rows show "pending"), `onchainFlags` / `seekerGenesisFlags`                             |
| Flag sheet                                   | Program transaction, see section 8. Count shown afterwards from `getFlags(mint)`                                                                                                                                           |
| Wallet tab                                   | `getHoldings(address)` → `solBalance`, `totalValueUsd`, `holdings[].risk`, `highRiskCount`, `seekerGenesisHolder`                                                                                                          |
| Settings: Watch alerts                       | `getSettings()` / `updateSettings({ pushEnabled, liquidityDropPct, largeSellUsd, quietHours })`                                                                                                                            |
| Settings: Swaps, Feel                        | **Device-only** (AsyncStorage): default amount (0.5 SOL), slippage (0.5% = 50 bps), 3-second lock on HIGH, haptics, animations. The backend does not store these                                                           |

---

## 6. HTTP API reference

Base URL: `EXPO_PUBLIC_SHARESCAN_API_URL`. The deployed API is `https://sharescan-api.fly.dev` (Fly.io, see the README's Backend deploy section). All bodies are JSON. Auth is
`Authorization: Bearer <device token>`. Types are in `packages/sdk/src/types.ts`.

| Method and path                           | Auth     | Request                     | Response                               |
| ----------------------------------------- | -------- | --------------------------- | -------------------------------------- |
| `GET /health`                             | none     |                             | status                                 |
| `POST /v1/devices`                        | none     | `RegisterDeviceRequest`     | `RegisterDeviceResponse` (201)         |
| `PATCH /v1/devices/me`                    | yes      | `UpdateDeviceRequest`       | `{ ok: true }`                         |
| `POST /v1/parse`                          | none     | `{ text }`                  | `ParseResult`                          |
| `POST /v1/scans`                          | yes      | `ScanRequest`               | `ScanResponse`                         |
| `GET /v1/scans?limit=20`                  | yes      |                             | `ScanListResponse`                     |
| `GET /v1/me/summary`                      | yes      |                             | `HomeSummary`                          |
| `GET /v1/tokens/:mint`                    | optional |                             | `TokenDetail`                          |
| `GET /v1/tokens/:mint/verdict?fresh=true` | optional |                             | `Verdict` (cached 30 s unless `fresh`) |
| `GET /v1/tokens/:mint/chart?range=1d`     | optional | `1h` `6h` `1d` `1w`         | `ChartResponse` (oldest first)         |
| `GET /v1/tokens/:mint/flags`              | optional |                             | `FlagSummary`                          |
| `GET /v1/watchlist`                       | yes      |                             | `WatchlistResponse`                    |
| `PUT /v1/watchlist/:mint`                 | yes      | `WatchRequest`              | `WatchItem`                            |
| `DELETE /v1/watchlist/:mint`              | yes      |                             | 204                                    |
| `GET /v1/alerts?limit=20`                 | yes      |                             | `AlertListResponse`                    |
| `GET /v1/settings`                        | yes      |                             | `AlertSettings`                        |
| `PUT /v1/settings`                        | yes      | `Partial<AlertSettings>`    | `AlertSettings`                        |
| `GET /v1/swap/quote`                      | yes      | `SwapQuoteRequest` as query | `SwapQuote`                            |
| `POST /v1/swap/transaction`               | yes      | `SwapTransactionRequest`    | `SwapTransactionResponse`              |
| `POST /v1/swap/confirm`                   | yes      | `SwapConfirmRequest`        | `{ ok: true }`                         |
| `GET /v1/wallets/:address/holdings`       | optional |                             | `WalletHoldings`                       |
| `GET /v1/shillers?query=`                 | optional |                             | `ShillerListResponse`                  |
| `GET /v1/shillers/:handle`                | optional |                             | `ShillerProfile` (404 if never seen)   |

Rate limit: `RATE_LIMIT_PER_MINUTE` (default 120) per device, or per IP when
anonymous. Over the limit you get 429 `RATE_LIMITED` with `retry-after`.

### 6.1 Errors

Every non-2xx body is `{ error: { code, message, details? } }`. The SDK throws
`ShareScanApiError` with `status`, `code`, `message`, `details`.

| code                                   | HTTP | Show                                                            |
| -------------------------------------- | ---- | --------------------------------------------------------------- |
| `NO_SOLANA_ADDRESS`                    | 422  | "No Solana address found" sheet. `details` is the `ParseResult` |
| `TOKEN_NOT_FOUND`                      | 404  | "We couldn't find a Solana token at this address"               |
| `NO_ROUTE`                             | 422  | "No swap route yet" sheet                                       |
| `QUOTE_EXPIRED`                        | 410  | Silently fetch a new quote                                      |
| `UPSTREAM_UNAVAILABLE` (or status 0)   | 503  | "Couldn't check this token"                                     |
| `RATE_LIMITED`                         | 429  | Back off and retry                                              |
| `UNAUTHORIZED`                         | 401  | Token lost: register the device again                           |
| `BAD_REQUEST`, `NOT_FOUND`, `INTERNAL` |      | Generic error                                                   |

### 6.2 Numbers and formatting

- USD values are numbers. Format them in the app (`$2.41M`, `$121K`).
- Token amounts that get signed are **strings in base units**. Use
  `toBaseUnits('0.5', 9)` and `fromBaseUnits(outAmount, decimals)` from the SDK.
  `verdict.token.decimals` gives the decimals of the scanned token.
- `findings[].title` and `detail` and `verdict.headline` are ready to display.
- Risk colours: score 0 to 29 LOW, 30 to 59 MEDIUM, 60 to 100 HIGH (`level` is
  already computed; do not re-derive it).

### 6.3 CoinGecko attribution (required by the hackathon)

Every response that shows CoinGecko data includes
`attribution: { text: 'Data by CoinGecko', url }`. Render it on every screen that
shows prices, liquidity, charts or holder data, with "CoinGecko" linked to
`url`, following https://brand.coingecko.com/resources/attribution-guide. The
designs already place it in the footer of each screen; keep it there.

---

## 7. Swap flow (Mobile Wallet Adapter)

```mermaid
sequenceDiagram
    participant A as App
    participant B as Backend
    participant J as Jupiter
    participant W as Wallet (MWA)
    participant S as Solana
    A->>B: GET /v1/swap/quote
    B->>J: /quote
    alt no route
        B-->>A: 422 NO_ROUTE → "No swap route yet"
    else route
        B-->>A: SwapQuote { quoteId, expiresAt }
        A->>B: POST /v1/swap/transaction { quoteId, userPublicKey }
        B->>J: /swap
        B-->>A: base64 unsigned tx
        A->>W: signAndSendTransaction
        W->>S: send
        W-->>A: signature
        A->>S: wait for confirmation
        A->>B: POST /v1/swap/confirm
    end
```

```ts
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { getBase58Decoder } from '@solana/kit'
import { SOL_MINT, decodeSwapTransaction, toBaseUnits } from '@sharescan/sdk'

const { account, client, signAndSendTransaction } = useMobileWallet()

// 1. Quote (refresh every ~20 s while the sheet is open; expiresAt is 30 s out)
const quote = await api.getSwapQuote({
  inputMint: SOL_MINT,
  outputMint: mint,
  amount: toBaseUnits('0.5', 9),
  slippageBps: 50,
}) // throws NO_ROUTE for the "No swap route yet" sheet

// 2. Build the unsigned transaction on the server (Jupiter key stays there)
const { transaction } = await api.buildSwapTransaction({ quoteId: quote.quoteId, userPublicKey: account!.address })

// 3. Wallet signs and sends ("Waiting for your approval")
const { context } = await client.rpc.getLatestBlockhash().send()
const [signatureBytes] = await signAndSendTransaction([decodeSwapTransaction(transaction)], context.slot)
const signature = getBase58Decoder().decode(signatureBytes!)

// 4. Wait for on-chain confirmation before recording the swap, as in
//    src/features/counter/data-access/use-counter-program.ts, then:
await api.confirmSwap({ quoteId: quote.quoteId, signature })
```

`SwapQuote.routeLabel` is ready for "Route: Jupiter · 2 hops". Swaps run on
**mainnet** (Jupiter has no devnet liquidity), so test swaps with small amounts
on a mainnet wallet. The Fake Wallet works for connect and sign; it will not
have mainnet funds.

The "3-second lock on high risk" is a UI rule: when `verdict.level === 'HIGH'`,
disable the slider for 3 s and require "I understand the risks".

---

## 8. Flag flow (sharescan_flags program)

```mermaid
sequenceDiagram
    participant A as App
    participant W as Wallet (MWA)
    participant P as sharescan_flags
    participant B as Backend
    A->>A: getFlagTokenInstructions (submit_flag + memo)
    A->>W: sign and send
    W->>P: submit_flag(reason, handle)
    P->>P: init Flag PDA, bump TokenFlagStats
    A->>B: GET /v1/tokens/:mint/flags
    B->>P: getProgramAccounts (memcmp on mint)
    B->>B: Seeker Genesis check per flagger (cached 24h)
    B-->>A: FlagSummary
```

```ts
import { getFlagTokenInstructions, buildFlagMemo } from '@project/anchor'

// In the same pattern as use-counter-program.ts (sendInstruction), but with two instructions:
const instructions = await getFlagTokenInstructions({
  flagger: signer, // getTransactionSigner(account.address, minContextSlot)
  mint, // the scanned token
  reason: 'cant_sell', // 'cant_sell' | 'liquidity_pulled' | 'paid_shill' | 'copycat' | 'other'
  sourceHandle: verdict.source?.handle, // counts on that account's Shiller Score
})
// Show buildFlagMemo('cant_sell', mint) as "MEMO YOU'LL SIGN": "flagged: cant_sell · 7xKX…sgAsU"
```

Then `getFlags(mint)` (cached 60 s on the server) shows the new count.
`getUnflagTokenInstruction({ flagger, mint })` withdraws a flag and refunds its
rent. Labels for the radio list: `FLAG_REASON_LABELS` in the SDK.

### 8.1 Program contract

| Item                                                       | Value                                                                                                                                 |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Program id                                                 | `6ZWRPxEsosgpJMrNECEbmWfcR89Tic94zs7qohbLQgDG` (devnet once deployed; same id on mainnet)                                             |
| `submit_flag(reason: FlagReason, source_handle: [u8; 32])` | Accounts: `flagger` (signer, payer), `mint`, `flag` PDA, `stats` PDA, system program                                                  |
| `retract_flag()`                                           | Accounts: `flagger`, `flag`, `stats`. Closes `flag` to the flagger                                                                    |
| `Flag` PDA                                                 | seeds `["flag", mint, flagger]`, 114 bytes: flagger, mint, reason (u8), source_handle (32 bytes, zero padded), created_at (i64), bump |
| `TokenFlagStats` PDA                                       | seeds `["stats", mint]`, 65 bytes: mint, total (u32), by_reason ([u32; 5]), bump                                                      |
| `FlagReason`                                               | 0 CantSell, 1 LiquidityPulled, 2 PaidShill, 3 Copycat, 4 Other (order is part of the contract)                                        |
| Events                                                     | `FlagSubmitted`, `FlagRetracted`                                                                                                      |
| Errors                                                     | 6000 InvalidMint, 6001 InvalidHandle, 6002 CounterOverflow                                                                            |
| One flag per wallet per mint                               | A second `submit_flag` from the same wallet fails (account already in use)                                                            |

**Cost, design change needed:** the Flag sheet says "Network fee ~0.000005 SOL".
Saving the flag on chain also pays rent: about 0.0017 SOL for the Flag account,
plus about 0.0014 SOL for the stats account on the first flag of a mint. Rent is
refundable through "retract". Suggested copy: "Network fee + refundable deposit
~0.002 SOL". Compute the exact figure with
`rpc.getMinimumBalanceForRentExemption(BigInt(FLAG_ACCOUNT_SIZE))`.

The **Seeker Genesis badge** is computed off-chain: the backend checks each
flagger's wallet for the Seeker Genesis Token (group membership, cached 24 h) and
returns `FlagRecord.seekerGenesis` and `FlagSummary.seekerGenesisCount`.

---

## 9. What the backend does in the background

```mermaid
sequenceDiagram
    participant Wk as Watch worker (every 60s)
    participant CG as CoinGecko
    participant J as Jupiter
    participant DB as SQLite
    participant E as Expo push
    participant Ph as Phone
    Wk->>DB: watched mints + each device's thresholds
    loop each mint (once, shared by all watchers)
        Wk->>CG: pools (liquidity), trades over threshold
        opt watch has notifyOnRoute
            Wk->>J: quote SOL → mint
        end
        Wk->>DB: insert alerts (de-duplicated)
    end
    Wk->>E: push unless push off or quiet hours
    E->>Ph: "Moonwire liquidity down 34%" [Sell now] [Rescan]
```

- **Watch worker** (every `WATCH_POLL_SECONDS`, default 60): for each watched
  mint it reads the deepest pool's liquidity and recent large trades from
  CoinGecko, and for each watcher creates:
  - `liquidity_drop` when liquidity falls `liquidityDropPct` below the highest
    level seen since they started watching (then re-arms from the new level),
  - `large_sell` for a single sell above `largeSellUsd` (one alert per cycle,
    summarising several),
  - `route_available` once Jupiter can route SOL into the token, if the watch
    had `notifyOnRoute`.
    Alerts are de-duplicated, stored for `listAlerts`, and pushed unless push is
    off or the device is in quiet hours.
- **Shiller settle worker** (every 5 minutes): shares that are 24 hours old get
  priced again. A token with no price any more counts as -100%. A handle needs 3
  settled shares before it gets a score.

---

## 10. Assumptions and open questions

1. **ASSUMPTION: Device tokens, not wallet sign-in.** The backend identifies a
   device by a random bearer token. It does not prove wallet ownership; nothing
   on the server moves funds, so this is enough for the hackathon. Add MWA
   `signIn` (SIWS) if we later attach anything sensitive to a wallet.
2. **ASSUMPTION: Mainnet data, devnet program.** CoinGecko and Jupiter are
   mainnet only, so scans and swaps use mainnet. The flags program is set up for
   devnet first (`FLAGS_CLUSTER=devnet`), built with the `devnet` feature so it
   accepts mainnet mint addresses. Deploy the same program id to mainnet before
   submitting if budget allows, and flip `FLAGS_CLUSTER` and `FLAGS_RPC_URL`.
3. **ASSUMPTION: Risk weights** in `backend/src/domain/risk.ts` are a first pass
   calibrated on the three design examples (tests assert the levels). Tune with
   real tokens.
4. **ASSUMPTION: Shiller Score formula** (`backend/src/domain/shillers.ts`):
   50% "did not dump 50%+", 30% win rate, 20% median 24h move, minus up to 15
   points for on-chain flags naming the handle. Labels: under 30 SERIAL DUMPER,
   under 50 RISKY, under 70 MIXED, else RELIABLE.
5. **Jupiter compatibility:** the backend adapter in `backend/src/services/jupiter.ts`
   uses the Swap v1 contract relative to its configured base URL. The health check
   identifies the selected key mode. A live quote, transaction build, and signed
   mainnet swap still need verification against the target configuration.
6. **ASSUMPTION: Single backend instance with SQLite** on a volume. Scaling out
   means Postgres and running workers in one instance.
7. **Design change:** flag fee copy (see 8.1).
8. **Open:** "Scanning token" progress rows are cosmetic; the backend answers in
   one response. If we want real step-by-step progress, we can add a streaming
   endpoint later.
9. **Open:** Shillers can only be ranked from shares that came through
   ShareScan, so the tab is empty on a fresh deploy (the designs cover this
   empty state).

---

## 11. Change process

1. Change `packages/sdk/src/types.ts` first, in its own commit.
2. `cd backend && npm run typecheck && npm test` must pass.
3. App side: `npm run typecheck` at the repo root.
4. Program changes: `npm run idl:flags` (or `npm run anchor:build && npm run codama:flags`)
   regenerates `anchor/target/idl/sharescan_flags.json` and the typed client.
