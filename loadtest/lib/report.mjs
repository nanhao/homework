/**
 * Self-contained HTML report renderer for k6's --summary-export JSON.
 *
 * run.mjs starts k6 with `--summary-export=/report/<name>.json` and hands the
 * parsed summary plus run metadata to renderReport(). Everything needed for
 * the report is inlined (one HTML file with an embedded <style> block, no
 * external assets), so a generated report can be opened offline or committed
 * next to the raw JSON as load-test evidence.
 *
 * Both k6 summary layouts are understood: the legacy --summary-export shape
 * (metric values stored flat on each metric object, threshold booleans acting
 * as "failed" flags, checks/groups stored as object maps) and the newer
 * values-wrapped handleSummary shape. The renderer never depends on
 * scenario-specific fields: every lookup falls back to a dash when a metric is
 * missing, and custom per-operation metrics (`mixed_<op>_ops` counters +
 * `mixed_<op>_duration` Trends from mixed-vu.js) automatically produce an
 * operation breakdown section. Timeline charts (report-charts.mjs) plot the
 * per-second samples recorded by timeline.js whenever the summary carries
 * the `timeline_*` metrics; older summaries simply render without charts.
 */

import { isTimelineMetric, renderTimelineSection } from './report-charts.mjs';
import {
    escapeHtml,
    formatInteger,
    formatMetricValues,
    formatMs,
    formatNumber,
    formatPercent,
    formatPerSecond,
    formatSeconds,
    isFiniteNumber,
    P95_KEY,
    P99_KEY,
} from './report-format.mjs';
import { REPORT_STYLES } from './report-styles.mjs';

// Verdict labels.
const PASS_LABEL = 'PASS';
const FAIL_LABEL = 'FAIL';

// Metric names used by the overview cards.
const METRIC_QPS = 'qps';
const METRIC_HTTP_REQS = 'http_reqs';
const METRIC_HTTP_REQ_FAILED = 'http_req_failed';
const METRIC_HTTP_REQ_DURATION = 'http_req_duration';
const METRIC_ITERATIONS = 'iterations';
const METRIC_VUS_MAX = 'vus_max';

// Per-operation metric naming shared with mixed-vu.js: a Counter named
// mixed_<op>_ops and a Trend named mixed_<op>_duration.
const OP_COUNTER_PATTERN = /^mixed_(.+)_ops$/;
const OP_DURATION_PREFIX = 'mixed_';
const OP_DURATION_SUFFIX = '_duration';

/**
 * Returns the metric's value object: legacy --summary-export stores values
 * flat on the metric, while the handleSummary shape wraps them in `values`.
 */
function getMetricValues(summary, name) {
    const metric = summary?.metrics?.[name];
    return metric?.values ?? metric ?? {};
}

/** Returns one finite value of a summary metric, or undefined. */
function getValue(summary, name, key) {
    const value = getMetricValues(summary, name)[key];
    return isFiniteNumber(value) ? value : undefined;
}

/**
 * Resolves the k6 test run duration. Legacy --summary-export JSON omits
 * `state`; there iterations.rate is iterations.count divided by the test
 * duration, so count / rate recovers the run time. The runner-measured
 * elapsed time is only the last resort.
 */
function resolveDurationMs(summary, meta) {
    const fromState = summary?.state?.testRunDurationMs;
    if (isFiniteNumber(fromState) && fromState > 0) {
        return fromState;
    }
    const iterationsCount = getValue(summary, METRIC_ITERATIONS, 'count');
    const iterationsRate = getValue(summary, METRIC_ITERATIONS, 'rate');
    if (isFiniteNumber(iterationsCount) && isFiniteNumber(iterationsRate) && iterationsRate > 0) {
        return (iterationsCount / iterationsRate) * 1000;
    }
    return isFiniteNumber(meta.elapsedMs) && meta.elapsedMs > 0 ? meta.elapsedMs : undefined;
}

/** Iterates an object map or an array uniformly as [key, value] pairs. */
function toPairs(collection) {
    return Array.isArray(collection)
        ? collection.map((value, index) => [String(index), value])
        : Object.entries(collection ?? {});
}

/**
 * Flattens every check in the root_group tree (including nested groups such as
 * `setup`) into rows of name, passes, fails and rate. Legacy summaries store
 * checks/groups as object maps with flat passes/fails fields; checks repeated
 * across groups are aggregated so the totals match k6's `checks` metric.
 */
