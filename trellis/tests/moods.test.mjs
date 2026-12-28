// The mark beside an update, from the words lanes really use.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { moodOf } from '../hooks/moods.mjs'

const each = (mood, lines) => test(`Reads as ${mood || 'nothing special'}`, () => { for (const line of lines) assert.equal(moodOf(line), mood, line) })

each('good', ['both fixed and passing', "worktree's up", 'all seven pass', 'The clean copy came together with no conflicts', 'Found seven, all fixed', 'Confirmed: the test fails without the fix and passes with it', 'web looks right in Spanish: nothing clipped', 'the re-import made zero duplicates and the picture landed', 'Ready to ship, on your word', 'The signup walk passed every check, including the email one that failed before'])
each('checkpoint', ['Pushed as 1a2b3c4d, and the zip\'s up', 'The invite page is live', 'Shipped: Refunds land the same day'])
each('snag', ['good thing i checked, because both went off script', 'my flags were in the wrong order', 'found one real hole, fixing it now', "those finished in seconds with no results at all, so i don't trust that", 'same two tests, same code: pass, pass, fail', "it printed a blank where it says clean, so i'm not calling that a pass until i see it", 'not properly, no', 'Snag: the iPhone build is slow'])
each('', ['', 'on it', 'one copy now. writing the command', 'Still working through the tests', 'not finished: two builds are still running', 'phone builds are running, then i\'m done', 'the shell passed the file list as one name', 'Reading the edits, starting where a bug costs the most', "Cleanup's done, and the full checks are running on it now"])

test('Work that is not finished is neither good news nor a snag, whatever it names as left', () => {
  for (const said of ["Not finished: the build hasn't passed yet, and the broken test is left", 'Not done: the fix is in and the docs are left']) assert.equal(moodOf(said), '')
})
