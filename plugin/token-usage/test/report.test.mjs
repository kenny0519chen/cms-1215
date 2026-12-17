// Runs the hook as a process against a fixture transcript directory and a local fake CMS API.
// Run: node --test "plugin/token-usage/test/*.test.mjs"
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'report.mjs');
let root, config, repo, server, url, requests, status;

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'cms-usage-'));
  config = join(root, 'claude');
  repo = gitRepo('repo', 'https://github.com/kenny0519chen/cms-1215.git');
  requests = [];
  status = 204;
  server = createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      requests.push({ path: req.url, key: req.headers['x-api-key'], body: JSON.parse(body) });
      res.writeHead(status).end();
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${server.address().port}`;
});

afterEach(() => {
  server.close();
  rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

function gitRepo(name, remote) {
  const path = join(root, name);
  mkdirSync(path, { recursive: true });
  execFileSync('git', ['init', '-q', path]);
  if (remote) execFileSync('git', ['-C', path, 'remote', 'add', 'origin', remote]);
  return path;
}

function line(id, { at = '2026-03-01T01:00:00Z', model = 'claude-sonnet-5-5', input = 1, output = 5, cwd = repo, usage } = {}) {
  return JSON.stringify({
    type: 'assistant',
    timestamp: at,
    cwd,
    message: {
      id,
      model,
      usage: usage ?? {
        input_tokens: input,
        output_tokens: output,
        cache_creation_input_tokens: 5,
        cache_read_input_tokens: 4,
        cache_creation: { ephemeral_5m_input_tokens: 2, ephemeral_1h_input_tokens: 3 },
      },
    },
  });
}

const projectDir = () => join(config, 'projects', 'C--dev-repo');

function transcript(path, ...lines) {
  const file = join(projectDir(), path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, lines.join('\n') + '\n');
  return file;
}

async function run(mode = 'sync', env = {}) {
  const { stdout } = await promisify(execFile)(process.execPath, [SCRIPT, mode], {
    env: { ...process.env, CLAUDE_CONFIG_DIR: config, CMS_USAGE_API_URL: url, CMS_USAGE_API_KEY: 'cms_k', CMS_USAGE_OWNERS: '', ...env },
  });
  return stdout;
}

const errorLog = () => {
  const file = join(config, 'cms-token-usage', 'errors.log');
  return existsSync(file) ? readFileSync(file, 'utf8') : '';
};

const counts = (entry) => [entry.date, entry.model, entry.inputTokens, entry.outputTokens];

test('sends one session: project, five token counts and nothing else', async () => {
  transcript('s1.jsonl', JSON.stringify({ type: 'user', cwd: repo, message: { content: 'secret prompt' } }), line('m1'));

  await run();

  assert.equal(requests.length, 1);
  assert.equal(requests[0].path, '/api/token-usage/report');
  assert.equal(requests[0].key, 'cms_k');
  const { hookVersion, ...body } = requests[0].body;
  assert.ok(hookVersion);
  assert.deepEqual(body, {
    sessionId: 's1',
    project: 'kenny0519chen/cms-1215',
    entries: [{ date: '2026-03-01', model: 'claude-sonnet-5-5', inputTokens: 1, cacheWrite5mTokens: 2, cacheWrite1hTokens: 3, cacheReadTokens: 4, outputTokens: 5 }],
  });
});

test('counts a repeated message once, splits days at Taipei midnight and drops <synthetic>', async () => {
  transcript(
    's1.jsonl',
    line('m1', { at: '2026-03-01T15:59:59Z' }),
    line('m1', { at: '2026-03-01T15:59:59Z' }),
    line('m2', { at: '2026-03-01T16:00:00Z', input: 10 }),
    line('m3', { model: '<synthetic>' }),
    '{"half written',
  );

  await run();

  assert.deepEqual(requests[0].body.entries.map(counts), [
    ['2026-03-01', 'claude-sonnet-5-5', 1, 5],
    ['2026-03-02', 'claude-sonnet-5-5', 10, 5],
  ]);
});

test('adds subagent usage to its session, and keeps the starting project', async () => {
  const elsewhere = gitRepo('other', 'git@github.com:kenny0519chen/other.git');
  transcript('s1.jsonl', line('m1'), line('m2', { cwd: elsewhere }));
  transcript('s1/subagents/agent-a.jsonl', line('m3', { cwd: elsewhere, input: 100 }));

  await run();

  assert.equal(requests.length, 1);
  assert.equal(requests[0].body.project, 'kenny0519chen/cms-1215');
  assert.deepEqual(requests[0].body.entries.map(counts), [['2026-03-01', 'claude-sonnet-5-5', 102, 15]]);
});

test('a session started in a removed worktree still belongs to the repository', async () => {
  transcript('s1.jsonl', line('m1', { cwd: join(repo, '.claude', 'worktrees', 'gone') }));

  await run();

  assert.equal(requests[0].body.project, 'kenny0519chen/cms-1215');
});

for (const [name, remote] of [
  ['another owner', 'https://github.com/someone/private.git'],
  ['no remote', null],
  ['a local-path remote', 'C:/repos/kenny0519chen/thing.git'],
]) {
  test(`sends nothing for a repository with ${name}`, async () => {
    transcript('s1.jsonl', line('m1', { cwd: gitRepo('skip', remote) }));

    await run();

    assert.equal(requests.length, 0);
  });
}

test('the owner allow-list is configurable', async () => {
  transcript('s1.jsonl', line('m1', { cwd: gitRepo('acme', 'https://github.com/Acme/app.git') }));

  await run('sync', { CMS_USAGE_OWNERS: 'other, acme' });

  assert.equal(requests[0].body.project, 'Acme/app');
});

test('messages copied into a branched session count only in the earlier one', async () => {
  transcript('z-original.jsonl', line('m1'));
  await sleep(50);
  transcript('a-branch.jsonl', line('m1'), line('m2', { input: 7 }));

  await run();

  const bySession = Object.fromEntries(requests.map((r) => [r.body.sessionId, r.body.entries.map(counts)]));
  assert.deepEqual(bySession, {
    'z-original': [['2026-03-01', 'claude-sonnet-5-5', 1, 5]],
    'a-branch': [['2026-03-01', 'claude-sonnet-5-5', 7, 5]],
  });
});

test('resends only what changed; backfill resends everything', async () => {
  const file = transcript('s1.jsonl', line('m1'));
  await run();
  await run();
  assert.equal(requests.length, 1);

  appendFileSync(file, line('m2') + '\n');
  await run();
  assert.equal(requests.length, 2);
  assert.equal(requests[1].body.entries[0].outputTokens, 10);

  assert.match(await run('backfill'), /1/);
  assert.equal(requests.length, 3);
});

test('a failed upload is logged and retried next time', async () => {
  transcript('s1.jsonl', line('m1'));
  status = 500;
  await run();
  assert.match(errorLog(), /s1.*500/);

  status = 204;
  await run();
  assert.equal(requests.length, 2);
});

test('an unrecognised usage record sends nothing for that session and is logged', async () => {
  transcript('bad.jsonl', line('m1'), line('m2', { usage: { output_tokens: 1 } }));
  transcript('good.jsonl', line('m3'));

  await run();

  assert.deepEqual(requests.map((r) => r.body.sessionId), ['good']);
  assert.match(errorLog(), /bad.*format/i);
});

test('the key is never sent over plain HTTP to another host', async () => {
  transcript('s1.jsonl', line('m1'));

  await run('sync', { CMS_USAGE_API_URL: 'http://cms.example.com' });

  assert.match(errorLog(), /HTTPS/);
});

test('without configuration it does nothing', async () => {
  transcript('s1.jsonl', line('m1'));

  await run('sync', { CMS_USAGE_API_KEY: '' });

  assert.equal(requests.length, 0);
});

for (const mode of ['session-end', 'session-start']) {
  test(`${mode} returns at once and uploads in the background`, async () => {
    transcript('s1.jsonl', line('m1'));

    assert.equal(await run(mode), '');

    for (let i = 0; i < 100 && !requests.length; i++) await sleep(50);
    assert.equal(requests.length, 1);
    await sleep(300); // Let the background process write its state before the folder is removed.
  });
}

test('a branch in another project folder still counts copied messages once', async () => {
  transcript('s1.jsonl', line('m1'));
  await sleep(50);
  transcript('../C--dev-repo-worktree/s2.jsonl', line('m1'), line('m2', { input: 7 }));

  await run();

  const bySession = Object.fromEntries(requests.map((r) => [r.body.sessionId, r.body.entries.map(counts)]));
  assert.deepEqual(bySession.s2, [['2026-03-01', 'claude-sonnet-5-5', 7, 5]]);
});

test('one session ID in two folders is sent as one session', async () => {
  transcript('s1.jsonl', line('m1'));
  transcript('../C--dev-repo-worktree/s1.jsonl', line('m2', { input: 7 }));

  await run();

  assert.equal(requests.length, 1);
  assert.equal(requests[0].body.entries[0].inputTokens, 8);
});

test('a usage record without its cache counts is an unrecognised format', async () => {
  transcript('s1.jsonl', line('m1', { usage: { input_tokens: 1, output_tokens: 1 } }));

  await run();

  assert.equal(requests.length, 0);
  assert.match(errorLog(), /s1.*format/i);
});

test('accepts an scp-style remote without a user name', async () => {
  transcript('s1.jsonl', line('m1', { cwd: gitRepo('alias', 'gh:kenny0519chen/aliased.git') }));

  await run();

  assert.equal(requests[0].body.project, 'kenny0519chen/aliased');
});

test('a removed folder that was not a worktree is not attributed to the repository around it', async () => {
  transcript('s1.jsonl', line('m1', { cwd: join(repo, 'experiment-since-deleted') }));

  await run();

  assert.equal(requests.length, 0);
});

test('a git failure that is not just "no repository" is logged', async () => {
  transcript('s1.jsonl', line('m1'));

  await run('sync', { PATH: '', Path: '' });

  assert.equal(requests.length, 0);
  assert.match(errorLog(), /git/i);
});

test('two syncs at once send a session once', async () => {
  transcript('s1.jsonl', line('m1'));

  await Promise.all([run(), run()]);

  assert.equal(requests.length, 1);
});

/** Makes the hook see a filesystem that records no creation time. */
function withoutBirthtime() {
  const preload = join(root, 'no-birthtime.mjs');
  writeFileSync(
    preload,
    `import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
