// Sends Claude Code token usage to the CMS. No dependencies.
//   session-start | session-end   run by the plugin's hooks: start "sync" in the background and return
//   sync                          send every session that is new or changed since it was last sent
//   backfill                      send every local session again (safe: the API replaces a session)
import { execFileSync, spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

// Part of each session's signature, so a new version sends everything again.
const VERSION = JSON.parse(readFileSync(new URL('../.claude-plugin/plugin.json', import.meta.url), 'utf8')).version;
const DEFAULT_OWNERS = 'kenny0519chen';
const DAY_OFFSET_MS = 8 * 60 * 60 * 1000; // Taipei is UTC+8 all year.

const configDir = process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude');
const dataDir = join(configDir, 'cms-token-usage');
const stateFile = join(dataDir, 'state.json');

function logError(message) {
  mkdirSync(dataDir, { recursive: true });
  appendFileSync(join(dataDir, 'errors.log'), `${new Date().toISOString()} ${message}\n`);
}

/**
 * sessions: by ID, the creation order value first seen and the signature last sent.
 * projects: by directory, the "owner/repo" last resolved there.
 */
function readState() {
  let saved;
  try {
    saved = JSON.parse(readFileSync(stateFile, 'utf8'));
  } catch {}
  return { sessions: saved?.sessions ?? {}, projects: saved?.projects ?? {} };
}

function writeState(state) {
  mkdirSync(dataDir, { recursive: true });
  const temp = `${stateFile}.${process.pid}`;
  writeFileSync(temp, JSON.stringify(state));
  renameSync(temp, stateFile);
}

function list(dir) {
  return existsSync(dir) ? readdirSync(dir, { withFileTypes: true }) : [];
}

function jsonlFiles(dir) {
  return list(dir).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return jsonlFiles(path);
    return entry.name.endsWith('.jsonl') ? [path] : [];
  });
}

/**
 * Every local session: the main transcript and its subagents'. A branch can land in another project folder, and one
 * ID can exist in two, so the folders are read as a whole.
 */
function allSessions() {
  const projects = join(configDir, 'projects');
  const sessions = new Map();
  for (const folder of list(projects).filter((e) => e.isDirectory())) {
    const dir = join(projects, folder.name);
    for (const entry of list(dir).filter((e) => e.isFile() && e.name.endsWith('.jsonl'))) {
      const id = basename(entry.name, '.jsonl');
      const main = join(dir, entry.name);
      const stat = statSync(main);
      const created = stat.birthtimeMs || stat.mtimeMs;
      const session = sessions.get(id) ?? { id, created, mains: [], files: [] };
      sessions.set(id, session);
      // The earliest copy comes first: it tells where the session started.
      if (created < session.created) session.mains.unshift(main);
      else session.mains.push(main);
      session.created = Math.min(session.created, created);
      session.files.push(main, ...jsonlFiles(join(dir, id, 'subagents')));
    }
  }
  return [...sessions.values()].map((session) => {
    const stats = [...session.files].sort((a, b) => Number(a > b) - Number(a < b)).map((file) => statSync(file));
    return { ...session, signature: [VERSION, ...stats.map((s) => `${s.size}:${Math.floor(s.mtimeMs)}`)].join('|') };
  });
}

function records(file) {
  return readFileSync(file, 'utf8')
    .split('\n')
    .flatMap((line) => {
      try {
        return line ? [JSON.parse(line)] : [];
      } catch {
        return []; // A line still being written.
      }
    });
}

function count(value, name) {
  if (!Number.isInteger(value) || value < 0) throw new Error(`unrecognised transcript format: ${name}`);
  return value;
}

/** The session's usage records by message ID, and the directory it started in. */
function parse(session) {
  const messages = new Map();
  let cwd = null;
  let error = null;
  for (const file of session.files) {
    for (const record of records(file)) {
      if (file === session.mains[0]) cwd ??= record.cwd ?? null;
      const message = record.message;
      if (record.type !== 'assistant' || !message?.usage || message.model === '<synthetic>') continue;
      try {
        messages.set(message.id, toUsage(record));
      } catch (e) {
        error = e;
      }
    }
  }
  return { messages, cwd, error };
}

