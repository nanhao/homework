#!/usr/bin/env node
/**
 * Cross-platform k6 load-test runner.
 *
 * Runs the selected scenario from this directory inside the grafana/k6 Docker
 * image. The same command works on Windows, macOS and Linux because it only
 * relies on Node.js built-ins and calls the docker CLI directly (no shell
 * quoting differences).
 *
 * Usage:
 *   node run.mjs [SCENARIO] [--scenario NAME] [--base-url URL]
 *                [-e KEY=VALUE]... [--network NAME] [--host] [--image IMAGE]
 *                [--no-report] [--help]
 *
 * The target API is passed to k6 as the BASE_URL environment variable and
 * defaults to http://host.docker.internal:8080 (the host machine as seen from
 * the k6 container). Passing --host runs the k6 container with host networking
 * (--network host) so k6 uses the host's network stack and the default target
 * becomes http://localhost:8080. Passing --network NAME attaches the k6
 * container to an existing Docker network (for example the Compose network
 * homework_default) and switches the default target to http://backend:8080, so
 * requests reach the backend container directly instead of going through the
 * Docker Desktop host port forwarding. --host and --network are mutually
 * exclusive. An explicit --base-url always wins over the defaults.
 *
 * Scenario knobs such as VUS, DURATION or PAGE_SIZE are
 * passed verbatim with -e KEY=VALUE; each scenario script documents its
 * supported knobs at the top of the file. The ramping-vus scenarios
 * (create-vu, list-vu, modify-vu, delete-vu, mixed-vu) share the same linear
 * 0 -> VUS ramp over DURATION, an optional HOLD plateau at the target VU
 * count, and a custom `qps` Trend whose max is the peak QPS. The k6 exit
 * code is propagated, so a failed threshold makes the runner exit non-zero.
 *
 * After the run the runner converts k6's native summary export into a
 * self-contained HTML report: k6 writes reports/<scenario>-<timestamp>.json
 * (mounted at /report inside the container) and run.mjs renders
 * reports/<scenario>-<timestamp>.html next to it. --no-report skips both
 * the mount and the report, leaving only the terminal output.
 *
 * Examples:
 *   node run.mjs create-vu -e VUS=50
 *   node run.mjs list-vu --network homework_default -e VUS=50 -e PAGE_SIZE=20
 *   node run.mjs modify-vu -e VUS=50 -e DURATION=60s
 *   node run.mjs delete-vu -e VUS=20
 *   node run.mjs mixed-vu -e VUS=100
 *   node run.mjs --scenario list-vu --base-url http://host.docker.internal:8080 -e VUS=50
 *   node run.mjs list-vu --host -e VUS=50
 */

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderReport } from './lib/report.mjs';

// Runner defaults; every value can be overridden from the command line.
const DEFAULT_BASE_URL = 'http://host.docker.internal:8080';
// Target used when k6 shares the host network (--host): localhost is the host itself.
const DEFAULT_HOST_BASE_URL = 'http://localhost:8080';
// Target used when k6 joins a Docker/Compose network: the Compose service name
// `backend` resolves there and traffic never passes through host port forwarding.
const DEFAULT_NETWORK_BASE_URL = 'http://backend:8080';
const DEFAULT_K6_IMAGE = 'grafana/k6:latest';
const DOCKER_BINARY = 'docker';
// The grafana/k6 image entrypoint is k6 itself, so its first argument is the
// k6 subcommand to execute.
const K6_RUN_COMMAND = 'run';

// Inside the k6 container this directory is mounted at /scripts, so scenario
// scripts are addressed as `<name>.js` relative to the working directory.
const CONTAINER_SCRIPT_DIR = '/scripts';
const SCENARIO_EXTENSION = '.js';

// host.docker.internal resolves to the host on Docker Desktop (Windows/macOS)
// and is mapped explicitly for Linux Docker via --add-host.
const HOST_GATEWAY_HOST = 'host.docker.internal:host-gateway';

// Directory that contains this runner and all scenario scripts.
const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));

// Generated load-test artifacts live in reports/ at the repository root. It is
// bind-mounted into the k6 container at CONTAINER_REPORT_DIR so k6 can write
// its summary export there; the runner renders the HTML report next to it,
// e.g. reports/mixed-vu-20261219-153000.html.
const REPORTS_DIR = join(SCRIPT_DIR, '..', 'reports');
const CONTAINER_REPORT_DIR = '/report';
const SUMMARY_EXTENSION = '.json';
const REPORT_EXTENSION = '.html';

