https://github.com/kenny0519chen/cms-1215/issues/8

## Problem Statement

Developers use Claude Code across several company projects, and nobody can see how many tokens that consumes, by whom, on which project, with which model, or what it would cost at API list prices. The data exists only in transcript files on each developer's machine, which are deleted after a retention period (30 days by default).

## Solution

Each developer installs a Claude Code plugin once and gives it an API URL and a personal API key. When a session ends, the plugin's hook reads that session's transcripts, totals the tokens per Taipei-time day and model, and sends a report to the CMS API. The API validates the report and stores it, so that sending it again never double counts. Sessions that were missed are sent the next time a session starts.

The CMS gets a read-only **Token 用量** page listing usage by date, user, project and model with tokens in, tokens out and estimated cost, plus API key management on the profile page.

**Estimated cost** means the token counts priced at API list prices in USD. It is not the actual bill, which differs for subscription plans.

## User Stories

### Developer: setup

1. As a developer, I want to install the reporting hook once as a plugin, so that it works in every project on my machine.
2. As a developer, I want to generate an API key on my CMS profile page, so that the hook can report as me without storing my password.
3. As a developer, I want the key's plain text shown only once at creation, so that nobody can read it back later.
4. As a developer, I want to name each key and hold several, so that each of my machines has its own.
5. As a developer, I want to see when each of my keys was created and last used, so that I can spot a key that is stale or misused.
6. As a developer, I want to revoke my own key, so that a lost machine can no longer report as me.
7. As a developer, I want the API URL and key read from environment variables, so that no secret is committed to a repository.
8. As a developer, I want the hook to refuse to send my key over plain HTTP to anything but localhost, so that the key is not exposed on the network.
9. As a developer, I want to run one command that uploads my existing local transcripts, so that usage from before installation is counted.
10. As a developer, I want to re-run that command safely, so that nothing is counted twice.

### Developer: privacy and non-interference

11. As a developer, I want only projects whose git remote owner is on an allow-list to be reported, so that my personal and unrelated repositories never leave my machine.
12. As a developer, I want folders without a git remote to be skipped, so that local experiments are not reported.
13. As a developer, I want only the session ID, project name, dates, model names, token counts and hook version sent, so that no prompt or code is uploaded.
14. As a developer, I want the upload to run in the background, so that ending a session is not delayed.
15. As a developer, I want a failed or slow upload never to disrupt my work, so that the hook is invisible when the CMS is down.
16. As a developer, I want failures written to a local log, so that I can find out why my usage is missing.

### Accuracy

17. As a team lead, I want a message that appears on several transcript lines counted once, so that totals are not inflated.
18. As a team lead, I want messages copied into a branched or forked session counted only in the earliest session that holds them, so that branching does not double usage.
19. As a team lead, I want each message dated by its own timestamp converted to Taipei time (UTC+8), so that a session crossing midnight is split correctly.
20. As a team lead, I want subagent usage, including agents working in worktrees, added to the parent session, so that no usage is lost.
21. As a team lead, I want a session attributed to the project it started in, so that changing directory does not scatter its usage.
22. As a team lead, I want a project identified as `owner/repo`, so that subdirectories, worktrees and different clones count as one project.
23. As a team lead, I want sending the same session again to replace its earlier figures, so that retries and resumed sessions do not accumulate.
24. As a team lead, I want the same user's usage from several machines added together, so that one machine never overwrites another.
25. As a team lead, I want a session that was never uploaded, or changed since its last upload, sent at the next session start, so that crashes, closed terminals and offline periods do not lose data.

### API: validation and security

26. As an administrator, I want the user derived from the API key and never from the report, so that nobody can report as someone else.
27. As an administrator, I want keys of deactivated users rejected, so that leavers stop reporting.
28. As an administrator, I want a reporting key unable to call any other API, so that a leaked key exposes nothing else.
29. As an administrator, I want only a hash of each key stored, so that a database leak does not hand out working keys.
30. As an administrator, I want to revoke anyone's key, so that I can cut off a compromised one.
31. As a developer, I want a report with any invalid entry rejected as a whole, with the entry named, so that the CMS never holds half a session.
32. As a developer, I want my session protected from being overwritten by another user's key, so that nobody can replace my figures.
33. As a team lead, I want unknown model names accepted, so that a newly released model is not lost.

### Reporting page

34. As a signed-in user, I want a Token 用量 item in the menu, so that I can reach the report.
35. As a developer, I want to see only my own usage, so that others' figures stay private.
36. As an Admin, I want to see everyone's usage, so that I can follow the team's consumption.
37. As a user, I want the page to open on the current Taipei month, so that I see recent usage without filtering.
38. As a user, I want to filter by date range, project and model, so that I can answer a specific question.
39. As an Admin, I want to filter by user, so that I can look at one person.
40. As a user, I want each row to show date, user, project, model, tokens in, tokens out and cost, so that I can read it at a glance.
41. As a user, I want to sort the rows, so that I can find the largest consumers.
42. As a user, I want totals for everything matching the filters, so that I do not add rows by hand.
43. As a user, I want a model with no price shown as 未定價, so that I do not mistake it for free.
44. As a user, I want a total that leaves out unpriced usage to say so, so that I know it is incomplete.
45. As a user, I want a cost to use the price in force on the usage date, so that a later price change does not rewrite history.

### Price maintenance and audit

