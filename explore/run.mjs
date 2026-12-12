// Builds wayget and explores it with Bombadil's terminal mode against a
// throwaway HOME: fixture sessions, stub claude/pi/tmux/xdg-open, no Jev key.
// Usage: pnpm explore [extra bombadil flags], e.g. --time-limit 10m
import { spawnSync } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const repo = resolve(here, '..')

// Debug build: overflow checks turn arithmetic bugs into panics Bombadil sees.
const build = spawnSync('cargo', ['build', '--quiet', '--bin', 'wayget'], { cwd: repo, stdio: 'inherit' })
if (build.status !== 0) process.exit(build.status ?? 1)
const wayget = join(repo, 'target', 'debug', 'wayget')

const root = mkdtempSync(join(tmpdir(), 'wayget-explore-'))
const home = join(root, 'home')
const bin = join(root, 'bin')
const calls = join(root, 'calls.log')
const work = (name) => {
  const d = join(root, 'work', name)
  mkdirSync(d, { recursive: true })
  return d
}
const api = work('api')
const web = work('web')

// Every program wayget can launch is a stub that only logs its arguments.
mkdirSync(bin, { recursive: true })
const stub = (name, body = '') => {
  const p = join(bin, name)
  writeFileSync(p, `#!/bin/sh\nprintf '%s\\n' "${name} $*" >> '${calls}'\n${body}exit 0\n`)
  chmodSync(p, 0o755)
}
// claude -p (catch me up) reads the transcript on stdin and replies with three lines.
stub('claude', 'case " $* " in *" -p "*) cat > /dev/null; printf "Goal: Fixture goal.\\nState: Fixture state.\\nOpen: Nothing open.\\n";; esac\n')
for (const name of ['pi', 'tmux', 'osascript', 'xdg-open', 'open', 'pbcopy']) stub(name)

const now = Date.now()
const ts = (minutesAgo) => new Date(now - minutesAgo * 60_000).toISOString()
// mtime matches the last record, so only recent sessions show as live.
const jsonl = (path, records) => {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, records.map((r) => JSON.stringify(r)).join('\n') + '\n')
  const last = Math.max(...records.map((r) => (r.timestamp ? Date.parse(r.timestamp) : 0)))
  utimesSync(path, last / 1000, last / 1000)
}

// Claude Code transcripts
const claude = join(home, '.claude')
const user = (cwd, m, text) => ({ type: 'user', cwd, timestamp: ts(m), message: { role: 'user', content: text } })
const assistant = (cwd, m, blocks) => ({ type: 'assistant', cwd, timestamp: ts(m), message: { role: 'assistant', content: blocks } })
const text = (t) => ({ type: 'text', text: t })
jsonl(join(claude, 'projects', '-work-api', '11111111-1111-4111-8111-111111111111.jsonl'), [
  user(api, 120, 'Refactor the billing export into jobs'),
  assistant(api, 119, [{ type: 'tool_use', id: 't1', name: 'Write', input: { file_path: join(api, 'src/export.rs') } }]),
  user(api, 119, [{ type: 'tool_result', tool_use_id: 't1', content: 'ok' }]),
  assistant(api, 118, [text('Split into **three jobs**:\n\n1. fetch\n2. render\n3. upload\n\nKeep the old endpoint as well?')]),
  { type: 'ai-title', aiTitle: 'Billing export refactor' },
  { type: 'frame-link', frameUrl: 'https://example.invalid/artifact', title: 'Export plan' },
])
jsonl(join(claude, 'projects', '-work-api', '22222222-2222-4222-8222-222222222222.jsonl'), [
  user(api, 300, 'Why does the login test fail only on CI? 日本語 テスト 🚀'),
  assistant(api, 299, [text('The clock is mocked in one place only. Fixed in `tests/login.rs`; all tests pass.')]),
])
jsonl(join(claude, 'projects', '-work-web', '33333333-3333-4333-8333-333333333333.jsonl'), [
  user(web, 2000, 'Plan the Postgres migration'),
  assistant(web, 1999, [text('# Plan\n\n- [ ] dump\n- [ ] restore\n\n```sql\nselect 1;\n```\n\nWhich day works for the cutover?')]),
  user(web, 1990, 'Friday'),
  assistant(web, 1989, [text('Friday it is.')]),
])

