import {
  DEFAULT_CATEGORIES,
  DEFAULT_CURRENCIES,
  csvCell,
  escapeHtml,
  formatCompactMoney,
  formatDateShort,
  formatMoney,
  formatMonthLabel,
  getConvertedAmount,
  getOriginalAmount
} from './format.js';
import { buildSampleCareerData } from './demo-data.js';
import { renderTimelineChart } from './charts.js';

const LOCAL_CACHE_KEY = 'earned_lifetime_ledger_v1';

const DEFAULT_STATE = {
  version: 1,
  settings: {
    ledgerTitle: 'Earned',
    ledgerSubtitle: 'Lifetime Career & Work Income Ledger',
    baseCurrency: 'INR',
    lifetimeGoal: 5000000,
    customMilestones: '',
    amountMode: 'gross',
    theme: 'dark',
    currencies: structuredClone(DEFAULT_CURRENCIES),
    exchangeRates: {
      INR: 1,
      USD: 84.5,
      EUR: 91.2,
      GBP: 107.0,
      AED: 23.0,
      CAD: 60.5,
      AUD: 55.0,
      SGD: 63.0
    }
  },
  categories: structuredClone(DEFAULT_CATEGORIES),
  sources: [
    { id: 'src-fulltime', name: 'Full-Time Job', color: '#10b981', defaultCategory: 'Salary', note: '' },
    { id: 'src-freelance', name: 'Freelance Clients', color: '#6366f1', defaultCategory: 'Freelance', note: '' },
    { id: 'src-consulting', name: 'Consulting', color: '#f59e0b', defaultCategory: 'Consulting', note: '' },
    { id: 'src-sideproject', name: 'Side Projects', color: '#ec4899', defaultCategory: 'Product', note: '' }
  ],
  entries: []
};

let ledger = structuredClone(DEFAULT_STATE);
let serverAvailable = false;
let chartGranularity = 'year';
let chartGroupBy = 'source';
let profilesMeta = { activeProfileId: 'default', profiles: [{ id: 'default', name: 'Personal Ledger' }] };

const filters = {
  search: '',
  sourceIds: new Set(),
  category: 'all',
  year: 'all',
  status: 'all',
  dateFrom: '',
  dateTo: '',
  sort: 'date-desc'
};

const el = (id) => document.getElementById(id);

function uid(prefix = 'id') {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function showToast(message, variant = 'ok') {
  const toast = el('toast');
  toast.textContent = message;
  toast.classList.toggle('toast-error', variant === 'error');
  toast.classList.remove('hidden');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => toast.classList.add('hidden'), 3000);
}

function updateSyncBadge(text, ok = true) {
  const badge = el('syncBadge');
  badge.textContent = text;
  badge.style.opacity = ok ? '1' : '0.85';
}

async function loadProfiles() {
  try {
    const res = await fetch('/api/profiles', { cache: 'no-store' });
    if (res.ok) {
      profilesMeta = await res.json();
    }
  } catch {
    // Fallback when offline
  }
  renderProfileSelect();
}

