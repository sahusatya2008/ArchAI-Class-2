#!/usr/bin/env node
// ArchAI Studio — single-command, Node-only launcher.
//
//   ./run.sh   (or: node scripts/run.mjs)
//
// Starts the complete local stack at once:
//   • FastAPI backend  (backend/, using the repo's local .venv Python)  → :8000
//   • Vite + React UI  (frontend/, using local node_modules)            → :5173
//
// No Docker and no external services are used. The launcher only stops stale
// ArchAI Docker containers from earlier runs (never unrelated containers).
// If 8000 or 5173 is already taken by another process (for example a tunnel
// proxy), it automatically picks the next free port and wires Vite + CORS to
// it. Both processes log with prefixes and shut down cleanly on Ctrl+C or if
// either one exits.

import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import readline from 'node:readline';
import net from 'node:net';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const FRONTEND = path.join(ROOT, 'frontend');
const BACKEND = path.join(ROOT, 'backend');
const VENV = path.join(ROOT, '.venv');
const PY = path.join(VENV, 'bin', 'python');
const VITE = path.join(FRONTEND, 'node_modules', 'vite', 'bin', 'vite.js');

const HOST = '127.0.0.1';
const PREFERRED_API_PORT = 8000;
const PREFERRED_WEB_PORT = 5173;

let API_PORT = PREFERRED_API_PORT;
let WEB_PORT = PREFERRED_WEB_PORT;

const TTY = Boolean(process.stdout.isTTY);
const paint = (code, text) => (TTY ? `\x1b[${code}m${text}\x1b[0m` : text);
const COLORS = { setup: '36', api: '33', web: '35', docker: '34', ports: '34', ready: '32', error: '31', app: '37' };

function log(scope, message) {
  const tag = paint(COLORS[scope] ?? '37', `[${scope}]`.padEnd(8));
  process.stdout.write(`${tag} ${message}\n`);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function expectOk(result, what) {
  if (result.error) throw new Error(`${what} failed: ${result.error.message}`);
  if (result.status !== 0) throw new Error(`${what} exited with code ${result.status ?? 'unknown'}`);
  return result;
}

function hasCommand(cmd) {
  const probe = spawnSync(cmd, ['--version'], { stdio: 'ignore', timeout: 4000 });
  return !probe.error && probe.status === 0;
}

// ---------------------------------------------------------------------------
// One-time dependency checks (no network unless something is actually missing)
// ---------------------------------------------------------------------------

const RUNTIME_PACKAGES = [
  'fastapi',
  'uvicorn[standard]',
  'pydantic',
  'pydantic-settings',
  'sqlalchemy',
  'aiosqlite',
  'python-jose[cryptography]',
  'passlib',
  'bcrypt',
  'python-multipart',
  'email-validator',
  'python-dotenv',
  'loguru',
  'httpx',
  'python-dateutil',
  'numpy',
  'scipy',
  'shapely',
];

function ensureBackend() {
  if (!existsSync(path.join(BACKEND, 'app', 'main.py'))) {
    throw new Error(`Backend entry point not found at ${path.join(BACKEND, 'app', 'main.py')}`);
  }

  if (!existsSync(PY)) {
    log('setup', 'Local .venv not found — creating it with python3 -m venv .venv …');
    const systemPython = ['python3', 'python'].find((bin) => hasCommand(bin));
    if (!systemPython) {
      throw new Error('Python 3 was not found on PATH. Install Python 3.10+ and run ./run.sh again.');
    }
    expectOk(
      spawnSync(systemPython, ['-m', 'venv', VENV], { stdio: 'inherit', timeout: 180000 }),
      'python -m venv .venv',
    );
  }

  const probe = spawnSync(PY, ['-c', 'import app.main'], {
    cwd: BACKEND,
    stdio: 'ignore',
    timeout: 30000,
  });
  if (!probe.error && probe.status === 0) return;

  log('setup', 'Backend dependencies are incomplete — installing them into .venv (one time) …');
  expectOk(
    spawnSync(PY, ['-m', 'pip', 'install', '--disable-pip-version-check', '--quiet', ...RUNTIME_PACKAGES], {
      cwd: BACKEND,
      stdio: 'inherit',
      timeout: 600000,
    }),
    'pip install backend dependencies',
  );
  expectOk(
    spawnSync(PY, ['-c', 'import app.main'], { cwd: BACKEND, stdio: 'inherit', timeout: 30000 }),
    'backend import check',
  );
  log('setup', 'Backend environment ready.');
}

function ensureFrontend() {
  if (!existsSync(path.join(FRONTEND, 'package.json'))) {
    throw new Error(`Frontend not found at ${FRONTEND}`);
  }
  if (existsSync(VITE) && existsSync(path.join(FRONTEND, 'node_modules', 'react'))) return;

  if (!hasCommand('npm')) {
    throw new Error('npm was not found on PATH. Install Node.js (which includes npm) and run ./run.sh again.');
  }
  log('setup', 'Frontend packages are missing — running npm install (one time) …');
  const args = existsSync(path.join(FRONTEND, 'package-lock.json'))
    ? ['ci', '--no-audit', '--no-fund']
    : ['install', '--no-audit', '--no-fund'];
  expectOk(spawnSync('npm', args, { cwd: FRONTEND, stdio: 'inherit', timeout: 900000 }), `npm ${args[0]}`);
  log('setup', 'Frontend packages ready.');
}

// ---------------------------------------------------------------------------
// Cleanup: stop only ArchAI's old Docker containers; pick free local ports
// ---------------------------------------------------------------------------

const ARCHAI_CONTAINERS = ['archai-backend', 'archai-frontend', 'archai-db', 'archai-redis'];

function stopOldDockerContainers() {
  const running = spawnSync('docker', ['ps', '--format', '{{.Names}}'], {
    encoding: 'utf8',
    timeout: 5000,
  });
  if (running.error || running.status !== 0) return; // Docker not installed or daemon not running
  const active = new Set(
    running.stdout
      .split(/\r?\n/)
      .map((n) => n.trim())
      .filter(Boolean),
  );
  const stale = ARCHAI_CONTAINERS.filter((n) => active.has(n));
  if (stale.length === 0) return;
  log('docker', `Stopping old ArchAI Docker containers (${stale.join(', ')}) — this run uses Node only.`);
  spawnSync('docker', ['stop', '-t', '2', ...stale], { stdio: 'ignore', timeout: 30000 });
}

function probePort(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ host: HOST, port });
    const done = (value) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(value);
    };
    socket.setTimeout(400);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
  });
}