46. As an administrator, I want model prices kept in a table with effective dates and maintained by SQL, so that prices can change without a release.
47. As an administrator, I want a new or corrected price to show in the report immediately, so that nothing has to be recalculated.
48. As an administrator, I want creating and revoking API keys audited without the key or its hash, so that I can trace who did what without leaking secrets.

## Implementation Decisions

### Hook plugin

- A Claude Code plugin, with this repository acting as its marketplace. The script is a single Node.js file with no dependencies, for Windows, macOS and Linux. Node.js is a prerequisite on every developer machine.
- On session end it starts a detached background process to do the upload, because the session-end hook budget is 1.5 seconds by default.
- On session start it sends every session that is new or changed since its last successful upload, tracked in a local state file.
- A manual backfill command uploads all local transcripts.
- Configuration comes from environment variables: API URL, API key, and the allow-list of git remote owners (default: the company owner). A non-localhost URL must be HTTPS.
- It reads the main transcript and the subagent transcripts, counts each message ID once, assigns a copied message to the earliest session holding it, and drops the `<synthetic>` model.
- The project is the `owner/repo` of the git remote of the directory the session started in. No remote, or an owner outside the allow-list, means nothing is sent.
- A session with no usage is not sent.
- The transcript format is internal to Claude Code and may change. If a usage record lacks a required field, the hook sends nothing for that session and logs the error locally.

### Report contract

- One report covers one session: session ID, project, hook version, and a list of entries, each with a date, a model and five token counts: input, 5-minute cache write, 1-hour cache write, cache read and output. Dates are Taipei dates.
- The report carries the session's full cumulative figures, never increments.
- Validation failure returns 400 for the whole report and identifies the entry. Rules: required fields present and within column length; token counts are non-negative integers; no date later than today in Taipei; no duplicate date and model pair.
- A session ID already stored for another user returns 409.

### Authentication

- A personal API key is a new authentication scheme, accepted only by the upload endpoint. The upload endpoint does not accept a login token, and no other endpoint accepts an API key.
- Only a hash of the key is stored. A key has no expiry, records when it was last used, and can be revoked by its owner or an Admin. A revoked key, or a key of an inactive AppUser, returns 401.

### Storage

- **Session detail**: one row per session, date and model, with user, project, the five token counts, hook version and received time.
- **Daily summary**: one row per user, date, project and model, with the five token counts and updated time. This is the grain the report reads.
- **Model price**: one row per model and effective date, with a USD price per million tokens for each of the five token kinds.
- **API key**: user, name, key hash, created, last used and revoked times.
- A new idempotent database script creates these, seeds current Claude model prices (checked against the official price list) and adds the menu item.
- Each table has an identity `pkid` primary key, with its natural key as a separate unique index; the summary's composite key is too large for a clustered index.
- Token counts are 64-bit integers.
- Receiving a report replaces that session's detail rows and recalculates every affected summary row in one transaction. A summary row with no detail left is deleted. Concurrent reports affecting the same summary row must still yield correct totals.

### Cost

- Cost is not stored. It is computed at query time from the price with the latest effective date on or before the usage date, matching the full model ID exactly.
- "Tokens in" on screen is input plus both cache writes plus cache read.

### Report query and pages

- The query enforces visibility on the server: Admin sees all users, everyone else only their own rows, whatever filter is sent.
- The list page filters by date range, user, project and model, sorts, and shows totals over the whole filtered result. UI text is Traditional Chinese.
- The profile page lists, creates and revokes the user's own keys.

### Row audit

- The session detail and daily summary tables are an exception to the project's Row Audit rule: they are rewritten by machines at high frequency. The exception is recorded in the project's agent instructions.
- Creating and revoking an API key are audited. Updating a key's last-used time is not.

## Testing Decisions

A good test drives a module through its outside interface and checks what a caller can observe: the HTTP response, the stored rows, the request the hook sends, what a page shows. It does not assert on internal methods or SQL text.

Three seams:

1. **CMS API over HTTP** (existing seam), against a throwaway database built from the database scripts, never the real one. Covers key authentication and isolation, validation, replace and recalculation including resends and shrinking reports, the 409 case, cost by effective date and unpriced models, report filters and visibility, key creation and revocation and their audit rows. Prior art: the existing API tests and their database fixtures.
2. **Hook as a process** (new seam): run the script against a fixture transcript directory and capture what it sends with a local fake HTTP server, using the built-in Node test runner. Covers duplicate lines, branched sessions, Taipei day boundaries, project detection and the allow-list, subagents, catch-up state, backfill, the HTTPS rule and unrecognised formats. No prior art in the repository.
3. **Angular components** with mocked HTTP (existing seam): the usage list page and the API key section of the profile page. Prior art: the existing feature component specs.

To be verified by hand, because seam 2 does not use a real Claude Code:

- The background process survives Claude Code exiting. If it does not, session-start catch-up still sends the data.
- A branched or forked session keeps the original message IDs. The deduplication rule depends on it.
- Whether session end fires on terminal close or kill.

## Out of Scope

- Deploying a shared CMS host.
- Forcing installation through managed settings.
- Charts and export.
- A screen for maintaining model prices.
- Collection through OpenTelemetry.
- Cloud sessions, whose transcripts are not on a developer's machine.

## Further Notes

- Known limitation: if the original of a branched session has already been removed by transcript retention, the copied messages can be counted again.
- Backfill can only recover transcripts still on the machine.
- Until a shared host exists, only a developer running the API locally can report.
- Open point: the API lets an Admin revoke anyone's key, but no screen for an Admin to see and revoke other users' keys has been decided.