function renderProfileSelect() {
  const sel = el('profileSelect');
  if (!sel) return;
  sel.innerHTML = (profilesMeta.profiles || [])
    .map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)}</option>`)
    .join('');
  sel.value = profilesMeta.activeProfileId || 'default';
}

async function loadLedger() {
  await loadProfiles();
  try {
    const res = await fetch('/api/ledger', { cache: 'no-store' });
    if (!res.ok) throw new Error('Server returned error');
    const data = await res.json();
    ledger = normalizeLedger(data);
    serverAvailable = true;
    localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(ledger));
    updateSyncBadge('Saved on disk');
  } catch {
    serverAvailable = false;
    const cached = localStorage.getItem(LOCAL_CACHE_KEY);
    if (cached) {
      ledger = normalizeLedger(JSON.parse(cached));
    }
    updateSyncBadge('Browser storage', false);
  }
}

async function persistLedger() {
  localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(ledger));
  if (!serverAvailable) {
    updateSyncBadge('Saved in browser', false);
    return;
  }
  try {
    updateSyncBadge('Saving…');
    const res = await fetch('/api/ledger', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(ledger)
    });
    if (!res.ok) throw new Error('Failed to save');
    updateSyncBadge('Saved on disk');
  } catch {
    updateSyncBadge('Saved locally (sync retry)', false);
  }
}

function isValidIsoDate(str) {
  if (typeof str !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
  const [y, m, d] = str.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function normalizeLedger(raw) {
  const mergedCurrencies = { ...DEFAULT_CURRENCIES };
  if (raw?.settings?.currencies && typeof raw.settings.currencies === 'object') {
    for (const [code, meta] of Object.entries(raw.settings.currencies)) {
      if (/^[A-Z]{2,5}$/.test(code) && meta && typeof meta === 'object') {
        mergedCurrencies[code] = {
          symbol: typeof meta.symbol === 'string' && meta.symbol.trim() ? meta.symbol : `${code} `,
          locale: typeof meta.locale === 'string' && meta.locale ? meta.locale : 'en-US'
        };
      }
    }
  }

  const mergedRates = {
    ...DEFAULT_STATE.settings.exchangeRates,
    ...(raw?.settings?.exchangeRates || {})
  };
  const baseCur = raw?.settings?.baseCurrency && mergedCurrencies[raw.settings.baseCurrency]
    ? raw.settings.baseCurrency
    : DEFAULT_STATE.settings.baseCurrency;
  mergedRates[baseCur] = 1;

  const mergedSettings = {
    ...DEFAULT_STATE.settings,
    ...(raw?.settings || {}),
    baseCurrency: baseCur,
    currencies: mergedCurrencies,
    exchangeRates: mergedRates
  };

  // Ensure any category referenced by entries exists in categories
  const baseCategories =
    Array.isArray(raw?.categories) && raw.categories.length
      ? raw.categories.filter((c) => c && typeof c.name === 'string' && c.name.trim())
      : structuredClone(DEFAULT_CATEGORIES);

  const catNames = new Set(baseCategories.map((c) => c.name));
  const seenIds = new Set();
  const safeEntries = [];

  if (Array.isArray(raw?.entries)) {
    for (const entry of raw.entries) {
      if (!entry || typeof entry !== 'object') continue;
      let id = typeof entry.id === 'string' && entry.id.trim() ? entry.id.trim() : uid('ent');
      if (seenIds.has(id)) id = uid('ent');
      seenIds.add(id);

      const grossNum = Number(entry.grossAmount);
      const dedNum = Number(entry.deductions);
      const rateNum = Number(entry.rateToBase);
      const cur = typeof entry.currency === 'string' && entry.currency.trim() ? entry.currency.trim().toUpperCase() : baseCur;

      if (!mergedCurrencies[cur]) {
        mergedCurrencies[cur] = { symbol: `${cur} `, locale: 'en-US' };
        if (!(Number(mergedRates[cur]) > 0)) mergedRates[cur] = Number.isFinite(rateNum) && rateNum > 0 ? rateNum : 1;
      }

      const category = typeof entry.category === 'string' && entry.category.trim() ? entry.category.trim() : 'Other';
      if (!catNames.has(category)) {
        catNames.add(category);
        baseCategories.push({ id: uid('cat'), name: category, color: '#64748b' });
      }

      safeEntries.push({
        ...entry,
        id,
        title: String(entry.title || 'Untitled Earning'),
        category,
        grossAmount: Number.isFinite(grossNum) && grossNum >= 0 ? grossNum : 0,
        deductions: Number.isFinite(dedNum) && dedNum >= 0 ? dedNum : 0,
        currency: cur,
        rateToBase: Number.isFinite(rateNum) && rateNum > 0 ? rateNum : 1,
        date: isValidIsoDate(entry.date) ? entry.date : '',
        status: entry.status === 'pending' ? 'pending' : 'received',
        tags: Array.isArray(entry.tags) ? entry.tags.map(String) : []
      });
    }
  }

  return {
    version: 1,
    settings: mergedSettings,
    categories: baseCategories,
    sources: Array.isArray(raw?.sources) && raw.sources.length ? raw.sources : structuredClone(DEFAULT_STATE.sources),
    entries: safeEntries
  };
}

function rebaseExchangeRates(settings, nextBase) {
  const prevBase = settings.baseCurrency;
  if (!nextBase || prevBase === nextBase) return;
  const pivotRate = Number(settings.exchangeRates?.[nextBase]);
  if (!Number.isFinite(pivotRate) || pivotRate <= 0) {
    settings.baseCurrency = nextBase;
    settings.exchangeRates[nextBase] = 1;
    return;
  }
  const updated = {};
  for (const code of Object.keys(settings.currencies || DEFAULT_CURRENCIES)) {
    if (code === nextBase) {
      updated[code] = 1;
    } else if (code === prevBase) {
      updated[code] = Number((1 / pivotRate).toFixed(6));
    } else {
      const oldRate = Number(settings.exchangeRates?.[code]) || 1;
      updated[code] = Number((oldRate / pivotRate).toFixed(6));
    }
  }
  settings.exchangeRates = updated;
  settings.baseCurrency = nextBase;
}

function applyTheme() {
  const theme = ledger.settings.theme === 'light' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', theme);
  el('themeIconSun').classList.toggle('hidden', theme === 'light');
  el('themeIconMoon').classList.toggle('hidden', theme === 'dark');
}

function hasActiveFilters() {
  return (
    filters.search.trim() !== '' ||
    filters.sourceIds.size > 0 ||
    filters.category !== 'all' ||
    filters.year !== 'all' ||
    filters.status !== 'all' ||
    filters.dateFrom !== '' ||
    filters.dateTo !== ''
  );
}

function getFilteredEntries() {
  const q = filters.search.trim().toLowerCase();
  const sourceMap = new Map(ledger.sources.map((s) => [s.id, s]));

  const list = ledger.entries.filter((entry) => {
    if (filters.sourceIds.size > 0 && !filters.sourceIds.has(entry.sourceId)) return false;
    if (filters.category !== 'all' && entry.category !== filters.category) return false;
    if (filters.status !== 'all' && (entry.status || 'received') !== filters.status) return false;
    if (filters.year !== 'all' && !(entry.date || '').startsWith(filters.year)) return false;
    if (filters.dateFrom && (entry.date || '') < filters.dateFrom) return false;
    if (filters.dateTo && (entry.date || '') > filters.dateTo) return false;

    if (q) {
      const srcName = sourceMap.get(entry.sourceId)?.name || '';
      const haystack = [
        entry.title,
        entry.client,
        entry.notes,
        entry.category,
        srcName,
        ...(Array.isArray(entry.tags) ? entry.tags : [])
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });

  list.sort((a, b) => {
    if (filters.sort === 'date-asc') return (a.date || '').localeCompare(b.date || '');
    if (filters.sort === 'amount-desc') {
      return getConvertedAmount(b, ledger.settings) - getConvertedAmount(a, ledger.settings);
    }
    if (filters.sort === 'amount-asc') {
      return getConvertedAmount(a, ledger.settings) - getConvertedAmount(b, ledger.settings);
    }
    return (b.date || '').localeCompare(a.date || '');
  });

  return list;
}

function getMilestones(settings, total) {
  const currency = settings.baseCurrency;
  const customRaw = String(settings.customMilestones || '').trim();
  let presets = [];
  if (customRaw) {
    presets = customRaw
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n > 0)
      .sort((a, b) => a - b)
      .slice(0, 8);
  }
  if (!presets.length) {
    const goal = Math.max(1000, Number(settings.lifetimeGoal) || (currency === 'INR' ? 5000000 : 100000));
    presets = [0.1, 0.25, 0.5, 0.75, 1].map((ratio) => {
      const raw = goal * ratio;
      const mag = Math.pow(10, Math.max(0, Math.floor(Math.log10(raw)) - 1));
      return Math.round(raw / mag) * mag;
    });
    presets = Array.from(new Set(presets));
  }
  return presets.map((value) => ({
    value,
    label: formatCompactMoney(value, currency, settings.currencies),
    reached: total >= value
  }));
}

function renderAll() {
  applyTheme();

  const { settings, sources, categories, entries } = ledger;
  const baseCur = settings.baseCurrency;
  const curMap = settings.currencies;

  // Brand title & subtitle
  el('brandTitle').textContent = settings.ledgerTitle || 'Earned';
  el('brandSubtitle').textContent = settings.ledgerSubtitle || 'Lifetime Career & Work Income Ledger';

  // Sync header controls
  populateCurrencySelect(el('baseCurrencySelect'), baseCur);
  el('tableCurrencyCode').textContent = baseCur;
  document.querySelectorAll('[data-amount-mode]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.amountMode === settings.amountMode);
  });

  el('emptyBanner').classList.toggle('hidden', entries.length > 0);

  // Compute lifetime totals (always across ALL entries)
  let lifetimeTotal = 0;
  let receivedTotal = 0;
  let pendingTotal = 0;

  const sourceTotals = new Map();
  const yearTotals = new Map();
  const monthTotals = new Map();
  let minDate = null;
  let maxDate = null;

  for (const src of sources) {
    sourceTotals.set(src.id, { source: src, total: 0, count: 0 });
  }

  for (const entry of entries) {
    const val = getConvertedAmount(entry, settings);
    lifetimeTotal += val;
    if ((entry.status || 'received') === 'pending') {
      pendingTotal += val;
    } else {
      receivedTotal += val;
    }

    if (!sourceTotals.has(entry.sourceId)) {
      sourceTotals.set(entry.sourceId, {
        source: { id: entry.sourceId, name: 'Other / Unassigned', color: '#64748b' },
        total: 0,
        count: 0
      });
    }
    const st = sourceTotals.get(entry.sourceId);
    st.total += val;
    st.count += 1;

    if (entry.date) {
      const y = entry.date.slice(0, 4);
      const ym = entry.date.slice(0, 7);
      yearTotals.set(y, (yearTotals.get(y) || 0) + val);
      monthTotals.set(ym, (monthTotals.get(ym) || 0) + val);
      if (!minDate || entry.date < minDate) minDate = entry.date;
      if (!maxDate || entry.date > maxDate) maxDate = entry.date;
    }
  }

  const filtered = getFilteredEntries();
  const filteredTotal = filtered.reduce((sum, e) => sum + getConvertedAmount(e, settings), 0);
  const filtersOn = hasActiveFilters();

  // Hero card
  el('heroModeBadge').textContent = `${settings.amountMode === 'net' ? 'Net Take-Home' : 'Gross'} · All Time`;
  el('lifetimeTotalValue').textContent = formatMoney(lifetimeTotal, baseCur, 0, curMap);
  el('receivedSummaryText').textContent = `${formatMoney(receivedTotal, baseCur, 0, curMap)} received`;
  el('pendingSummaryText').textContent = `${formatMoney(pendingTotal, baseCur, 0, curMap)} pending`;
  el('entryCountText').textContent = `${entries.length} ${entries.length === 1 ? 'entry' : 'entries'}`;

  const deltaPill = el('filteredDeltaPill');
  if (filtersOn) {
    const pct = lifetimeTotal > 0 ? ((filteredTotal / lifetimeTotal) * 100).toFixed(1) : '0.0';
    deltaPill.textContent = `Filtered: ${formatMoney(filteredTotal, baseCur, 0, curMap)} (${pct}%)`;
    deltaPill.classList.remove('hidden');
  } else {
    deltaPill.classList.add('hidden');
  }

  // Goal & milestones
  const goal = Math.max(1, Number(settings.lifetimeGoal) || 1);
  const goalPct = Math.min(100, (lifetimeTotal / goal) * 100);
  el('goalLabelText').textContent = `Lifetime Goal: ${formatMoney(goal, baseCur, 0, curMap)}`;
  el('goalPctText').textContent = `${goalPct.toFixed(1)}%`;
  el('goalProgressBar').style.width = `${goalPct.toFixed(2)}%`;

  el('milestoneChips').innerHTML = getMilestones(settings, lifetimeTotal)
    .map(
      (m) => `<span class="milestone-chip ${m.reached ? 'reached' : ''}">${m.reached ? '✓ ' : ''}${escapeHtml(m.label)}</span>`
    )
    .join('');

  // Career Span & Pace
  if (minDate && maxDate && isValidIsoDate(minDate) && isValidIsoDate(maxDate)) {
    const start = new Date(`${minDate}T00:00:00Z`);
    const end = new Date(`${maxDate}T00:00:00Z`);
    const months = Math.max(
      1,
      (end.getUTCFullYear() - start.getUTCFullYear()) * 12 + (end.getUTCMonth() - start.getUTCMonth()) + 1
    );
    const avgMo = lifetimeTotal / months;
    const avgYr = avgMo * 12;
    el('avgAnnualValue').textContent = `${formatCompactMoney(avgYr, baseCur, curMap)} / yr`;
    el('avgMonthlyValue').textContent = `${formatMoney(avgMo, baseCur, 0, curMap)} / mo average`;
    const yrs = Math.floor(months / 12);
    const remMo = months % 12;
    const spanStr = yrs > 0 ? `${yrs}y ${remMo}m` : `${remMo}m`;
    el('careerSpanText').textContent = `${formatDateShort(minDate)} → ${formatDateShort(maxDate)} (${spanStr})`;
  } else {
    el('avgAnnualValue').textContent = `${formatMoney(0, baseCur, 0, curMap)} / yr`;
    el('avgMonthlyValue').textContent = `${formatMoney(0, baseCur, 0, curMap)} / mo average`;
    el('careerSpanText').textContent = 'No entries logged yet';
  }

  // Top Source
  const sortedSources = Array.from(sourceTotals.values()).sort((a, b) => b.total - a.total);
  const topSrc = sortedSources[0];
  if (topSrc && topSrc.total > 0) {
    const share = lifetimeTotal > 0 ? ((topSrc.total / lifetimeTotal) * 100).toFixed(1) : '0';
    el('topSourceName').textContent = topSrc.source.name;
    el('topSourceAmount').textContent = formatMoney(topSrc.total, baseCur, 0, curMap);
    el('topSourceShare').textContent = `${share}% of lifetime earnings (${topSrc.count} entries)`;
  } else {
    el('topSourceName').textContent = '—';
    el('topSourceAmount').textContent = formatMoney(0, baseCur, 0, curMap);
    el('topSourceShare').textContent = '0% of lifetime earnings';
  }

  // Best Year & Month
  const bestYear = Array.from(yearTotals.entries()).sort((a, b) => b[1] - a[1])[0];
  const bestMonth = Array.from(monthTotals.entries()).sort((a, b) => b[1] - a[1])[0];
  if (bestYear) {
    el('bestYearLabel').textContent = bestYear[0];
    el('bestYearAmount').textContent = formatMoney(bestYear[1], baseCur, 0, curMap);
    el('bestMonthText').textContent = bestMonth
      ? `Best month: ${formatMonthLabel(bestMonth[0])} (${formatCompactMoney(bestMonth[1], baseCur, curMap)})`
      : 'Best month: —';
  } else {
    el('bestYearLabel').textContent = '—';
    el('bestYearAmount').textContent = formatMoney(0, baseCur, 0, curMap);
    el('bestMonthText').textContent = 'Best month: —';
  }

  // Source Breakdown Panel (click to toggle source filter)
  renderSourceBreakdown(sortedSources, lifetimeTotal, baseCur);

  // Filter Year Dropdown & Source Pills & Category Dropdown
  renderFilterControls(sortedSources);

  // Active Filter Summary Strip
  const pctFiltered = lifetimeTotal > 0 ? ((filteredTotal / lifetimeTotal) * 100).toFixed(1) : '0.0';
  const avgFiltered = filtered.length > 0 ? filteredTotal / filtered.length : 0;
  el('filteredCount').textContent = String(filtered.length);
  el('filteredSum').textContent = formatMoney(filteredTotal, baseCur, 0, curMap);
  el('filteredPct').textContent = `${pctFiltered}%`;
  el('filteredAvg').textContent = formatMoney(avgFiltered, baseCur, 0, curMap);
  el('resetFiltersBtn').classList.toggle('hidden', !filtersOn);

  // Timeline Chart (uses filtered entries so you can inspect any source/year!)
  el('chartSubtitle').textContent = `${chartGranularity === 'year' ? 'Yearly' : 'Monthly (last 24)'} breakdown stacked by ${
    chartGroupBy === 'source' ? 'income source' : 'work type'
  }${filtersOn ? ' (filtered)' : ''}`;

  renderTimelineChart({
    container: el('timelineChartContainer'),
    legendContainer: el('chartLegend'),
    tooltipEl: el('chartTooltip'),
    entries: filtered,
    sources,
    categories,
    settings,
    granularity: chartGranularity,
    groupBy: chartGroupBy
  });

  // Ledger Table
  renderLedgerTable(filtered, sources, settings);
}

function renderSourceBreakdown(sortedSources, lifetimeTotal, baseCur) {
  const container = el('sourceBreakdownList');
  if (!sortedSources.length) {
    container.innerHTML = `<div class="muted small">No sources yet.</div>`;
    return;
  }

  container.innerHTML = sortedSources
    .map(({ source, total, count }) => {
      const pct = lifetimeTotal > 0 ? (total / lifetimeTotal) * 100 : 0;
      const isSelected = filters.sourceIds.has(source.id);
      return `
        <div class="source-row ${isSelected ? 'selected' : ''}" data-toggle-source="${escapeHtml(source.id)}" role="button" tabindex="0">
          <div class="source-row-top">
            <span class="source-name-wrap">
              <span class="color-dot" style="background:${escapeHtml(source.color)}"></span>
              <span>${escapeHtml(source.name)}</span>
              <span class="muted small">(${count})</span>
            </span>
            <span class="source-metrics">
              <strong class="tabular-nums">${escapeHtml(formatMoney(total, baseCur))}</strong>
              <span class="source-pct tabular-nums">${pct.toFixed(1)}%</span>
            </span>
          </div>
          <div class="source-bar-track">
            <div class="source-bar-fill" style="width:${Math.max(pct, total > 0 ? 2 : 0).toFixed(1)}%;background:${escapeHtml(source.color)}"></div>
          </div>
        </div>
      `;
    })
    .join('');

  container.querySelectorAll('[data-toggle-source]').forEach((row) => {
    const toggle = () => {
      const id = row.getAttribute('data-toggle-source');
      if (filters.sourceIds.has(id)) {
        filters.sourceIds.delete(id);
      } else {
        filters.sourceIds.add(id);
      }
      renderAll();
    };
    row.addEventListener('click', toggle);
    row.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        toggle();
      }
    });
  });
}

function renderFilterControls(sortedSources) {
  // Categories / Work Types
  populateCategorySelect(el('categoryFilter'), filters.category, true);
  if (el('categoryFilter').value !== filters.category) {
    filters.category = 'all';
    el('categoryFilter').value = 'all';
  }

  // Years
  const yearSelect = el('yearFilter');
  const years = Array.from(new Set(ledger.entries.map((e) => (e.date || '').slice(0, 4)).filter(Boolean))).sort((a, b) =>
    b.localeCompare(a)
  );
  const currentYear = filters.year;
  yearSelect.innerHTML = `<option value="all">All Years</option>` + years.map((y) => `<option value="${y}">${y}</option>`).join('');
  yearSelect.value = years.includes(currentYear) ? currentYear : 'all';
  if (yearSelect.value !== currentYear) filters.year = 'all';

  // Source Pills
  const pillsWrap = el('sourceFilterPills');
  const allActive = filters.sourceIds.size === 0;
  pillsWrap.innerHTML =
    `<button type="button" class="filter-pill ${allActive ? 'active' : ''}" data-pill-source="__all__">All Sources</button>` +
    sortedSources
      .map(({ source }) => {
        const active = filters.sourceIds.has(source.id);
        return `
          <button type="button" class="filter-pill ${active ? 'active' : ''}" data-pill-source="${escapeHtml(source.id)}">
            <span class="color-dot" style="background:${escapeHtml(source.color)}"></span>
            ${escapeHtml(source.name)}
          </button>
        `;
      })
      .join('');

  pillsWrap.querySelectorAll('[data-pill-source]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-pill-source');
      if (id === '__all__') {
        filters.sourceIds.clear();
      } else if (filters.sourceIds.has(id)) {
        filters.sourceIds.delete(id);
      } else {
        filters.sourceIds.add(id);
      }
      renderAll();
    });
  });
}

function renderLedgerTable(entries, sources, settings) {
  const tbody = el('ledgerTableBody');
  const emptyState = el('tableEmptyState');
  const sourceMap = new Map(sources.map((s) => [s.id, s]));

  if (!entries.length) {
    tbody.innerHTML = '';
    emptyState.classList.remove('hidden');
    return;
  }
  emptyState.classList.add('hidden');

  tbody.innerHTML = entries
    .map((entry) => {
      const src = sourceMap.get(entry.sourceId) || { name: 'Unknown', color: '#64748b' };
      const origAmt = getOriginalAmount(entry, settings.amountMode);
      const convAmt = getConvertedAmount(entry, settings);
      const origCur = entry.currency || settings.baseCurrency;
      const status = (entry.status || 'received') === 'pending' ? 'pending' : 'received';
      const tagsHtml = (entry.tags || [])
        .slice(0, 4)
        .map((t) => `<span class="tag-chip">#${escapeHtml(t)}</span>`)
        .join('');
      const metaParts = [entry.client, entry.notes].filter(Boolean).map(escapeHtml).join(' · ');

      return `
        <tr>
          <td style="white-space:nowrap;">${escapeHtml(formatDateShort(entry.date))}</td>
          <td>
            <div class="work-title">${escapeHtml(entry.title)}</div>
            ${metaParts || tagsHtml ? `<div class="work-meta">${metaParts} ${tagsHtml}</div>` : ''}
          </td>
          <td>
            <span class="source-badge">
              <span class="color-dot" style="background:${escapeHtml(src.color)}"></span>
              ${escapeHtml(src.name)}
            </span>
          </td>
          <td>${escapeHtml(entry.category || 'Other')}</td>
          <td>
            <button type="button" class="status-btn status-${status}" data-toggle-status="${escapeHtml(entry.id)}" title="Click to toggle status">
              ${status === 'received' ? 'Received' : 'Pending'}
            </button>
          </td>
          <td class="num-col tabular-nums">${escapeHtml(formatMoney(origAmt, origCur, 0, settings.currencies))}</td>
          <td class="num-col tabular-nums"><strong>${escapeHtml(formatMoney(convAmt, settings.baseCurrency, 0, settings.currencies))}</strong></td>
          <td class="actions-col">
            <button type="button" class="icon-action" data-edit-entry="${escapeHtml(entry.id)}">Edit</button>
            <button type="button" class="icon-action" data-dup-entry="${escapeHtml(entry.id)}" title="Duplicate">Copy</button>
            <button type="button" class="icon-action delete" data-del-entry="${escapeHtml(entry.id)}">Del</button>
          </td>
        </tr>
      `;
    })
    .join('');

  tbody.querySelectorAll('[data-toggle-status]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-toggle-status');
      const item = ledger.entries.find((e) => e.id === id);
      if (!item) return;
      item.status = item.status === 'pending' ? 'received' : 'pending';
      await persistLedger();
      renderAll();
    });
  });

  tbody.querySelectorAll('[data-edit-entry]').forEach((btn) => {
    btn.addEventListener('click', () => openEntryModal(btn.getAttribute('data-edit-entry')));
  });

  tbody.querySelectorAll('[data-dup-entry]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-dup-entry');
      const srcEntry = ledger.entries.find((e) => e.id === id);
      if (!srcEntry) return;
      const copy = {
        ...structuredClone(srcEntry),
        id: uid('ent'),
        title: `${srcEntry.title} (Copy)`,
        createdAt: new Date().toISOString()
      };
      ledger.entries.unshift(copy);
      await persistLedger();
      renderAll();
      showToast('Entry duplicated');
    });
  });

  tbody.querySelectorAll('[data-del-entry]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-del-entry');
      const item = ledger.entries.find((e) => e.id === id);
      if (!item) return;
      if (!confirm(`Delete "${item.title}"?`)) return;
      ledger.entries = ledger.entries.filter((e) => e.id !== id);
      await persistLedger();
      renderAll();
      showToast('Entry deleted');
    });
  });
}

