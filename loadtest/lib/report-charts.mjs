/**
 * Timeline charts of the HTML load-test report.
 *
 * timeline.js records per-second samples as named k6 metrics:
 *   - timeline_requests_<op>_b<bucket>  Counter: requests per operation
 *   - timeline_latency_b<bucket>        Trend: latency of every request (ms)
 * This module turns those metrics from the summary export into inline SVG
 * line charts: request rate over time, latency percentiles over time and,
 * when more than one operation was exercised (mixed-vu), request rate per
 * operation. The charts are rendered server-side (no JavaScript), so the
 * report stays a single offline HTML file; each data point carries a native
 * <title> tooltip and the CSS keeps the SVG fluid on narrow screens.
 */

import { escapeHtml, formatInteger, formatNumber, isFiniteNumber } from './report-format.mjs';

// Matches the metric names created by loadtest/lib/timeline.js.
const REQUEST_METRIC_PATTERN = /^timeline_requests_([a-z]+)_b(\d+)$/;
const LATENCY_METRIC_PATTERN = /^timeline_latency_b(\d+)$/;
const TIMELINE_METRIC_PATTERN = /^timeline_(requests_[a-z]+_b\d+|latency_b\d+)$/;

// Operation order used in legends and colours (matches timeline.js).
const OP_ORDER = ['list', 'create', 'modify', 'delete'];
const OP_COLORS = {
    list: '#2563eb',
    create: '#059669',
    modify: '#7c3aed',
    delete: '#d97706',
};
const FALLBACK_OP_COLOR = '#475569';

// Series colours for the throughput and latency charts.
const THROUGHPUT_COLOR = '#2563eb';
const LATENCY_SERIES = [
    { key: 'avg', name: 'avg', color: '#0ea5e9' },
    { key: 'p(95)', name: 'p95', color: '#d97706' },
    { key: 'p(99)', name: 'p99', color: '#dc2626' },
];

// SVG layout in viewBox units.
const CHART_HEIGHT = 230;
const NARROW_CHART_WIDTH = 460;
const WIDE_CHART_WIDTH = 920;
const PADDING = { top: 16, right: 18, bottom: 32, left: 54 };
const GRID_INTERVALS = 4;
const X_TICK_TARGETS = 6;
const MAX_MARKER_POINTS = 160;
const AREA_OPACITY = 0.12;
const MARKER_RADIUS = 2.6;
const HIT_RADIUS = 8;

// Nice-number steps (1, 2, 2.5, 5, 10) for axis ticks.
const NICE_STEPS = [1, 2, 2.5, 5, 10];

/** True for the internal per-second timeline metrics (hidden from tables). */
export function isTimelineMetric(name) {
    return TIMELINE_METRIC_PATTERN.test(name);
}

/** Rounds a coordinate to one decimal to keep the generated SVG compact. */
function round1(value) {
    return Math.round(value * 10) / 10;
}

/** Rounds a raw tick step up to the next nice number (1, 2, 2.5, 5, 10). */
function niceStep(rawStep) {
    if (!isFiniteNumber(rawStep) || rawStep <= 0) {
        return 1;
    }
    const magnitude = 10 ** Math.floor(Math.log10(rawStep));
    const normalized = rawStep / magnitude;
    const nice = NICE_STEPS.find((step) => step >= normalized) ?? 10;
    return nice * magnitude;
}

/** Formats an axis number with decimals suited to the grid step. */
function formatAxisValue(value, step) {
    const digits = step < 1 ? 2 : step < 10 ? 1 : 0;
    return value.toLocaleString('en-US', { maximumFractionDigits: digits });
}

/** Parses the timeline metrics of a summary into per-bucket samples. */
function collectBuckets(summary) {
    const buckets = new Map();
    const ensureBucket = (bucket) => {
        if (!buckets.has(bucket)) {
            buckets.set(bucket, { bucket, ops: {}, total: 0, latency: undefined });
        }
        return buckets.get(bucket);
    };
    for (const [name, metric] of Object.entries(summary?.metrics ?? {})) {
        const requestMatch = REQUEST_METRIC_PATTERN.exec(name);
        if (requestMatch) {
            const values = metric?.values ?? metric ?? {};
            if (isFiniteNumber(values.count)) {
                const entry = ensureBucket(Number(requestMatch[2]));
                const op = requestMatch[1];
                entry.ops[op] = (entry.ops[op] ?? 0) + values.count;
                entry.total += values.count;
            }
            continue;
        }
        const latencyMatch = LATENCY_METRIC_PATTERN.exec(name);
        if (latencyMatch) {
            ensureBucket(Number(latencyMatch[1])).latency = metric?.values ?? metric ?? {};
        }
    }
    return buckets;
}

