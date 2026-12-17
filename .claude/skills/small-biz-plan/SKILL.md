---
name: small-biz-plan
description: Plan a small business client's whole month of content in the 2/2/2 mix (Tait, 2026-12-17) - per week 2 talking heads, 2 B-roll videos and 2 storytelling carousels - written as one cards JSON for `bridge.py cards add`. Client ideas first, scripts in the owner's own words, B-roll as 5 to 7 simple clips, carousel slides that each name the photo they need, filming grouped by place so the owner films the month in about 2 hours. Use when Tait asks for a month (or a first week) of content for a business client, when the bridge asks the Team Lead for a small-business month, or after Format Fit for a new client.
---

# small-biz-plan

## What we're selling (read this first)

Tait, 2026-12-17: a $300 to $500 a month service that helps **small local
businesses become known in their local community by sharing their story**.
"The goal is not to go viral." The goal is consistent, on-brand posts every
week so people nearby see the business, the owner and the work.

Judge every card by one question: **does this help a busy owner post
consistently and sound like themselves?** Not "will this blow up?"

- No trend chasing, no viral tricks, no "hack the algorithm" hooks.
- Tait's hook formulas (`team/question-video-guide.md`, 5 any-niche formulas)
  and the old retention rules are **optional tools**, used only when they
  make a line clearer. Never the goal.
- The owner films a whole month in **about 2 hours** and reviews the
  month's edits in **about 2 hours** (delivered in 1 or 2 batches). If a
  card would take more than ~10 minutes to film, simplify it.
- The client posts their own videos. We hand them a finished video and
  caption ideas.
- Tait is hands-off: strategy comes from the system and the client's own
  answers, not from Tait's personal content taste.

## The weekly mix (default 2/2/2)

| Kind | `kind` | How many | What it is |
|---|---|---|---|
| Talking head | `talking_head` | 2 a week | Who they are as a person, what they're building. A **question to answer** on camera, a hook, an outline, a short script in their words |
| B-roll | `broll` | 2 a week | Show what they do: day in the life, the process, the shop. A numbered list of **5 to 7 short clips** someone can film of them working, plus the **text on screen** (B-roll always has text on screen). This slot can also be a simple skit or fun video |
| Carousel | (`"type": "carousel"`) | 2 a week | Storytelling in their own voice from the onboarding voice memo, with **their photos**. Every slide says which photo goes on it |

Plus, only when needed:

- `photos`: a short photo shot list on To Film for carousel photos we
  don't have yet ("Photos for: Why I started").
- `event`: "film it when it happens" (a market day, a delivery, a launch):
  clips to grab or a question to answer, no fixed post date if the day
  isn't known.

**Format Fit can change the split.** If `clients/<slug>/team-room/format-fit.md`
has a `Mix:` line (skill `format-fit`), use it. `bridge.py plan slots`
reads it for you. Tait hasn't decided whether the mix is fixed for
everyone, so Format Fit is a recommendation; 2/2/2 is the default.

## Read first

1. `clients/<slug>/brain.md`, `sources/` (the onboarding voice memo
   transcript above all: their stories, their words, their answers to
   the Filming questions), `sources/identity.md` / `voice.md` /
   `story-bank.md` when they exist, `sources/customer-data.md`.
2. Their onboarding uploads (product photos, logo, Drive footage link):
   Clients → Onboarding on the operator dashboard, or `bridge.py client get
   --client <slug>`. These are the photos carousels can use.
3. Their Format Fit (`clients/<slug>/team-room/format-fit.md`) if any.
4. `team/PRINCIPLES.md` and the Writer's rules (`team/content-writer/rules.md`)
   (private: read them, never copy them into public files).
5. Client notes and feedback so far: the `client-notes` skill.

## Steps

**1. The slots.** `python3 bridge/bridge.py plan slots --client <slug>
--month YYYY-MM` prints every post date with its kind (2/2/2: talking heads
Mon + Thu, B-roll Tue + Fri, carousels Wed + Sat; New Year's Day and
Christmas skipped). For a first week, take just that week's slots.

**2. Ideas, in this order.**
1. **Client ideas** (`bridge.py ideas list --client <slug> --status new`,
   `source` = `client`, from their Ideas tab). Every one goes into the
   **next** month you plan. Its inspiration video link (in `links`) is the
   card's `example_url`. Put its id in `idea_id` so it leaves the idea list.
2. Ideas with a requested post date (keep the date) and Tait's starred ones.
3. The rest from their own material: stories from the voice memo, how
   they make what they make, why they started, who their customers are,
   the season and the local calendar (markets, school terms, holidays).
   Never invent a fact (principle 4): a missing detail is a blank for the
   owner, `[Fill in on the spot: the year you opened]`.

**3. Write each card.**