// ---------- Entry Modal ----------
function populateCurrencySelect(selectEl, selected) {
  const curMap = ledger.settings.currencies || DEFAULT_CURRENCIES;
  selectEl.innerHTML = Object.entries(curMap)
    .map(([code, meta]) => `<option value="${escapeHtml(code)}">${escapeHtml(code)} (${escapeHtml((meta.symbol || code).trim())})</option>`)
    .join('');
  selectEl.value = selected && curMap[selected] ? selected : ledger.settings.baseCurrency;
}

function populateCategorySelect(selectEl, selected, includeAll = false) {
  const cats = ledger.categories || [];
  const prefix = includeAll ? '<option value="all">All Work Types</option>' : '';
  selectEl.innerHTML =
    prefix +
    cats.map((c) => `<option value="${escapeHtml(c.name)}">${escapeHtml(c.name)}</option>`).join('');
  if (includeAll && selected === 'all') {
    selectEl.value = 'all';
  } else if (selected && cats.some((c) => c.name === selected)) {
    selectEl.value = selected;
  } else if (!includeAll && cats[0]) {
    selectEl.value = cats[0].name;
  }
}

function populateSourceSelect(selectEl, selectedId) {
  selectEl.innerHTML = ledger.sources
    .map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)}</option>`)
    .join('');
  if (selectedId && ledger.sources.some((s) => s.id === selectedId)) {
    selectEl.value = selectedId;
  }
}

function syncEntryRateForCurrency(currency) {
  const base = ledger.settings.baseCurrency;
  if (currency === base) {
    el('entryExchangeRate').value = '1';
  } else {
    el('entryExchangeRate').value = String(ledger.settings.exchangeRates[currency] || 1);
  }
  updateEntryPreview();
}

function updateEntryPreview() {
  const gross = Number(el('entryAmount').value) || 0;
  const ded = Number(el('entryDeductions').value) || 0;
  const cur = el('entryCurrency').value || ledger.settings.baseCurrency;
  const rate = Number(el('entryExchangeRate').value) || 1;
  const net = Math.max(0, gross - ded);
  const modeVal = ledger.settings.amountMode === 'net' ? net : gross;
  const conv = cur === ledger.settings.baseCurrency ? modeVal : modeVal * rate;

  el('entryNetPreview').textContent = formatMoney(net, cur, 0, ledger.settings.currencies);
  el('entryConvCurrency').textContent = ledger.settings.baseCurrency;
  el('entryConvertedPreview').textContent = formatMoney(conv, ledger.settings.baseCurrency, 0, ledger.settings.currencies);
}

function openEntryModal(editId = null) {
  const existing = editId ? ledger.entries.find((e) => e.id === editId) : null;
  el('entryModalTitle').textContent = existing ? 'Edit Earning' : 'Log Earning';
  el('entryId').value = existing ? existing.id : '';
  el('entryBaseCurrencyHint').textContent = ledger.settings.baseCurrency;

  // Reset quick-add drawers
  el('quickSourceDrawer').classList.add('hidden');
  el('quickCategoryDrawer').classList.add('hidden');
  el('quickNewSourceBtn').setAttribute('aria-expanded', 'false');
  el('quickNewCategoryBtn').setAttribute('aria-expanded', 'false');

  populateSourceSelect(el('entrySource'), existing?.sourceId || ledger.sources[0]?.id);
  populateCategorySelect(el('entryCategory'), existing?.category || ledger.sources[0]?.defaultCategory || ledger.categories[0]?.name);
  populateCurrencySelect(el('entryCurrency'), existing?.currency || ledger.settings.baseCurrency);

  el('entryTitle').value = existing?.title || '';
  el('entryAmount').value = existing ? existing.grossAmount : '';
  el('entryDeductions').value = existing ? existing.deductions || 0 : 0;
  el('entryDate').value = existing?.date || new Date().toISOString().slice(0, 10);
  el('entryStatus').value = existing?.status || 'received';
  el('entryClient').value = existing?.client || '';
  el('entryTags').value = Array.isArray(existing?.tags) ? existing.tags.join(', ') : '';
  el('entryNotes').value = existing?.notes || '';

  if (existing && existing.currency !== ledger.settings.baseCurrency && Number(existing.rateToBase) > 0) {
    el('entryExchangeRate').value = String(existing.rateToBase);
  } else {
    syncEntryRateForCurrency(el('entryCurrency').value);
  }

  updateEntryPreview();
  el('entryModal').showModal();
  el('entryTitle').focus();
}

// ---------- Bulk / Past Job Range Modal ----------
function getMonthsBetween(startYm, endYm) {
  if (!startYm || !endYm || startYm > endYm) return [];
  const [sy, sm] = startYm.split('-').map(Number);
  const [ey, em] = endYm.split('-').map(Number);
  const list = [];
  let y = sy;
  let m = sm;
  while (y < ey || (y === ey && m <= em)) {
    list.push(`${y}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
    if (list.length > 360) break;
  }
  return list;
}

