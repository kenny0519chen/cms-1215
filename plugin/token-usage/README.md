# cms-token-usage

Sends each Claude Code session's token usage to the CMS. Needs Node.js and git on the PATH.

## Install

```
/plugin marketplace add kenny0519chen/cms-1215
/plugin install cms-token-usage@cms
```

Create a key on the CMS profile page (我的資料), then set these in your user environment:

| Variable | Value |
|---|---|
| `CMS_USAGE_API_URL` | API base URL without `/api`, e.g. `http://localhost:5000`. HTTPS unless localhost. |
| `CMS_USAGE_API_KEY` | Your key. |
| `CMS_USAGE_OWNERS` | Optional. Comma-separated git remote owners to report. Default `kenny0519chen`. |

Only repositories whose git remote owner is listed are reported: session ID, `owner/repo`, dates, model names, token counts and the hook version.

## Run by hand

From a clone of this repository, upload every local session again (safe to repeat):

```
node plugin/token-usage/scripts/report.mjs backfill
```

A session started in a folder that has since been deleted is reported only if the hook resolved that folder's project while it still existed, or the folder was a `.claude/worktrees/` worktree.

Failures are logged to `~/.claude/cms-token-usage/errors.log`.

## Test

```
node --test "plugin/token-usage/test/*.test.mjs"
```
