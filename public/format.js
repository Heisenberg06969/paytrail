export const DEFAULT_CURRENCIES = {
  INR: { symbol: '₹', locale: 'en-IN' },
  USD: { symbol: '$', locale: 'en-US' },
  EUR: { symbol: '€', locale: 'en-IE' },
  GBP: { symbol: '£', locale: 'en-GB' },
  AED: { symbol: 'AED ', locale: 'en-AE' },
  CAD: { symbol: 'CA$', locale: 'en-CA' },
  AUD: { symbol: 'A$', locale: 'en-AU' },
  SGD: { symbol: 'S$', locale: 'en-SG' }
};

export const CURRENCIES = DEFAULT_CURRENCIES;

export const DEFAULT_CATEGORIES = [
  { id: 'cat-salary', name: 'Salary', color: '#10b981' },
  { id: 'cat-freelance', name: 'Freelance', color: '#6366f1' },
  { id: 'cat-consulting', name: 'Consulting', color: '#f59e0b' },
  { id: 'cat-bonus', name: 'Bonus', color: '#06b6d4' },
  { id: 'cat-equity', name: 'Equity', color: '#8b5cf6' },
  { id: 'cat-product', name: 'Product', color: '#ec4899' },
  { id: 'cat-teaching', name: 'Teaching', color: '#84cc16' },
  { id: 'cat-other', name: 'Other', color: '#64748b' }
];

export const CATEGORY_COLORS = {
  Salary: '#10b981',
  Freelance: '#6366f1',
  Consulting: '#f59e0b',
  Bonus: '#06b6d4',
  Equity: '#8b5cf6',
  Product: '#ec4899',
  Teaching: '#84cc16',
  Other: '#64748b'
};

export function formatMoney(amount, currency = 'INR', maximumFractionDigits = 0, customCurrencies = null) {
  const safe = Number.isFinite(amount) ? amount : 0;
  const currencyMap = customCurrencies || DEFAULT_CURRENCIES;
  const meta = currencyMap[currency] || DEFAULT_CURRENCIES[currency] || { symbol: `${currency} `, locale: 'en-US' };
  try {
    return new Intl.NumberFormat(meta.locale || 'en-US', {
      style: 'currency',
      currency,
      maximumFractionDigits
    }).format(safe);
  } catch {
    return `${meta.symbol}${safe.toLocaleString(meta.locale || 'en-US', { maximumFractionDigits })}`;
  }
}

export function formatCompactMoney(amount, currency = 'INR', customCurrencies = null) {
  const safe = Number.isFinite(amount) ? amount : 0;
  if (currency === 'INR') {
    const abs = Math.abs(safe);
    const sign = safe < 0 ? '-' : '';
    if (abs >= 1e7) return `${sign}₹${(abs / 1e7).toFixed(2).replace(/\.00$/, '')} Cr`;
    if (abs >= 1e5) return `${sign}₹${(abs / 1e5).toFixed(2).replace(/\.00$/, '')} L`;
    if (abs >= 1e3) return `${sign}₹${(abs / 1e3).toFixed(1).replace(/\.0$/, '')}K`;
    return formatMoney(safe, 'INR', 0, customCurrencies);
  }
  const currencyMap = customCurrencies || DEFAULT_CURRENCIES;
  const meta = currencyMap[currency] || DEFAULT_CURRENCIES[currency] || { symbol: `${currency} ` };
  const abs = Math.abs(safe);
  const sign = safe < 0 ? '-' : '';
  if (abs >= 1e6) return `${sign}${meta.symbol}${(abs / 1e6).toFixed(2).replace(/\.00$/, '')}M`;
  if (abs >= 1e3) return `${sign}${meta.symbol}${(abs / 1e3).toFixed(1).replace(/\.0$/, '')}K`;
  return formatMoney(safe, currency, 0, customCurrencies);
}

/**
 * Convert an entry's amount into the current base currency.
 * Exchange rates in settings store: 1 unit of <currency> = rates[currency] in settings.baseCurrency.
 */
export function getConvertedAmount(entry, settings) {
  const mode = settings.amountMode === 'net' ? 'net' : 'gross';
  const rawGross = Number(entry.grossAmount);
  const rawDed = Number(entry.deductions);
  const gross = Number.isFinite(rawGross) && rawGross > 0 ? rawGross : 0;
  const deductions = Number.isFinite(rawDed) && rawDed > 0 ? rawDed : 0;
  const original = mode === 'net' ? Math.max(0, gross - deductions) : gross;

  const entryCurrency = entry.currency || settings.baseCurrency;
  if (entryCurrency === settings.baseCurrency) {
    return original;
  }

  // If entry stored an explicit rateToBase when baseCurrency matches entry.rateBaseCurrency, use it;
  // otherwise use current settings.exchangeRates.
  const explicitRate = Number(entry.rateToBase);
  if (
    Number.isFinite(explicitRate) &&
    explicitRate > 0 &&
    (!entry.rateBaseCurrency || entry.rateBaseCurrency === settings.baseCurrency)
  ) {
    return original * explicitRate;
  }

  const fallbackRate = Number(settings.exchangeRates?.[entryCurrency]);
  const rate = Number.isFinite(fallbackRate) && fallbackRate > 0 ? fallbackRate : 1;
  return original * rate;
}

export function getOriginalAmount(entry, amountMode = 'gross') {
  const rawGross = Number(entry.grossAmount);
  const rawDed = Number(entry.deductions);
  const gross = Number.isFinite(rawGross) && rawGross > 0 ? rawGross : 0;
  const deductions = Number.isFinite(rawDed) && rawDed > 0 ? rawDed : 0;
  return amountMode === 'net' ? Math.max(0, gross - deductions) : gross;
}

export function formatDateShort(isoDate) {
  if (!isoDate) return '—';
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC'
  });
}

export function formatMonthLabel(ym) {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return ym;
  const date = new Date(Date.UTC(y, m - 1, 1));
  return date.toLocaleDateString('en-US', {
    month: 'short',
    year: '2-digit',
    timeZone: 'UTC'
  });
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function csvCell(value) {
  let text = String(value ?? '');
  // Neutralize CSV formula injection (=, +, -, @, tab, CR)
  if (/^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}