function updateBulkPreview() {
  const months = getMonthsBetween(el('bulkStartMonth').value, el('bulkEndMonth').value);
  const monthlyGross = Number(el('bulkMonthlyGross').value) || 0;
  const cur = el('bulkCurrency').value || ledger.settings.baseCurrency;
  const mode = el('bulkMode').value;

  if (!months.length) {
    el('bulkPreviewBox').textContent = 'Select a valid start month and end month (start <= end).';
    return;
  }
  const total = months.length * monthlyGross;
  if (mode === 'monthly') {
    el('bulkPreviewBox').innerHTML = `Will create <strong>${months.length}</strong> monthly entries (${formatMonthLabel(
      months[0]
    )} → ${formatMonthLabel(months[months.length - 1])}) totaling <strong>${escapeHtml(formatMoney(total, cur))}</strong>.`;
  } else {
    el('bulkPreviewBox').innerHTML = `Will create <strong>1</strong> combined entry covering <strong>${months.length}</strong> months totaling <strong>${escapeHtml(
      formatMoney(total, cur)
    )}</strong>.`;
  }
}

function openBulkModal() {
  populateSourceSelect(el('bulkSource'), ledger.sources[0]?.id);
  populateCategorySelect(el('bulkCategory'), ledger.sources[0]?.defaultCategory || ledger.categories[0]?.name);
  populateCurrencySelect(el('bulkCurrency'), ledger.settings.baseCurrency);
  const now = new Date();
  const ymNow = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const ymStart = `${now.getFullYear()}-01`;
  el('bulkTitle').value = '';
  el('bulkMonthlyGross').value = '';
  el('bulkMonthlyDeductions').value = '0';
  el('bulkClient').value = '';
  el('bulkStartMonth').value = ymStart;
  el('bulkEndMonth').value = ymNow;
  updateBulkPreview();
  el('bulkModal').showModal();
}

