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
- [ ] Observe an unforced liquidity-drop alert from the deployed watch worker.
- [ ] Verify that a real share settles after 24 hours and updates its Shiller Score profile.

## Swaps and flags

- [x] Verify a live Jupiter quote and unsigned transaction build on the target configuration. Checked 2026-12-13 with keyless Jupiter (lite-api): SOL to USDC quote and a 776-byte unsigned v0 transaction.
- [ ] Re-check the quote and transaction build if the release sets `JUPITER_API_KEY` (api.jup.ag).
- [ ] Complete an authorized mainnet swap with a funded wallet and verify the receipt.
- [x] Submit a devnet flag and verify its on-chain readback. Checked 2026-12-13 with `anchor/scripts/devnet-flag-smoke.ts`: flag `3gZbnYq8MAThVNXJY9gtp5yPAEgAiBgz4xeRcmVca7h1` read back on-chain and via `GET /v1/tokens/:mint/flags`.
- [ ] If the release uses mainnet flags, deploy the program and verify app and backend cluster alignment.

## Push notifications

- [x] Set the Expo project ID and Android FCM credentials for the target build. Done 2026-12-13: EAS project `@martins_ngene/sharescan` (`f7d06643-ff7c-4397-89f8-0454a747358d`), package `com.martinsngene.sharescan`, Firebase project `sharescan-f5034`, FCM V1 key on EAS, `GOOGLE_SERVICES_JSON` EAS file variable.
- [x] Verify device registration and native lock-screen notification delivery. Checked 2026-12-13 on Martins's phone with the EAS preview APK: the Expo token registered with the Fly backend, Expo receipts were `ok`, and tapping the alert with ShareScan closed opened the Bonk token screen.
- [ ] Register the push token on first watch or launch when Push alerts defaults to ON (currently only registers when the toggle is flipped) — frontend.
- [ ] Verify that **Sell now** and **Rescan** route correctly from a notification, including when ShareScan starts cold. (A plain tap from a cold start already opens the token. On 2026-12-13 the buttons did not appear on Android: Expo's push service sends a title/body alert as an FCM notification message, which Android's system tray draws itself when the app is in the background or closed, so the `watch_alert` category from `src/features/flow/notifications.tsx:40-56` is never applied.)
- [ ] Decide how alert actions work on Android — frontend + backend. Either (a) drop the notification buttons and rely on the tap, which opens the token screen with its own Sell and Rescan buttons, or (b) have the backend send data-only pushes (no title/body, `_contentAvailable: true`) and have the app register an `expo-task-manager` background notification task that presents a local notification with `categoryIdentifier: 'watch_alert'`. Option (b) is less reliable: Android may delay or drop data-only messages under Doze, and it fails after a force-stop.

## Release

- [x] Deploy the backend with persistent SQLite storage and verify its public health endpoint. Deployed 2026-12-13 to https://sharescan-api.fly.dev (Fly.io `sharescan-api`, `fra`, 1 GB volume); health passed and a device token survived a machine restart.
- [ ] Build and smoke-test a distributable Android APK against that backend, then publish its link.
- [ ] Record and link the demo and capture screenshots of the share-to-verdict, swap, and alert flows.
