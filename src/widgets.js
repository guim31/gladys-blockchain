// -----------------------------------------------------------------------------
// Dashboard widget (manifest `widgets`, Gladys 5.1+): `balances`.
//
// The followed addresses as a `card-list` (8 rows at most, the core's cap), in
// the order of the configuration, then the total: the name given in Gladys as
// title, the balance in BTC and its value as subtitle. Tapping a row opens the
// core's detail panel: the address, its transactions, the date of the last
// one, and a link to the Blockchain.com explorer. The footer cites the source
// and the time of the reading.
// Settings: `show_value` and `show_total` hide the value and the total row.
// Budget: 2 texts, 1 card-list.
// -----------------------------------------------------------------------------

import { EXPLORER } from './sources.js';
import { WIDGET_KEY } from './monitor.js';
import { formatBtc, formatDate, formatMoney } from './texts.js';

export const MAX_ITEMS = 8;
export const TTL_SECONDS = 300;

export const TEXT = {
  waiting: {
    en: 'Waiting for the balances…',
    fr: 'En attente des soldes…',
    de: 'Warte auf die Guthaben…',
    es: 'Esperando los saldos…',
  },
  none: {
    en: 'No address followed',
    fr: 'Aucune adresse suivie',
    de: 'Keine Adresse verfolgt',
    es: 'Ninguna dirección seguida',
  },
  shown: { en: 'shown', fr: 'affichées', de: 'angezeigt', es: 'mostradas' },
  transactions: {
    en: 'Transactions',
    fr: 'Transactions',
    de: 'Transaktionen',
    es: 'Transacciones',
  },
  last: {
    en: 'Last transaction',
    fr: 'Dernière transaction',
    de: 'Letzte Transaktion',
    es: 'Última transacción',
  },
  never: { en: 'none yet', fr: 'aucune', de: 'noch keine', es: 'ninguna aún' },
  link: {
    en: 'On Blockchain.com',
    fr: 'Sur Blockchain.com',
    de: 'Auf Blockchain.com',
    es: 'En Blockchain.com',
  },
};

const t = (text, language) => text[language] ?? text.en;
const clip = (text, max) => (text.length <= max ? text : `${text.slice(0, max - 1)}…`);

/** One row of the list: an address (with its detail panel) or the total. */
export function itemOf(monitor, entry, sats, { language, showValue }) {
  const value = showValue ? monitor.valueOf(sats) : null;
  const subtitle = [
    formatBtc(sats, language),
    value === null ? null : formatMoney(value, monitor.config.currency, language),
  ]
    .filter(Boolean)
    .join(' · ');
  const item = { title: clip(monitor.displayName(entry), 60), subtitle: clip(subtitle, 60) };
  if (entry.total) {
    return item;
  }
  const reading = monitor.readings.get(entry.address);
  // Only French puts a space before the colon.
  const colon = language === 'fr' ? ' : ' : ': ';
  item.description = [
    entry.address,
    `${t(TEXT.transactions, language)}${colon}${reading.txCount}`,
    `${t(TEXT.last, language)}${colon}${
      reading.lastTxAt === null
        ? t(TEXT.never, language)
        : reading.lastTxAt === undefined
          ? '–'
          : formatDate(reading.lastTxAt, language)
    }`,
  ].join('\n');
  item.links = [{ url: `${EXPLORER}/${entry.address}`, label: t(TEXT.link, language) }];
  return item;
}

export const WIDGETS = {
  [WIDGET_KEY]: {
    async get(monitor, { language = 'en', settings = {} } = {}) {
      const lang = TEXT.none[language] ? language : 'en';
      const options = { language: lang, showValue: settings.show_value !== false };
      const items = [];
      for (const entry of monitor.config.addresses) {
        const reading = monitor.readings.get(entry.address);
        if (reading) {
          items.push(itemOf(monitor, entry, reading.sats, options));
        }
      }
      const total = monitor.total();
      const count = items.length;
      if (total && settings.show_total !== false) {
        // The total stays visible: the last row when the list is cut.
        items.splice(Math.min(items.length, MAX_ITEMS - 1), 0, {
          ...itemOf(monitor, { total: true }, total.sats, options),
        });
      }
      const components = [];
      if (items.length === 0) {
        const text = monitor.config.addresses.length === 0 ? TEXT.none : TEXT.waiting;
        components.push({ type: 'text', variant: 'heading', text: t(text, lang) });
      } else {
        components.push({ type: 'card-list', display: 'list', items: items.slice(0, MAX_ITEMS) });
      }
      const limit = total && settings.show_total !== false ? MAX_ITEMS - 1 : MAX_ITEMS;
      const shown = count > limit ? ` · ${limit}/${count} ${t(TEXT.shown, lang)}` : '';
      const source = monitor.sourceName();
      const parts = [
        source || null,
        monitor.lastSuccessAt === null ? null : formatDate(monitor.lastSuccessAt, lang),
      ];
      components.push({
        type: 'text',
        variant: 'caption',
        text: `${parts.filter(Boolean).join(' · ') || 'Blockchain.com'}${shown}`,
      });
      return { ttl_seconds: TTL_SECONDS, components };
    },
  },
};
