/**
 * Formatting helpers shared by the load-test report renderer.
 *
 * k6's legacy --summary-export JSON stores metric values flat on the metric
 * object (avg/min/max/p(95)..., count/rate, value, passes/fails) and carries
 * no metric type or `contains` flag. Every helper here accepts both that
 * layout and the values-wrapped handleSummary layout, and falls back to a
 * dash whenever a value is missing.
 */

// Placeholder shown whenever a metric or value is absent from the summary.
export const NO_VALUE = '—';

// Trend keys surfaced by the report.
export const P95_KEY = 'p(95)';
export const P99_KEY = 'p(99)';
export const TREND_PERCENTILE_KEYS = ['p(90)', P95_KEY, P99_KEY];

// Order of the scalar values listed for metrics of an unknown kind.
const METRIC_VALUE_KEYS = ['count', 'rate', 'value', 'avg', 'min', 'med', 'max'];

// Legacy summaries carry no `contains` flag; time-valued metrics are detected
// by their name suffix instead (durations plus the HTTP timing breakdown).
const TIME_METRIC_PATTERN = /_(duration|waiting|sending|receiving|blocked|connecting|tls_handshaking)$/;

// Metric kinds inferred from a legacy metric object's keys.
const KIND_TREND = 'trend';
const KIND_RATE = 'rate';
const KIND_COUNTER = 'counter';
const KIND_GAUGE = 'gauge';
const KIND_UNKNOWN = 'unknown';

/** Escapes the five HTML-sensitive characters of a text value. */
export function escapeHtml(value) {
    return String(value ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;');
}

/** True when `value` is a usable finite number. */
export function isFiniteNumber(value) {
    return typeof value === 'number' && Number.isFinite(value);
}

/** Formats a number with fixed grouping and decimals, or a dash when absent. */
export function formatNumber(value, digits = 2) {
    if (!isFiniteNumber(value)) {
        return NO_VALUE;
    }
    return value.toLocaleString('en-US', {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
    });
}

/** Formats a number as a rounded integer with thousands separators. */
export function formatInteger(value) {
    return isFiniteNumber(value) ? Math.round(value).toLocaleString('en-US') : NO_VALUE;
}

/** Formats a millisecond value with a unit. */
export function formatMs(value) {
    return isFiniteNumber(value) ? `${formatNumber(value)} ms` : NO_VALUE;
}

/** Formats a per-second rate. */
export function formatPerSecond(value) {
    return isFiniteNumber(value) ? `${formatNumber(value, 1)}/s` : NO_VALUE;
}

/** Formats a 0..1 rate as a percentage. */
export function formatPercent(ratio) {
    return isFiniteNumber(ratio) ? `${formatNumber(ratio * 100, 2)}%` : NO_VALUE;
}

/** Formats a millisecond duration in seconds. */
export function formatSeconds(durationMs) {
    return isFiniteNumber(durationMs) ? `${formatNumber(durationMs / 1000, 1)} s` : NO_VALUE;
}

/** Returns the values object of a metric (flat legacy or values wrapper). */
function metricValues(metric) {
    return metric?.values ?? metric ?? {};
}

/** Infers the metric kind from its type field or from its value keys. */
function inferMetricKind(metric, values) {
    if (typeof metric?.type === 'string') {
        return metric.type;
    }
    if (isFiniteNumber(values.avg) || isFiniteNumber(values.med)) {
        return KIND_TREND;
    }
    if (isFiniteNumber(values.passes) && isFiniteNumber(values.fails)) {
        return KIND_RATE;
    }
    if (isFiniteNumber(values.count) && isFiniteNumber(values.rate)) {
        return KIND_COUNTER;
    }
    if (isFiniteNumber(values.value)) {
        return KIND_GAUGE;
    }
    return KIND_UNKNOWN;
}

/** Formats one metric's values for the "All k6 metrics" details table. */
export function formatMetricValues(name, metric) {
    const values = metricValues(metric);
    const kind = inferMetricKind(metric, values);
    const isTime = metric?.contains === 'time' || TIME_METRIC_PATTERN.test(name);
    const unit = isTime ? ' ms' : '';
    if (kind === KIND_COUNTER) {
        return `count ${formatInteger(values.count)} · rate ${formatPerSecond(values.rate)}`;
    }
    if (kind === KIND_RATE) {
        const rate = isFiniteNumber(values.rate) ? values.rate : values.value;
        const outcome = isFiniteNumber(values.passes) && isFiniteNumber(values.fails)
            ? ` · passes ${formatInteger(values.passes)} · fails ${formatInteger(values.fails)}`
            : '';
        return `rate ${formatPercent(rate)}${outcome}`;
    }
    if (kind === KIND_GAUGE) {
        const range = ['min', 'max']
            .filter((key) => isFiniteNumber(values[key]))
            .map((key) => `${key} ${formatNumber(values[key])}`)
            .join(' · ');
        const value = `value ${formatNumber(values.value)}`;
        return range ? `${value} · ${range}` : value;
    }
    if (kind === KIND_TREND) {
        const parts = ['avg', 'min', 'med', 'max']
            .filter((key) => isFiniteNumber(values[key]))
            .map((key) => `${key} ${formatNumber(values[key])}${unit}`);
        for (const key of TREND_PERCENTILE_KEYS) {
            if (isFiniteNumber(values[key])) {
                parts.push(`${key} ${formatNumber(values[key])}${unit}`);
            }
        }
        if (isFiniteNumber(values.count)) {
            parts.push(`count ${formatInteger(values.count)}`);
        }
        return parts.length > 0 ? parts.join(' · ') : NO_VALUE;
    }
    // Unknown or future metric shapes: list whatever scalar values exist.
    const fallback = METRIC_VALUE_KEYS
        .filter((key) => isFiniteNumber(values[key]))
        .map((key) => `${key} ${formatNumber(values[key])}`);
    return fallback.length > 0 ? fallback.join(' · ') : NO_VALUE;
}