// pi sessions
const pi = join(home, '.pi', 'agent', 'sessions')
const piMsg = (id, parent, m, message) => ({ type: 'message', id, parentId: parent, timestamp: ts(m), message })
jsonl(join(pi, '--work-web--', '2026-01-01_aaaa.jsonl'), [
  { type: 'session', version: 3, id: 'aaaa-pi', timestamp: ts(60), cwd: web },
  piMsg('1', null, 60, { role: 'user', content: [{ type: 'text', text: 'Make the header compact' }] }),
  piMsg('2', '1', 59, { role: 'assistant', content: [{ type: 'toolCall', id: 'c1', name: 'write', arguments: { path: join(web, 'header.tsx') } }, text('Done. Should the logo shrink too?')], usage: { cost: { total: 0.12 } } }),
  piMsg('3', '2', 59, { role: 'toolResult', toolCallId: 'c1', content: [{ type: 'text', text: 'ok' }], isError: false }),
  { type: 'session_info', id: '4', parentId: '3', timestamp: ts(58), name: 'Compact header' },
])
jsonl(join(pi, '--work-api--', '2026-01-02_bbbb.jsonl'), [
  { type: 'session', version: 3, id: 'bbbb-pi', timestamp: ts(5000), cwd: api },
  piMsg('1', null, 5000, { role: 'user', content: [{ type: 'text', text: 'Write release notes for 0.6' }] }),
  piMsg('2', '1', 4999, { role: 'assistant', content: [text('Release notes are in CHANGELOG.md.')], usage: { cost: { total: 0.03 } } }),
])

// The sandbox environment. env -i drops TMUX, TERM_PROGRAM, WAYGET_JEV_KEY
// and everything else from the caller.
const env = {
  HOME: home,
  PATH: `${bin}:/usr/bin:/bin`,
  TERM: 'xterm-256color',
  LANG: 'C.UTF-8',
  XDG_CACHE_HOME: join(home, '.cache'),
  XDG_DATA_HOME: join(home, '.local', 'share'),
  XDG_CONFIG_HOME: join(home, '.config'),
  CLAUDE_CONFIG_DIR: claude,
  PI_CODING_AGENT_SESSION_DIR: pi,
  WAYGET_CLAUDE: join(bin, 'claude'),
  WAYGET_PI: join(bin, 'pi'),
  WAYGET_RESUME: 'here',
}
const envArgs = Object.entries(env).map(([k, v]) => `${k}=${v}`)

// Quitting (q, or Enter resuming in place through the stub) ends wayget with
// status 0. Restart it so exploration continues; a nonzero status ends the
// loop and the run.
const loop = `while :; do "$0"; s=$?; [ $s -eq 0 ] || exit $s; done`

const args = process.argv.slice(2)
const flags = args.length ? args : ['--time-limit', '2m']
const trace = join(root, 'trace.bin')
console.log(`sandbox: ${root}`)
const run = spawnSync(
  'pnpm',
  ['exec', 'bombadil', 'terminal', 'test',
    '--specification', join(here, 'wayget.bombadil.ts'),
    '--output-path', trace,
    '--columns', '120', '--rows', '36',
    // Longer than wayget's 33 ms animation frame, so effects finish before a state is read.
    '--quiescence-timeout-ms', '40',
    ...flags,
    '--', 'env', '-i', ...envArgs, 'sh', '-c', loop, wayget],
  { cwd: here, stdio: 'inherit' },
)
// A passing run leaves nothing worth keeping. Keep the sandbox when a property
// failed, so the trace and the launch log can be inspected.
if (run.status === 0 && !process.env.WAYGET_EXPLORE_KEEP) {
  rmSync(root, { recursive: true, force: true })
  console.log('no violations; sandbox removed (set WAYGET_EXPLORE_KEEP=1 to keep it)')
} else {
  console.log(`trace: ${trace}\nlaunched: ${calls}`)
}
process.exit(run.status ?? 1)
