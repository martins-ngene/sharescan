# ShareScan TODO

Mark an item complete once its result is verified. Add newly discovered work under the relevant section. See [README](README.md#current-status) for the verified baseline and [HANDSHAKE](HANDSHAKE.md#integration-status) for configuration and API details.

## Android and wallet

- [ ] Verify camera QR decoding on a physical Android device.
- [ ] Verify Mobile Wallet Adapter approval on a physical Seeker.
- [ ] Verify the Seeker Genesis badge with a wallet that holds the token.
- [ ] Verify that a saved scan retries when the app is active again and connectivity has returned.

## Token data and watchlist

- [x] Verify each chart range against live data (1H, 6H, 1D, 1W). Checked 2026-12-13 on BONK: 60/72/96/168 points spanning ~1h/6h/24h/167h, latest close matched CoinGecko's price.
- [x] Verify the liquidity-drop, large-sell, and route-available alert triggers. Checked 2026-12-13 with a forced watch cycle on BONK against live CoinGecko and Jupiter data (liquidity baseline seeded at 2x to force the drop), plus vitest coverage for all three.
- [ ] Observe an unforced liquidity-drop alert from the deployed watch worker. Checked 2026-12-15: the worker is running (one Bonk watch, last trade check minutes old, liquidity baseline ~$184K) but no alert has fired yet because liquidity has not dropped past the threshold.
- [ ] Verify that a real share settles after 24 hours and updates its Shiller Score profile. Checked 2026-12-15: the deployed backend has no shares yet. Share a post that names a handle (X or Telegram) to ShareScan, then check again a day later.

## Swaps and flags

- [x] Verify a live Jupiter quote and unsigned transaction build on the target configuration. Checked 2026-12-13 with keyless Jupiter (lite-api): SOL to USDC quote and a 776-byte unsigned v0 transaction.
- [x] Submit a devnet flag and verify its on-chain readback. Checked 2026-12-13 with `anchor/scripts/devnet-flag-smoke.ts`: flag `3gZbnYq8MAThVNXJY9gtp5yPAEgAiBgz4xeRcmVca7h1` read back on-chain and via `GET /v1/tokens/:mint/flags`.

## Push notifications

- [x] Set the Expo project ID and Android FCM credentials for the target build. Done 2026-12-13: EAS project `@martins_ngene/sharescan` (`f7d06643-ff7c-4397-89f8-0454a747358d`), package `com.martinsngene.sharescan`, Firebase project `sharescan-f5034`, FCM V1 key on EAS, `GOOGLE_SERVICES_JSON` EAS file variable.
- [x] Verify device registration and native lock-screen notification delivery. Checked 2026-12-13 on Martins's phone with the EAS preview APK: the Expo token registered with the Fly backend, Expo receipts were `ok`, and tapping the alert with ShareScan closed opened the Bonk token screen.
- [x] Register the push token on first watch or launch when Push alerts defaults to ON (currently only registers when the toggle is flipped) — frontend. Done 2026-12-15: at launch it registers when notification permission is already granted, and the first watch asks for permission once. An unchanged token is not resent. Needs a device check in the next APK.
- [x] Tapping a watch alert opens the token, including from cold start. Verified 2026-12-13 on Martins's phone with the EAS preview APK.
- [x] Remove the Sell now/Rescan notification category actions (`src/features/flow/notifications.tsx:40-56`); Android background pushes are drawn by the OS so they never show. Keep tap-to-open routing and the in-app alert preview buttons — frontend. Done 2026-12-15. The backend still sends `categoryId`, which is harmless.

## Motion and haptics

- [x] Build the handoff motion and haptics spec (design canvas frame 13). Done 2026-12-15 with Reanimated: sheet spring, scan rows, verdict gauge and pill stamp, flag rows, rolling numbers, slide to swap, high-risk ring lock, watch blink and chip flight, radar pull-to-refresh, Not Solana shake, wallet connect. Everything follows the system "remove animations" setting and Settings → Animations. Haptics follow Settings → Haptics. Typecheck, lint and an Android bundle export pass.
- [ ] Check the animations and haptics on a physical device in the next APK, including with Android "Remove animations" on.
- [x] Switch haptics from the vibrator to `expo-haptics` (named in the spec). Done 2026-12-15. It is a native module, so it needs a new build.

## Release

- [x] Deploy the backend with persistent SQLite storage and verify its public health endpoint. Deployed 2026-12-13 to https://sharescan-api.fly.dev (Fly.io `sharescan-api`, `fra`, 1 GB volume); health passed and a device token survived a machine restart.
- [ ] Build and smoke-test a distributable Android APK against that backend, then publish its link.
- [ ] Record and link the demo and capture screenshots of the share-to-verdict, swap, and alert flows.

## Mainnet checklist

Only needed if the release targets mainnet.

- [ ] Re-check the quote and transaction build if the release sets `JUPITER_API_KEY` (api.jup.ag).
- [ ] Complete an authorized mainnet swap with a funded wallet and verify the receipt.
- [ ] If the release uses mainnet flags, deploy the program and verify app and backend cluster alignment.