async function pickPort(preferred, label) {
  let port = preferred;
  for (let i = 0; i < 25; i++, port++) {
    if (!(await probePort(port))) {
      if (port !== preferred) {
        log('ports', `${label} port ${preferred} is busy — using ${port} instead.`);
      }
      return port;
    }
  }
  throw new Error(`No free ${label} port found between ${preferred} and ${preferred + 24}.`);
}

// ---------------------------------------------------------------------------
// Process management
// ---------------------------------------------------------------------------

const children = new Map(); // name → ChildProcess
let shuttingDown = false;

function signalChild(child, signal) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  try {
    // Children are spawned in their own process group so helpers (esbuild etc.) exit too.
    process.kill(-child.pid, signal);
  } catch {
    try {
      child.kill(signal);
    } catch {
      // already exited
    }
  }
}

async function shutdown(code) {
  if (shuttingDown) return;
  shuttingDown = true;
  const alive = [...children.values()].filter((c) => c.exitCode === null && c.signalCode === null);
  for (const child of alive) signalChild(child, 'SIGTERM');
  if (alive.length > 0) {
    await Promise.race([
      Promise.all(alive.map((c) => new Promise((resolve) => c.once('exit', resolve)))),
      sleep(3500),
    ]);
  }
  for (const child of alive) signalChild(child, 'SIGKILL');
  process.exit(code);
}

function startProcess(name, command, args, options) {
  const child = spawn(command, args, {
    cwd: options.cwd,
    env: { ...process.env, ...options.env },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: process.platform !== 'win32',
  });
  children.set(name, child);

  const tail = [];
  const attach = (stream, isError) => {
    const rl = readline.createInterface({ input: stream });
    rl.on('line', (line) => {
      tail.push(line);
      if (tail.length > 40) tail.shift();
      const body = isError ? paint('31', line) : line;
      if (!shuttingDown || !/EPIPE|service was stopped/i.test(line)) {
        process.stdout.write(`${paint(COLORS[name] ?? '37', `[${name}]`.padEnd(8))} ${body}\n`);
      }
    });
  };
  attach(child.stdout, false);
  attach(child.stderr, true);

  child.on('error', (err) => {
    log('error', `Could not start ${name}: ${err.message}`);
    void shutdown(1);
  });
  child.on('exit', (code, signal) => {
    if (shuttingDown) return;
    const why = signal ? `signal ${signal}` : `exit code ${code}`;
    log('error', `${name} stopped unexpectedly (${why}).`);
    if (tail.length > 0) {
      log('error', `Last ${name} output:\n    ${tail.slice(-8).join('\n    ')}`);
    }
    void shutdown(1);
  });
  return child;
}

