// zenwav fork: the fork's own behaviour, at its defaults (Cold-send guard off, Costs in band and status off).
// Upstream's behaviour is covered by tests/register.test.ts, which runs with both options on.
import { describe, expect, mock, test, tier } from 'claude-code/testing'
import type { CommandRunInput, ModelForkResult, On, PromptSubmitInput, RenderPropsOf, SessionStartInput, TurnCompleteInput, TurnUsage } from 'claude-code'

tier('user')

const MIN = 60 * 1000
const HOUR = 60 * MIN
const START = 1_000_000

const session: SessionStartInput = { surface: null, isInteractive: true, cwd: '/work' }

const usage = (over: Partial<TurnUsage> = {}): TurnUsage => ({
  input_tokens: 2, output_tokens: 10, cache_read_input_tokens: 200000, cache_creation_input_tokens: 500, model: 'claude-fable-5-1', ...over,
})

type AnsweredTurn = Exclude<TurnCompleteInput, { reason: 'refusal' }>
let turns = 0
const turn = (over: Partial<AnsweredTurn> = {}): TurnCompleteInput => ({
  answer: 'ok', durationMs: 1000, isAborted: false, turnId: 'f' + ++turns, reason: 'answer', usage: usage(), ...over,
})

const run = (command: 'keepwarm' | 'cache-tax', args: string): CommandRunInput => ({
  command, args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 },
})

const prompt = (text: string): PromptSubmitInput => ({ text, wait: false, origin: { kind: 'composer' } })

const bandProps: RenderPropsOf['AbovePrompt'] = {
  hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 75,
  scroll: { offset: 0, bodyRows: 10 }, view: {},
}

/** A cold rewrite of the whole 200k context, as a send after the cache expired reports it. */
const coldRewrite = () => turn({ usage: usage({ cache_read_input_tokens: 0, cache_creation_input_tokens: 200502 }) })

// The engine beneath the mod, answered from memory; forks answer from `pings`, each a cache read and write.
function world(on: On, pings: Array<{ read: number; write: number }> = []) {
  mock.store(on, {})
  const logs: string[] = []
  const status: Array<string | undefined> = []
  const entered: string[] = []
  const asked: string[] = []
  on('env.get', () => ({ value: undefined }))
  on('config.list', () => ({ value: [{ key: 'theme', label: 'Theme', kind: 'choice', value: 'dark', provider: { plugin: 'engine', tier: 'core' }, isLocked: false }] }))
  on('config.set', ($, e) => ({ value: e.value }))
  on('session.start', ($, e) => ({ cwd: e.cwd }))
  on('session.end', ($, e) => ({ sessionId: e.sessionId }))
  on('session.id', () => ({ value: 'S1' }))
  on('session.version', () => ({ value: { version: '1.2.3', builtAt: 'test-build' } }))
  on('session.model', () => ({ value: 'claude-fable-5-1' }))
  on('session.usage', () => ({ value: { startedAt: START, context: { window: 1000000, tokens: undefined }, rateLimits: [] } as never }))
  on('command.register', ($, e) => ({ value: { command: e.name } }))
  on('command.list', () => ({ value: [] }))
  on('turn.complete', ($, e) => ({ text: e.answer }))
  on('prompt.submit', ($, e) => { entered.push(e.text); return { text: e.text } })
  on('classic.SessionStart', () => ({}))
  on('ui.log', ($, e) => { logs.push(e.text); return { value: undefined } })
  on('ui.status', ($, e) => { status.push(e.text); return { value: undefined } })
  on('ui.render', ($, e) => $.ui.resolve(e).Text({ children: [''] }))
  on('tool.call', { tool: 'AskUserQuestion' }, ($, e) => {
    const q = e.questions[0]!
    asked.push(q.question)
    return { result: { questions: e.questions, answers: { [q.question]: q.options[0]!.label } } }
  })
  on('model.fork', () => {
    const p = pings.shift() ?? { read: 200000, write: 0 }
    const value: ModelForkResult = { isAnswered: true, text: 'warm', usage: { input_tokens: 2, output_tokens: 1, cache_read_input_tokens: p.read, cache_creation_input_tokens: p.write } }
    return { value }
  })
  return { logs, status, entered, asked }
}

