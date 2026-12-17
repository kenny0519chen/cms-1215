// Sends Claude Code token usage to the CMS. No dependencies.
//   session-start | session-end   run by the plugin's hooks: start "sync" in the background and return
//   sync                          send every session that is new or changed since it was last sent
//   backfill                      send every local session again (safe: the API replaces a session)
import { execFileSync, spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Part of each session's signature, so a new version sends everything again.
const VERSION = '1.0.0';
const DEFAULT_OWNERS = 'kenny0519chen';
const DAY_OFFSET_MS = 8 * 60 * 60 * 1000; // Taipei is UTC+8 all year.

const configDir = process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude');
const dataDir = join(configDir, 'cms-token-usage');
const stateFile = join(dataDir, 'state.json');

function logError(message) {
  mkdirSync(dataDir, { recursive: true });
  appendFileSync(join(dataDir, 'errors.log'), `${new Date().toISOString()} ${message}\n`);
}

function readState() {
  try {
    return JSON.parse(readFileSync(stateFile, 'utf8'));
  } catch {
    return {};
  }
}

function markSent(sessionId, signature) {
  mkdirSync(dataDir, { recursive: true });
  const temp = `${stateFile}.${process.pid}`;
  writeFileSync(temp, JSON.stringify({ ...readState(), [sessionId]: signature }));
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

/** The sessions of one project folder, oldest first: the main transcript and its subagents'. */
function sessionsIn(folder) {
  return list(folder)
    .filter((entry) => entry.isFile() && entry.name.endsWith('.jsonl'))
    .map((entry) => {
      const id = basename(entry.name, '.jsonl');
      const main = join(folder, entry.name);
      const files = [main, ...jsonlFiles(join(folder, id, 'subagents'))];
      const stats = files.map((file) => statSync(file));
      return {
        id,
        files,
        created: stats[0].birthtimeMs || stats[0].mtimeMs,
        signature: [VERSION, ...stats.map((s) => `${s.size}:${Math.floor(s.mtimeMs)}`)].join('|'),
      };
    })
    .sort((a, b) => a.created - b.created || a.id.localeCompare(b.id));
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
      if (file === session.files[0]) cwd ??= record.cwd ?? null;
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
  const written = count(usage.cache_creation_input_tokens ?? 0, 'cache_creation_input_tokens');
  const oneHour = count(usage.cache_creation?.ephemeral_1h_input_tokens ?? 0, 'ephemeral_1h_input_tokens');
  return {
    date: new Date(time + DAY_OFFSET_MS).toISOString().slice(0, 10),
    model,
    inputTokens: count(usage.input_tokens, 'input_tokens'),
    // Without a breakdown, a cache write is the default 5-minute one.
    cacheWrite5mTokens: count(usage.cache_creation?.ephemeral_5m_input_tokens ?? written - oneHour, 'ephemeral_5m_input_tokens'),
    cacheWrite1hTokens: oneHour,
    cacheReadTokens: count(usage.cache_read_input_tokens ?? 0, 'cache_read_input_tokens'),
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
  return execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }).trim();
}

/** "owner/repo" of the directory's git remote if its owner is allowed, else null. */
function project(cwd, owners) {
  if (!cwd) return null;
  // A removed worktree still belongs to the repository above it.
  while (!existsSync(cwd) && dirname(cwd) !== cwd) cwd = dirname(cwd);
  let remote;
  try {
    const names = git(cwd, 'remote').split('\n');
    remote = git(cwd, 'remote', 'get-url', names.includes('origin') ? 'origin' : names[0]);
  } catch {
    return null;
  }
  // scheme://host/owner/repo or user@host:owner/repo; a local path names no owner.
  const match = /^(?:[a-z+]+:\/\/[^/]+\/(?:.*\/)?|[^/\\]+@[^/\\:]+:(?:.*\/)?)([^/]+)\/([^/]+?)(?:\.git)?\/?$/i.exec(remote);
  if (!match || !owners.includes(match[1].toLowerCase())) return null;
  return `${match[1]}/${match[2]}`;
}

function endpoint(base) {
  const url = new URL(`${base.replace(/\/+$/, '')}/api/token-usage/report`);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:'))
    throw new Error('the API URL must use HTTPS unless it is localhost');
  return url;
}

async function sync(all) {
  const { CMS_USAGE_API_URL: base, CMS_USAGE_API_KEY: key } = process.env;
  if (!base || !key) return 'CMS_USAGE_API_URL and CMS_USAGE_API_KEY are not set; nothing sent.';
  const url = endpoint(base);
  const owners = (process.env.CMS_USAGE_OWNERS || DEFAULT_OWNERS).split(',').map((o) => o.trim().toLowerCase());
  const state = all ? {} : readState();
  let sent = 0;
  let failed = 0;

  const projects = join(configDir, 'projects');
  for (const folder of list(projects).filter((e) => e.isDirectory())) {
    const sessions = sessionsIn(join(projects, folder.name));
    const last = sessions.findLastIndex((s) => state[s.id] !== s.signature);
    const counted = new Set(); // Message IDs of older sessions: a branch copies them.
    for (const session of sessions.slice(0, last + 1)) {
      const { messages, cwd, error } = parse(session);
      const own = [...messages].filter(([id]) => !counted.has(id)).map(([, usage]) => usage);
      for (const id of messages.keys()) counted.add(id);
      if (state[session.id] === session.signature) continue;

      const name = project(cwd, owners);
      if (!name) continue;
      if (error) {
        logError(`session ${session.id}: ${error.message}`);
        failed++;
        continue;
      }
      if (!own.length) continue;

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
        // The server cannot be reached: stop, and try again next session.
        logError(`session ${session.id}: ${e.cause?.message ?? e.message}`);
        return `Sent ${sent} session(s); the CMS could not be reached.`;
      }
      if (response.ok) {
        markSent(session.id, session.signature);
        sent++;
      } else {
        logError(`session ${session.id}: the CMS answered ${response.status}`);
        failed++;
        if (response.status === 401) return 'The CMS rejected the API key.';
      }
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