/** Names of scenario scripts found next to this runner (used in help text). */
function listScenarios() {
    return readdirSync(SCRIPT_DIR)
        .filter((name) => name.endsWith(SCENARIO_EXTENSION))
        .map((name) => name.slice(0, -SCENARIO_EXTENSION.length))
        .sort();
}

/** Prints usage information to stdout. */
function printUsage() {
    const scenarios = listScenarios().join(', ');
    console.log(`Usage: node run.mjs SCENARIO [options]

Runs a k6 load-test scenario inside the grafana/k6 Docker image.
When the run ends, k6's native summary export is saved to
reports/<scenario>-<timestamp>.json and rendered to a self-contained
HTML report at reports/<scenario>-<timestamp>.html.

Options:
  -s, --scenario NAME   Scenario script to run, matching <NAME>.js (required)
  -b, --base-url URL    Target API base URL (default: ${DEFAULT_BASE_URL}, or
                        ${DEFAULT_NETWORK_BASE_URL} with --network, or
                        ${DEFAULT_HOST_BASE_URL} with --host)
  -e, --env KEY=VALUE   Scenario knob, e.g. VUS, DURATION, PAGE_SIZE (repeatable)
  -n, --network NAME    Join a Docker network (e.g. homework_default) and call the API
                        directly, bypassing host port forwarding
      --host            Run the k6 container with host networking (--network host) so
                        k6 uses the host's network stack; target defaults to
                        ${DEFAULT_HOST_BASE_URL}; cannot be combined with --network
      --no-report       Skip the k6 summary export and the HTML report
  -i, --image IMAGE     k6 Docker image (default: ${DEFAULT_K6_IMAGE})
  -h, --help            Show this help

Available scenarios: ${scenarios}

Examples:
  node run.mjs create-vu -e VUS=50
  node run.mjs list-vu -e VUS=50 -e PAGE_SIZE=20
  node run.mjs modify-vu -e VUS=50 -e DURATION=60s
  node run.mjs delete-vu --network homework_default -e VUS=20
  node run.mjs mixed-vu -e VUS=100
  node run.mjs list-vu --host -e VUS=50
  node run.mjs --scenario list-vu --base-url http://host.docker.internal:8080 -e VUS=50`);
}

/**
 * Parses a KEY=VALUE environment pair into its key and value. Values may
 * contain '=' themselves; the first '=' separates key from value.
 */
function parseEnvPair(pair) {
    const separatorIndex = pair.indexOf('=');
    const key = separatorIndex === -1 ? '' : pair.slice(0, separatorIndex);
    if (!key) {
        throw new Error(`Invalid -e value "${pair}", expected KEY=VALUE`);
    }
    return [key, pair.slice(separatorIndex + 1)];
}

/**
 * Parses command-line arguments (without node/script) into an options object.
 * Throws an Error with a user-facing message on invalid input.
 */
function parseArgs(argv) {
    const options = {
        scenario: undefined,
        // Resolved after parsing: defaults to the host gateway, or to the
        // Compose service address when --network is given.
        baseUrl: undefined,
        network: undefined,
        host: false,
        image: DEFAULT_K6_IMAGE,
        env: {},
        report: true,
        help: false,
    };

    for (let index = 0; index < argv.length; index += 1) {
        const arg = argv[index];
        switch (arg) {
            case '-h':
            case '--help':
                options.help = true;
                break;
            case '-s':
            case '--scenario':
                options.scenario = requireValue(argv, index, arg);
                index += 1;
                break;
            case '-b':
            case '--base-url':
                options.baseUrl = requireValue(argv, index, arg);
                index += 1;
                break;
            case '-i':
            case '--image':
                options.image = requireValue(argv, index, arg);
                index += 1;
                break;
            case '-n':
            case '--network':
                options.network = requireValue(argv, index, arg);
                index += 1;
                break;
            case '--host':
                options.host = true;
                break;
            case '--no-report':
                options.report = false;
                break;
            case '-e':
            case '--env': {
                const [key, value] = parseEnvPair(requireValue(argv, index, arg));
                options.env[key] = value;
                index += 1;
                break;
            }
            default:
                if (arg.startsWith('-')) {
                    throw new Error(`Unknown option: ${arg}`);
                }
                if (options.scenario !== undefined) {
                    throw new Error(`Unexpected argument: ${arg}`);
                }
                options.scenario = arg;
        }
    }

    if (options.scenario === undefined) {
        if (!options.help) {
            throw new Error('Missing scenario name (e.g. node run.mjs create-vu)');
        }
    } else if (!/^[A-Za-z0-9_-]+$/.test(options.scenario)) {
        // Only allow plain scenario names so the script cannot escape this folder.
        throw new Error(`Invalid scenario name: ${options.scenario}`);
    }
    if (options.host && options.network !== undefined) {
        throw new Error('Options --host and --network cannot be used together');
    }
    if (options.baseUrl === undefined) {
        if (options.host) {
            options.baseUrl = DEFAULT_HOST_BASE_URL;
        } else {
            options.baseUrl = options.network === undefined ? DEFAULT_BASE_URL : DEFAULT_NETWORK_BASE_URL;
        }
    }
    return options;
}

