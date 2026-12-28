# Montages

A montage is a step-by-step walkthrough that proves a change does its job. Claude drives the browser through the flow, and Trellis keeps a screenshot of each state it proves, plus the commits, tickets and test runs behind them.

<!-- kicker: Making one -->
## Create a Montage

Press **Create montage** on the bar once the line is done, or on the Montage tab, or run `/trellis:montage`. Add a flow, a ticket or a commit range after the command to narrow it, like `/trellis:montage the checkout flow`. A **Create montage** check in the queue makes one when its turn comes.

Claude works out what the change was supposed to do and makes that the montage's title. Then it walks the flow in whatever browser it has: the Desktop preview pane, the Claude Browser pane, or Chrome. Before each screenshot it confirms from the page text that the state matches the caption.

Because Trellis takes each screenshot itself, the images never cost Claude any tokens. Haiku, the smallest Claude model, then checks each image against its caption. Proof that isn't a screen, like a commit, a ticket, a pull request, a file or a test run, joins as a step of its own.

A step that shows something broken stays in with a **Failed** mark. A montage that only shows the good parts doesn't prove much.

<!-- kicker: The Montage tab -->
## Reading a Montage

![A montage titled Login keeps the redirect, on step 1 of 5](../assets/trellis/montage@2x.png)

The header has the montage's title, the repo, the branch, and how many steps, flags and outputs it has. The chip on the right says **Passed** or how many steps failed. When a repo has more than one montage, a **Montage** picker under the header switches between them.

The icons next to the title do the same thing every time, whatever state the montage is in:

| Icon | What it does |
|---|---|
| Page | Opens the PDF, building it first if needed. Every montage keeps one |
| Arrow between dots | Attaches the montage to its branch's pull request. See [Attaching It](#attaching-it) |
| Broom | Scrubs names, emails and secrets out of every output. Press again to undo it |
| GIF or film | Opens the slideshow GIF or the video, whichever the montage makes |
| Three dots | Opens the menu below |

![The More menu: Rebuild montage, Insert into prompt, Clear finished captures, Delete montage](../assets/trellis/montage-more@2x.png)

- **Fix flagged steps** Sends every flagged step to Claude to fix. It only shows when a step is flagged.
- **Rebuild montage** Has Claude walk the flow again from the start.
- **Insert into prompt** Puts the montage into your prompt box as Markdown, one line per step, ready to send on or ask about.
- **Clear finished captures** Frees the disk space the screenshots take. The PDF keeps them.
- **Delete montage** Removes the montage and its PDF, after asking once.

<!-- kicker: One step at a time -->
## Stepping Through

The arrows step through the montage, and the thumbnails along the bottom jump straight to a step. A thumbnail with an X failed, and one with a flag is flagged.

Press a screenshot to open it as big as the window, where the arrows step through the montage too. If it's still too small to read, press the screenshot again or press **Actual size** to see it at full size and scroll around. The same press goes back, and Escape closes it.

![Step 1 opened big, with Actual size, the arrows and Close along the top](../assets/trellis/shot-big@2x.png)

Under each step's picture:

- **Caption** What the step proves.
- **Status line** Passed or Failed, what kind of proof it is, and its reference, like a commit's short hash.
- **Address** The page's URL when the screenshot was taken.
- **Image check** Whether Haiku agrees the screenshot shows what the caption claims, and what it saw.

<!-- kicker: Something's off -->
## Flagging a Step

Press **Add flag** under a step, write what needs fixing, and save it. The flag shows as a line you can edit or remove, and the step's thumbnail gets a flag. When you're done reviewing, **Fix flagged steps** in the menu sends them all to Claude at once.

![Step 3 failed, with a flag reading The tab is lost after an expired session](../assets/trellis/flag@2x.png)

<!-- kicker: Before you share it -->
## Scrubbing

When Trellis takes a screenshot, it also records where the sensitive things on the page sit: names, emails, phone numbers, logins, tokens and other secrets. It reads them from the live page, by field type, label and column header, and by spotting what an email or a key looks like. The screenshot itself is kept as it was. A name in the middle of a sentence, like "Signed in as Jane", isn't found, so look before you share and cover it with **Edit scrub boxes**.

Press the broom and Trellis rebuilds the PDF, the GIF and the video with those spots turned to mosaic, baked into the pixels. A box drawn over an image in a PDF still has the real image underneath, but a baked mosaic doesn't. Each block also gets noise, which prevents a mosaic of known text from being matched back to the text. Press the broom again to put the originals back.

The PDF's text gets the same care: it leaves out what the image check saw and cuts each address off after the path. Captions, flags and the QA checklist print as written. Read those before you share it.

Scrubbing needs the screenshots. Once they've been cleared, it asks you to rebuild the montage first.

![The montage scrubbed: the email field and the return path are blurred out](../assets/trellis/scrubbed@2x.png)

When it missed something or caught too much, press **Edit scrub boxes** under the step. The step opens big, with the boxes Trellis found to start from.

![The scrub box editor, with one box picked and its corner handles showing](../assets/trellis/scrub-edit@2x.png)

- **Add a box** Drag on the screenshot, or press **Add box**.
- **Move or resize** Drag a box or its corners. From the keyboard, the arrow keys move the picked box and Shift with the arrows resizes it.
- **Remove** Press **Remove box**, or Delete.
- **Save boxes** Keeps your changes for that step, and rebuilds the outputs if the montage is already scrubbed. Cancel throws them away.

<!-- kicker: Where reviewers look -->
## Attaching It

Press the attach icon, or run `/trellis attach`, and the montage goes up as one comment on its branch's pull request, with the steps and the QA checklist under it. Attach again after a change and the new one takes its place. Only a comment you posted ever gets replaced, and the montage only goes to a pull request for its own branch.

| Host | What goes up |
|---|---|
| GitLab | The PDF, and the video or GIF. Needs `glab`, signed in |
| GitHub | The video or GIF, since `gh` can't upload a PDF. Needs `gh` 2.99 or later, signed in |
| Anywhere else | Nothing. The PDF opens in its folder, ready to add yourself |

When the repo is public, or its host won't say, the first press stops and warns you that anyone may be able to open what you attach. Scrub the montage, or press again to post it as it is.

<!-- kicker: Formats -->
## GIF, Video or Pictures

A Create montage check in the queue has a format button that cycles through three settings. Pick before the montage runs.

| Setting | What you get |
|---|---|
| GIF | A slideshow GIF of the screenshots, plus the PDF. The default |
| Video | A captioned video of the whole walkthrough, a GIF of it, and the PDF. Claude records while it walks and keeps a steady pace through the flow |
| Pictures only | Just the screenshots and the PDF |

Run the **QA checklist** check from the Code toolkit and the checklist goes into the branch's montage PDF too. A tester can follow it without reading the code.

<!-- qa -->
## Questions

**Where do montages live?**

Under `~/.claude/trellis/montages/` on your machine, never in your repo. Trellis keeps the newest 10 PDFs. Screenshots stay 3 days, in case a scrub needs to rebuild from them. A montage goes when its branch is deleted. [Commands and Files](reference.md#where-files-live) has the full list.

**Does Claude see the screenshots?**

No. Trellis takes them and tells Claude the file name. Only Haiku looks at an image, to check it against its caption.

**Can Claude change code during a montage?**

It's told not to. A montage is proof, and fixes come after, through flags.
