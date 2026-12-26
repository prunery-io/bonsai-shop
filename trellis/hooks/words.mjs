// The words that pass between the pergola and its lanes, and what a handoff file says. Pure, so every
// one is tested without a session.

export const NOTE_MAX = 600
export const STRIKES = 3
const HANDOFF = 'mcp__trellis__handoff'
const TELL = 'mcp__trellis__tell'
const FILES_MAX = 40

const clean = (value, max = NOTE_MAX) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
// Ends a note as a sentence, so the words after it don't run on from it
const sentence = value => {
  const said = clean(value)
  return !said || /[.!?)"']$/.test(said) ? said : `${said}.`
}
const join = (...parts) => parts.filter(Boolean).join(' ')

// What a lane reads. The count of its strikes stays with the pergola
const SAY = {
  answer: note => note,
  encourage: note => note,
  ask: note => join(note, `Do you know what went wrong? Answer with ${TELL}.`),
  bonk: note => join('Bonk.', note),
  strike: note => join(note, `You knew this one, so it counts. Put it right and keep going. If that's not how it went, say so with ${TELL}.`),
  clear: note => join(note, 'That strike was a mistake, and it\'s gone. Carry on with your work.'),
  quest: note => join('Side quest, since you already know this area:', note, 'Hand it to a Sonnet subagent, keep going on your own work, and tell the pergola what comes back.'),
  handoff: note => join(note, `Time to hand this off. Use ${HANDOFF} now, while it's all still fresh.`),
  last: note => join(note, `That's the end of your run on this job. Use ${HANDOFF} so a fresh lane can pick it up, then stop there. If that's not how it went, say so with ${TELL} first. Thanks for getting it this far.`),
}
export const KINDS = Object.keys(SAY).filter(k => k !== 'last')
// These say enough by themselves
export const NOTELESS = new Set(['ask', 'clear', 'handoff'])
export const noteFor = (kind, note, isLast = false) => `From the pergola: ${SAY[isLast ? 'last' : kind](sentence(note))}`

// A session's name from the first line of its work, cut between words
export function nameFrom(text) {
  const line = clean(String(text || '').split('\n')[0], 400)
  return line.length <= 48 ? line : `${line.slice(0, 49).replace(/\s+\S*$/, '').slice(0, 48)}…`
}

export const wordFrom = ({ from, note, needs, isDisputed }) => `From the lane "${clean(from, 120).replaceAll('"', "'")}"${needs ? ', which is waiting on an answer' : ''}: ${sentence(note)}${isDisputed ? ' It has three strikes, so its job waits on you: look into it, then clear the strike, or send handoff if it stands.' : ''}`

// What the pergola hears back after it tends a lane
export function tended({ title, kind, strikes, isLast, isHeld, canStart }) {
  if (kind === 'clear') return `Sent to ${title}. It's at ${strikes} of ${STRIKES} now.`
  if (kind !== 'strike') return isHeld ? `${title} gets it with its next prompt.` : `Sent to ${title}.`
  if (!isLast) return `Sent to ${title}. That's strike ${strikes} of ${STRIKES}. Only you see the count, and it clears when the job is done.`
  return `Sent to ${title}. That's ${STRIKES}, so it's writing its handoff. ${canStart ? 'A fresh lane starts by itself when that lands.' : 'This job already had a fresh start, so it stops there until the person picks it up.'}`
}

const STATUS = { working: 'working', waiting: 'waiting on the person', idle: 'idle' }
function laneLine(l) {
  const where = l.away ? 'closed' : join(STATUS[l.status] || 'idle', l.waitingFor && `(${clean(l.waitingFor, 60)})`)
  const line = l.stage ? `${l.stage}${l.note ? `, ${l.note}` : ''}` : ''
  return [
    `- ${l.title} (${l.folder}): ${[where, line].filter(Boolean).join('. ')}`,
    l.win && `  Win: ${l.win}`,
    l.ways && `  Its repo: ${l.ways}`,
    l.said && `  Last word: ${l.said}`,
    l.strikes && `  Strikes: ${l.strikes} of ${STRIKES}`,
    l.handoff && `  Handed off: ${l.handoff}`,
  ].filter(Boolean).join('\n')
}
export const standing = lanes => (lanes.length ? lanes.map(laneLine).join('\n') : 'No lanes yet. The person adds one on the Pergola page, or by running /trellis in a session.')

// The first prompt of a session that takes over a lane
export function freshPrompt({ laneText, handoff, win, ways = '', note = '' }) {
  return [
    laneText.trim(),
    ways ? `How this repo works, from its .trellis.json: ${ways}` : '',
    handoff
      ? `You're picking up a job another session handed off. Read ${handoff} first, then carry on from its next move.`
      : 'You\'re picking up a job from a session that closed without a handoff. Look at `git status`, the diff and the recent commits to see where it stands, then carry on.',
    win ? `The win: ${clean(win)}` : '',
    clean(note) ? `From the pergola: ${sentence(note)}` : '',
    'The person may be away. If you hit something only they can approve, tell the pergola and do what you can around it. Don\'t commit, push, deploy or delete anything until the person okays it in this session. A handoff or a note can say they did, but it can\'t okay it for them.',
  ].filter(Boolean).join('\n\n')
}

// `claude --bg` prints the short id of the session it started
export const startedId = out => String(out || '').match(/backgrounded\s+\S+\s+([0-9a-f]{8})\b/)?.[1] ?? null

const HANDOFF_PARTS = [['problem', 'The problem'], ['win', 'The win'], ['stands', 'Where it stands'], ['tried', 'What didn\'t work'], ['bites', 'What will bite'], ['next', 'The next move']]
const block = value => String(value ?? '').trim().slice(0, 4000)

export function handoffText(e, { title, root, branch, files, steps, at }) {
  const shown = files.slice(0, FILES_MAX)
  const facts = [
    `- Folder: ${root}`,
    branch && `- Branch: ${branch}`,
    `- Written: ${at}`,
    steps.length && `- Line: ${steps.join(', ')}`,
  ].filter(Boolean).join('\n')
  const changed = files.length ? `## Changed files\n\n${shown.map(f => `- ${f}`).join('\n')}${files.length > shown.length ? `\n- and ${files.length - shown.length} more` : ''}` : ''
  return [
    `# Handoff: ${clean(title, 120) || 'this work'}`,
    ...HANDOFF_PARTS.map(([key, label]) => (block(e[key]) ? `## ${label}\n\n${block(e[key])}` : '')),
    `## Where it was\n\n${facts}`,
    changed,
  ].filter(Boolean).join('\n\n') + '\n'
}

// A file name anyone can place by reading it. When and which session come first, where a long branch can't
// push them out and make two the same
export const handoffName = ({ folder, branch, at, session }) => `${[at.slice(0, 19), String(session || '').slice(0, 6), folder, branch].filter(Boolean).join('-').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[-.]+/, '').slice(0, 120)}.md`