function collectChecks(group, byName = new Map()) {
    if (!group) {
        return [...byName.values()];
    }
    for (const [key, check] of toPairs(group.checks)) {
        const values = check?.values ?? check ?? {};
        const name = values.name ?? key;
        const entry = byName.get(name) ?? { name, passes: 0, fails: 0, rate: undefined };
        entry.passes += isFiniteNumber(values.passes) ? values.passes : 0;
        entry.fails += isFiniteNumber(values.fails) ? values.fails : 0;
        const total = entry.passes + entry.fails;
        entry.rate = total > 0 ? entry.passes / total : undefined;
        byName.set(name, entry);
    }
    for (const child of Object.values(group.groups ?? {})) {
        collectChecks(child, byName);
    }
    return [...byName.values()];
}

/**
 * Normalizes one threshold result to "passed". Legacy --summary-export
 * booleans are "failed" flags (true means the threshold was crossed), while
 * the handleSummary shape uses `{ ok: boolean }`; both are handled here.
 */
function isThresholdPassed(result) {
    return typeof result === 'boolean' ? !result : result?.ok === true;
}

/** Collects every configured threshold from the summary metrics. */
function collectThresholds(summary) {
    const rows = [];
    for (const [metricName, metric] of Object.entries(summary?.metrics ?? {})) {
        for (const [expression, result] of Object.entries(metric?.thresholds ?? {})) {
            rows.push({ metricName, expression, passed: isThresholdPassed(result) });
        }
    }
    return rows;
}

/**
 * Decides the PASS/FAIL verdict: every configured threshold has to pass and
 * k6 must have exited cleanly (a non-zero exit code also covers aborted runs).
 */
function resolveVerdict(thresholds, meta) {
    const thresholdsPassed = thresholds.every((threshold) => threshold.passed);
    return {
        passed: meta.exitCode === 0 && thresholdsPassed,
        thresholdsPassed,
    };
}

/** Renders the report header with scenario, run metadata and the verdict. */
function renderHero(meta, verdict, durationMs) {
    const badgeClass = verdict.passed ? 'pass' : 'fail';
    const badgeText = verdict.passed ? PASS_LABEL : FAIL_LABEL;
    let failureNote = '';
    if (!verdict.passed) {
        const reason = verdict.thresholdsPassed
            ? 'k6 exited with a non-zero status.'
            : 'At least one threshold failed.';
        failureNote = `<p class="hero-note">${reason} Exit code: ${escapeHtml(meta.exitCode)}</p>`;
    }
    return `<header class="hero">
    <div>
      <p class="eyebrow">k6 load test report</p>
      <h1>${escapeHtml(meta.scenario)}</h1>
      <p class="hero-meta">Generated ${escapeHtml(meta.generatedAt)} · Target <code>${escapeHtml(meta.baseUrl)}</code> · k6 image <code>${escapeHtml(meta.image)}</code> · Duration ${formatSeconds(durationMs)}</p>
      ${failureNote}
    </div>
    <span class="verdict ${badgeClass}">${badgeText}</span>
  </header>`;
}

/** Renders the scenario knobs passed from the command line as pills. */
function renderKnobs(knobs) {
    const entries = Object.entries(knobs ?? {});
    const content = entries.length === 0
        ? '<span class="muted">none passed; scenario defaults apply</span>'
        : entries
            .map(([key, value]) => `<span class="knob">${escapeHtml(key)}=${escapeHtml(value)}</span>`)
            .join(' ');
    return `<section class="panel">
    <h2>Scenario knobs</h2>
    <div class="knob-list">${content}</div>
  </section>`;
}

/** Builds the label/value/hint triples of the overview cards. */
function buildCards(summary, durationMs) {
    const requestsCount = getValue(summary, METRIC_HTTP_REQS, 'count');
    const requestsRate = getValue(summary, METRIC_HTTP_REQS, 'rate');
    // Legacy rate metrics export their ratio as `value`; newer ones as `rate`.
    const failedRate = getValue(summary, METRIC_HTTP_REQ_FAILED, 'rate')
        ?? getValue(summary, METRIC_HTTP_REQ_FAILED, 'value');
    const p95 = getValue(summary, METRIC_HTTP_REQ_DURATION, P95_KEY);
    const p99 = getValue(summary, METRIC_HTTP_REQ_DURATION, P99_KEY);
    const iterationsCount = getValue(summary, METRIC_ITERATIONS, 'count');
    const iterationsRate = getValue(summary, METRIC_ITERATIONS, 'rate');
    const vusMax = getValue(summary, METRIC_VUS_MAX, 'value');
    const peakQps = getValue(summary, METRIC_QPS, 'max');
    return [
        { label: 'Peak QPS', value: formatNumber(peakQps, 1), hint: 'max of the qps trend' },
        { label: 'HTTP requests', value: formatInteger(requestsCount), hint: `${formatPerSecond(requestsRate)} average` },
        { label: 'Failed requests', value: formatPercent(failedRate), hint: 'http_req_failed rate' },
        { label: 'Latency p95', value: formatMs(p95), hint: 'http_req_duration' },
        { label: 'Latency p99', value: formatMs(p99), hint: 'http_req_duration' },
        { label: 'Iterations', value: formatInteger(iterationsCount), hint: `${formatPerSecond(iterationsRate)} average` },
        { label: 'Peak VUs', value: formatNumber(vusMax, 0), hint: 'vus_max' },
        { label: 'Duration', value: formatSeconds(durationMs), hint: 'test run duration' },
    ];
}