describe('no cold-send guard', () => {
  test('a cold send goes through with no question and no price, and its cold write arms keepwarm without figures', async ($, on) => {
    const clock = mock.clock(on, { now: START })
    const w = world(on)
    await $.session.start(session)
    await $.turn.complete(turn())
    await clock.advance(3 * HOUR)
    expect((await $.prompt.submit(prompt('hi'))).drop).toBe(undefined)
    expect(w.entered).toEqual(['hi'])
    expect(w.asked).toEqual([])
    expect(w.logs).toEqual([])
    await $.turn.complete(coldRewrite())
    expect(w.logs.at(-1)).toMatch(/^the cache was cold, so this turn wrote it again\. Keepwarm armed for up to 3h00m/)
    expect(w.logs.join('\n')).not.toMatch(/\$|tokens/)
  })

  test('a session resumed cold logs no price and sends its first message', async ($, on) => {
    mock.clock(on, { now: START + 62 * MIN })
    const w = world(on)
    await $.session.start(session)
    await $.classic.SessionStart({ session_id: 'S1', source: 'resume', seconds_since_last_response: 62 * 60, context_tokens: 200000, prompt_cache_likely_expired: true })
    expect((await $.prompt.submit(prompt('continue'))).drop).toBe(undefined)
    expect(w.asked).toEqual([])
    expect(w.logs).toEqual([])
  })

  test('/cache-tax guard says the guard is off, and the card says so too', async ($, on) => {
    mock.clock(on, { now: START })
    world(on)
    await $.session.start(session)
    expect((await $.command.run(run('cache-tax', 'guard refuse'))).text).toMatch(/^the cold-send guard is off/)
    expect((await $.command.run(run('cache-tax', 'guard test'))).text).toMatch(/^the cold-send guard is off/)
    expect((await $.command.run(run('cache-tax', ''))).text).toContain('guard       off: a cold send goes through without a question')
  })

  test('Cold-send guard on brings back the question, price and all', { options: { coldSendGuard: 'on' } }, async ($, on) => {
    const clock = mock.clock(on, { now: START })
    const w = world(on)
    await $.session.start(session)
    await $.turn.complete(turn())
    await clock.advance(3 * HOUR)
    expect((await $.prompt.submit(prompt('hi'))).drop).toBe(undefined)
    expect(w.asked.length).toBe(1)
    expect(w.asked[0]).toContain('$4.01')
  })
})

describe('no tokens or dollars in the band and status entry', () => {
  for (const surface of ['terminal', 'desktop'] as const) {
    test(`${surface} band: the window and the next ping, before and after a ping`, async ($, on) => {
      const clock = mock.clock(on, { now: START })
      world(on)
      await $.session.start({ ...session, surface })
      await $.turn.complete(turn())
      await $.command.run(run('keepwarm', '6h'))
      const ui = await $.ui.mount({ plugin: 'cache-tax', surface, component: 'AbovePrompt', props: bandProps })
      const band = async () => (await ui.find({ type: 'Text', text: 'cache-tax' }))?.text ?? ''
      expect(await band()).toMatch(/cache-tax · warm · keepwarm 6h00m left · ping in 50m$/)
      await clock.advance(51 * MIN)
      expect(await band()).toMatch(/keepwarm 5h09m left · ping in 49m$/)
      expect(await band()).not.toMatch(/\$|tokens|last ping read/)
    })
  }

  test('status display: the same text in the status entry', { options: { display: 'status' } }, async ($, on) => {
    mock.clock(on, { now: START })
    const w = world(on)
    await $.session.start({ ...session, surface: 'terminal' })
    await $.turn.complete(turn())
    await $.command.run(run('keepwarm', '90m'))
    expect(w.status.at(-1)).toBe('cache-tax · warm · keepwarm 1h30m left · ping in 50m')
  })

  test('a ping that finds the cache gone stops with no figures in its reason', async ($, on) => {
    const clock = mock.clock(on, { now: START })
    const w = world(on, [{ read: 0, write: 200000 }])
    await $.session.start(session)
    await $.turn.complete(turn())
    await $.command.run(run('keepwarm', '6h'))
    await clock.advance(50 * MIN)
    expect(w.status.at(-1)).toBe('keepwarm stopped: the ping found the cache already gone')
  })

  test('/keepwarm status and /cache-tax keep the figures', async ($, on) => {
    const clock = mock.clock(on, { now: START })
    world(on)
    await $.session.start(session)
    await $.turn.complete(turn())
    await $.command.run(run('keepwarm', '6h'))
    await clock.advance(51 * MIN)
    expect((await $.command.run(run('keepwarm', 'status'))).text).toContain('last ping read 200k')
    expect((await $.command.run(run('cache-tax', ''))).text).toContain('cold cost   $4.01')
  })

  test('Costs in band and status on brings the figures back', { options: { showCosts: 'on' } }, async ($, on) => {
    mock.clock(on, { now: START })
    const w = world(on)
    await $.session.start(session)
    await $.turn.complete(turn())
    await $.command.run(run('keepwarm', '6h'))
    expect(w.status.at(-1)).toBe('keepwarm 6h00m left · ping in 50m · 201k tokens · 1h rewrite up to $4.01')
  })
})
