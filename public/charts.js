import { CATEGORY_COLORS, escapeHtml, formatCompactMoney, formatMoney, formatMonthLabel, getConvertedAmount } from './format.js';

/**
 * Renders an interactive SVG stacked bar chart for earnings over time.
 */
export function renderTimelineChart({
  container,
  legendContainer,
  tooltipEl,
  entries,
  sources,
  categories = [],
  settings,
  granularity = 'year',
  groupBy = 'source'
}) {
  if (!entries.length) {
    container.innerHTML = `<div class="muted small">Log or filter entries to see your earnings timeline.</div>`;
    legendContainer.innerHTML = '';
    return;
  }

  const sourceMap = new Map(sources.map((s) => [s.id, s]));
  const categoryColorMap = new Map(categories.map((c) => [c.name, c.color]));
  const bucketMap = new Map();
  const seriesMeta = new Map();

  for (const entry of entries) {
    if (!entry.date) continue;
    const key = granularity === 'month' ? entry.date.slice(0, 7) : entry.date.slice(0, 4);
    const amount = getConvertedAmount(entry, settings);
    if (amount <= 0) continue;

    let seriesKey;
    let seriesName;
    let seriesColor;

    if (groupBy === 'category') {
      seriesKey = entry.category || 'Other';
      seriesName = seriesKey;
      seriesColor = categoryColorMap.get(seriesKey) || CATEGORY_COLORS[seriesKey] || '#64748b';
    } else {
      const src = sourceMap.get(entry.sourceId);
      seriesKey = entry.sourceId || 'unknown';
      seriesName = src ? src.name : 'Unknown Source';
      seriesColor = src ? src.color : '#64748b';
    }

    if (!seriesMeta.has(seriesKey)) {
      seriesMeta.set(seriesKey, { key: seriesKey, name: seriesName, color: seriesColor, total: 0 });
    }
    seriesMeta.get(seriesKey).total += amount;

    if (!bucketMap.has(key)) {
      bucketMap.set(key, { key, total: 0, parts: new Map() });
    }
    const bucket = bucketMap.get(key);
    bucket.total += amount;
    bucket.parts.set(seriesKey, (bucket.parts.get(seriesKey) || 0) + amount);
  }

  let buckets = Array.from(bucketMap.values()).sort((a, b) => a.key.localeCompare(b.key));
  if (granularity === 'month' && buckets.length > 24) {
    buckets = buckets.slice(-24);
  }

  if (!buckets.length) {
    container.innerHTML = `<div class="muted small">No positive earning amounts in the current filter.</div>`;
    legendContainer.innerHTML = '';
    return;
  }

  const orderedSeries = Array.from(seriesMeta.values()).sort((a, b) => b.total - a.total);
  const maxTotal = Math.max(...buckets.map((b) => b.total), 1);

  const width = 680;
  const height = 240;
  const pad = { top: 18, right: 16, bottom: 32, left: 64 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const step = plotW / buckets.length;
  const barW = Math.min(44, Math.max(10, step * 0.58));

  const gridTicks = [0, 0.25, 0.5, 0.75, 1];
  const gridSvg = gridTicks
    .map((ratio) => {
      const y = pad.top + plotH * (1 - ratio);
      const val = maxTotal * ratio;
      return `
        <line x1="${pad.left}" y1="${y.toFixed(1)}" x2="${width - pad.right}" y2="${y.toFixed(1)}" stroke="currentColor" stroke-opacity="0.1" />
        <text x="${pad.left - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="10.5" fill="currentColor" fill-opacity="0.55">${escapeHtml(formatCompactMoney(val, settings.baseCurrency, settings.currencies))}</text>
      `;
    })
    .join('');

  const barsSvg = buckets
    .map((bucket, idx) => {
      const cx = pad.left + step * idx + step / 2;
      const x = cx - barW / 2;
      let currentY = pad.top + plotH;
      const segments = [];

      for (const s of orderedSeries) {
        const partVal = bucket.parts.get(s.key) || 0;
        if (partVal <= 0) continue;
        const segH = (partVal / maxTotal) * plotH;
        currentY -= segH;
        segments.push(
          `<rect x="${x.toFixed(1)}" y="${currentY.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(1.5, segH).toFixed(1)}" rx="2" fill="${escapeHtml(s.color)}" />`
        );
      }

      const labelText = granularity === 'month' ? formatMonthLabel(bucket.key) : bucket.key;
      const showLabel = buckets.length <= 14 || idx % Math.ceil(buckets.length / 12) === 0 || idx === buckets.length - 1;

      return `
        <g class="chart-bar-group" data-bucket="${escapeHtml(bucket.key)}">
          <rect x="${(cx - step / 2).toFixed(1)}" y="${pad.top}" width="${step.toFixed(1)}" height="${plotH}" fill="transparent" />
          ${segments.join('')}
          ${
            showLabel
              ? `<text x="${cx.toFixed(1)}" y="${height - 10}" text-anchor="middle" font-size="10.5" fill="currentColor" fill-opacity="0.65">${escapeHtml(labelText)}</text>`
              : ''
          }
        </g>
      `;
    })
    .join('');

  container.innerHTML = `
    <svg viewBox="0 0 ${width} ${height}" width="100%" height="240" style="overflow:visible;">
      ${gridSvg}
      ${barsSvg}
    </svg>
  `;

  legendContainer.innerHTML = orderedSeries
    .map(
      (s) => `
      <span class="legend-item">
        <span class="color-dot" style="background:${escapeHtml(s.color)}"></span>
        <span>${escapeHtml(s.name)}</span>
      </span>
    `
    )
    .join('');

  const bucketLookup = new Map(buckets.map((b) => [b.key, b]));
  container.querySelectorAll('.chart-bar-group').forEach((groupEl) => {
    groupEl.addEventListener('mouseenter', (e) => {
      const key = groupEl.getAttribute('data-bucket');
      const bucket = bucketLookup.get(key);
      if (!bucket) return;
      const title = granularity === 'month' ? formatMonthLabel(key) : `Year ${key}`;
      const breakdownLines = orderedSeries
        .filter((s) => (bucket.parts.get(s.key) || 0) > 0)
        .map((s) => {
          const val = bucket.parts.get(s.key);
          return `<div style="display:flex;justify-content:space-between;gap:14px;margin-top:3px;">
            <span style="display:inline-flex;align-items:center;gap:6px;">
              <span class="color-dot" style="background:${escapeHtml(s.color)};width:8px;height:8px;"></span>
              ${escapeHtml(s.name)}
            </span>
            <strong class="tabular-nums">${escapeHtml(formatMoney(val, settings.baseCurrency, 0, settings.currencies))}</strong>
          </div>`;
        })
        .join('');

      tooltipEl.innerHTML = `
        <div style="font-weight:700;margin-bottom:4px;">${escapeHtml(title)} · ${escapeHtml(formatMoney(bucket.total, settings.baseCurrency, 0, settings.currencies))}</div>
        ${breakdownLines}
      `;
      tooltipEl.classList.remove('hidden');
      positionTooltip(tooltipEl, e);
    });

    groupEl.addEventListener('mousemove', (e) => positionTooltip(tooltipEl, e));
    groupEl.addEventListener('mouseleave', () => tooltipEl.classList.add('hidden'));
  });
}

function positionTooltip(tooltipEl, event) {
  const offset = 14;
  const x = Math.min(window.innerWidth - tooltipEl.offsetWidth - 12, event.clientX + offset);
  const y = Math.min(window.innerHeight - tooltipEl.offsetHeight - 12, event.clientY + offset);
  tooltipEl.style.left = `${Math.max(10, x)}px`;
  tooltipEl.style.top = `${Math.max(10, y)}px`;
}