function toUsage({ timestamp, message: { id, model, usage } }) {
  const time = Date.parse(timestamp);
  if (!id || !model || Number.isNaN(time)) throw new Error('unrecognised transcript format: id, model or timestamp');
  const written = count(usage.cache_creation_input_tokens, 'cache_creation_input_tokens');
  const oneHour = count(usage.cache_creation?.ephemeral_1h_input_tokens ?? 0, 'ephemeral_1h_input_tokens');
  return {
    date: new Date(time + DAY_OFFSET_MS).toISOString().slice(0, 10),
    model,
    inputTokens: count(usage.input_tokens, 'input_tokens'),
    // Without a breakdown, a cache write is the default 5-minute one.
    cacheWrite5mTokens: count(usage.cache_creation?.ephemeral_5m_input_tokens ?? written - oneHour, 'ephemeral_5m_input_tokens'),
    cacheWrite1hTokens: oneHour,
    cacheReadTokens: count(usage.cache_read_input_tokens, 'cache_read_input_tokens'),
    outputTokens: count(usage.output_tokens, 'output_tokens'),
  };
}

function totals(usages) {
  const entries = new Map();
  for (const { date, model, ...tokens } of usages) {
    const key = `${date} ${model}`;
    const entry = entries.get(key);
    if (!entry) entries.set(key, { date, model, ...tokens });
    else for (const [name, value] of Object.entries(tokens)) entry[name] += value;
  }
  return [...entries.values()].sort((a, b) => `${a.date} ${a.model}`.localeCompare(`${b.date} ${b.model}`));
}

function git(cwd, ...args) {
  return execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }).trim(); // NOSONAR: git is wherever the developer installed it
}

/** "owner/repo" of the git remote of an existing directory, or of the repository of a removed worktree, else null. */
function resolve(cwd) {
  // A removed worktree still belongs to its repository. Any other removed folder may have been a repository of
  // its own, so it is not attributed to whatever surrounds it.
  if (!existsSync(cwd)) cwd = /^(.*?)[\\/]\.claude[\\/]worktrees[\\/]/.exec(cwd)?.[1];
  if (!cwd || !existsSync(cwd)) return null;
  let remote;
  try {
    const names = git(cwd, 'remote').split('\n');
    if (!names[0]) return null;
    remote = git(cwd, 'remote', 'get-url', names.includes('origin') ? 'origin' : names[0]);
  } catch (e) {
    if (!/not a git repository/i.test(e.stderr ?? '')) logError(`git failed in ${cwd}: ${(e.stderr || e.message).trim()}`);
    return null;
  }
  // scheme://host/owner/repo or [user@]host:owner/repo. A host has two characters or more, unlike a drive letter.
  const match = /^(?:[a-z+]+:\/\/[^/]+\/(?:.*\/)?|(?:[^/\\@]+@)?[^/\\:@]{2,}:(?!\/\/)(?:.*\/)?)([^/]+)\/([^/]+?)(?:\.git)?\/?$/i.exec(remote);
  return match ? `${match[1]}/${match[2]}` : null;
}

/**
 * The directory's "owner/repo" if its owner is allowed, else null. What was resolved is remembered, for when the
 * directory is gone, such as a removed worktree kept outside `.claude/worktrees/`.
 */
function project(cwd, owners, state) {
  if (!cwd) return null;
  let name = existsSync(cwd) ? null : state.projects[cwd];
  if (!name) {
    name = resolve(cwd);
    if (name && name !== state.projects[cwd]) {
      state.projects[cwd] = name;
      writeState(state);
    }
  }
  return name && owners.includes(name.split('/')[0].toLowerCase()) ? name : null;
}

function endpoint(base) {
  let root = base;
  while (root.endsWith('/')) root = root.slice(0, -1);
  const url = new URL(`${root}/api/token-usage/report`);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:'))
    throw new Error('the API URL must use HTTPS unless it is localhost');
  return url;
}

const lockDir = join(dataDir, 'lock');
const STALE_LOCK_MS = 10 * 60 * 1000;

