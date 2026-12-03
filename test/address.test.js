// Bitcoin address validation, checksum included (BIP 173 and BIP 350 vectors).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeAddress, shortAddress } from '../src/address.js';
import { GENESIS, P2SH, SEGWIT } from './helpers/world.js';

test('valid mainnet addresses are kept, Bech32 lowercased', () => {
  assert.equal(normalizeAddress(GENESIS), GENESIS);
  assert.equal(normalizeAddress(` ${P2SH} `), P2SH);
  assert.equal(normalizeAddress(SEGWIT.toUpperCase()), SEGWIT);
  const valid = [
    // Taproot (v1, 32 bytes), seen on the chain.
    'bc1p3g40k9uengnp5v3w9ss0z8g5zt2s0ma9ef8j7htcqmy805dgl5dse8alnr',
    // P2WSH (v0, 32 bytes) and the v1 / v16 / v2 vectors of BIP 350.
    'bc1qrp33g0q5c5txsp9arysrx4k6zdkfs4nce4xj0gdcccefvpysxf3qccfmv3',
    'bc1pw508d6qejxtdg4y5r3zarvary0c5xw7kw508d6qejxtdg4y5r3zarvary0c5xw7kt5nd6y',
    'bc1sw50qgdz25j',
    'bc1zw508d6qejxtdg4y5r3zarvaryvaxxpcs',
  ];
  for (const address of valid) {
    assert.equal(normalizeAddress(address), address, address);
  }
});

test('invalid addresses, wrong checksums and other networks are refused', () => {
  const invalid = [
    '',
    'hello',
    // A wrong last character: the checksum catches a typing mistake.
    `${GENESIS.slice(0, -1)}b`,
    `${SEGWIT.slice(0, -1)}r`,
    // A famous address with a bad checksum, refused by Blockchain.com too.
    '1BoatSLRHtKNngkdXEeobR76b53LETtpyZ',
    // Testnet.
    'tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx',
    'mipcBbFg9gMiCh81Kj8tqqdgoZub1ZJRfn',
    // Bech32 checksum on a v1 program, Bech32m on a v0 one (BIP 350).
    'bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqh2y7hd',
    'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kemeawh',
    // Mixed case.
    'bc1qAR0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq',
    // A private key (WIF) is no address.
    '5HueCGU8rMjxEXxiPuD5BDku4MkFqeZyd4dZ1jvhTVqvbTLvyTJ',
  ];
  for (const address of invalid) {
    assert.equal(normalizeAddress(address), null, address);
  }
});

test('a shortened address keeps its start and its end', () => {
  assert.equal(shortAddress(SEGWIT), 'bc1qar…5mdq');
  assert.equal(shortAddress('bc1sw50qgdz25j'), 'bc1sw50qgdz25j');
});