// ---------- Customize Options Modal (Sources, Work Types, Currencies) ----------
function switchCustomTab(tabName) {
  document.querySelectorAll('[data-custom-tab]').forEach((btn) => {
    const active = btn.dataset.customTab === tabName;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  el('tabPanelSources').classList.toggle('hidden', tabName !== 'sources');
  el('tabPanelCategories').classList.toggle('hidden', tabName !== 'categories');
  el('tabPanelCurrencies').classList.toggle('hidden', tabName !== 'currencies');
}

function openCustomizeModal(initialTab = 'sources') {
  populateCategorySelect(el('newSourceDefaultCat'), ledger.categories[0]?.name);
  el('customTabBaseCur').textContent = ledger.settings.baseCurrency;
  renderManageSourcesList();
  renderManageCategoriesList();
  renderManageCurrenciesList();
  switchCustomTab(initialTab);
  el('sourcesModal').showModal();
}

function renderManageSourcesList() {
  const container = el('manageSourcesList');
  const catOptions = (selected) =>
    (ledger.categories || [])
      .map(
        (c) =>
          `<option value="${escapeHtml(c.name)}" ${c.name === selected ? 'selected' : ''}>${escapeHtml(c.name)}</option>`
      )
      .join('');

  container.innerHTML = ledger.sources
    .map((src) => {
      const count = ledger.entries.filter((e) => e.sourceId === src.id).length;
      return `
        <div class="manage-source-item" data-source-row="${escapeHtml(src.id)}">
          <input type="color" value="${escapeHtml(src.color)}" data-src-color="${escapeHtml(src.id)}" title="Source color" />
          <input type="text" value="${escapeHtml(src.name)}" data-src-name="${escapeHtml(src.id)}" aria-label="Source name" />
          <select class="select-compact" data-src-cat="${escapeHtml(src.id)}" title="Default work type" aria-label="Default work type">
            ${catOptions(src.defaultCategory)}
          </select>
          <span class="muted small row-count">${count} entries</span>
          <button type="button" class="btn btn-danger btn-sm" data-src-delete="${escapeHtml(src.id)}" ${
            ledger.sources.length <= 1 ? 'disabled title="Keep at least 1 source"' : ''
          }>Remove</button>
        </div>
      `;
    })
    .join('');

  container.querySelectorAll('[data-src-name]').forEach((input) => {
    input.addEventListener('change', async () => {
      const id = input.getAttribute('data-src-name');
      const src = ledger.sources.find((s) => s.id === id);
      if (src && input.value.trim()) {
        src.name = input.value.trim();
        await persistLedger();
        renderAll();
      }
    });
  });

  container.querySelectorAll('[data-src-color]').forEach((input) => {
    input.addEventListener('change', async () => {
      const id = input.getAttribute('data-src-color');
      const src = ledger.sources.find((s) => s.id === id);
      if (src) {
        src.color = input.value;
        await persistLedger();
        renderAll();
      }
    });
  });

  container.querySelectorAll('[data-src-cat]').forEach((select) => {
    select.addEventListener('change', async () => {
      const id = select.getAttribute('data-src-cat');
      const src = ledger.sources.find((s) => s.id === id);
      if (src) {
        src.defaultCategory = select.value;
        await persistLedger();
      }
    });
  });

  container.querySelectorAll('[data-src-delete]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (ledger.sources.length <= 1) return;
      const id = btn.getAttribute('data-src-delete');
      const fallback = ledger.sources.find((s) => s.id !== id);
      const count = ledger.entries.filter((e) => e.sourceId === id).length;
      if (count > 0 && !confirm(`Reassign ${count} entries from this source to "${fallback.name}" and delete it?`)) {
        return;
      }
      ledger.entries.forEach((e) => {
        if (e.sourceId === id) e.sourceId = fallback.id;
      });
      ledger.sources = ledger.sources.filter((s) => s.id !== id);
      filters.sourceIds.delete(id);
      await persistLedger();
      renderManageSourcesList();
      renderAll();
      showToast('Source removed');
    });
  });
}

function renderManageCategoriesList() {
  const container = el('manageCategoriesList');
  container.innerHTML = (ledger.categories || [])
    .map((cat) => {
      const count = ledger.entries.filter((e) => e.category === cat.name).length;
      return `
        <div class="manage-source-item" data-cat-row="${escapeHtml(cat.id)}">
          <input type="color" value="${escapeHtml(cat.color || '#64748b')}" data-cat-color="${escapeHtml(cat.id)}" title="Work type color" />
          <input type="text" value="${escapeHtml(cat.name)}" data-cat-name="${escapeHtml(cat.id)}" aria-label="Work type name" />
          <span class="muted small row-count">${count} entries</span>
          <button type="button" class="btn btn-danger btn-sm" data-cat-delete="${escapeHtml(cat.id)}" ${
            ledger.categories.length <= 1 ? 'disabled title="Keep at least 1 work type"' : ''
          }>Remove</button>
        </div>
      `;
    })
    .join('');

  container.querySelectorAll('[data-cat-name]').forEach((input) => {
    input.addEventListener('change', async () => {
      const id = input.getAttribute('data-cat-name');
      const cat = ledger.categories.find((c) => c.id === id);
      const nextName = input.value.trim();
      if (!cat || !nextName) return;
      if (ledger.categories.some((c) => c.id !== id && c.name.toLowerCase() === nextName.toLowerCase())) {
        showToast('Work type name already exists', 'error');
        input.value = cat.name;
        return;
      }
      const oldName = cat.name;
      cat.name = nextName;
      ledger.entries.forEach((e) => {
        if (e.category === oldName) e.category = nextName;
      });
      ledger.sources.forEach((s) => {
        if (s.defaultCategory === oldName) s.defaultCategory = nextName;
      });
      await persistLedger();
      renderManageSourcesList();
      renderAll();
    });
  });

  container.querySelectorAll('[data-cat-color]').forEach((input) => {
    input.addEventListener('change', async () => {
      const id = input.getAttribute('data-cat-color');
      const cat = ledger.categories.find((c) => c.id === id);
      if (cat) {
        cat.color = input.value;
        await persistLedger();
        renderAll();
      }
    });
  });

  container.querySelectorAll('[data-cat-delete]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (ledger.categories.length <= 1) return;
      const id = btn.getAttribute('data-cat-delete');
      const target = ledger.categories.find((c) => c.id === id);
      const fallback = ledger.categories.find((c) => c.id !== id);
      if (!target || !fallback) return;
      const count = ledger.entries.filter((e) => e.category === target.name).length;
      if (count > 0 && !confirm(`Reassign ${count} entries from "${target.name}" to "${fallback.name}" and delete it?`)) {
        return;
      }
      ledger.entries.forEach((e) => {
        if (e.category === target.name) e.category = fallback.name;
      });
      ledger.sources.forEach((s) => {
        if (s.defaultCategory === target.name) s.defaultCategory = fallback.name;
      });
      ledger.categories = ledger.categories.filter((c) => c.id !== id);
      if (filters.category === target.name) filters.category = 'all';
      await persistLedger();
      renderManageCategoriesList();
      renderManageSourcesList();
      renderAll();
      showToast('Work type removed');
    });
  });
}

