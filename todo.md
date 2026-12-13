# ShareScan TODO

Mark an item complete once its result is verified. Add newly discovered work under the relevant section. See [README](README.md#current-status) for the verified baseline and [HANDSHAKE](HANDSHAKE.md#integration-status) for configuration and API details.

## Android and wallet

- [ ] Verify camera QR decoding on a physical Android device.
- [ ] Verify Mobile Wallet Adapter approval on a physical Seeker.
- [ ] Verify the Seeker Genesis badge with a wallet that holds the token.
- [ ] Verify that a saved scan retries when the app is active again and connectivity has returned.

## Token data and watchlist

- [ ] Verify each chart range against live data (1H, 6H, 1D, 1W).
- [ ] Verify the liquidity-drop, large-sell, and route-available alert triggers.
- [ ] Verify that a real share settles after 24 hours and updates its Shiller Score profile.

## Swaps and flags

- [ ] Verify a live Jupiter quote and unsigned transaction build on the target configuration.
- [ ] Complete an authorized mainnet swap with a funded wallet and verify the receipt.
- [ ] Submit a devnet flag and verify its on-chain readback.
- [ ] If the release uses mainnet flags, deploy the program and verify app and backend cluster alignment.

## Push notifications

- [ ] Set the Expo project ID and Android FCM credentials for the target build.
- [ ] Verify device registration and native lock-screen notification delivery.
- [ ] Verify that **Sell now** and **Rescan** route correctly from a notification, including when ShareScan starts cold.

## Release

- [ ] Deploy the backend with persistent SQLite storage and verify its public health endpoint.
- [ ] Build and smoke-test a distributable Android APK against that backend, then publish its link.
- [ ] Record and link the demo and capture screenshots of the share-to-verdict, swap, and alert flows.