/** Returns the value following a flag, or throws if it is missing. */
function requireValue(argv, flagIndex, flag) {
    const value = argv[flagIndex + 1];
    if (value === undefined || value === '') {
        throw new Error(`Option ${flag} requires a value`);
    }
    return value;
}

/** Pads a number to two digits for report timestamps. */
function pad2(value) {
    return String(value).padStart(2, '0');
}

/**
 * Builds the file-safe and human-readable stamps of one run from the same
 * Date: fileStamp "20261219-153000" names the report files, displayStamp
 * "2026-12-19 15:30:00" is shown in the HTML report header.
 */
function formatReportStamp(date) {
    const year = date.getFullYear();
    const month = pad2(date.getMonth() + 1);
    const day = pad2(date.getDate());
    const hours = pad2(date.getHours());
    const minutes = pad2(date.getMinutes());
    const seconds = pad2(date.getSeconds());
    return {
        fileStamp: `${year}${month}${day}-${hours}${minutes}${seconds}`,
        displayStamp: `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`,
    };
}

/**
 * Prepares the output paths of one run and makes sure the reports directory
 * exists, because it is bind-mounted into the k6 container.
 */
function planReport(scenario, reportsDir) {
    const stamp = formatReportStamp(new Date());
    const fileBase = `${scenario}-${stamp.fileStamp}`;
    mkdirSync(reportsDir, { recursive: true });
    return {
        displayStamp: stamp.displayStamp,
        summaryFileName: `${fileBase}${SUMMARY_EXTENSION}`,
        summaryHostPath: join(reportsDir, `${fileBase}${SUMMARY_EXTENSION}`),
        htmlHostPath: join(reportsDir, `${fileBase}${REPORT_EXTENSION}`),
    };
}

/**
 * Builds the `docker run` argument list that mounts this directory at
 * /scripts (and reports/ at /report unless reportPlan is null), passes
 * BASE_URL plus scenario env variables to k6, and asks k6 to write its
 * native summary export into the mounted reports directory.
 */
function buildDockerArgs(options, reportPlan) {
    // Docker Desktop on Windows accepts forward-slash paths such as
    // D:/projects/homework/loadtest, which also works unchanged on Unix.
    const hostScriptDir = SCRIPT_DIR.replaceAll('\\', '/');
    const args = ['run', '--rm'];
    if (options.host) {
        // Share the host network namespace so k6 reaches a host-run backend via
        // localhost without Docker port forwarding. --add-host conflicts with
        // host networking on some Docker daemons, so it is omitted here.
        args.push('--network', 'host');
    } else {
        args.push('--add-host', HOST_GATEWAY_HOST);
    }
    args.push(
        '-v', `${hostScriptDir}:${CONTAINER_SCRIPT_DIR}`,
        '-w', CONTAINER_SCRIPT_DIR,
        '-e', `BASE_URL=${options.baseUrl}`,
    );
    if (reportPlan !== null) {
        // Mount reports/ so k6 writes its summary export straight into the
        // host directory that the HTML report is rendered to.
        const hostReportsDir = REPORTS_DIR.replaceAll('\\', '/');
        args.push('-v', `${hostReportsDir}:${CONTAINER_REPORT_DIR}`);
    }
    if (options.network !== undefined) {
        // Join the given Docker network (e.g. homework_default) so the backend
        // is reachable via its Compose service name instead of host forwarding.
        args.push('--network', options.network);
    }
    for (const [key, value] of Object.entries(options.env)) {
        args.push('-e', `${key}=${value}`);
    }
    args.push(options.image, K6_RUN_COMMAND);
    if (reportPlan !== null) {
        args.push(`--summary-export=${CONTAINER_REPORT_DIR}/${reportPlan.summaryFileName}`);
    }
    args.push(`${options.scenario}${SCENARIO_EXTENSION}`);
    return args;
}