/** Bucket numbers from 0 to the last sampled bucket (inclusive). */
function bucketRange(buckets) {
    const maxBucket = Math.max(...buckets.keys());
    return Array.from({ length: maxBucket + 1 }, (_, bucket) => bucket);
}

/** Operation names present in the samples, in fixed display order. */
function presentOps(buckets) {
    const seen = new Set();
    for (const entry of buckets.values()) {
        for (const op of Object.keys(entry.ops)) {
            seen.add(op);
        }
    }
    const ordered = OP_ORDER.filter((op) => seen.has(op));
    const extras = [...seen].filter((op) => !OP_ORDER.includes(op)).sort();
    return [...ordered, ...extras];
}

/** Points of one series across the full bucket range; empty buckets read 0. */
function continuousPoints(bucketNumbers, buckets, valueOf) {
    return bucketNumbers.map((bucket) => {
        const entry = buckets.get(bucket);
        return { x: bucket, y: entry ? valueOf(entry) : 0 };
    });
}

/** Latency points of one statistic; buckets without samples are skipped. */
function latencyPoints(bucketNumbers, buckets, key) {
    const points = [];
    for (const bucket of bucketNumbers) {
        const entry = buckets.get(bucket);
        const values = entry ? entry.latency : undefined;
        if (values && isFiniteNumber(values[key])) {
            points.push({ x: bucket, y: values[key] });
        }
    }
    return points;
}

/** Maps data coordinates to SVG viewBox pixels. */
function createMapper({ width, height, xMin, xMax, yMax }) {
    const plotWidth = width - PADDING.left - PADDING.right;
    const plotHeight = height - PADDING.top - PADDING.bottom;
    const xSpan = Math.max(xMax - xMin, 1);
    return {
        x: (value) => PADDING.left + ((value - xMin) / xSpan) * plotWidth,
        y: (value) => PADDING.top + plotHeight - (value / yMax) * plotHeight,
        baseY: PADDING.top + plotHeight,
    };
}

/** Integer-second x-axis ticks covering [xMin, xMax]. */
function buildXTicks(xMin, xMax) {
    const span = Math.max(xMax - xMin, 1);
    const step = Math.max(1, Math.round(niceStep(span / X_TICK_TARGETS)));
    const ticks = [];
    for (let value = Math.ceil(xMin / step) * step; value <= xMax; value += step) {
        ticks.push(value);
    }
    return ticks;
}

/** Renders one data marker with an invisible larger hover target. */
function renderMarker(point, coords, color, name, valueLabel) {
    const label = `${name} · t=${point.x}s · ${valueLabel(point.y)}`;
    return `<circle class="chart-marker" cx="${coords.x}" cy="${coords.y}" r="${MARKER_RADIUS}" fill="${color}" />`
        + `<circle class="chart-hit" cx="${coords.x}" cy="${coords.y}" r="${HIT_RADIUS}" fill="transparent"><title>${escapeHtml(label)}</title></circle>`;
}

/** Renders one inline SVG line chart for the given series. */
function buildLineChart(series, options) {
    const width = options.width;
    const height = CHART_HEIGHT;
    const allPoints = series.flatMap((item) => item.points);
    // The time axis always starts at 0s so every chart shares one alignment;
    // callers pass xMax so charts with skipped buckets keep the same span.
    const xMin = 0;
    const xMax = options.xMax ?? Math.max(...allPoints.map((point) => point.x));
    const maxValue = Math.max(0, ...allPoints.map((point) => point.y));
    const step = niceStep(maxValue > 0 ? maxValue / GRID_INTERVALS : 1);
    const yMax = step * GRID_INTERVALS;
    const mapper = createMapper({ width, height, xMin, xMax, yMax });

    const grid = [];
    for (let index = 0; index <= GRID_INTERVALS; index += 1) {
        const value = step * index;
        const y = round1(mapper.y(value));
        grid.push(`<line class="chart-grid-line" x1="${PADDING.left}" y1="${y}" x2="${width - PADDING.right}" y2="${y}" />`);
        grid.push(`<text class="chart-axis-text" x="${PADDING.left - 8}" y="${round1(y + 4)}" text-anchor="end">${escapeHtml(formatAxisValue(value, step))}</text>`);
    }
    const xLabels = buildXTicks(xMin, xMax).map((tick) => {
        const x = round1(mapper.x(tick));
        return `<text class="chart-axis-text" x="${x}" y="${height - PADDING.bottom + 18}" text-anchor="middle">${tick}s</text>`;
    });

    const drawn = series.map((item) => {
        const points = item.points.filter((point) => isFiniteNumber(point.y));
        if (points.length === 0) {
            return '';
        }
        const coords = points.map((point) => ({ x: round1(mapper.x(point.x)), y: round1(mapper.y(point.y)) }));
        const pathData = `M ${coords.map((coord) => `${coord.x} ${coord.y}`).join(' L ')}`;
        let markup = '';
        if (item.area) {
            const areaData = `${pathData} L ${coords[coords.length - 1].x} ${mapper.baseY} L ${coords[0].x} ${mapper.baseY} Z`;
            markup += `<path d="${areaData}" fill="${item.color}" fill-opacity="${AREA_OPACITY}" />`;
        }
        markup += `<path class="chart-line" d="${pathData}" fill="none" stroke="${item.color}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" />`;
        if (points.length <= MAX_MARKER_POINTS) {
            markup += points
                .map((point, index) => renderMarker(point, coords[index], item.color, item.name, options.valueLabel))
                .join('');
        }
        return markup;
    }).join('\n      ');

    return `<svg class="chart-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHtml(options.ariaLabel)}" xmlns="http://www.w3.org/2000/svg">
      ${grid.join('\n      ')}
      ${xLabels.join('\n      ')}
      ${drawn}
    </svg>`;
}

