# Tones

The Tones tab rewrites text in a tone and lets you build tones of your own. The tones come from [Shears](../shears/writing.md) and also work from `/shears:tone` in the prompt.

<!-- kicker: Quick rewrite -->
## Apply a Tone

Paste text into **Text**, pick a tone, and press **Apply tone** to have Claude rewrite it in that tone. The line under the buttons says what the picked tone is for.

![Apply a tone, with a paragraph pasted in and Deslop picked](../assets/trellis/tone-apply@2x.png)

- **Stitch with GPT** Sends the rewrite through GPT with your own Codex login, to smooth how the sentences join. Nothing goes to GPT while it's off. The ? next to it explains the same.
- **Add as a check** Puts a tone pass in the queue instead. When its turn comes, it runs on the prose the work touched.

<!-- kicker: The list -->
## The Tones

| Tone | For |
|---|---|
| Brief | A quick answer in the fewest words |
| Customer | People using what you made, trying to get unstuck |
| Deslop | Any text that reads like AI wrote it, keeping the writer's own voice |
| Executive | Leadership: business, risk, cost and dates without the code |
| Outsider | People new to the project, its names and shorthand |
| Peer | A teammate who already knows the background |
| Teaching | Someone capable learning something they'll use |

Your own tones show below the built-ins with a **Personal** chip and the tone they start from. A built-in you've changed shows **Edited**.

Each row has **Edit** and a copy button that starts a new tone from this one, plus a trash button for your own tones. On an edited built-in, that button resets it to the original instead.

<!-- kicker: Under the hood -->
## What It Catches

**What it catches** under a tone opens a table of everything Deslop scrubs, with this tone next to it. Each row says whether the tone rewrites that pattern or leaves it alone, and **Changed** marks where it differs from Deslop. **Example** shows a before and after.

![What Release notes catches, compared with Deslop](../assets/trellis/tone-catches@2x.png)

To change a tone without touching its fields, describe what you want in the box at the bottom of the table and press **Send to Claude**.

<!-- kicker: Your own -->
## Making a Tone

Press **New tone**, or press a tone's copy button to start from it. To change a built-in, press **Edit** on it.

![The tone editor for Release notes, which starts from Brief](../assets/trellis/tone-edit@2x.png)

Because a tone only keeps what it changes, any field you leave blank inherits from the tone it starts from. The greyed text in a blank field shows what it inherits. Rules and words are each one list, so writing any of your own replaces the whole list. When the tone underneath gets an update, yours picks it up.

| Field | What it sets |
|---|---|
| Name and Use it for | What the tone is called and the one line shown under Apply tone |
| Starts from | The tone it inherits from |
| Who's reading | What the reader already knows. Anything they know gets cut, anything they're missing gets explained |
| Who's talking to them | Who the text speaks as, which sets how direct, warm or formal it sounds |
| What it's doing | The job: answer, report, explain, teach, give steps, or make a case |
| How sure it sounds | How to handle what isn't certain |
| What kind of document | A status update, a how-to, a reference page, a decision or a lesson |
| How sentences connect | Clipped and standalone, or relaxed and joined |
| Rules | Hard lines the tone never crosses, one per line |
| Leaves alone | Patterns this tone lets through, like punctuation tics in a tone for team chat |
| Words it keeps as written | Words the scrub would otherwise take out, one per line |
| Stitch with GPT by default | Whether the tone always stitches with GPT, here and from `/shears:tone` |

The six voice fields, the rules and the word list each have a ? that explains them with an example. Press **Save**, and the tone lands in `~/.claude/tones/`, where `/shears:tone` finds it too.