async function checkUrl(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(1800) });
    return res.ok;
  } catch {
    return false;
  }
}

async function waitForReady() {
  const apiHealth = `http://${HOST}:${API_PORT}/api/v1/studio/catalog`;
  const webHealth = `http://${HOST}:${WEB_PORT}/`;
  const started = Date.now();
  const timeoutMs = 120000;
  let lastNote = 0;
  while (Date.now() - started < timeoutMs) {
    for (const [name, child] of children) {
      if (child.exitCode !== null || child.signalCode !== null) {
        throw new Error(`${name} exited before it became ready. See the log lines above.`);
      }
    }
    const [apiOk, webOk] = await Promise.all([checkUrl(apiHealth), checkUrl(webHealth)]);
    if (apiOk && webOk) return Date.now() - started;
    if (Date.now() - lastNote > 5000) {
      lastNote = Date.now();
      const waiting = [!apiOk && `backend :${API_PORT}`, !webOk && `frontend :${WEB_PORT}`].filter(Boolean).join(' + ');
      log('app', `Waiting for ${waiting} …`);
    }
    await sleep(300);
  }
  throw new Error('Timed out waiting for the backend and frontend to become ready.');
}

function printBanner(ms) {
  const webUrl = `http://localhost:${WEB_PORT}`;
  const apiUrl = `http://localhost:${API_PORT}`;
  const line = '─'.repeat(58);
  const out = [
    '',
    paint('32', `  ┌${line}┐`),
    paint('32', `  │  ArchAI Studio is running — 100% local, no Docker     │`),
    paint('32', `  └${line}┘`),
    `   ${paint('1', 'Open in your browser')}   ${paint('36', webUrl)}`,
    `   ${paint('1', 'Backend API')}            ${paint('36', `${apiUrl}/api/v1`)}`,
    `   ${paint('1', 'API docs')}               ${paint('36', `${apiUrl}/api/v1/docs`)}`,
    `   ${paint('1', 'Health check')}           ${paint('36', `${apiUrl}/health`)}`,
    '',
    `   Ready in ${(ms / 1000).toFixed(1)}s · both servers log above · press ${paint('1', 'Ctrl+C')} to stop everything.`,
    '',
  ].join('\n');
  process.stdout.write(`${out}\n`);
}

async function main() {
  log('app', 'ArchAI Studio launcher — Node starts both servers (no Docker).');
  log('app', `Project: ${ROOT}`);

  ensureBackend();
  ensureFrontend();

  stopOldDockerContainers();
  API_PORT = await pickPort(PREFERRED_API_PORT, 'API');
  WEB_PORT = await pickPort(PREFERRED_WEB_PORT, 'Frontend');

  // CORS: allow the exact frontend origin(s) this run will serve, plus the defaults.
  const corsOrigins = JSON.stringify([
    `http://localhost:${WEB_PORT}`,
    `http://127.0.0.1:${WEB_PORT}`,
    'http://localhost:3000',
    'http://localhost:5173',
  ]);
  const apiBase = `http://${HOST}:${API_PORT}/api/v1`;

  log('app', `Starting FastAPI backend on :${API_PORT} …`);
  startProcess(
    'api',
    PY,
    ['-m', 'uvicorn', 'app.main:app', '--host', HOST, '--port', String(API_PORT)],
    { cwd: BACKEND, env: { PYTHONUNBUFFERED: '1', CORS_ORIGINS: corsOrigins } },
  );

  log('app', `Starting Vite frontend on :${WEB_PORT} …`);
  startProcess(
    'web',
    process.execPath,
    [VITE, '--host', HOST, '--port', String(WEB_PORT), '--strictPort', '--clearScreen', 'false'],
    { cwd: FRONTEND, env: { BROWSER: 'none', VITE_API_URL: apiBase } },
  );

  const elapsed = await waitForReady();
  printBanner(elapsed);
}

process.on('SIGINT', () => {
  log('app', 'Stopping ArchAI Studio …');
  void shutdown(0);
});
process.on('SIGTERM', () => {
  void shutdown(0);
});
process.on('SIGHUP', () => {
  void shutdown(0);
});
process.on('exit', () => {
  for (const child of children.values()) signalChild(child, 'SIGKILL');
});
process.on('uncaughtException', (err) => {
  log('error', err?.stack ?? String(err));
  void shutdown(1);
});
process.on('unhandledRejection', (err) => {
  log('error', err instanceof Error ? err.stack ?? err.message : String(err));
  void shutdown(1);
});

main().catch((err) => {
  log('error', err instanceof Error ? err.message : String(err));
  void shutdown(1);
});
