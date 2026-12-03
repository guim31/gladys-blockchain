// -----------------------------------------------------------------------------
// Bitcoin mainnet address validation, checksum included, without any
// dependency: legacy (1…, P2PKH) and script (3…, P2SH) addresses in
// Base58Check, SegWit v0 (bc1q…, Bech32) and Taproot or later (bc1p…,
// Bech32m, BIP 350).
//
// Why the checksum: Blockchain.com refuses a whole `multiaddr` request (HTTP
// 400 "invalid address") as soon as one address of the list is invalid, so a
// typing mistake in one address would hide the balances of all the others.
// -----------------------------------------------------------------------------

import { createHash } from 'node:crypto';

const BASE58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
// Version bytes of the mainnet: P2PKH (1…) and P2SH (3…).
const BASE58_VERSIONS = [0x00, 0x05];

const sha256 = (bytes) => createHash('sha256').update(bytes).digest();

/** Base58 text to bytes, null on a character outside the alphabet. */
function base58Decode(text) {
  let value = 0n;
  for (const char of text) {
    const digit = BASE58.indexOf(char);
    if (digit < 0) {
      return null;
    }
    value = value * 58n + BigInt(digit);
  }
  const bytes = [];
  while (value > 0n) {
    bytes.unshift(Number(value % 256n));
    value /= 256n;
  }
  // Every leading "1" is a leading zero byte.
  for (const char of text) {
    if (char !== '1') {
      break;
    }
    bytes.unshift(0);
  }
  return Buffer.from(bytes);
}

function isBase58Address(text) {
  if (!/^[13][1-9A-HJ-NP-Za-km-z]{25,34}$/.test(text)) {
    return false;
  }
  const bytes = base58Decode(text);
  if (!bytes || bytes.length !== 25 || !BASE58_VERSIONS.includes(bytes[0])) {
    return false;
  }
  const checksum = sha256(sha256(bytes.subarray(0, 21))).subarray(0, 4);
  return checksum.equals(bytes.subarray(21));
}

const BECH32 = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';
const BECH32_CONST = 1;
const BECH32M_CONST = 0x2bc830a3;

function polymod(values) {
  const GEN = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  let chk = 1;
  for (const value of values) {
    const top = chk >>> 25;
    chk = (((chk & 0x1ffffff) << 5) ^ value) >>> 0;
    for (let i = 0; i < 5; i += 1) {
      if ((top >>> i) & 1) {
        chk = (chk ^ GEN[i]) >>> 0;
      }
    }
  }
  return chk;
}

const hrpExpand = (hrp) => [
  ...[...hrp].map((char) => char.charCodeAt(0) >> 5),
  0,
  ...[...hrp].map((char) => char.charCodeAt(0) & 31),
];

/** 5-bit groups to bytes, null when the padding is not the one of BIP 173. */
function fromWords(words) {
  let accumulator = 0;
  let bits = 0;
  const bytes = [];
  for (const word of words) {
    accumulator = (accumulator << 5) | word;
    bits += 5;
    while (bits >= 8) {
      bits -= 8;
      bytes.push((accumulator >> bits) & 0xff);
    }
  }
  if (bits >= 5 || ((accumulator << (8 - bits)) & 0xff) !== 0) {
    return null;
  }
  return bytes;
}

function isSegwitAddress(text) {
  // Bech32 is either all lowercase or all uppercase; it is stored lowercase.
  if (text !== text.toLowerCase() && text !== text.toUpperCase()) {
    return false;
  }
  const lower = text.toLowerCase();
  if (!/^bc1[qpzry9x8gf2tvdw0s3jn54khce6mua7l]{8,87}$/.test(lower) || lower.length > 90) {
    return false;
  }
  const data = [...lower.slice(3)].map((char) => BECH32.indexOf(char));
  const check = polymod([...hrpExpand('bc'), ...data]);
  const version = data[0];
  if (version > 16) {
    return false;
  }
  if (check !== (version === 0 ? BECH32_CONST : BECH32M_CONST)) {
    return false;
  }
  const program = fromWords(data.slice(1, -6));
  if (!program || program.length < 2 || program.length > 40) {
    return false;
  }
  return version !== 0 || program.length === 20 || program.length === 32;
}

/**
 * The address in its stored form (Bech32 lowercased), or null when it is not
 * a valid Bitcoin mainnet address.
 */
export function normalizeAddress(text) {
  const value = String(text ?? '').trim();
  if (isBase58Address(value)) {
    return value;
  }
  if (isSegwitAddress(value)) {
    return value.toLowerCase();
  }
  return null;
}

/** A shortened address for a name or a log line: "bc1qar…5mdq". */
export const shortAddress = (address) =>
  address.length <= 14 ? address : `${address.slice(0, 6)}…${address.slice(-4)}`;
