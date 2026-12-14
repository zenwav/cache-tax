#!/usr/bin/env node
// zenwav fork: merges karanb192/cache-tax into this fork. Two files conflict on most upstream releases, and the
// fork's edits to them are mechanical, so this takes upstream's copy of each and applies the fork's edits again:
//
//   .claude-plugin/plugin.json  no "version" (Claude Code then tracks this repo's commits, so every push updates
//                               installs), the fork's description and repository, and the fork's two options
//   tests/register.test.ts      `test` imported from ./upstream-mode, so upstream's tests run in upstream mode
//
// Any other conflict, such as a `zenwav fork` line in hooks/register.ts, is left for you to resolve: see FORK.md.
//
//   node scripts/sync-upstream.mjs           merge upstream/main, re-apply, validate, test and commit
//   node scripts/sync-upstream.mjs --push    the same, then push to origin
//   node scripts/sync-upstream.mjs --apply   only re-apply the fork's edits to the two files as they are now
import { execFileSync, spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const UPSTREAM_URL = 'https://github.com/karanb192/cache-tax.git'
const MANIFEST = '.claude-plugin/plugin.json'
const UPSTREAM_TESTS = 'tests/register.test.ts'

const FORK_DESCRIPTION = "zenwav's fork of cache-tax: keeps the prompt cache warm during breaks, with no cold-send guard and no token or dollar figures in the band or status entry (both options in /config). Warming uses model requests and costs tokens. Requires Claude Code 2.1.287+."
const FORK_REPOSITORY = 'https://github.com/zenwav/cache-tax'
const FORK_OPTIONS = [
  '    "coldSendGuard": {',
  '      "type": "string",',
  '      "title": "Cold-send guard",',
  '      "description": "off (this fork\'s default): a prompt into a cold cache goes straight through, with no question and no price. on: upstream\'s guard, which asks before a cold send or shows its price; /cache-tax guard then sets how.",',
  '      "default": "off",',
  '      "options": ["off", "on"]',
  '    },',
  '    "showCosts": {',
  '      "type": "string",',
  '      "title": "Costs in band and status",',
  '      "description": "off (this fork\'s default): the band, the status entry and the cold-write note leave out token counts and dollar figures. on: upstream\'s text with both. /cache-tax still shows them.",',
  '      "default": "off",',
  '      "options": ["off", "on"]',
  '    },',
]
const TEST_IMPORT = "import { test } from './upstream-mode' // zenwav fork: upstream's behaviour for these tests"

/** Upstream's manifest with the fork's edits, its formatting kept so the next merge meets as few changed lines as possible. */
export function forkManifest(text) {
  const eol = text.includes('\r\n') ? '\r\n' : '\n'
  let out = text.replace(/^ {2}"version": *"[^"]*", *\r?\n/m, '')
  out = out.replace(/^( {2}"description": *)"(?:[^"\\]|\\.)*"/m, `$1${JSON.stringify(FORK_DESCRIPTION)}`)
  out = out.replace(/^( {2}"repository": *)"[^"]*"/m, `$1${JSON.stringify(FORK_REPOSITORY)}`)
  if (!out.includes('"coldSendGuard"')) {
    const at = /^ {2}"userConfig": *\{ *\r?\n/m.exec(out)
    if (!at) throw new Error(`${MANIFEST}: no "userConfig" block to add the fork's options to`)
    const end = at.index + at[0].length
    out = out.slice(0, end) + FORK_OPTIONS.join(eol) + eol + out.slice(end)
  }
  const json = JSON.parse(out)
  if ('version' in json) throw new Error(`${MANIFEST}: a "version" is still set; take it out so installs track commits`)
  if (json.description !== FORK_DESCRIPTION || json.repository !== FORK_REPOSITORY || !json.userConfig?.coldSendGuard || !json.userConfig?.showCosts) {
    throw new Error(`${MANIFEST}: upstream changed its layout, so the fork's edits did not all apply; make them by hand`)
  }
  return out
}

/** Upstream's test file importing `test` from ./upstream-mode, so its tests run with both fork options on. */
export function forkUpstreamTests(text) {
  if (text.includes("from './upstream-mode'")) return text
  const re = /^import \{([^}]*)\} from 'claude-code\/testing'(\r?\n)/m
  const m = re.exec(text)
  const names = m ? m[1].split(',').map(n => n.trim()).filter(Boolean) : []
  if (!m || !names.includes('test')) throw new Error(`${UPSTREAM_TESTS}: no \`test\` import from 'claude-code/testing' to redirect; make the edit by hand`)
  const kept = names.filter(n => n !== 'test').join(', ')
  return text.replace(re, `import { ${kept} } from 'claude-code/testing'${m[2]}${TEST_IMPORT}${m[2]}`)
}

