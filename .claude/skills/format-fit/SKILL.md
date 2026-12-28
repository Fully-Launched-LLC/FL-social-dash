---
name: format-fit
description: After a small business client finishes onboarding, decide which mix of videos fits them (talking heads vs B-roll with text on screen, plus carousels) from their own answers - camera comfort, filming time, who films, how visual the work is, their Filming answers, social links and inspiration - and write a short Format Fit result (recommended weekly split, why, a filming plan) the monthly planner reads. A recommendation only; the default is 2 talking heads, 2 B-roll, 2 carousels a week. Use after onboarding, before the first month's plan, or when Tait asks "what should <client> post" or "re-check their mix".
---

# format-fit

Tait, 2026-12-17: at the start, after onboarding, the system decides per
client whether they should post more **talking heads** or more **B-roll
with text on screen** (or a mix). Tait hasn't decided if the 2/2/2 mix is
fixed for everyone, so this is a **recommendation**: the planner
(`small-biz-plan`) uses it, Tait can overrule it, and 2/2/2 stays the
default when there's no reason to change.

The goal is consistency, not virality: pick the mix this owner will
actually film every month, in about 2 hours.

## Read

1. The onboarding voice memo transcript (`bridge.py transcript get --client
   <slug>`, or `clients/<slug>/sources/*voice-memo*.md`), especially the
   answers to the **Filming** questions (`sources/interview-questions.md`):
   - How they feel about talking to the camera (love it / okay / rather not)
   - Hands and product with words on screen, talking, or a mix
   - Filming time a week
   - Who films (alone with a phone, or a helper)
   - Where they work, and whether they're happy to show it
   - Anything they never want to show or talk about
2. Onboarding (`bridge.py client get --client <slug>`): social links, their
   inspiration step (`brand.style`: `links`, and from 2026-12-17 `items`
   = each link with what they like about it, plus `notes` = what they like
   in their own words; or "build it for me"),
   product photos and footage they uploaded, and `brand.anything_else`
   (their "Anything else we should know?" note: events, sales, things they
   never want posted).
3. Their own past posts if the links are public (what they already film
   comfortably). Look, don't scrape on a schedule (principle 5).

## Decide (the signals)

| Signal | Leans talking head | Leans B-roll |
|---|---|---|
| Camera comfort | "love it", "okay" | "rather not" |
| Their preference | talk to the camera | hands and product with words |
| How visual the work is | a service, advice, trust | a craft, food, products, a space worth seeing |
| Needs a trusted face | yes (health, home services, kids) | less so |
| Filming time | 1 sitting is easy | a normal work day, a helper around |
| Who films | alone (a phone on a stand is easiest for talking) | a helper (B-roll is easier with someone filming) |
| Their inspiration | talking accounts | process / aesthetic accounts |

Rules:
- Keep **2 carousels** a week unless they have almost no photos and can't
  take any (then say so).
- Keep **at least 1 talking head** a week unless they said they'd rather
  not be on camera at all (then 0, with a voice-over or text-only plan).
- Videos a week stay **4** (talking head + B-roll) unless Tait says
  otherwise; the split moves, not the total.
- No reason to change? **2/2/2.** Don't invent a reason.
- Never invent their answers: anything they didn't say is "not answered".

## Write

`clients/<slug>/team-room/format-fit.md` (private, gitignored). It must
have the `Mix:` line exactly in this shape, because `bridge.py plan slots`
and the bridge's monthly request read it:

```markdown
# Format Fit: <Client> (YYYY-MM-DD)

**Mix:** talking_head=2 broll=2 carousel=2

## Why (their words)
- Camera: "<quote>" -> ...
- Time and who films: "<quote>" -> ...
- Their work on camera: "<quote>" -> ...
- Inspiration: <links or "build it for me"> -> ...

## Filming plan (about 2 hours a month)
- Session 1, <place>: the month's talking heads (~N min)
- Session 2, <place> on a normal work day: B-roll clips + carousel photos (~N min)
- Never show / never say: <from their answers>

## Re-check
Next month: compare what they actually filmed with this mix; change it
if they skip one kind.
```

Then add a short **Format Fit** section (the Mix line, 3 bullets of why,
the filming plan) to the client's Content research document so Tait sees
it on My desk:
`bridge.py doc get --client <slug> --kind content_research` → add the
section at the top (create the doc if it's empty) → `bridge.py doc put
--client <slug> --kind content_research --file <it> --status on_desk`.
(There's no separate Format Fit document kind; content research is the
strategy document.)

Tell Tait in 2 lines: the mix and the one reason that decided it.

## Monthly re-check

When planning a new month, look at last month's cards: if the owner never
filmed one kind (B-roll cards stuck in To Film, talking heads skipped),
suggest moving the split toward what they do film, and update the file
after Tait agrees.