/** Renders the colour legend of a chart. */
function renderLegend(series) {
    const items = series
        .map((item) => `<li><span class="legend-dot" style="background:${item.color}"></span>${escapeHtml(item.name)}</li>`)
        .join('');
    return `<ul class="chart-legend">${items}</ul>`;
}

/** Renders one chart card with heading, legend and SVG. */
function renderChartCard({ title, subtitle, series, width, valueLabel, wide, xMax }) {
    const svg = buildLineChart(series, { width, ariaLabel: title, valueLabel, xMax });
    const widthClass = wide ? ' wide' : '';
    return `<figure class="chart-card${widthClass}">
      <figcaption class="chart-head"><span class="chart-title">${escapeHtml(title)}</span><span class="chart-unit">${escapeHtml(subtitle)}</span></figcaption>
      ${renderLegend(series)}
      ${svg}
    </figure>`;
}

/**
 * Renders the timeline section of the report, or an empty string when the
 * summary carries no per-second samples (e.g. reports generated from a
 * summary produced before timeline sampling existed).
 */
export function renderTimelineSection(summary) {
    const buckets = collectBuckets(summary);
    if (buckets.size === 0) {
        return '';
    }
    const bucketNumbers = bucketRange(buckets);
    const maxBucket = bucketNumbers[bucketNumbers.length - 1];
    const ops = presentOps(buckets);
    const charts = [];

    charts.push(renderChartCard({
        title: 'Request rate',
        subtitle: 'requests per second (1s buckets)',
        series: [{
            name: 'all requests',
            color: THROUGHPUT_COLOR,
            area: true,
            points: continuousPoints(bucketNumbers, buckets, (entry) => entry.total),
        }],
        width: NARROW_CHART_WIDTH,
        valueLabel: (value) => `${formatInteger(value)} req/s`,
        xMax: maxBucket,
    }));

    const latencySeries = LATENCY_SERIES
        .map((item) => ({
            name: item.name,
            color: item.color,
            points: latencyPoints(bucketNumbers, buckets, item.key),
        }))
        .filter((item) => item.points.length > 0);
    if (latencySeries.length > 0) {
        charts.push(renderChartCard({
            title: 'Latency over time',
            subtitle: 'milliseconds per second bucket',
            series: latencySeries,
            width: NARROW_CHART_WIDTH,
            valueLabel: (value) => `${formatNumber(value, 2)} ms`,
            xMax: maxBucket,
        }));
    }

    // Per-operation curves only add information when the run mixed operations.
    if (ops.length > 1) {
        const opSeries = ops.map((op) => ({
            name: op,
            color: OP_COLORS[op] ?? FALLBACK_OP_COLOR,
            points: continuousPoints(bucketNumbers, buckets, (entry) => entry.ops[op] ?? 0),
        }));
        charts.push(renderChartCard({
            title: 'Request rate by operation',
            subtitle: 'requests per second per operation',
            series: opSeries,
            width: WIDE_CHART_WIDTH,
            valueLabel: (value) => `${formatInteger(value)} req/s`,
            wide: true,
            xMax: maxBucket,
        }));
    }

    return `<section class="panel">
    <h2>Timeline</h2>
    <p class="section-note">One-second samples recorded during the run: request rate, per-request latency and the per-operation split. Hover a marker for the exact value.</p>
    <div class="chart-grid">
      ${charts.join('\n      ')}
    </div>
  </section>`;
}
