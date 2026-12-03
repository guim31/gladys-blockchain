// -----------------------------------------------------------------------------
// Texts produced by the container, in the four languages of Gladys (the
// language of the configuration for the device names and the scene texts, the
// language of the dashboard for the widget), and the number formats.
// -----------------------------------------------------------------------------

export const LOCALES = { en: 'en-GB', fr: 'fr-FR', de: 'de-DE', es: 'es-ES' };
export const LANGS = Object.keys(LOCALES);

// Feature and device names, frozen at creation in Gladys.
export const NAMES = {
  en: {
    balance: 'Balance',
    value: 'Value',
    transactions: 'Transactions',
    last_transaction: 'Last transaction',
    total: 'Bitcoin addresses total',
  },
  fr: {
    balance: 'Solde',
    value: 'Valeur',
    transactions: 'Transactions',
    last_transaction: 'Dernière transaction',
    total: 'Total des adresses Bitcoin',
  },
  de: {
    balance: 'Guthaben',
    value: 'Wert',
    transactions: 'Transaktionen',
    last_transaction: 'Letzte Transaktion',
    total: 'Summe der Bitcoin-Adressen',
  },
  es: {
    balance: 'Saldo',
    value: 'Valor',
    transactions: 'Transacciones',
    last_transaction: 'Última transacción',
    total: 'Total de las direcciones Bitcoin',
  },
};

// Sentences of the actions and of the scene triggers. Functions take `p`.
export const PHRASES = {
  en: {
    received: (p) => `${p.name} received ${p.amount}. Balance: ${p.balance}.`,
    sent: (p) => `${p.name} sent ${p.amount}. Balance: ${p.balance}.`,
    balance: (p) => `${p.name}: ${p.balance}${p.value ? ` (${p.value})` : ''}.`,
    none: 'No address followed.',
  },
  fr: {
    received: (p) => `${p.name} a reçu ${p.amount}. Solde : ${p.balance}.`,
    sent: (p) => `${p.name} a envoyé ${p.amount}. Solde : ${p.balance}.`,
    balance: (p) => `${p.name} : ${p.balance}${p.value ? ` (${p.value})` : ''}.`,
    none: 'Aucune adresse suivie.',
  },
  de: {
    received: (p) => `${p.name} hat ${p.amount} empfangen. Guthaben: ${p.balance}.`,
    sent: (p) => `${p.name} hat ${p.amount} gesendet. Guthaben: ${p.balance}.`,
    balance: (p) => `${p.name}: ${p.balance}${p.value ? ` (${p.value})` : ''}.`,
    none: 'Keine Adresse verfolgt.',
  },
  es: {
    received: (p) => `${p.name} ha recibido ${p.amount}. Saldo: ${p.balance}.`,
    sent: (p) => `${p.name} ha enviado ${p.amount}. Saldo: ${p.balance}.`,
    balance: (p) => `${p.name}: ${p.balance}${p.value ? ` (${p.value})` : ''}.`,
    none: 'Ninguna dirección seguida.',
  },
};

