// zenwav fork: upstream's tests import `test` from here instead of 'claude-code/testing', which is the fork's one
// change to tests/register.test.ts. Every one of them then runs with both fork options on, so it checks upstream's
// behaviour exactly, and a test's own options still win. The fork's own behaviour is checked in tests/fork.test.ts.
import { test as kitTest } from 'claude-code/testing'
import type { TestOptions, TestRest } from 'claude-code/testing'

const UPSTREAM = { coldSendGuard: 'on', showCosts: 'on' } as const

export const test = (name: string, ...rest: TestRest): void => {
  const [given, body] = rest.length === 2 ? rest : [{} as TestOptions, rest[0]]
  kitTest(name, { ...given, options: { ...UPSTREAM, ...given.options } }, body)
}
