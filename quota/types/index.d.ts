export type Color = 'green' | 'amber' | 'red'

export type Limit = { kind: string; label: string; percent: number; resetsAt: number | null }

export type Snapshot = {
  limits: Limit[]
  contextTokens: number | null
  contextWindow: number
  contextPercent: number | null
}

export type Sample = { resetsAt: number; at: number; percent: number }

export type Baseline = { kind: string; resetsAt: number; percent: number }

export type UsageBucket = {
  kind: string
  label: string
  percent: number
  color: Color
  resetsAt: number | null
  runOutAt: number | null
}

export type UsageCache = { fetchedAt: number; buckets: UsageBucket[] }

export type Place = { dir: string; branch: string | null }

export type Row = {
  key: string
  kind: string
  label: string
  percent: number
  color: Color
  resetsAt: number | null
  windowStartAt: number | null
  runOutAt: number | null
  projectedAtReset: number | null
  burn: number | null
}

export type Alerted = { key: string; expiresAt: number }

export type StepCost = { id: string; label: string; percent: number }

export type LedgerEntry = { id: string; label: string; percent: number | null }

export type Reading = { percent: number; resetsAt: number }

export type Ledger = {
  reading: Reading | null
  running: LedgerEntry[]
  finished: StepCost[]
}

export type Prices = { typical: number | null; byLabel: Record<string, number> }

export type BudgetLimit = { kind: string; label: string; left: number; resetsAt: number | null }

export type Budget = { limits: BudgetLimit[]; prices: Prices }

export type TrellisLine = {
  phase: 'work' | 'checks' | 'done'
  steps: { id: string; label: string; text: string; state: 'next' | 'run' | 'done' | 'failed' | 'skipped' }[]
  pieces: { id: string; label: string; state: string; item: string | null }[]
}

declare module 'claude-code' {
  interface PluginState {
    trellis: {
      line: Shaped<TrellisLine>
    }
    quota: {
      ledger: Ledger
      stepCosts: StepCost[]
      budget: Budget | null
      snapshot: Snapshot | null
      samples: Sample[]
      baselines: Baseline[]
      usageCache: UsageCache | null
      place: Place | null
      tick: number
      hasReplied: boolean
    }
  }
}