const { statSync } = fs;
fs.statSync = (...args) => {
  const stat = statSync(...args);
  if (stat) stat.birthtimeMs = 0;
  return stat;
};
syncBuiltinESMExports();
`,
  );
  return { NODE_OPTIONS: `--import=${pathToFileURL(preload).href}` };
}

test('without creation times, resuming an original after branching keeps its usage', async () => {
  const env = withoutBirthtime();
  const original = transcript('z-original.jsonl', line('m1'));
  await sleep(50);
  transcript('a-branch.jsonl', line('m1'), line('m2', { input: 7 }));
  await run('sync', env);
  await sleep(50);
  appendFileSync(original, line('m3', { input: 100 }) + '\n');

  await run('sync', env);
  await run('backfill', env);

  const inputs = requests.map((r) => [r.body.sessionId, r.body.entries[0].inputTokens]);
  assert.deepEqual(inputs, [
    ['z-original', 1],
    ['a-branch', 7],
    ['z-original', 101],
    ['z-original', 101],
    ['a-branch', 7],
  ]);
});

test('a session whose folder is removed before it is sent keeps the project seen there', async () => {
  const worktree = gitRepo('elsewhere', 'https://github.com/kenny0519chen/worked.git');
  transcript('s1.jsonl', line('m1', { cwd: worktree }));
  status = 500;
  await run();
  rmSync(worktree, { recursive: true, force: true });
  status = 204;

  await run();

  assert.equal(requests.length, 2);
  assert.equal(requests[1].body.project, 'kenny0519chen/worked');
});

test('the allow-list still applies to a remembered project', async () => {
  const folder = gitRepo('acme', 'https://github.com/acme/app.git');
  transcript('s1.jsonl', line('m1', { cwd: folder }));
  status = 500;
  await run('sync', { CMS_USAGE_OWNERS: 'acme' });
  rmSync(folder, { recursive: true, force: true });
  status = 204;

  await run();

  assert.equal(requests.length, 1);
});