/**
 * Renders the HTML report from the summary export file written by k6. Report
 * problems never change the k6 result: they are printed as warnings and the
 * runner still propagates k6's exit code.
 */
function finishReport(reportPlan, options, exitCode, elapsedMs) {
    if (!existsSync(reportPlan.summaryHostPath)) {
        console.warn(`Warning: k6 summary export not found (${reportPlan.summaryHostPath}); HTML report skipped.`);
        return;
    }
    try {
        const summary = JSON.parse(readFileSync(reportPlan.summaryHostPath, 'utf8'));
        const meta = {
            scenario: options.scenario,
            baseUrl: options.baseUrl,
            image: options.image,
            knobs: options.env,
            generatedAt: reportPlan.displayStamp,
            elapsedMs,
            exitCode,
            summaryFileName: reportPlan.summaryFileName,
        };
        writeFileSync(reportPlan.htmlHostPath, renderReport(summary, meta), 'utf8');
        console.log(`Report: ${reportPlan.htmlHostPath}`);
        console.log(`Summary: ${reportPlan.summaryHostPath}`);
    } catch (error) {
        console.warn(`Warning: failed to generate HTML report: ${error.message}`);
    }
}

/** Returns true when the Docker daemon knows a network with the given name. */
function networkExists(network) {
    const result = spawnSync(DOCKER_BINARY, ['network', 'inspect', network], { stdio: 'ignore' });
    return result.error === undefined && result.status === 0;
}

/** Entry point: parse arguments, run k6 in Docker and propagate its exit code. */
function main() {
    let options;
    try {
        options = parseArgs(process.argv.slice(2));
    } catch (error) {
        console.error(`Error: ${error.message}`);
        console.error('Run with --help for usage.');
        process.exitCode = 1;
        return;
    }

    if (options.help) {
        printUsage();
        return;
    }

    const scenarioPath = join(SCRIPT_DIR, `${options.scenario}${SCENARIO_EXTENSION}`);
    if (!existsSync(scenarioPath)) {
        console.error(`Error: scenario script not found: ${scenarioPath}`);
        console.error(`Available scenarios: ${listScenarios().join(', ')}`);
        process.exitCode = 1;
        return;
    }

    if (options.network !== undefined && !networkExists(options.network)) {
        console.error(`Error: Docker network '${options.network}' not found.`);
        console.error('Start the Compose stack first (docker compose up -d backend) or check `docker network ls`.');
        process.exitCode = 1;
        return;
    }

    let networkSuffix = '';
    if (options.host) {
        networkSuffix = ', host network';
    } else if (options.network !== undefined) {
        networkSuffix = `, network: ${options.network}`;
    }
    const reportPlan = options.report ? planReport(options.scenario, REPORTS_DIR) : null;
    console.log(`Running k6 scenario '${options.scenario}' against ${options.baseUrl} (image: ${options.image}${networkSuffix})`);
    const startedAtMs = Date.now();
    const result = spawnSync(DOCKER_BINARY, buildDockerArgs(options, reportPlan), { stdio: 'inherit' });
    if (result.error) {
        console.error(`Error: failed to start ${DOCKER_BINARY}: ${result.error.message}`);
        process.exitCode = 1;
        return;
    }
    const elapsedMs = Date.now() - startedAtMs;
    const exitCode = result.status === null ? 1 : result.status;
    if (reportPlan !== null) {
        finishReport(reportPlan, options, exitCode, elapsedMs);
    }
    // Threshold failures make k6 exit non-zero; propagate that status unchanged.
    process.exitCode = exitCode;
}

main();