/** Renders the grid of key metric cards. */
function renderCards(summary, durationMs) {
    const cards = buildCards(summary, durationMs)
        .map((card) => `<article class="card">
      <p class="card-label">${escapeHtml(card.label)}</p>
      <p class="card-value">${escapeHtml(card.value)}</p>
      <p class="card-hint">${escapeHtml(card.hint)}</p>
    </article>`)
        .join('\n    ');
    return `<section class="cards" aria-label="Key metrics">
    ${cards}
  </section>`;
}

/**
 * Builds one row per `mixed_<op>_ops` counter found in the summary, joined
 * with the latency values of the matching `mixed_<op>_duration` trend.
 */
function buildOperationRows(summary, durationMs) {
    const metrics = summary?.metrics ?? {};
    const durationSeconds = isFiniteNumber(durationMs) && durationMs > 0 ? durationMs / 1000 : undefined;
    const rows = [];
    for (const [name, metric] of Object.entries(metrics)) {
        const match = OP_COUNTER_PATTERN.exec(name);
        if (!match) {
            continue;
        }
        const count = metric?.values?.count ?? metric?.count;
        if (!isFiniteNumber(count)) {
            continue;
        }
        const opKey = match[1];
        const durationMetric = metrics[`${OP_DURATION_PREFIX}${opKey}${OP_DURATION_SUFFIX}`];
        const durationValues = durationMetric?.values ?? durationMetric ?? {};
        rows.push({
            name: opKey.charAt(0).toUpperCase() + opKey.slice(1),
            count,
            share: undefined,
            rate: durationSeconds === undefined ? undefined : count / durationSeconds,
            avg: durationValues.avg,
            p95: durationValues[P95_KEY],
            p99: durationValues[P99_KEY],
        });
    }
    const total = rows.reduce((sum, row) => sum + row.count, 0);
    for (const row of rows) {
        row.share = total > 0 ? row.count / total : undefined;
    }
    return rows;
}

/** Renders the mixed-scenario operation breakdown, or nothing when absent. */
function renderOperations(summary, durationMs) {
    const rows = buildOperationRows(summary, durationMs);
    if (rows.length === 0) {
        return '';
    }
    const maxP95 = Math.max(...rows.map((row) => (isFiniteNumber(row.p95) ? row.p95 : 0)));
    const body = rows
        .map((row) => {
            const barWidth = maxP95 > 0 && isFiniteNumber(row.p95) ? Math.max(2, Math.round((row.p95 / maxP95) * 100)) : 0;
            const bar = barWidth > 0 ? `<div class="bar-track"><span class="bar-fill" style="width:${barWidth}%"></span></div>` : '';
            return `<tr>
        <td class="metric-name">${escapeHtml(row.name)}</td>
        <td class="num">${formatInteger(row.count)}</td>
        <td class="num">${formatPercent(row.share)}</td>
        <td class="num">${formatPerSecond(row.rate)}</td>
        <td class="num">${formatMs(row.avg)}</td>
        <td class="num">${formatMs(row.p95)}${bar}</td>
        <td class="num">${formatMs(row.p99)}</td>
      </tr>`;
        })
        .join('\n      ');
    return `<section class="panel">
    <h2>Operation breakdown</h2>
    <p class="section-note">Sample counts per operation, their share of all sampled operations, average rate over the test duration and request latency from the <code>mixed_&lt;op&gt;_duration</code> Trends. Bars scale with p95.</p>
    <table>
      <thead><tr>
        <th scope="col">Operation</th><th scope="col" class="num">Requests</th><th scope="col" class="num">Share</th>
        <th scope="col" class="num">Rate</th><th scope="col" class="num">Avg</th><th scope="col" class="num">p95</th><th scope="col" class="num">p99</th>
      </tr></thead>
      <tbody>
      ${body}
      </tbody>
    </table>
  </section>`;
}

/** Renders a PASS/FAIL pill for a boolean check or threshold result. */
function renderPill(passed) {
    const pillClass = passed ? 'pass' : 'fail';
    const pillText = passed ? PASS_LABEL : FAIL_LABEL;
    return `<span class="pill ${pillClass}">${pillText}</span>`;
}

