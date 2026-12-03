// -----------------------------------------------------------------------------
// Gladys devices: one per followed address, plus a total when there are
// several (test/gladys-rules.test.js checks every couple against the front).
//
// Address device (platform id: the address itself, Bech32 lowercased):
//   - balance           currency/decimal, unit bitcoin;
//   - value             currency/decimal, unit euro, dollar or pound-sterling
//                       (no unit for the other currencies), balance x price;
//   - transactions      counter-sensor/integer, transactions of the address;
//   - last_transaction  text/text, date and time of the last one (time zone
//                       of Gladys).
// Total device (platform id `all`): balance and value of all the addresses.
//
// Published with should_poll: false: the readings run in the container
// (src/monitor.js), at an interval Gladys' scheduler does not offer.
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES as CATEGORIES,
  DEVICE_FEATURE_TYPES as TYPES,
  DEVICE_FEATURE_UNITS as UNITS,
} from '@gladysassistant/integration-sdk';
import { shortAddress } from './address.js';
import { NAMES } from './texts.js';

export const ADDRESS_TYPE = 'address';
export const TOTAL_TYPE = 'total';
export const TOTAL_ID = 'all';
export const ADDRESS_FEATURES = ['balance', 'value', 'transactions', 'last_transaction'];
export const TOTAL_FEATURES = ['balance', 'value'];

// Display bounds only (the core never applies them): every bitcoin there will
// ever be, and its value in yen.
const MAX_BTC = 21000000;
const MAX_VALUE = 1e13;
const MAX_TRANSACTIONS = 1e9;

const CURRENCY_UNITS = { EUR: UNITS.EURO, USD: UNITS.DOLLAR, GBP: UNITS.POUND_STERLING };

/** The Gladys unit of an amount in this currency, or undefined. */
export const unitOf = (currency) => CURRENCY_UNITS[currency];

const idsOf = (gladys, type, platformId, keys) => {
  const ids = gladys.externalIds(type, platformId);
  return { device: ids.device, ...Object.fromEntries(keys.map((key) => [key, ids.feature(key)])) };
};

/** External ids of the device of an address and of its features. */
export const addressIds = (gladys, address) =>
  idsOf(gladys, ADDRESS_TYPE, address, ADDRESS_FEATURES);

/** External ids of the total device and of its features. */
export const totalIds = (gladys) => idsOf(gladys, TOTAL_TYPE, TOTAL_ID, TOTAL_FEATURES);

/** The name of an address: the one of the configuration, or "Bitcoin bc1qar…5mdq". */
export const addressName = ({ address, name }) => name ?? `Bitcoin ${shortAddress(address)}`;

const feature = (name, externalId, category, type, extra) => ({
  name,
  external_id: externalId,
  category,
  type,
  read_only: true,
  has_feedback: false,
  ...extra,
});

function moneyFeatures(ids, names, currency) {
  const unit = unitOf(currency);
  return [
    feature(names.balance, ids.balance, CATEGORIES.CURRENCY, TYPES.CURRENCY.DECIMAL, {
      unit: UNITS.BITCOIN,
      keep_history: true,
      min: 0,
      max: MAX_BTC,
    }),
    feature(names.value, ids.value, CATEGORIES.CURRENCY, TYPES.CURRENCY.DECIMAL, {
      ...(unit ? { unit } : {}),
      keep_history: true,
      min: 0,
      max: MAX_VALUE,
    }),
  ];
}

/** The discovery payload of the device of an address. */
export function buildAddressDevice(gladys, entry, currency, language = 'fr') {
  const ids = addressIds(gladys, entry.address);
  const names = NAMES[language] ?? NAMES.fr;
  return {
    name: addressName(entry),
    external_id: ids.device,
    model: 'Bitcoin address',
    should_poll: false,
    params: [],
    features: [
      ...moneyFeatures(ids, names, currency),
      feature(
        names.transactions,
        ids.transactions,
        CATEGORIES.COUNTER_SENSOR,
        TYPES.SENSOR.INTEGER,
        { keep_history: true, min: 0, max: MAX_TRANSACTIONS },
      ),
      feature(names.last_transaction, ids.last_transaction, CATEGORIES.TEXT, TYPES.TEXT.TEXT, {
        keep_history: false,
        min: 0,
        max: 0,
      }),
    ],
  };
}

/** The discovery payload of the total device. */
export function buildTotalDevice(gladys, currency, language = 'fr') {
  const ids = totalIds(gladys);
  const names = NAMES[language] ?? NAMES.fr;
  return {
    name: names.total,
    external_id: ids.device,
    model: 'Bitcoin addresses total',
    should_poll: false,
    params: [],
    features: moneyFeatures(ids, names, currency),
  };
}
