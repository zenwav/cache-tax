# zenwav's fork of Cache Tax

This is [karanb192/cache-tax](https://github.com/karanb192/cache-tax) with two things turned off by default. Everything else, keepwarm included, is upstream's, and upstream's changes are merged in as they land.

| | Upstream | This fork (default) | Option in `/config` to get upstream's back |
|---|---|---|---|
| Cold-send guard | Asks before a prompt into a cold cache, or logs its price | The prompt goes straight through: no question, no price | Cold-send guard: `on` |
| Band and status entry | `… · ping in 50m · 201k tokens · 1h rewrite up to $4.01` | `… · ping in 50m` | Costs in band and status: `on` |
| Note after a cold write | `cold write of 201k tokens paid ($4.01). Keepwarm armed …` | `the cache was cold, so this turn wrote it again. Keepwarm armed …` | Costs in band and status: `on` |
| Resumed cold session | Logs what the first message will cost | Nothing | Cold-send guard: `on` |

`/cache-tax` and `/keepwarm status` still show the figures, for when you ask. `/cache-tax guard …` says the guard is off.

## Install

```sh
claude plugin marketplace add zenwav/cache-tax
claude plugin install cache-tax@zenwav-cache-tax
```

Or at the prompt of a session: `/plugin install cache-tax --marketplace zenwav/cache-tax`.

Remove upstream's copy first if it is installed (`claude plugin uninstall cache-tax@claude-code-mods`): two copies mean two of everything.

### Updates

The manifest has no `version`, so Claude Code takes the version from this repository's commits: every push is an update. A third-party marketplace does not update by itself until you turn that on, once:

- In a session: `/plugin`, the **Marketplaces** tab, `zenwav-cache-tax`, turn auto-update on.
- Or in `~/.claude/settings.json`, on the marketplace's entry: `"autoUpdate": true`.

With it on, a while after your first message in a session Claude Code fetches this repository and updates the copy on disk. It then says `Plugin updated: cache-tax · Run /reload-plugins to apply`; otherwise the new code loads at your next start. To update by hand:

```sh
claude plugin update cache-tax@zenwav-cache-tax
```

Do not put a `version` back in `.claude-plugin/plugin.json`: installs would then stay on that version until the string changes.

## Merging upstream

```sh
node scripts/sync-upstream.mjs --push
```

It fetches `upstream` (added if missing), merges `upstream/main`, validates, runs every test, commits and pushes. Upstream's releases bump the version in `plugin.json` and sometimes change the first line of `tests/register.test.ts`, so those two files conflict often: the script takes upstream's copy of each and applies the fork's edits again (`forkManifest` and `forkUpstreamTests` in the script). Change the fork's edits to `plugin.json` there, not only in the file, or the next merge drops them. `node scripts/sync-upstream.mjs --apply` re-applies them without merging.

Without `--push` it stops after the commit, so you can try the merge first with `claude --plugin-dir .`.

Any other conflict stops the script with the files listed. The fork changes these lines of upstream's code, each marked `zenwav fork`:

```sh
git grep -n "zenwav fork"
```

In `hooks/register.ts`, each is a single line that reads `fork.guard` or `fork.costs` (set in `hooks/fork.ts`), so resolving one is taking upstream's new line and adding the fork's condition back. Then:

```sh
git add <files>
node scripts/sync-upstream.mjs --apply
claude plugin test .
git commit --no-edit
git push origin main
```

New upstream features can show costs in a new place. `tests/fork.test.ts` fails if the band, the status entry or the cold-write note shows a token count or a dollar figure in the cases it covers; add a case there when upstream adds a place.

## Tests

```sh
claude plugin validate .
claude plugin test .
```

`tests/register.test.ts` is upstream's suite, run with both fork options on (`tests/upstream-mode.ts`), so it checks that the fork still behaves exactly like upstream when asked to. `tests/fork.test.ts` checks the fork's defaults.

To try a change before pushing, start a session on the checkout. Uninstall or disable the installed copy first, so only one copy runs:

```sh
claude --plugin-dir .
```
