/**
 * What the zenwav fork changes from karanb192/cache-tax, as two `userConfig` options whose defaults are the fork's
 * behaviour. register.ts reads them at a few single lines, each marked `zenwav fork`, so a merge from upstream
 * rarely meets a change of the fork's. FORK.md lists those lines.
 *
 * Both set to "on" give upstream's behaviour exactly, which is how tests/upstream-mode.ts runs upstream's tests.
 */
export type Fork = {
  /** The cold-send guard: asking before a prompt into a cold cache, or logging its price. Off by default. */
  guard: boolean
  /** Token counts and dollar figures in the band, the status entry and the cold-write note. Off by default. */
  costs: boolean
}

/** The options in force, set by `readFork` each time the module registers. */
export const fork: Fork = { guard: false, costs: false }

/** Reads the fork's options: "on" brings back upstream's behaviour, anything else keeps the fork's. */
export function readFork(options: Readonly<Record<string, unknown>> | undefined): Fork {
  fork.guard = options?.coldSendGuard === 'on'
  fork.costs = options?.showCosts === 'on'
  return fork
}
