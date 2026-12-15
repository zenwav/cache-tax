# CLAUDE.md: zenwav's fork of cache-tax

This repository is zenwav's fork of [karanb192/cache-tax](https://github.com/karanb192/cache-tax), a Claude Code **mod**: a hooks module (`hooks/register.ts`) that the engine loads, not a classic plugin with skills or agents. Read this before changing anything. `FORK.md` is the user-facing version of the same story.

## What the fork is for

The owner wants upstream's keepwarm (pings that keep the prompt cache warm during breaks) without two things:

1. **The cold-send guard.** Upstream asks "Send anyway / Don't send" before a prompt into a cold cache, and logs what the cold write will cost. The owner wants such a prompt to go straight through, with no question and no price.
2. **Cost figures in the band and status entry.** Upstream's row reads `… · ping in 50m · 56k tokens · 1h rewrite up to $0.45`. The owner wants no token counts and no dollar figures there.

They also want to **keep the fork alive**: merge upstream's new features and its support for new Claude Code releases as they land, and have Claude Code update the installed mod by itself whenever this repository changes. Every design choice below serves that: keep the diff against upstream small, and keep merges mechanical.

## How the fork is built

- **Two `userConfig` options** in `.claude-plugin/plugin.json`, both `"off"` by default: `coldSendGuard` ("Cold-send guard") and `showCosts` ("Costs in band and status"). `"on"` gives upstream's behaviour exactly. `hooks/fork.ts` reads them into `fork.guard` and `fork.costs`.
- **Seams in upstream's code.** `hooks/register.ts` reads those flags at a handful of single lines, each marked `zenwav fork`. List them with `git grep -n "zenwav fork"`. With the guard off, `prompt.submit` returns `next(e)` right after the restored-ping check. With costs off, `displayText` and `statusText(…, quiet)` drop the figures, and so do the cold-write note in `turn.complete` and the cache-gone stop reason. The `/cache-tax` card and `/keepwarm status` still show the figures, on purpose.
- **No `version` in `plugin.json`.** Claude Code then versions the install by this repository's commit SHA, so every push to `main` is an update. A pinned version would freeze installs until the string changed.
- **The repository is its own marketplace.** `.claude-plugin/marketplace.json` names it `zenwav-cache-tax`, with one plugin whose source is `./`. It installs as `cache-tax@zenwav-cache-tax`.
- **Tests.** `tests/register.test.ts` is upstream's suite. The fork's only change to it is its first import: `test` comes from `tests/upstream-mode.ts`, which runs every upstream test with both options `"on"`, so the suite still checks upstream's behaviour exactly. `tests/fork.test.ts` checks the fork's defaults.
- **Merging upstream.** `scripts/sync-upstream.mjs` merges `upstream/main`. Upstream's releases change `plugin.json` (the version) and sometimes the first line of `register.test.ts`, so the script takes upstream's copy of those two files and applies the fork's edits again (`forkManifest`, `forkUpstreamTests`). It then validates, runs every test, commits and, with `--push`, pushes.

## Rules for changes

- Keep each change to upstream's files to as few lines as possible, each marked `zenwav fork`. Put new fork logic in `hooks/fork.ts` or new files, not in big edits to `register.ts`, so upstream merges rarely conflict.
- New fork behaviour gets an option in `fork.ts`, with its default being the fork's behaviour and `"on"` being upstream's, and a test in `tests/fork.test.ts`. Add the option to `UPSTREAM` in `tests/upstream-mode.ts` too, so upstream's tests keep running with upstream's behaviour.
- Never add `version` to `.claude-plugin/plugin.json` or to the marketplace entry. `claude plugin validate` warns about the missing version; that warning is expected.
- Any change to `plugin.json` must also go into `forkManifest` in `scripts/sync-upstream.mjs`, or the next merge drops it. Check with `node scripts/sync-upstream.mjs --apply` on a clean tree: it should change nothing.
- Do not edit `tests/register.test.ts` beyond its import line. Upstream owns it.
- After merging upstream, check whether a new feature shows tokens or dollars in a new place in the band, the status entry or a log line. If it does, gate it on `fork.costs` and add a case to `tests/fork.test.ts`.

## Checks

```sh
claude plugin validate .
claude plugin test .          # 540 tests at the time of writing: 530 upstream, 10 fork
tsc -p .                      # needs .claude-plugin/types/ (gitignored)
```

The type declarations in `.claude-plugin/types/` are written by Claude Code when it loads the mod from this folder (`claude --plugin-dir .`), or can be copied from the plugin-authoring skill's `types/claude-code.d.ts` to `.claude-plugin/types/claude-code/index.d.ts`. To try a change in a real session before pushing, run `claude --plugin-dir .` with the installed copy disabled, so only one copy runs.

## Releasing and installing

Pushing to `origin main` is the release. On a machine, install once:

```sh
claude plugin marketplace add zenwav/cache-tax
claude plugin install cache-tax@zenwav-cache-tax
```

Then turn on auto-update, which third-party marketplaces leave off. Set `"autoUpdate": true` on the `zenwav-cache-tax` entry of `extraKnownMarketplaces` in `~/.claude/settings.json`, or use `/plugin`, then Marketplaces, then auto-update. Upstream's own copy (`cache-tax@claude-code-mods`) must not be installed beside it.

## Working in this repo

- **Remotes:** `origin` is zenwav/cache-tax and `upstream` is karanb192/cache-tax. On a fresh clone, add the second one: `git remote add upstream https://github.com/karanb192/cache-tax.git`. The sync script also adds it if it is missing.
- **Signed commits:** the owner's commits are GPG-signed, and signing opens a passphrase window. Tell the owner before running `git commit` so they can answer it. Never skip or disable signing.
- **Ignored files:** upstream's `.gitignore` lists `CLAUDE.md`, so this file was added with `git add -f`. It stays tracked, and git picks up later edits to it as usual.

## History

- 2026-12-15: fork created at upstream 11d950f ("Follow the cache lifetime Claude Code reports", after 2.5.1). Guard and costs became options, the repository became a marketplace with commit-tracked versions, and the sync script was added (commit d7b37de).