/** Renders the configured thresholds and their pass/fail result. */
function renderThresholds(thresholds) {
    if (thresholds.length === 0) {
        return `<section class="panel">
    <h2>Thresholds</h2>
    <p class="empty">No thresholds were configured for this run.</p>
  </section>`;
    }
    const rows = thresholds
        .map((threshold) => `<tr>
        <td><code>${escapeHtml(threshold.metricName)}</code></td>
        <td><code>${escapeHtml(threshold.expression)}</code></td>
        <td>${renderPill(threshold.passed)}</td>
      </tr>`)
        .join('\n      ');
    return `<section class="panel">
    <h2>Thresholds</h2>
    <table>
      <thead><tr>
        <th scope="col">Metric</th><th scope="col">Threshold</th><th scope="col">Result</th>
      </tr></thead>
      <tbody>
      ${rows}
      </tbody>
    </table>
  </section>`;
}

/** Renders the recorded checks with pass/fail counts and pass rate. */
function renderChecks(checks) {
    if (checks.length === 0) {
        return `<section class="panel">
    <h2>Checks</h2>
    <p class="empty">No checks were recorded.</p>
  </section>`;
    }
    const rows = checks
        .map((item) => `<tr>
        <td>${escapeHtml(item.name)}</td>
        <td class="num">${formatInteger(item.passes)}</td>
        <td class="num">${formatInteger(item.fails)}</td>
        <td class="num">${formatPercent(item.rate)}</td>
        <td>${renderPill(isFiniteNumber(item.fails) && item.fails === 0)}</td>
      </tr>`)
        .join('\n      ');
    return `<section class="panel">
    <h2>Checks</h2>
    <table>
      <thead><tr>
        <th scope="col">Check</th><th scope="col" class="num">Passes</th><th scope="col" class="num">Fails</th>
        <th scope="col" class="num">Rate</th><th scope="col">Result</th>
      </tr></thead>
      <tbody>
      ${rows}
      </tbody>
    </table>
  </section>`;
}

/** Renders every metric in the summary inside a collapsible details block. */
function renderMetricDetails(summary) {
    const entries = Object.entries(summary?.metrics ?? {})
        // The per-second timeline metrics only feed the charts above.
        .filter(([name]) => !isTimelineMetric(name))
        .sort(([left], [right]) => left.localeCompare(right));
    const rows = entries
        .map(([name, metric]) => `<tr>
        <td class="metric-name"><code>${escapeHtml(name)}</code></td>
        <td>${escapeHtml(metric?.type ?? '')}</td>
        <td>${escapeHtml(formatMetricValues(name, metric))}</td>
      </tr>`)
        .join('\n      ');
    return `<section class="panel">
    <details>
      <summary>All k6 metrics (${entries.length})</summary>
      <table>
        <thead>
          <tr>
            <th scope="col">Metric</th>
            <th scope="col">Type</th>
            <th scope="col">Values</th>
          </tr>
        </thead>
        <tbody>
      ${rows}
        </tbody>
      </table>
    </details>
  </section>`;
}

/** Renders the provenance footer with the report's interpretation boundary. */
function renderFooter(meta) {
    const summaryName = escapeHtml(meta.summaryFileName ?? '');
    return `<footer class="footer">Generated from k6's native <code>--summary-export</code> JSON (<code>${summaryName}</code>) by <code>loadtest/run.mjs</code>. Absolute throughput and latency are specific to the machine and deployment that produced this run; pass/fail is defined by the thresholds above.</footer>`;
}

/**
 * Renders the complete report. `meta` carries the runner-provided context
 * that k6's summary does not contain: scenario, baseUrl, image, knobs,
 * generatedAt (display string), elapsedMs, exitCode and summaryFileName.
 */
export function renderReport(summary, meta) {
    const durationMs = resolveDurationMs(summary, meta);
    const thresholds = collectThresholds(summary);
    const verdict = resolveVerdict(thresholds, meta);
    const checks = collectChecks(summary?.root_group);
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>k6 load test report — ${escapeHtml(meta.scenario)}</title>
  <style>${REPORT_STYLES}</style>
</head>
<body>
<main class="report">
  ${renderHero(meta, verdict, durationMs)}
  ${renderKnobs(meta.knobs)}
  ${renderCards(summary, durationMs)}
  ${renderTimelineSection(summary)}
  ${renderOperations(summary, durationMs)}
  ${renderThresholds(thresholds)}
  ${renderChecks(checks)}
  ${renderMetricDetails(summary)}
  ${renderFooter(meta)}
</main>
</body>
</html>
`;
}
