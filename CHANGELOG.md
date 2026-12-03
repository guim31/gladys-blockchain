# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.0.0] - 2026-12-03

### Added

- One device per followed Bitcoin address (20 at most, legacy, P2SH, SegWit or
  Taproot): balance in BTC, value in EUR, USD, GBP, CHF, CAD, AUD or JPY,
  number of transactions and date of the last one; a total device when several
  addresses are followed.
- Balances read from the public API of Blockchain.com, with mempool.space as a
  fallback when it does not answer. No account, no API key, read-only.
- Scene triggers "funds received" and "funds sent", with the amount, the new
  balance and a ready-made sentence, also for a movement made while Gladys was
  stopped.
- Scene action "read a balance" (an address or the total).
- Dashboard widget "Bitcoin balances", with settings to hide the value and the
  total.
- Texts and documentation in English, French, German and Spanish.

[Unreleased]: https://github.com/guim31/gladys-blockchain/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/guim31/gladys-blockchain/releases/tag/v1.0.0
