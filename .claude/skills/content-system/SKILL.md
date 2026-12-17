---
name: content-system
description: Tait's whole AI social media system, start to finish, from one command. Small local businesses (Tait, 2026-12-17) get Part C - Format Fit, then a month of 2 talking heads + 2 B-roll + 2 carousels a week (small-biz-plan), with client notes read by client-notes. "New client: <name>, <website>, <industry>, <call transcript>" sets the client up, learns the industry and writes their voice memo questions. "Build content for <client>" (after their voice memo transcript is in) runs research, builds the three documents (Identity, Customer Data, Research) and turns them into content ideas with hook, outline, script and a question to ask, ready for the calendar. Also "add viral scripts" and "status of <client>". Use whenever Tait starts a new client, sends a voice memo transcript, asks for content for a client, or asks where a client is in the process.
---

# content-system

The one place the whole system runs from. Tait types one of the commands
below; this skill runs every step in order, using the other skills, and
stops only at the two places a human has to decide (his review of the
documents, and his pick of ideas for the calendar).

**The direction (Tait, 2026-12-17).** Fully Social is a $300 to $500 a
month service that helps small local businesses become known in their
local community by sharing their story. **Consistency, not virality.** Each
business client gets **6 posts a week: 2 talking heads, 2 B-roll (always
text on screen; the slot can be a skit or fun video) and 2 carousels**,
films the month in about 2 hours, reviews it in about 2 hours and posts it
themselves. Where older steps below talk about viral scripts, outliers or
retention tricks, they're optional tools for packaging, never the goal;
this direction wins where they conflict. Tait wants to be hands-off: the
plan comes from the system and the client's own answers.

The rules of CLAUDE.md hold the whole way: substance only from the client's
own words, research decides packaging only, never invent a fact, no em
dashes, Tait approves before anything reaches the client.

## The commands

| Tait types | What runs |
|---|---|
| **New client:** name, website, industry, call transcript (optional), contact name and email | Part A: steps 1 to 4 |
| **Build content for <client>** (with the voice memo transcript pasted, or "it's in the dashboard") | Part B: steps 5 to 10 |
| **More content for <client>** | Steps 6 (refresh research if older than 30 days), 9 and 10 (a business client: Part C) |
| **Plan <client>'s month** / **first week for <client>** (a business) | Part C |
| A client note, dropped video or review feedback | the `client-notes` skill |
| **Add viral scripts** | the `viral-script-library` skill |
| **Status of <client>** | the checklist below, filled in from the files |

If Tait's message fits one of these loosely ("new client Grad Gig, here's
the site"), run it. Ask only for what's missing and needed (a website or
industry for a new client; which client).

## Part A: a new client