/**
 * One sync at a time, so that an older snapshot can never arrive after a newer one. A second sync waits, then
 * sends whatever changed meanwhile.
 */
async function locked(work) {
  mkdirSync(dataDir, { recursive: true });
  for (;;) {
    try {
      mkdirSync(lockDir);
      break;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      const age = Date.now() - (statSync(lockDir, { throwIfNoEntry: false })?.mtimeMs ?? Date.now());
      if (age > STALE_LOCK_MS) rmSync(lockDir, { recursive: true, force: true });
      else await sleep(200);
    }
  }
  try {
    return await work();
  } finally {
    rmSync(lockDir, { recursive: true, force: true });
  }
}

async function sync(all) {
  const { CMS_USAGE_API_URL: base, CMS_USAGE_API_KEY: key } = process.env;
  if (!base || !key) return 'CMS_USAGE_API_URL and CMS_USAGE_API_KEY are not set; nothing sent.';
  const url = endpoint(base);
  const owners = (process.env.CMS_USAGE_OWNERS || DEFAULT_OWNERS).split(',').map((o) => o.trim().toLowerCase());
  return locked(() => send(url, key, owners, all));
}

async function send(url, key, owners, all) {
  const state = readState();
  let sent = 0;
  let failed = 0;
  let unanswered = 0;

  const sessions = allSessions();
  // Oldest first, by the value seen the first time: without a creation time it is the last change, which moves.
  for (const session of sessions) session.created = (state.sessions[session.id] ??= { created: session.created }).created;
  sessions.sort((a, b) => a.created - b.created || a.id.localeCompare(b.id));
  writeState(state);

  const unchanged = (s) => !all && state.sessions[s.id].signature === s.signature;
  const last = sessions.findLastIndex((s) => !unchanged(s));
  const counted = new Set(); // Message IDs of older sessions: a branch copies them.
  for (const session of sessions.slice(0, last + 1)) {
    const { messages, cwd, error } = parse(session);
    const own = [...messages].filter(([id]) => !counted.has(id)).map(([, usage]) => usage);
    for (const id of messages.keys()) counted.add(id);
    if (unchanged(session)) continue;

    const name = project(cwd, owners, state);
    if (!name) continue;
    if (error) {
      logError(`session ${session.id}: ${error.message}`);
      failed++;
      continue;
    }
    if (!own.length) continue;

    const now = new Date();
    utimesSync(lockDir, now, now); // Still working: the lock is not stale.
    let response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Api-Key': key },
        body: JSON.stringify({ sessionId: session.id, project: name, hookVersion: VERSION, entries: totals(own) }),
        redirect: 'error', // Never carry the key to another address.
        signal: AbortSignal.timeout(10_000),
      });
    } catch (e) {
      logError(`session ${session.id}: ${e.cause?.message ?? e.message}`);
      failed++;
      // One slow report must not hold back the rest; a server that stays silent ends the run.
      if (++unanswered === 3) return `Sent ${sent} session(s); the CMS could not be reached.`;
      continue;
    }
    unanswered = 0;
    if (response.ok) {
      state.sessions[session.id].signature = session.signature;
      writeState(state);
      sent++;
    } else {
      logError(`session ${session.id}: the CMS answered ${response.status}`);
      failed++;
      if (response.status === 401) return 'The CMS rejected the API key.';
    }
  }
  return `Sent ${sent} session(s), ${failed} failed.`;
}

const mode = process.argv[2];
try {
  if (mode === 'session-start' || mode === 'session-end') {
    // The session-end hook has about 1.5 seconds, so the upload outlives it in its own process.
    spawn(process.execPath, [fileURLToPath(import.meta.url), 'sync'], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  } else if (mode === 'sync' || mode === 'backfill') {
    const summary = await sync(mode === 'backfill');
    if (mode === 'backfill') console.log(summary);
  } else {
    console.error('Usage: report.mjs session-start|session-end|sync|backfill');
    process.exitCode = 2;
  }
} catch (e) {
  // A hook must never disturb the developer's work.
  logError(e.message);
  if (mode === 'backfill') console.log(e.message);
}
