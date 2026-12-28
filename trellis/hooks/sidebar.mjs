// What Trellis asks of Claude Desktop about this session: its id and title there, its place on the
// left, and bringing another session up. A surface without these tools just does less.
//
// A session only ever moves itself. Desktop can ask the person before one session moves another

const SECTION = 'Pergola'
// Sorts ahead of a name that starts with a letter or a number, which puts the pergola on top
export const PERGOLA_TITLE = '★ Pergola'

const textOf = result => (result?.content || []).map(c => c.text || '').join(' ')

async function ask($, server, tool, args) {
  try {
    const result = await $.mcp.call(server, tool, args)
    return result.isError ? null : textOf(result)
  } catch {
    return null
  }
}

const field = (text, key) => text?.match(new RegExp(`"${key}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`))?.[1]

export async function self($) {
  const text = await ask($, 'ccd_session_mgmt', 'get_session', { session_id: 'self' })
  if (!text) return { desktopId: null, title: '', section: null }
  let title = ''
  try {
    title = JSON.parse(`"${field(text, 'title') ?? ''}"`)
  } catch {
    title = ''
  }
  const group = text.match(/"group"\s*:\s*\{[^}]*\}/)?.[0]
  return { desktopId: field(text, 'sessionId') ?? null, title, section: group ? field(group, 'id') ?? null : null }
}

// Whether Desktop says a session was deleted or archived. Any other trouble reads as no
export async function isGone($, desktopId) {
  try {
    const result = await $.mcp.call('ccd_session_mgmt', 'get_session', { session_id: desktopId })
    const text = textOf(result)
    return result.isError ? text.includes(`Session ${desktopId} not found`) : /"isArchived"\s*:\s*true/.test(text)
  } catch {
    return false
  }
}

// A session opened with /trellis is called Trellis by Desktop. Its work says more, so it takes that name.
// Answers the title it has now, or nothing while it's too soon to tell. Any other title is left alone, and
// `makeName` only runs for this one
const FROM_COMMAND = 'Trellis'
export async function nameSelf($, makeName) {
  const { desktopId, title } = await self($)
  if (!desktopId || !title) return null
  if (title !== FROM_COMMAND) return title
  const name = await makeName()
  // The person may have named it meanwhile
  const now = (await self($)).title
  if (now !== FROM_COMMAND) return now || null
  return (await ask($, 'ccd_session_mgmt', 'set_session_title', { session_id: 'self', title: name })) === null ? null : name
}

// Files this session under Pergola and says where it was before
export async function fileIn($, title = null) {
  const was = await self($)
  if (!was.desktopId) return null
  const id = field(await ask($, 'ccd_sidebar', 'create_section', { name: SECTION }), 'id')
  if (!id) return null
  if (title && was.title !== title) await ask($, 'ccd_session_mgmt', 'set_session_title', { session_id: 'self', title })
  await ask($, 'ccd_sidebar', 'move_sessions', { session_ids: ['self'], section_id: id })
  await ask($, 'ccd_sidebar', 'set_view', { section_id: id, sort_by: 'alpha', ascending: true })
  // Already filed, as after a restart: where it was before is already known
  return was.section === id ? null : { section: was.section, title: was.title }
}

export async function fileOut($, home) {
  if (home?.title && (await self($)).title === PERGOLA_TITLE) await ask($, 'ccd_session_mgmt', 'set_session_title', { session_id: 'self', title: home.title })
  const back = await ask($, 'ccd_sidebar', 'move_sessions', { session_ids: ['self'], section_id: home?.section || 'sessions' })
  // The section it came from is gone
  if (back === null && home?.section) await ask($, 'ccd_sidebar', 'move_sessions', { session_ids: ['self'], section_id: 'sessions' })
}

export async function bringUp($, desktopId) {
  let result
  try {
    result = await $.mcp.call('ccd_window', 'open_session_in', { session_id: desktopId, target: 'focus' })
  } catch {
    throw new Error('Only Claude Desktop can open that')
  }
  if (result.isError) throw new Error(textOf(result) || "Claude Desktop didn't open it")
}