**1. Intake.** Make `clients/<slug>/` with `brain.md` (the facts Tait gave:
name, website, industry, contact; everything else `[pending]`). Save a call
transcript verbatim as `sources/YYYY-MM-DD-<who>-call.md`. Save the
website's own words (the `WebFetch` tool, home, about and services pages) as
`sources/YYYY-MM-DD-website-copy.md`, quoted, with the URLs.
Then the dashboard and Drive, from `client-onboarding` ("Before the order:
the client's Drive folders"): the Drive folders, then Tait adds the client
on the operator dashboard (Clients → + New client) with the folder links.
Creating the client sends the invite if "Send their portal invite now" is
on: tell Tait to turn it **off** until step 4 is done, so the client sees
their own questions.

**2. Industry primer** → skill `industry-primer`. What Claude needs to
know about the industry before asking a single question.

**3. Voice memo questions** → skill `voice-memo-questions`. 25 to 30
questions in five parts: their voice, their ideal customer in depth, their
unique solutions, their stories, their offer.

**4. Put the questions on their onboarding page and invite them.** Show
Tait the questions. When he's happy, they go on the operator dashboard:
Clients → **Onboarding** → *Their voice memo questions* → paste → *Save
their questions* (or Claude does it in Tait's signed-in Chrome, if he asks).
Then **Invite to portal**. The client records the voice memo on that page.

Tell Tait what happens next: the client's voice memo arrives on the
Onboarding panel; he transcribes it by hand and pastes the transcript in
the transcript box there (or into chat), then says **Build content for
<client>**.

## Part B: build content (after the voice memo)

**5. Save the transcript.** Verbatim, as
`sources/YYYY-MM-DD-<who>-voice-memo.md` (from chat, or read from the
Onboarding panel's transcript in Tait's signed-in Chrome:
`social_client_onboarding.transcript`). Never tidy it. Ask who is speaking
if it's unclear.

**6. Research** → skill `research-doc`. Apify (Instagram, TikTok, Facebook,
YouTube across industries, Reddit questions), format breakdowns, the 10
best-fitting frameworks from the viral script library. Can run while 7 and
8 are being built.

**7. Customer Data** → skill `customer-data-doc` (unchanged: its format is
Tait's and stays exactly as it is). Its hooks at the top are built from the
pains, dreams, fears and practical goals.

**8. Identity** → skill `identity-doc`. Who they are, what they sell, the
3-3-3, the voice profile, the story bank.

**9. Tait's review (the human gate).** Give him the three Google Doc links
and the short list of everything marked **[pending]**, **[To confirm]** or
**Needs from you**. Wait for his OK or his fixes. Nothing becomes content
before this.

**10. Content ideas** → skill `content-engine`. Tait sends a voice memo of
his own ideas; each one is saved word for word in the ideas database
(`sources/ideas.md`), then paired with the outlier format from Research that
fits it best and written up with hook, outline, script (length set by the
format) and the question to ask. They go onto the client's **Content
Ideas** board (operator only); Tait edits them there and drags the ones he
wants filmed to **Sent to client**.

**10b. Personal brands: a month of content cards** (Tait, 2026-11-04; Matteo
Warren, Elias O'Neill, Luke Bothun, Tait Allen). From the voice memo, one
month at a time, on the 5 weekdays only (Mon to Fri, about 20 days):

- **20 video cards**, one per weekday, posting on LinkedIn, Facebook and
  Instagram. Each: the idea, hook, script, outline and the question to
  answer on camera (the client films it themselves), as in step 10.
- **20 LinkedIn copy posts**, one per weekday. Each is written in full in
  the client's voice (the identity doc's voice profile, their own words
  from the memo; never invented facts, `[MATTEO: …]` placeholders where a
  detail is missing). Each has the idea (one line, shown at the top of the
  card), **three example hooks**, and the post itself.

Write them to `clients/<slug>/concepts/<YYYY-MM>-cards.json` (a list; each
item `{"type": "video" | "linkedin_post", "title", "post_date", "idea", ...}`:
videos add `"format", "hook", "script", "outline", "camera_questions",
"filming_instructions"`, plus `"example_url"` (a link, or a list of links, to
the reel it should look like: the outlier it was built from; the client,
editor and Tait get a **Watch the example** button. Tait, 2026-12-07) and
`"post_time"` ("08:00"); LinkedIn posts add `"hooks": [3], "post"`), then
`python3 bridge/bridge.py cards add --client <slug> --file <that file>`. It
checks every card before adding any, sets film-by P-10 and edit-by P-7 on
videos, and puts all 40 in **My desk → Scripts to review**. Tait reads them
there and clicks **Approve all** (or approves / sends back one by one); only
then does the client see them.

The client then: on a video, **Approve** or **Request changes**, films it
and uploads the footage on the same card (editing, Tait's review, their
review or opt-out as usual). On a LinkedIn post: reads the idea and hooks,
edits the post in the box, adds a photo from their camera roll, and
**Approve post** (straight to Content to post) or **Reject the idea** (with
a note, back to Scripting: write a new one). Tait copies it from **Content
to post** and marks it posted (posting stays manual).

## Part C: a small business month (Tait, 2026-12-17)

For every business client (not the personal brands, which keep 10b). After
step 9 (Tait's OK on the documents):

**11. Format Fit** → skill `format-fit`. From their Filming answers, camera
comfort, time, who films, how visual the work is and their inspiration:
the recommended weekly split (default 2 talking heads, 2 B-roll, 2
carousels), why, and the filming plan, in
`clients/<slug>/team-room/format-fit.md` (private) and on the Content
research document. A recommendation; Tait can overrule it.

**12. The month** → skill `small-biz-plan`. `bridge.py plan slots --client
<slug> --month YYYY-MM` gives every post date and its kind; the client's
own ideas (Ideas tab) go first; talking heads get a question, hook,
outline and short script in their words; B-roll gets 5 to 7 simple clips
and its on-screen text plus an example video; carousels get slides that
each name their photo (onboarding photos first, a `photos` card on To Film
for the rest); every card has a filming group so the month is one or two
sessions. One JSON → `bridge.py cards add` → Tait's **Scripts to review**
(Approve all). Each month after that, the bridge asks for it on the 10th.

**13. Notes and feedback** → skill `client-notes`. A video dropped with a
note gets its post date from the note (the bridge does it; date and
weekday checked) and is edited to the note; review comments are fixed
exactly; ideas and preferences go into the next month.

**After filming and posting:** the feedback loop (Apify reading the
client's own post views every 30 days) isn't built yet; Tait decided to set
it up later.

## Status of a client

Check the files and report in this order, one line each, ✓ or what's next:

1. `brain.md` · 2. `research/industry-primer.md` · 3.
`sources/voice-memo-questions.md` and on the dashboard · 4. invited ·
5. a `*-voice-memo.md` in `sources/` · 6. `research/content-research.md`
updated this month · 7. `sources/customer-data.md` · 8.
`sources/identity.md` · 9. Tait's OK (in `brain.md`, "Documents approved
<date>") · 10. `concepts/content-ideas.md`, and how many are on the
calendar.

## Where everything lives

| What | Repo (public on GitHub) | Google Doc (on the client's portal) |
|---|---|---|
| Industry primer | `research/industry-primer.md` | part of Research |
| Voice memo questions | `sources/voice-memo-questions.md` | the onboarding Questions page |
| Customer Data | `sources/customer-data.md` | `<Client>: Customer Data` |
| Identity | `sources/identity.md` (built from `offer.md`, `positioning.md`, `voice.md`, `story-bank.md`) | `<Client>: Identity` |
| Research | `research/content-research.md` | `<Client>: Content Research` |
| Content ideas | `concepts/content-ideas.md` | `<Client>: Content Ideas` |
| Outlier lists (Tait only) | `research/private/` (gitignored) | private, Drive → Operator Only |
| Viral script library (Tait only) | `library/` (gitignored cache) | private, Drive → Operator Only → Viral Script Library |

The repo is **public**: never commit anything Tait wants private (outlier
lists, the viral script library, anything a client asked to keep private).

## Finish every run

- `grep -c '—'` is 0 on every file you wrote.
- Commit on a branch (never `main`); push and open a PR only when Tait asks.
- Report in plain words: what was made (with links), what's pending and
  who it's waiting on, and the one thing Tait does next.