function renderManageCurrenciesList() {
  const container = el('manageCurrenciesList');
  const curMap = ledger.settings.currencies || DEFAULT_CURRENCIES;
  const baseCur = ledger.settings.baseCurrency;

  container.innerHTML = Object.entries(curMap)
    .map(([code, meta]) => {
      const isBase = code === baseCur;
      const rate = ledger.settings.exchangeRates?.[code] ?? 1;
      const usedCount = ledger.entries.filter((e) => e.currency === code).length;
      return `
        <div class="manage-source-item" data-cur-row="${escapeHtml(code)}">
          <strong style="min-width:48px;">${escapeHtml(code)}</strong>
          <input type="text" value="${escapeHtml(meta.symbol || code)}" data-cur-symbol="${escapeHtml(code)}" style="max-width:74px;" title="Currency symbol" aria-label="Currency symbol" />
          <input type="number" step="0.0001" min="0.0001" value="${isBase ? 1 : rate}" data-cur-rate="${escapeHtml(code)}" ${isBase ? 'disabled' : ''} title="1 ${escapeHtml(code)} in ${escapeHtml(baseCur)}" aria-label="Exchange rate" />
          <span class="muted small row-count">${isBase ? 'Base' : `${usedCount} entries`}</span>
          <button type="button" class="btn btn-danger btn-sm" data-cur-delete="${escapeHtml(code)}" ${
            isBase || usedCount > 0 ? `disabled title="${isBase ? 'Cannot remove active base currency' : 'Currency is used by existing entries'}"` : ''
          }>Remove</button>
        </div>
      `;
    })
    .join('');

  container.querySelectorAll('[data-cur-symbol]').forEach((input) => {
    input.addEventListener('change', async () => {
      const code = input.getAttribute('data-cur-symbol');
      if (ledger.settings.currencies[code] && input.value.trim()) {
        ledger.settings.currencies[code].symbol = input.value.trim();
        await persistLedger();
        renderAll();
      }
    });
  });

  container.querySelectorAll('[data-cur-rate]').forEach((input) => {
    input.addEventListener('change', async () => {
      const code = input.getAttribute('data-cur-rate');
      const val = Number(input.value);
      if (Number.isFinite(val) && val > 0) {
        ledger.settings.exchangeRates[code] = val;
        await persistLedger();
        renderAll();
      }
    });
  });

  container.querySelectorAll('[data-cur-delete]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const code = btn.getAttribute('data-cur-delete');
      if (code === ledger.settings.baseCurrency) return;
      delete ledger.settings.currencies[code];
      delete ledger.settings.exchangeRates[code];
      await persistLedger();
      renderManageCurrenciesList();
      renderAll();
      showToast(`Removed currency ${code}`);
    });
  });
}

// ---------- Settings Modal ----------
function openSettingsModal() {
  populateCurrencySelect(el('settingBaseCurrency'), ledger.settings.baseCurrency);
  el('settingLedgerTitle').value = ledger.settings.ledgerTitle || 'Earned';
  el('settingLedgerSubtitle').value = ledger.settings.ledgerSubtitle || 'Lifetime Career & Work Income Ledger';
  el('settingGoal').value = ledger.settings.lifetimeGoal;
  el('settingMilestones').value = ledger.settings.customMilestones || '';

  const curMap = ledger.settings.currencies || DEFAULT_CURRENCIES;
  const grid = el('ratesGrid');
  grid.innerHTML = Object.keys(curMap)
    .map((code) => {
      const rate = code === ledger.settings.baseCurrency ? 1 : ledger.settings.exchangeRates[code] ?? 1;
      return `
        <div class="field">
          <label for="rate-${escapeHtml(code)}">1 ${escapeHtml(code)} =</label>
          <input id="rate-${escapeHtml(code)}" data-rate-code="${escapeHtml(code)}" type="number" step="0.0001" min="0.0001" value="${rate}" ${code === ledger.settings.baseCurrency ? 'disabled' : ''} />
        </div>
      `;
    })
    .join('');
  el('settingsModal').showModal();
}

