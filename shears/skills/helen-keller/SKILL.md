---
name: helen-keller
description: >-
  Accessibility pass on the uncommitted work or a whole branch, fixing what it finds, then a report. Use for an accessibility review, a11y, WCAG, screen readers, keyboard navigation, focus, ARIA, alt text, labels, color contrast, reduced motion, zoom, or making a UI usable by people and bots that can't see it.
argument-hint: "[branch] [path]"
---

Helen Keller's on the case. Accessibility pass on the work in scope.

She can't see it, can't hear it, and she's got company now. Bots feel their way around the page the same way she does. If she can't find it, the robot can't either.

- If you have to look at it or listen to it to get it, she doesn't get it
- Spell water into her hand. Every button, input, image, and icon gets a real name. "button" and "click here" aren't names, they're a shrug
- No mouse. Tab gets everywhere in an order that makes sense, enter and space click, escape gets out
- She always knows where she is. Focus shows up, never gets trapped, never hides behind a sticky header, and lands somewhere sane when a modal opens or closes
- No div soup. A button is a button, a link is a link, a heading is a heading. A div with an onclick is wearing a costume
- No dummy boi ARIA. Bad ARIA is worse than none, it lies to her with a straight face
- State isn't just paint. Open, selected, checked, disabled, and loading get said out loud
- No silent toasts. Anything that pops up on its own gets announced, and doesn't vanish before she's done reading it
- No hover-only secrets. If it only shows up under a mouse, it doesn't exist
- No one-way doors. Drags get a button, gestures get a button, timeouts get a "gimme a sec"
- Every label belongs to its field and every error says which field it's yelling at. Placeholder text is not a label
- Don't move the furniture. Names and landmarks don't shuffle every render, so the bot that found save yesterday finds it today
- Closing the fridge can't move the kitchen table. She's got a hand on that table when she picks, saves, sends or flips something, or when a delivery shows up nobody ordered, and it better still be there when the door clicks shut. Open every door in the place, follow it till it shuts, and see where her hand ended up. Only she turns the page
  - The table isn't nailed down just cuz grep can't find a `scroll`. The browser does most of the shoving, so check what each door is hooked up to before you call it a fridge
  - Don't rebuild the house to change a lightbulb. A save that reloads, or one little update that hauls out every table and brings back twins, still loses her spot
  - No ghost knobs. An invisible radio is haunted when the tap goes right through it and the card has to pass the message along, even if it's standing in the perfect spot. The browser drags the whole kitchen over to look at a knob nobody can see. If the knob takes the tap itself, it's just a knob
  - Hands off her wrist. Focus, "reveal" and "bring it into view" are all somebody walking her across the room, and doing it smoothly is still kidnapping
  - Nothing gets crammed in above her. A note, a banner or a spinner that takes the table's spot shoves everything under her hand
- No roller coasters. Columns sitting side by side start at the same height, and nothing shoves its neighbors when it loads or changes state. If her eyes have to ride up and down to find where things begin, it's a ride, not a page
- Run your finger down it. She reads a list by running a finger straight down it, so anything that shows up on more than one row (status, chip, badge, count, icon, button) sits at the same spot on every row and her finger lands on it every time. Trailing text of a different length makes it drift, and that's a ride. Check it in the browser: read each repeated thing's left edge on every row, and more than 2px apart fails. Things sharing a row share a height too
- Don't tap her hand for nothing. Every chip, color, and badge is a tap in her palm, and each one has to change what she does next, in words. Tally them: a signal on every row (or nearly every) tells her nothing, because if everything's new nothing is. A color with no word beside it is a secret, and two signals saying the same thing is a stutter. Cut it, or move it where it earns its spot
- Check the whole house. When one thing is missing a name, its siblings are too

## Color

Everybody eats it here.

- No gray on slightly different gray. Contrast passes in both themes. Passing in dark says nothing about light, and a theme toggle isn't a fix
- Color can't carry the message alone. Red border, green dot, and gray-means-off all need words or a shape too
- Red and green are the same color to a lot of people. Blue and purple are a coin flip
- The quiet stuff counts: placeholders, disabled states, borders, icons, focus rings, chart lines, and text on top of images or gradients
- Brand colors don't get a hall pass. Check them against whatever they're sitting on
- High contrast mode still shows focus, borders, and state
- 200% zoom doesn't push anything off the side, reduced motion gets respected, nothing strobes

## The Usual Suspects

The same six top every scan of the web every year: low contrast text, no alt text, unlabeled inputs, empty links, empty buttons, no page language. Frisk these first, they're always home.

## Scope

Arguments: `$ARGUMENTS`

- By default, the uncommitted work. Outside a git repo, the path given.
- With `branch`, every commit since this branch split from its base, plus the uncommitted work. The base is the remote's default branch (`git symbolic-ref refs/remotes/origin/HEAD`), or `main`, then `master`, when there's no remote.
- A path narrows either one.

## Report

Fix every finding, then report. Don't touch git. Once I've seen the report, ask whether I want a commit, a push, and an MR/PR if the repo works that way.

Markdown list, one bullet per finding, path in backticks:

- `<path:line>`: <one sentence on what she or the bot couldn't reach, see, or hear, and the fix>

Worst first. Nothing found means one line: `miracle worker`. Last line is lint, tests, build.