function apply() {
  for (const [file, edit] of [[MANIFEST, forkManifest], [UPSTREAM_TESTS, forkUpstreamTests]]) {
    const path = join(ROOT, file)
    const before = readFileSync(path, 'utf8')
    const after = edit(before)
    if (after !== before) {
      writeFileSync(path, after)
      console.log(`re-applied the fork's edits to ${file}`)
    }
  }
}

const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim()
const lines = text => text.split('\n').map(l => l.trim()).filter(Boolean)
function check(command, args) {
  console.log(`\n> ${command} ${args.join(' ')}`)
  const r = spawnSync(command, args, { cwd: ROOT, stdio: 'inherit' })
  if (r.status !== 0) {
    console.error(`\n${command} ${args.join(' ')} failed. The merge is staged but not committed: fix it and commit, or run git merge --abort.`)
    process.exit(1)
  }
}

const flags = new Set(process.argv.slice(2))
if (flags.has('--apply')) {
  apply()
  process.exit(0)
}

if (git('status', '--porcelain')) {
  console.error('The working tree has changes. Commit or stash them first.')
  process.exit(1)
}
if (!lines(git('remote')).includes('upstream')) git('remote', 'add', 'upstream', UPSTREAM_URL)
git('fetch', 'upstream')
const behind = git('rev-list', '--count', 'HEAD..upstream/main')
if (behind === '0') {
  console.log('Already up to date with upstream/main.')
  process.exit(0)
}
console.log(`Merging ${behind} upstream commit${behind === '1' ? '' : 's'}:`)
console.log(git('log', '--format=  %h %s', 'HEAD..upstream/main'))

spawnSync('git', ['merge', '--no-ff', '--no-commit', 'upstream/main'], { cwd: ROOT, stdio: 'inherit' })
const conflicted = lines(git('diff', '--name-only', '--diff-filter=U'))
for (const file of [MANIFEST, UPSTREAM_TESTS]) {
  if (conflicted.includes(file)) {
    git('checkout', '--theirs', '--', file)
    console.log(`took upstream's ${file}`)
  }
}
apply()
git('add', '--', MANIFEST, UPSTREAM_TESTS)

const left = lines(git('diff', '--name-only', '--diff-filter=U'))
if (left.length) {
  console.error(`\nStill in conflict:\n${left.map(f => `  ${f}`).join('\n')}`)
  console.error('\nResolve these by hand (FORK.md lists the fork\'s lines in hooks/register.ts), then run:')
  console.error('  git add <files> && node scripts/sync-upstream.mjs --apply && claude plugin test . && git commit --no-edit')
  process.exit(1)
}

check('claude', ['plugin', 'validate', '.'])
check('claude', ['plugin', 'test', '.'])
git('commit', '--no-edit')
console.log(`\nMerged upstream/main: ${git('log', '-1', '--format=%h %s')}`)
if (flags.has('--push')) {
  check('git', ['push', 'origin', 'HEAD'])
  console.log('Pushed. Installs with auto-update on pick it up at their next start.')
} else {
  console.log('Push with: git push origin main')
}
