/**
 * Inline stylesheet of the HTML load-test report rendered by report.mjs.
 *
 * Kept in its own module so report.mjs stays under the project file size
 * limit; the CSS string is embedded verbatim in the generated <style> block,
 * making the report a single self-contained HTML file.
 */

// Repeated colour values live in custom properties so the document stays easy
// to restyle from one place.
export const REPORT_STYLES = `
:root {
  --bg: #f1f5f9;
  --panel: #ffffff;
  --text: #0f172a;
  --muted: #64748b;
  --border: #e2e8f0;
  --pass: #15803d;
  --pass-bg: #dcfce7;
  --fail: #b91c1c;
  --fail-bg: #fee2e2;
  --accent: #2563eb;
  --code-bg: #f1f5f9;
}
* { box-sizing: border-box; }
body {
  margin: 0;
  background: var(--bg);
  color: var(--text);
  font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif;
  line-height: 1.5;
}
.report { max-width: 1100px; margin: 0 auto; padding: 32px 20px 48px; display: flex; flex-direction: column; gap: 20px; }
.hero, .panel {
  background: var(--panel);
  border: 1px solid var(--border);
  border-radius: 16px;
  padding: 24px 28px;
  box-shadow: 0 1px 2px rgb(15 23 42 / 6%);
}
.hero { display: flex; align-items: flex-start; justify-content: space-between; gap: 24px; padding: 28px 32px; }
.eyebrow { margin: 0 0 4px; font-size: 12px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: var(--accent); }
h1 { margin: 0 0 8px; font-size: 30px; line-height: 1.2; }
.hero-meta { margin: 0; color: var(--muted); font-size: 14px; }
.hero-note { margin: 8px 0 0; color: var(--fail); font-weight: 600; font-size: 14px; }
.verdict { flex-shrink: 0; padding: 8px 20px; border-radius: 999px; font-weight: 800; letter-spacing: .06em; font-size: 15px; }
.verdict.pass { color: var(--pass); background: var(--pass-bg); }
.verdict.fail { color: var(--fail); background: var(--fail-bg); }
.panel h2 { margin: 0 0 14px; font-size: 17px; }
.section-note, .empty, .muted { margin: 0 0 14px; color: var(--muted); font-size: 13px; }
.cards { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; }
.card { background: var(--panel); border: 1px solid var(--border); border-radius: 14px; padding: 18px 20px; box-shadow: 0 1px 2px rgb(15 23 42 / 6%); }
.card-label { margin: 0; font-size: 12px; font-weight: 600; letter-spacing: .05em; text-transform: uppercase; color: var(--muted); }
.card-value { margin: 6px 0 2px; font-size: 26px; font-weight: 750; font-variant-numeric: tabular-nums; }
.card-hint { margin: 0; font-size: 12px; color: var(--muted); }
.knob-list { display: flex; flex-wrap: wrap; gap: 8px; }
.knob { background: #eef2ff; color: #3730a3; border-radius: 999px; padding: 4px 12px; font-size: 13px; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
.chart-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
.chart-card { margin: 0; border: 1px solid var(--border); border-radius: 12px; padding: 14px 16px 10px; background: var(--panel); min-width: 0; }
.chart-card.wide { grid-column: 1 / -1; }
.chart-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }
.chart-title { font-weight: 700; font-size: 14px; }
.chart-unit { color: var(--muted); font-size: 12px; }
.chart-legend { display: flex; flex-wrap: wrap; gap: 12px; margin: 6px 0 4px; padding: 0; list-style: none; font-size: 12px; color: var(--muted); }
.chart-legend li { display: inline-flex; align-items: center; gap: 6px; }
.legend-dot { display: inline-block; width: 10px; height: 10px; border-radius: 999px; }
.chart-svg { display: block; width: 100%; height: auto; overflow: visible; }
.chart-grid-line { stroke: var(--border); stroke-width: 1; }
.chart-axis-text { fill: var(--muted); font-size: 11px; font-variant-numeric: tabular-nums; }
.chart-hit { cursor: default; }
table { width: 100%; border-collapse: collapse; font-size: 14px; }
th { text-align: left; font-size: 12px; text-transform: uppercase; letter-spacing: .04em; color: var(--muted); padding: 8px 10px; border-bottom: 1px solid var(--border); }
td { padding: 10px; border-bottom: 1px solid var(--border); vertical-align: middle; }
tr:last-child td { border-bottom: none; }
th.num, td.num { text-align: right; font-variant-numeric: tabular-nums; }
code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 13px; background: var(--code-bg); border-radius: 4px; padding: 1px 5px; }
.pill { display: inline-block; padding: 2px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; }
.pill.pass { color: var(--pass); background: var(--pass-bg); }
.pill.fail { color: var(--fail); background: var(--fail-bg); }
.bar-track { margin-top: 6px; height: 6px; min-width: 80px; background: var(--border); border-radius: 999px; overflow: hidden; }
.bar-fill { display: block; height: 100%; background: var(--accent); border-radius: 999px; }
details summary { cursor: pointer; font-weight: 600; font-size: 15px; }
details table { margin-top: 14px; }
.metric-name { font-weight: 600; }
.footer { color: var(--muted); font-size: 12px; text-align: center; line-height: 1.6; }
@media (max-width: 840px) {
  .cards { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .chart-grid { grid-template-columns: 1fr; }
  .hero { flex-direction: column; }
}
@media print {
  body { background: #fff; }
  .report { max-width: none; padding: 0; }
  .panel, .card, .hero, .chart-card { box-shadow: none; break-inside: avoid; }
}
`;