export const STATUS = {
  en: {
    initFailed: 'The integration could not start: see its logs.',
    fallback: 'Blockchain.com does not answer: balances are read on mempool.space.',
    down: 'Neither Blockchain.com nor mempool.space answers: the last balances are kept.',
    noPrice: 'No bitcoin price for now: the values in currency wait.',
    noAddress: 'No address to follow: add some in the configuration.',
    invalid: (p) => `Not a valid Bitcoin address, ignored: ${p.values}.`,
    dropped: (p) => `${p.count} address(es) beyond the limit of 20 ignored.`,
    unknownDevice: 'This device is not an address followed by the integration.',
    notRead: 'This address has not been read yet: try again in a moment.',
    summary: (p) => `${p.text} (${p.source}, ${p.time})`,
  },
  fr: {
    initFailed: "L'intégration n'a pas pu démarrer : voir ses journaux.",
    fallback: 'Blockchain.com ne répond pas : les soldes sont lus sur mempool.space.',
    down: 'Ni Blockchain.com ni mempool.space ne répondent : les derniers soldes sont gardés.',
    noPrice: 'Pas de cours du bitcoin pour le moment : les valeurs en devise attendent.',
    noAddress: 'Aucune adresse à suivre : ajoutez-en dans la configuration.',
    invalid: (p) => `Adresse Bitcoin non valide, ignorée : ${p.values}.`,
    dropped: (p) => `${p.count} adresse(s) au-delà de la limite de 20 ignorée(s).`,
    unknownDevice: "Cet appareil n'est pas une adresse suivie par l'intégration.",
    notRead: "Cette adresse n'a pas encore été lue : réessayez dans un instant.",
    summary: (p) => `${p.text} (${p.source}, ${p.time})`,
  },
  de: {
    initFailed: 'Die Integration konnte nicht starten: siehe ihre Protokolle.',
    fallback: 'Blockchain.com antwortet nicht: die Guthaben werden auf mempool.space gelesen.',
    down: 'Weder Blockchain.com noch mempool.space antworten: die letzten Guthaben bleiben.',
    noPrice: 'Derzeit kein Bitcoin-Kurs: die Werte in Währung warten.',
    noAddress: 'Keine Adresse zu verfolgen: füge welche in der Konfiguration hinzu.',
    invalid: (p) => `Keine gültige Bitcoin-Adresse, ignoriert: ${p.values}.`,
    dropped: (p) => `${p.count} Adresse(n) über dem Limit von 20 ignoriert.`,
    unknownDevice: 'Dieses Gerät ist keine von der Integration verfolgte Adresse.',
    notRead: 'Diese Adresse wurde noch nicht gelesen: versuche es gleich noch einmal.',
    summary: (p) => `${p.text} (${p.source}, ${p.time})`,
  },
  es: {
    initFailed: 'La integración no pudo iniciarse: consulte sus registros.',
    fallback: 'Blockchain.com no responde: los saldos se leen en mempool.space.',
    down: 'Ni Blockchain.com ni mempool.space responden: se conservan los últimos saldos.',
    noPrice: 'Sin cotización del bitcoin por ahora: los valores en divisa esperan.',
    noAddress: 'Ninguna dirección que seguir: añada algunas en la configuración.',
    invalid: (p) => `Dirección Bitcoin no válida, ignorada: ${p.values}.`,
    dropped: (p) => `${p.count} dirección(es) por encima del límite de 20 ignorada(s).`,
    unknownDevice: 'Este dispositivo no es una dirección seguida por la integración.',
    notRead: 'Esta dirección aún no se ha leído: inténtelo de nuevo en un momento.',
    summary: (p) => `${p.text} (${p.source}, ${p.time})`,
  },
};

/** A STATUS (or PHRASES) entry as a multi-language object. */
export function render(table, key, params = {}) {
  return Object.fromEntries(
    LANGS.map((language) => {
      const entry = table[language][key];
      return [language, typeof entry === 'function' ? entry(params) : entry];
    }),
  );
}

/** Joins several multi-language messages, sentence after sentence. */
export function join(...messages) {
  return Object.fromEntries(
    LANGS.map((language) => [language, messages.map((message) => message[language]).join(' ')]),
  );
}

const locale = (language) => LOCALES[language] ?? LOCALES.en;

export const SATS_PER_BTC = 100000000;

/** Satoshis to BTC, exact to the satoshi. */
export const toBtc = (sats) => Number((sats / SATS_PER_BTC).toFixed(8));

/** An amount in BTC: "0,18269271 BTC", "1 BTC". */
export function formatBtc(sats, language) {
  const number = new Intl.NumberFormat(locale(language), { maximumFractionDigits: 8 }).format(
    toBtc(sats),
  );
  return `${number} BTC`;
}

/** An amount of money: "10 245,12 €", "¥1,234". */
export function formatMoney(value, currency, language) {
  return new Intl.NumberFormat(locale(language), {
    style: 'currency',
    currency,
    currencyDisplay: 'narrowSymbol',
  }).format(value);
}

/** Date and time in the time zone of Gladys (TZ): "03/12/2026 09:41". */
export function formatDate(ms, language) {
  return new Intl.DateTimeFormat(locale(language), {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ms));
}

/** Time only, in the time zone of Gladys: "09:41". */
export function formatTime(ms, language) {
  return new Intl.DateTimeFormat(locale(language), {
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ms));
}
