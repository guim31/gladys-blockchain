// -----------------------------------------------------------------------------
// Integration configuration: defaults (they mirror the `default` values of the
// manifest `config_schema`, see test/manifest.test.js) and normalization, so
// the rest of the code never deals with strings, blanks or `undefined`.
// -----------------------------------------------------------------------------

import { normalizeAddress } from './address.js';

export const LANGUAGES = ['en', 'fr', 'de', 'es'];

// The currencies both sources price (the mempool.space fallback has only these).
export const CURRENCIES = ['EUR', 'USD', 'GBP', 'CHF', 'CAD', 'AUD', 'JPY'];

// Minutes between two readings. Blockchain.com asks for no more than one
// request every 10 seconds on average: a few per cycle stay far below.
export const REFRESH_INTERVALS = ['5', '10', '15', '30', '60'];

// One device per address; the multiaddr request takes them all at once.
export const MAX_ADDRESSES = 20;
export const MAX_NAME = 40;

export const DEFAULT_CONFIG = {
  addresses: '',
  currency: 'EUR',
  refresh_interval: '10',
  language: 'fr',
};

// Any token that may be an address: what remains of the entry is its name.
const CANDIDATE =
  /(?<![A-Za-z0-9])(?:[13][1-9A-HJ-NP-Za-km-z]{25,34}|bc1[0-9A-Za-z]{8,87})(?![A-Za-z0-9])/i;

/**
 * Followed addresses, separated by `;` or new lines, each with an optional
 * name: `Savings: bc1q…`, `bc1q… Savings`, `3J98t1…`. `invalid` lists the
 * entries without a valid address, `dropped` counts the excess.
 */
export function parseAddresses(text) {
  const addresses = [];
  const invalid = [];
  let dropped = 0;
  const entries = String(text ?? '')
    .split(/[;\n]+/)
    .map((entry) => entry.trim())
    .filter(Boolean);
  for (const entry of entries) {
    const match = CANDIDATE.exec(entry);
    const address = match ? normalizeAddress(match[0]) : null;
    if (address === null) {
      invalid.push(entry);
      continue;
    }
    if (addresses.some((known) => known.address === address)) {
      continue;
    }
    if (addresses.length >= MAX_ADDRESSES) {
      dropped += 1;
      continue;
    }
    const name = (entry.slice(0, match.index) + ' ' + entry.slice(match.index + match[0].length))
      .replace(/[\s:=,–—-]+$/u, '')
      .replace(/^[\s:=,–—-]+/u, '')
      .replace(/\s+/g, ' ')
      .slice(0, MAX_NAME)
      .trim();
    addresses.push({ address, name: name || null });
  }
  return { addresses, invalid, dropped };
}

const pick = (value, allowed, fallback) =>
  allowed.includes(String(value)) ? String(value) : fallback;

/**
 * @param {Record<string, unknown>} raw the configuration returned by the SDK
 */
export function normalizeConfig(raw = {}) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const parsed = parseAddresses(source.addresses ?? DEFAULT_CONFIG.addresses);
  return {
    addresses: parsed.addresses,
    invalidAddresses: parsed.invalid,
    droppedAddresses: parsed.dropped,
    currency: pick(source.currency, CURRENCIES, DEFAULT_CONFIG.currency),
    refreshMinutes: Number(
      pick(source.refresh_interval, REFRESH_INTERVALS, DEFAULT_CONFIG.refresh_interval),
    ),
    language: pick(source.language, LANGUAGES, DEFAULT_CONFIG.language),
  };
}
