export type StepState = 'next' | 'run' | 'done' | 'failed' | 'skipped'
export type Wait = 'hold' | 'you' | 'failed' | 'stopped' | 'fill' | 'open' | 'found' | 'limit'
export type Phase = 'work' | 'checks' | 'done'

export type Step = {
  id: string
  label: string
  text: string
  command: string | null
  fills: Record<string, string>
  hold: boolean
  // The piece this check rides with; null runs on the main line once every piece is in
  piece: string | null
  // The step's own option, keyed by its feature id (motion on a montage check: gif, video, none)
  opts: Record<string, string>
  state: StepState
  turnId: string | null
  ended: boolean
  sentAt: number
  // The Pick reviews that made this one, when one did
  from: string | null
  // A move changes something; a check looks and ends with a verdict
  kind: 'move' | 'check'
  // A move that changes the code, so the passes before it are due again after it
  edits: boolean
  // Runs ahead of the work, such as a new branch
  before: boolean
  // A Fix made by Fix and recheck: the id of the check it repairs. It doesn't start a group
  repairs: string | null
  // The check again after a fix
  recheck: boolean
  // What a check said when it ended: found something or not, and whether it was waved through
  verdict: { found: boolean; note: string; anyway: boolean } | null
  // A finding a fix has taken over
  fixed: boolean
  // Words the person wrote, which can still be changed while the step waits
  own: boolean
}

// The plan limit a step would run past: why in words, and when it resets, 0 when nobody knows
export type LimitStop = { why: string; resetsAt: number }

// Part of the work, run at the same time as the others by a background agent. `item` is what that
// agent is on: 'work' or a check's id. `finished` means it was told its last check is done
export type Piece = {
  id: string
  label: string
  text: string
  lanes: string[]
  hold: boolean
  go: boolean
  state: 'next' | 'run' | 'held' | 'done' | 'failed' | 'skipped'
  agentId: string | null
  item: string | null
  finished: boolean
  report: string
  error: string
  limit: LimitStop | null
}

export type Line = {
  steps: Step[]
  pieces: Piece[]
  // The pieces are running; the main line's checks wait for all of them
  forking: boolean
  // What the pieces reported, for the main line's first check after them
  merge: string | null
  phase: Phase
  waiting: Wait | null
  error: string | null
  go: boolean
  ending: boolean
  sent: string | null
  // What the work is, for its row
  work: { text: string } | null
  // Work started from the Work box, waiting for the moves lined up before it
  pendingWork: string | null
  limit: LimitStop | null
  // The reset time of a limit the person went past, which stops nothing more until then
  passedLimit: number | null
}

export type Move = {
  id: string
  label: string
  text: string
  command: string | null
  blanks: string[]
  // Added to the line, it waits for the person before it runs
  pause: boolean
  // The toolkit's group it shows under
  group: string
  /** An icon's name or one emoji, or empty for the default */
  icon?: string
  kind: 'move' | 'check'
  // 'before' runs it ahead of the work
  at: '' | 'before'
  // The checks this move wants in front of it, which the page offers there
  wants: string[]
}

export type KitSource = 'org' | 'mine' | 'repo'

export type Kit = {
  id: string
  label: string
  about: string
  source: KitSource
  file: string
  moves: Move[]
  checks: string[]
}

export type SkillInfo = { name: string; description: string; source: string }

export type Frame = {
  id: string
  kind: 'commit' | 'ticket' | 'mr' | 'file' | 'shot' | 'note'
  ref: string
  caption: string
  ok: boolean
  detail: string
  // Where the people and credentials sat on a screenshot, in fractions of it; absent when the page
  // couldn't be read
  spots?: { x: number; y: number; w: number; h: number }[]
  // The boxes a person set by hand, which a scrub covers in place of the spots
  cover?: { x: number; y: number; w: number; h: number }[]
  // The screenshot's pixel size, so boxes can be drawn on it
  size?: { w: number; h: number } | null
}

export type Montage = {
  key: string
  title: string
  repo: string
  // The checkout it was made in; cleanup only judges its branches from there
  root?: string
  branch: string
  at: string
  updatedAt: string
  frames: Frame[]
  // The PDF, GIF and video are built with each frame's spots in mosaic
  scrubbed?: boolean
  // Boxes changed while a build ran, so it builds again once that one is done
  rescrub?: boolean
  // How the montage moves, as its check said: 'gif', 'video' or 'none'
  motion?: string
  // The built files, when they're there
  pdf?: string | null
  gif?: string | null
  video?: string | null
  // A QA checklist for the change, as Markdown, printed with it in the PDF
  qa?: string
}

// A step's role and what fills it: shears' reviewer (stock) or a skill of theirs (assigned, named in
// `use`). `ready` says shears is loaded to run it. `match` is a skill of theirs with the step's name
export type StarterStep = {
  name: string
  description: string
  skill: string
  ready: boolean
  state: 'stock' | 'assigned'
  use: string | null
  match: string | null
  byLane: Record<string, string>
}

// A tone as /shears:tone runs it: built in, personal, or a built-in the person edited. `own` is what
// their file sets, `parent` the resolved tone it inherits the rest from
export type ToneVoice = Partial<Record<'reader' | 'relationship' | 'posture' | 'uncertainty' | 'vantage' | 'stitching', string>>
// `allow` names the kinds of writing the scrub leaves alone, `words` the words it keeps as written
export type BarLane = { id: string; title: string; status: string; tone: 'neutral' | 'info' | 'success' | 'warning' | 'critical'; note: string; askedAt: number | null; isWaiting: boolean }
export type ToneFields = { label: string; about: string; voice: ToneVoice; rules: string[]; stitch: boolean; allow: string[]; words: string[] }
export type Tone = ToneFields & {
  id: string
  source: 'builtIn' | 'personal' | 'edited'
  from: string | null
  own: (Partial<Omit<ToneFields, 'voice'>> & { voice: ToneVoice; from?: string }) | null
  parent: ToneFields | null
}

export type Notice = { id: number; text: string; tone: 'neutral' | 'info' | 'success' | 'warning' | 'critical' }

export type Job = {
  id: string
  kind: string
  // What the job is about, such as a montage's key
  ref: string
  label: string
  state: 'running' | 'done' | 'failed' | 'cancelled'
  done: number
  total: number
  note: string
  startedAt: number
  endedAt: number
}

export type View = {
  active: boolean
  hidden: boolean
  montage: string | null
  busy: boolean
  notice: Notice | null
  at: { repo: string; branch: string } | null
  motion: 'gif' | 'video' | 'none' | null
}

export type Work = {
  touched: string[]
  suggests: Record<string, string[]>
  root: string
  icon: string | null
  pergolaIcon: string | null
  helpIcon: string | null
}

declare module 'claude-code' {
  interface PluginState {
    trellis: {
      line: Shaped<Line>
      view: Shaped<View>
      kits: Shaped<Kit[]>
      skills: Shaped<SkillInfo[]>
      montages: Shaped<Montage[]>
      steps: Shaped<StarterStep[]>
      tones: Shaped<Tone[]>
      work: Shaped<Work>
      jobs: Shaped<Job[]>
      door: Shaped<{ port: number; token: string } | null>
      lanes: Shaped<BarLane[] | null>
      words: Shaped<{ told: 'pergola' | 'lane' | null; held: string[]; owed: string | null }>
    }
  }
}
