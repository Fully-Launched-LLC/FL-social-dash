---
name: client-notes
description: Read what a small business client tells us - a note on a video they dropped in their Ideas tab, an idea they submitted (with its inspiration video), review comments on an edit, a change request on a card - and turn it into action - the post date they asked for (with the weekday checked against the date), exactly what to change in the edit, the tone they want, and what goes into next month's plan. Use whenever a client note, dropped video, submitted idea or review feedback comes in, before editing a client-dropped video, and before planning a month.
---

# client-notes

Tait, 2026-12-17: "I need the AI to get good at reading the notes and the
feedback from the customer." The owner's notes are short, casual and
sometimes contradict themselves. Our job is to understand what they
**mean**, do it, and tell them plainly what we did. Keep it simple for
them: they should never have to explain twice.

## Where notes come from

| Where | Field | What happens |
|---|---|---|
| Ideas tab → **Drop a video** + "Leave a note" | the card's `editor_brief.clientNote` (`editor_brief.source` = `random_dump`) | the bridge reads the date (below) and sets the post date; the editor edits to the note |
| Ideas tab → **Write an idea** (+ "Is there a video that inspired you?" link) | `social_ideas` (`source` = `client`, the link in `links`) | goes into the **next** month's plan, the link becomes the card's example video (`small-biz-plan`) |
| Reviewing an edit (comments at a moment or on the whole video) | `social_video_comments`, the card's `note` | the next cut fixes exactly those things (`bridge.py card get`, the edit job lists them) |
| Requesting changes on a card before filming | the card's `note` | the Writer fixes exactly what they asked, keeps the rest |

## Read every note for four things

1. **When**: a post date or day ("Saturday January 31st", "this Friday",
   "1/9", "the 3rd", "before Valentine's Day", "next week").
2. **What to change**: each concrete request on its own line ("add my
   logo at the end", "cut the part where I sneeze", "use a calmer song").
3. **Tone / feel**: words about how it should feel ("fun", "calm",
   "not salesy", "like my last one").
4. **Anything for later**: ideas, preferences, things they never want
   shown. These go to the next plan and the client's files.

Then: anything unclear gets **one** short question back (through Tait),
never a guess that changes their video.

## Dates: the date wins, then say so

The bridge does this automatically for dropped videos
(`bridge/small_biz.py`, `note_post_date`): it reads the date, sets
`post_date`, sets the edit due 7 days before (sooner when the date is
close), saves what it read in `editor_brief.clientNoteDate` and a line
for the client in `editor_brief.clientNoteReply`, and texts Tait when
something's off.

- **Weekday and date disagree** (Tait's example: "Saturday, January 31st";
  January 31, 2027 is a **Sunday**): plan the **date**, and tell the
  client: "January 31 is a Sunday, so we planned it for Sunday January 31.
  If you meant Saturday January 30, just tell us." Flag it to Tait.
- **No year**: the next time that date comes around.
- **A weekday alone** ("post this Friday"): the coming one.
- **"Next week", "before Valentine's Day", "around the holidays"**: the
  bridge doesn't guess these. You pick a sensible day in that window, set
  it with the operator's Edit form, and say which day you chose.
- **A date that has passed, or too close to edit**: plan it as soon as
  the edit can be done, and tell Tait.
- Check the weekday yourself every time you write a date to a client
  (`python3 -c "import datetime; print(datetime.date(2027,1,31).strftime('%A'))"`).

## Turning a note into the edit

Write the edit brief in this order, in plain words:
1. **Post on:** the date (and the weekday).
2. **Must do:** each concrete request, one per line, exactly as asked.
3. **Feel:** their tone words, translated into editing choices ("calm" →
   slower cuts, soft music, no zooms).
4. **Leave alone:** everything they didn't mention stays as the editing
   guidelines say.

For B-roll always keep text on screen. Use their words for the on-screen
text when the note gives any.

## Examples

**Note:** "Hey, I'd really love to post this on Saturday, January 31st. Can
you make it fun and put the price of the lavender bar at the end?"
- When: January 31, 2027 (a Sunday; they said Saturday) → planned Sunday
  Jan 31, client told, Tait flagged.
- Change: price of the lavender bar at the end → **we don't know the price**
  (never invent): ask, "What's the lavender bar's price?"
- Feel: fun → upbeat song, quicker cuts.

**Note:** "this is me at the market lol, post whenever"
- When: no date → normal schedule (the bridge leaves the date).
- Change: none. Feel: casual. Later: they go to a market → add "market
  day" event cards to the next plan.

**Review comment at 0:12:** "my hands look weird here, can we use the
other clip" → swap that shot for another clip from the same card's
footage; nothing else changes.

**Idea:** "I want to make a video about the time my daughter's eczema
cleared up" + inspiration link → next month: a talking head, question
"What happened when your daughter started using your soap?", the link as
the example. Health claims stay in their words, no medical promises.

## Keep learning

After each batch, add one line per real preference to the client's
`clients/<slug>/team-room/feedback-log.md` (what they asked, why if they
said, what we changed). When the same kind of note comes twice, it's a
rule for that client: add it to their editing guidelines or brain.md
(through Tait, `content-growth`).