*Talking head* (`kind: talking_head`):
- `camera_questions`: the one question they answer ("What made you start
  making soap in your kitchen?"). Most owners just answer it, so it must
  pull out the whole video by itself.
- `hook`: the first line, in their words, plain and local ("I started
  Azady Soap because my daughter's skin couldn't handle store soap.").
- `outline`: 3 to 5 short points.
- `script`: 60 to 120 words, their phrases and rhythm from the memo. It's a
  safety net, not something to memorise.
- `example_url`: optional for talking heads (the question is the guide).

*B-roll* (`kind: broll`):
- `broll_shots`: **5 to 7** lines, each one short clip anyone can film on a
  phone, in filming order: "Close-up: your hands cutting a bar (5 sec)".
  Simple. No drone, no gimbal moves, no lighting setups. **Keep each line
  short** (one action, under about 8 words plus the seconds).
- **Same clip, same words.** The client's To Film tab opens B-roll with
  "This month's B-roll", one tick list of every clip and photo on the
  month's cards, grouped by `filming_group` (else "In your workshop" for
  B-roll, "At the market" for events; photos under "Photos to take"). A
  clip that shows up on several cards merges into one line only when it's
  worded the same (case, punctuation and "(5 sec)" are ignored). So when
  two videos need the same clip ("Your hands stirring the pot"), copy the
  exact line onto both cards; don't write it two ways.
- `script`: the **text on screen**, 1 to 4 short lines in their voice.
- `hook`: the first on-screen line.
- `example_url`: **find one** (an example video they can copy the look
  of). Every B-roll card needs one; the bridge warns when it's missing.
- `camera_questions` not needed.

*Carousel* (`"type": "carousel"`):
- 5 to 8 `slides` (3 to 10 allowed), each `{"text", "photo"}`. A story in
  their own words: the moment, what happened, what it means for the
  customer. `photo` names exactly which photo goes there:
  `"onboarding: shop-front.jpg"` (an onboarding upload that fits) or
  `"Shoot: close-up of the soap drying rack"` (a photo they still need).
- `caption`: in their voice, ending with one simple local ask (visit,
  order, message).
- Videos get their captions later, when the edit is delivered: always **3
  caption ideas** (`bridge.py captions put --caption --caption2
  --caption3`), because the client picks one of the 3 on Ready to Post.
- Any `Shoot:` photo goes on a `photos` card (below) due 10 days before
  the carousel posts. Use onboarding photos first so the owner has less to
  shoot.

*Photos* (`kind: photos`): `title` "Photos for: <carousel title>",
`broll_shots` = the photos to take (1 to 12 lines), `film_by` (YYYY-MM-DD),
no `post_date`, no hook or script.

**4. Group the filming.** Give every video and photo card a
`filming_group`: where they'll be ("At the counter", "In the workshop",
"At the market"). Aim for 1 or 2 places a month, so the owner films
everything in one or two sessions (about 2 hours total). Talking heads
are usually one sitting at one spot; B-roll during a normal work day.

**5. Write the file** `clients/<slug>/team-room/YYYY-MM-cards.json`
(team-room is private). Check: no em dashes (`grep -c '—'` = 0), no
invented facts, every talking head has a question, every B-roll has 5 to 7
short clips and an example, the same clip is worded the same on every card,
every carousel slide names its photo.

**6. Add it.** `python3 bridge/bridge.py cards add --client <slug> --file
clients/<slug>/team-room/YYYY-MM-cards.json`. It checks everything before
adding anything; videos and photo cards land in Tait's **Scripts to review**
(one **Approve all**), carousels as ideas on the client's Carousels page;
client ideas used are marked `used`.

**7. Tell Tait** in 3 lines (Content Simplifier): the month (how many of
each), the filming sessions ("Session 1, at the counter: 8 talking heads,
~45 min"), anything to decide.

## The JSON (one of each kind)

```json
[
  {"type": "video", "kind": "talking_head", "title": "Why I started Azady Soap",
   "post_date": "2027-01-04", "filming_group": "At the kitchen table",
   "camera_questions": "What made you start making soap?",
   "hook": "I started making soap because nothing in the store worked for my family.",
   "outline": "1. The problem at home\n2. The first batch\n3. What you make now",
   "script": "…their words…", "format": "Talking head · story",
   "idea_id": "<social_ideas id, when it came from an idea>"},
  {"type": "video", "kind": "broll", "title": "How one bar is made",
   "post_date": "2027-01-05", "filming_group": "In the workshop",
   "hook": "From pot to shelf", "script": "Every bar starts here\nPoured by hand\nCured for 6 weeks",
   "broll_shots": ["Close-up: oils going into the pot (5 sec)", "Your hands stirring (5 sec)",
                   "Pouring into the mould (5 sec)", "Cutting the block into bars (5 sec)",
                   "Bars on the drying rack (5 sec)", "Wrapping one bar with the label (5 sec)"],
   "example_url": "https://www.instagram.com/reel/…/", "format": "B-roll · process"},
  {"type": "carousel", "title": "The batch that almost made me quit", "post_date": "2027-01-06",
   "slides": [{"text": "My first batch of soap was a disaster.", "photo": "Shoot: an old, ugly bar if you kept one"},
              {"text": "…", "photo": "onboarding: kitchen.jpg"},
              {"text": "…", "photo": "onboarding: shop-shelf.jpg"}],
   "caption": "…their words… Come say hi at the Waxhaw market on Saturday."},
  {"type": "video", "kind": "photos", "title": "Photos for: The batch that almost made me quit",
   "film_by": "2026-12-27", "filming_group": "In the workshop",
   "broll_shots": ["An old or imperfect bar on the table, natural light"]},
  {"type": "video", "kind": "event", "title": "Market day", "filming_group": "At the market",
   "hook": "Come find us at the market", "script": "Saturday, 9 to 1",
   "broll_shots": ["Setting up the stall", "A customer smelling a bar", "The full table", "You waving at the camera", "Packing up"]}
]
```

Field names the client portal reads: `editor_brief.kind`,
`editor_brief.brollShots` (from `broll_shots`), `editor_brief.filmGroup`
(from `filming_group`), `editor_brief.exampleUrl` (from `example_url`, one
link per line), `editor_brief.ideaId` (from `idea_id`). A B-roll or photos
card with no `filming_instructions` gets the numbered clip list there too,
so older pages show it.

## After the month

- A client-dropped video (Ideas tab → Drop a video) has its own card; the
  bridge plans its post date from their note (`client-notes`). Leave its
  date free when you plan the next month.
- Review feedback and notes go into the next month (`client-notes`): what
  they liked, what they asked to change, what they won't film.