function downloadFile(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function exportFilteredCsv() {
  const filtered = getFilteredEntries();
  const sourceMap = new Map(ledger.sources.map((s) => [s.id, s]));
  const baseCur = ledger.settings.baseCurrency;
  const headers = [
    'Date',
    'Title',
    'Source',
    'Category',
    'Status',
    'Client',
    'GrossAmount',
    'Deductions',
    'Currency',
    `Converted_${ledger.settings.amountMode}_${baseCur}`,
    'Tags',
    'Notes'
  ];
  const rows = filtered.map((e) => [
    csvCell(e.date),
    csvCell(e.title),
    csvCell(sourceMap.get(e.sourceId)?.name || 'Unknown'),
    csvCell(e.category),
    csvCell(e.status || 'received'),
    csvCell(e.client || ''),
    csvCell(e.grossAmount),
    csvCell(e.deductions || 0),
    csvCell(e.currency || baseCur),
    csvCell(getConvertedAmount(e, ledger.settings).toFixed(2)),
    csvCell((e.tags || []).join('; ')),
    csvCell(e.notes || '')
  ]);
  const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
  downloadFile(`earned-ledger-${new Date().toISOString().slice(0, 10)}.csv`, csv, 'text/csv;charset=utf-8');
  showToast(`Exported ${filtered.length} rows to CSV`);
}

async function loadDemoCareer() {
  if (ledger.entries.length > 0 && !confirm('Replace your current entries with sample career data?')) {
    return;
  }
  const demo = buildSampleCareerData();
  ledger.sources = demo.sources;
  ledger.entries = demo.entries;
  ledger.settings.baseCurrency = 'INR';
  ledger.settings.lifetimeGoal = 5000000;
  filters.sourceIds.clear();
  await persistLedger();
  renderAll();
  showToast('Sample career data loaded');
}

// ---------- Event Wiring ----------
function wireEvents() {
  // Close modal buttons
  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      el(btn.getAttribute('data-close-modal')).close();
    });
  });

  el('profileSelect').addEventListener('change', async (e) => {
    const id = e.target.value;
    try {
      const res = await fetch('/api/profiles/active', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id })
      });
      if (!res.ok) throw new Error('Failed to switch profile');
      profilesMeta.activeProfileId = id;
      filters.sourceIds.clear();
      filters.category = 'all';
      filters.year = 'all';
      await loadLedger();
      renderAll();
      const name = profilesMeta.profiles.find((p) => p.id === id)?.name || 'Profile';
      showToast(`Switched to "${name}"`);
    } catch {
      showToast('Could not switch profile', 'error');
    }
  });

  el('newProfileBtn').addEventListener('click', () => {
    el('newProfileNameInput').value = '';
    el('newProfileModal').showModal();
    el('newProfileNameInput').focus();
  });

  el('newProfileForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = el('newProfileNameInput').value.trim();
    if (!name) return;
    try {
      const res = await fetch('/api/profiles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name })
      });
      if (!res.ok) throw new Error('Failed to create profile');
      const data = await res.json();
      profilesMeta = data.meta;
      filters.sourceIds.clear();
      filters.category = 'all';
      filters.year = 'all';
      await loadLedger();
      el('newProfileModal').close();
      renderAll();
      showToast(`Created clean profile "${name}"`);
    } catch {
      showToast('Could not create profile (server required)', 'error');
    }
  });

  el('entryManageSourcesLink').addEventListener('click', () => {
    el('entryModal').close();
    openCustomizeModal('sources');
  });

  // Topbar controls
  document.querySelectorAll('[data-amount-mode]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      ledger.settings.amountMode = btn.dataset.amountMode;
      await persistLedger();
      renderAll();
    });
  });

  el('baseCurrencySelect').addEventListener('change', async (e) => {
    rebaseExchangeRates(ledger.settings, e.target.value);
    await persistLedger();
    renderAll();
    showToast(`Base currency switched to ${e.target.value}`);
  });

  el('themeToggleBtn').addEventListener('click', async () => {
    ledger.settings.theme = ledger.settings.theme === 'dark' ? 'light' : 'dark';
    await persistLedger();
    applyTheme();
  });

  el('openAddBtn').addEventListener('click', () => openEntryModal(null));
  el('emptyAddBtn').addEventListener('click', () => openEntryModal(null));
  el('openBulkBtn').addEventListener('click', openBulkModal);
  el('emptyBulkBtn').addEventListener('click', openBulkModal);
  el('loadDemoBtn').addEventListener('click', loadDemoCareer);
  el('settingsLoadDemoBtn').addEventListener('click', async () => {
    el('settingsModal').close();
    await loadDemoCareer();
  });

  el('openCustomizeBtn').addEventListener('click', () => openCustomizeModal('sources'));
  el('manageSourcesBtn').addEventListener('click', () => openCustomizeModal('sources'));
  document.querySelectorAll('[data-custom-tab]').forEach((btn) => {
    btn.addEventListener('click', () => switchCustomTab(btn.dataset.customTab));
  });
  el('openSettingsBtn').addEventListener('click', openSettingsModal);
  el('exportCsvBtn').addEventListener('click', exportFilteredCsv);

  // Chart toggles
  document.querySelectorAll('[data-chart-granularity]').forEach((btn) => {
    btn.addEventListener('click', () => {
      chartGranularity = btn.dataset.chartGranularity;
      document.querySelectorAll('[data-chart-granularity]').forEach((b) => b.classList.toggle('active', b === btn));
      renderAll();
    });
  });

  document.querySelectorAll('[data-chart-group]').forEach((btn) => {
    btn.addEventListener('click', () => {
      chartGroupBy = btn.dataset.chartGroup;
      document.querySelectorAll('[data-chart-group]').forEach((b) => b.classList.toggle('active', b === btn));
      renderAll();
    });
  });

  // Filter inputs
  el('searchInput').addEventListener('input', (e) => {
    filters.search = e.target.value;
    renderAll();
  });
  el('categoryFilter').addEventListener('change', (e) => {
    filters.category = e.target.value;
    renderAll();
  });
  el('yearFilter').addEventListener('change', (e) => {
    filters.year = e.target.value;
    renderAll();
  });
  el('statusFilter').addEventListener('change', (e) => {
    filters.status = e.target.value;
    renderAll();
  });
  el('dateFromFilter').addEventListener('change', (e) => {
    filters.dateFrom = e.target.value;
    renderAll();
  });
  el('dateToFilter').addEventListener('change', (e) => {
    filters.dateTo = e.target.value;
    renderAll();
  });
  el('sortSelect').addEventListener('change', (e) => {
    filters.sort = e.target.value;
    renderAll();
  });

  el('resetFiltersBtn').addEventListener('click', () => {
    filters.search = '';
    filters.sourceIds.clear();
    filters.category = 'all';
    filters.year = 'all';
    filters.status = 'all';
    filters.dateFrom = '';
    filters.dateTo = '';
    el('searchInput').value = '';
    el('categoryFilter').value = 'all';
    el('yearFilter').value = 'all';
    el('statusFilter').value = 'all';
    el('dateFromFilter').value = '';
    el('dateToFilter').value = '';
    renderAll();
  });

  // Entry modal live preview & quick source
  el('entryCurrency').addEventListener('change', (e) => syncEntryRateForCurrency(e.target.value));
  ['entryAmount', 'entryDeductions', 'entryExchangeRate'].forEach((id) => {
    el(id).addEventListener('input', updateEntryPreview);
  });

  el('entrySource').addEventListener('change', (e) => {
    if (!el('entryId').value) {
      const src = ledger.sources.find((s) => s.id === e.target.value);
      if (src?.defaultCategory) el('entryCategory').value = src.defaultCategory;
    }
  });

  // Inline Quick-Add Source drawer
  el('quickNewSourceBtn').addEventListener('click', () => {
    const drawer = el('quickSourceDrawer');
    const isHidden = drawer.classList.contains('hidden');
    drawer.classList.toggle('hidden', !isHidden);
    el('quickNewSourceBtn').setAttribute('aria-expanded', String(isHidden));
    if (isHidden) {
      el('quickSourceName').value = '';
      el('quickSourceName').focus();
    }
  });

  el('cancelQuickSourceBtn').addEventListener('click', () => {
    el('quickSourceDrawer').classList.add('hidden');
    el('quickNewSourceBtn').setAttribute('aria-expanded', 'false');
  });

  el('saveQuickSourceBtn').addEventListener('click', async () => {
    const name = el('quickSourceName').value.trim();
    if (!name) {
      showToast('Enter a source name first', 'error');
      el('quickSourceName').focus();
      return;
    }
    const newSrc = {
      id: uid('src'),
      name,
      color: el('quickSourceColor').value || '#06b6d4',
      defaultCategory: el('entryCategory').value || ledger.categories[0]?.name || 'Other',
      note: ''
    };
    ledger.sources.push(newSrc);
    await persistLedger();
    populateSourceSelect(el('entrySource'), newSrc.id);
    el('quickSourceDrawer').classList.add('hidden');
    el('quickNewSourceBtn').setAttribute('aria-expanded', 'false');
    renderAll();
    showToast(`Added source "${newSrc.name}"`);
  });

  // Inline Quick-Add Work Type drawer
  el('quickNewCategoryBtn').addEventListener('click', () => {
    const drawer = el('quickCategoryDrawer');
    const isHidden = drawer.classList.contains('hidden');
    drawer.classList.toggle('hidden', !isHidden);
    el('quickNewCategoryBtn').setAttribute('aria-expanded', String(isHidden));
    if (isHidden) {
      el('quickCategoryName').value = '';
      el('quickCategoryName').focus();
    }
  });

  el('cancelQuickCategoryBtn').addEventListener('click', () => {
    el('quickCategoryDrawer').classList.add('hidden');
    el('quickNewCategoryBtn').setAttribute('aria-expanded', 'false');
  });

  el('saveQuickCategoryBtn').addEventListener('click', async () => {
    const name = el('quickCategoryName').value.trim();
    if (!name) {
      showToast('Enter a work type name first', 'error');
      el('quickCategoryName').focus();
      return;
    }
    if (ledger.categories.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
      showToast('That work type already exists', 'error');
      return;
    }
    const newCat = {
      id: uid('cat'),
      name,
      color: el('quickCategoryColor').value || '#8b5cf6'
    };
    ledger.categories.push(newCat);
    await persistLedger();
    populateCategorySelect(el('entryCategory'), newCat.name);
    el('quickCategoryDrawer').classList.add('hidden');
    el('quickNewCategoryBtn').setAttribute('aria-expanded', 'false');
    renderAll();
    showToast(`Added work type "${newCat.name}"`);
  });

  el('entryForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const editId = el('entryId').value;
    const grossAmount = Number(el('entryAmount').value);
    const deductions = Number(el('entryDeductions').value) || 0;
    const rateToBase = Number(el('entryExchangeRate').value);
    if (!Number.isFinite(grossAmount) || grossAmount < 0) {
      showToast('Gross amount must be 0 or greater.', 'error');
      return;
    }
    if (!Number.isFinite(deductions) || deductions < 0) {
      showToast('Deductions must be 0 or greater.', 'error');
      return;
    }
    if (!Number.isFinite(rateToBase) || rateToBase <= 0) {
      showToast('Exchange rate must be greater than 0.', 'error');
      return;
    }
    const payload = {
      id: editId || uid('ent'),
      title: el('entryTitle').value.trim(),
      sourceId: el('entrySource').value,
      category: el('entryCategory').value,
      grossAmount,
      deductions,
      currency: el('entryCurrency').value,
      rateToBase,
      rateBaseCurrency: ledger.settings.baseCurrency,
      date: el('entryDate').value,
      status: el('entryStatus').value,
      client: el('entryClient').value.trim(),
      tags: el('entryTags')
        .value.split(',')
        .map((t) => t.trim())
        .filter(Boolean),
      notes: el('entryNotes').value.trim(),
      createdAt: new Date().toISOString()
    };

    if (editId) {
      const idx = ledger.entries.findIndex((item) => item.id === editId);
      if (idx >= 0) {
        payload.createdAt = ledger.entries[idx].createdAt || payload.createdAt;
        ledger.entries[idx] = payload;
      }
    } else {
      ledger.entries.unshift(payload);
    }

    await persistLedger();
    el('entryModal').close();
    renderAll();
    showToast(editId ? 'Earning updated' : 'Earning logged');
  });

  // Bulk generator
  ['bulkStartMonth', 'bulkEndMonth', 'bulkMonthlyGross', 'bulkCurrency', 'bulkMode'].forEach((id) => {
    el(id).addEventListener('input', updateBulkPreview);
    el(id).addEventListener('change', updateBulkPreview);
  });

  el('bulkForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const months = getMonthsBetween(el('bulkStartMonth').value, el('bulkEndMonth').value);
    if (!months.length) {
      showToast('Please choose a valid start and end month (start <= end).', 'error');
      return;
    }

    const title = el('bulkTitle').value.trim();
    const sourceId = el('bulkSource').value;
    const category = el('bulkCategory').value;
    const monthlyGross = Number(el('bulkMonthlyGross').value);
    const monthlyDed = Number(el('bulkMonthlyDeductions').value) || 0;
    if (!Number.isFinite(monthlyGross) || monthlyGross < 0 || !Number.isFinite(monthlyDed) || monthlyDed < 0) {
      showToast('Monthly amounts must be 0 or greater.', 'error');
      return;
    }
    const currency = el('bulkCurrency').value;
    const client = el('bulkClient').value.trim();
    const mode = el('bulkMode').value;
    const rateToBase = currency === ledger.settings.baseCurrency ? 1 : Number(ledger.settings.exchangeRates[currency]) || 1;

    if (mode === 'monthly') {
      for (const ym of months) {
        ledger.entries.push({
          id: uid('ent'),
          title: `${title} (${formatMonthLabel(ym)})`,
          sourceId,
          category,
          grossAmount: monthlyGross,
          deductions: monthlyDed,
          currency,
          rateToBase,
          rateBaseCurrency: ledger.settings.baseCurrency,
          date: `${ym}-28`,
          status: 'received',
          client,
          tags: ['bulk-import'],
          notes: '',
          createdAt: new Date().toISOString()
        });
      }
      showToast(`Generated ${months.length} monthly entries`);
    } else {
      ledger.entries.push({
        id: uid('ent'),
        title: `${title} (${formatMonthLabel(months[0])} – ${formatMonthLabel(months[months.length - 1])})`,
        sourceId,
        category,
        grossAmount: monthlyGross * months.length,
        deductions: monthlyDed * months.length,
        currency,
        rateToBase,
        rateBaseCurrency: ledger.settings.baseCurrency,
        date: `${months[months.length - 1]}-28`,
        status: 'received',
        client,
        tags: ['historical-range', `${months.length}-months`],
        notes: `${months.length} months @ ${formatMoney(monthlyGross, currency)}/mo`,
        createdAt: new Date().toISOString()
      });
      showToast('Historical range logged');
    }

    await persistLedger();
    el('bulkModal').close();
    renderAll();
  });

  // New source form
  el('newSourceForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = el('newSourceName').value.trim();
    if (!name) return;
    ledger.sources.push({
      id: uid('src'),
      name,
      color: el('newSourceColor').value || '#06b6d4',
      defaultCategory: el('newSourceDefaultCat').value || 'Other',
      note: ''
    });
    el('newSourceName').value = '';
    await persistLedger();
    renderManageSourcesList();
    renderAll();
    showToast(`Added "${name}"`);
  });

  // New category (Work Type) form
  el('newCategoryForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = el('newCategoryName').value.trim();
    if (!name) return;
    if (ledger.categories.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
      showToast('That work type already exists', 'error');
      return;
    }
    ledger.categories.push({
      id: uid('cat'),
      name,
      color: el('newCategoryColor').value || '#8b5cf6'
    });
    el('newCategoryName').value = '';
    await persistLedger();
    renderManageCategoriesList();
    renderManageSourcesList();
    renderAll();
    showToast(`Added work type "${name}"`);
  });

  // New currency form
  el('newCurrencyForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = el('newCurrencyCode').value.trim().toUpperCase();
    const symbol = el('newCurrencySymbol').value.trim();
    const rate = Number(el('newCurrencyRate').value);
    if (!/^[A-Z]{2,5}$/.test(code)) {
      showToast('Currency code should be 2-5 letters (e.g. JPY, BDT)', 'error');
      return;
    }
    if (!symbol) {
      showToast('Enter a currency symbol', 'error');
      return;
    }
    if (!Number.isFinite(rate) || rate <= 0) {
      showToast('Enter a valid positive exchange rate', 'error');
      return;
    }
    ledger.settings.currencies[code] = { symbol, locale: 'en-US' };
    ledger.settings.exchangeRates[code] = rate;
    el('newCurrencyCode').value = '';
    el('newCurrencySymbol').value = '';
    el('newCurrencyRate').value = '';
    await persistLedger();
    renderManageCurrenciesList();
    renderAll();
    showToast(`Added currency ${code}`);
  });

  // Live rebase rates preview when changing base currency inside Settings
  el('settingBaseCurrency').addEventListener('change', (e) => {
    const nextBase = e.target.value;
    const prevBase = ledger.settings.baseCurrency;
    const tempSettings = {
      baseCurrency: prevBase,
      currencies: ledger.settings.currencies,
      exchangeRates: { ...ledger.settings.exchangeRates }
    };
    document.querySelectorAll('[data-rate-code]').forEach((input) => {
      const code = input.getAttribute('data-rate-code');
      const val = Number(input.value);
      if (val > 0) tempSettings.exchangeRates[code] = val;
    });
    rebaseExchangeRates(tempSettings, nextBase);
    document.querySelectorAll('[data-rate-code]').forEach((input) => {
      const code = input.getAttribute('data-rate-code');
      input.value = String(tempSettings.exchangeRates[code] ?? 1);
      input.disabled = code === nextBase;
    });
  });

  // Settings form & backup
  el('settingsForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const nextBase = el('settingBaseCurrency').value;
    ledger.settings.ledgerTitle = el('settingLedgerTitle').value.trim() || 'Earned';
    ledger.settings.ledgerSubtitle = el('settingLedgerSubtitle').value.trim() || 'Lifetime Career & Work Income Ledger';
    ledger.settings.customMilestones = el('settingMilestones').value.trim();
    ledger.settings.lifetimeGoal = Math.max(0, Number(el('settingGoal').value) || 0);
    document.querySelectorAll('[data-rate-code]').forEach((input) => {
      const code = input.getAttribute('data-rate-code');
      const val = Number(input.value);
      if (val > 0) ledger.settings.exchangeRates[code] = val;
    });
    ledger.settings.baseCurrency = nextBase;
    ledger.settings.exchangeRates[nextBase] = 1;
    await persistLedger();
    el('settingsModal').close();
    renderAll();
    showToast('Settings saved');
  });

  el('exportJsonBtn').addEventListener('click', () => {
    downloadFile(
      `earned-lifetime-backup-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(ledger, null, 2),
      'application/json'
    );
    showToast('JSON backup downloaded');
  });

  el('exportBlankTemplateBtn').addEventListener('click', () => {
    const cleanTemplate = {
      ...structuredClone(DEFAULT_STATE),
      settings: {
        ...structuredClone(ledger.settings),
        ledgerTitle: 'Earned',
        ledgerSubtitle: 'Lifetime Career & Work Income Ledger'
      },
      categories: structuredClone(ledger.categories),
      sources: [
        { id: 'src-fulltime', name: 'Full-Time Job', color: '#10b981', defaultCategory: ledger.categories[0]?.name || 'Salary', note: '' },
        { id: 'src-freelance', name: 'Freelance Clients', color: '#6366f1', defaultCategory: ledger.categories[1]?.name || 'Freelance', note: '' },
        { id: 'src-sideproject', name: 'Side Projects', color: '#ec4899', defaultCategory: ledger.categories[5]?.name || 'Product', note: '' }
      ],
      entries: []
    };
    downloadFile(
      `earned-clean-template-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(cleanTemplate, null, 2),
      'application/json'
    );
    showToast('Clean starter template downloaded');
  });

  el('resetDefaultsBtn').addEventListener('click', async () => {
    if (!confirm('Reset the ledger to generic starter defaults and clear all entries? Export a JSON backup first if you want to keep your data.')) {
      return;
    }
    ledger = structuredClone(DEFAULT_STATE);
    filters.sourceIds.clear();
    filters.category = 'all';
    filters.year = 'all';
    await persistLedger();
    el('settingsModal').close();
    renderAll();
    showToast('Reset to generic starter defaults');
  });

  el('importJsonInput').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      ledger = normalizeLedger(parsed);
      await persistLedger();
      el('settingsModal').close();
      renderAll();
      showToast(`Imported ${ledger.entries.length} entries`);
    } catch {
      showToast('Invalid JSON backup file.', 'error');
    } finally {
      e.target.value = '';
    }
  });

  el('clearAllDataBtn').addEventListener('click', async () => {
    if (!confirm('Erase ALL logged earnings? This cannot be undone unless you exported a backup.')) return;
    ledger.entries = [];
    filters.sourceIds.clear();
    await persistLedger();
    el('settingsModal').close();
    renderAll();
    showToast('All entries cleared');
  });

  // Keyboard shortcut: press N to log earning when not typing in an input
  document.addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() === 'n' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const tag = document.activeElement?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (document.querySelector('dialog[open]')) return;
      e.preventDefault();
      openEntryModal(null);
    }
  });
}

async function init() {
  await loadLedger();
  wireEvents();
  renderAll();
}

init();
