---
name: content-growth
description: >-
  The content team's growth loop: after each delivered video, revision or Tait
  note, log the project's decisions, spot lessons that repeat, write each one
  with its proof, queue it in team/learning/LESSONS-QUEUE.md, show Tait a short
  numbered batch, and train the team only on the ones he approves. Use when a
  video or revision is delivered, when Tait says "what have we learned",
  "review lessons", "lessons to approve", "yes 1 3, no 2", "make the team
  better", or at the start of a content session to check the queue.
---

# content-growth

The team gets better every video, but only in ways Tait approves (PRINCIPLES 7;
Tait is the only rule maker). Map of the whole system: `team/CONTENT-SYSTEM.md`.

## 1. Log (after every delivery or round of notes)
In the client's team room work file for that video (`clients/<slug>/team-room/work/`),
add a short **Decisions** block: what was chosen and why (song, graphics, cut
points, hook), what each review round fixed, and Tait's notes word for word
with the date. Tait's notes also go in `feedback-log.md` as today.

## 2. Spot a lesson
A lesson candidate is:
- the same fix in 2 or more videos or review rounds,
- the same note from Tait twice, or
- a preference Tait states once ("I like…", "never…").

One-off notes about a single video stay with that video (e.g. "keep Luke
laughing at 0:08"). They are not lessons.

## 3. Write it with proof
Add it to `team/learning/LESSONS-QUEUE.md` under **Pending**, numbered:

```
### N. <the lesson in one line>
- Proof: <Tait's words + date> | <videos / review files / rounds> | <before → after>
- Confidence: proven (Tait said it or 3+ cases) / seen (2 cases) / *inferred* (our guess)
- Would train: <roles> (rules.md files)
- Source: <where it was proposed, e.g. content-editor/rule-proposals.md>
```

No proof → mark it *inferred*; never present a guess as Tait's rule. Don't
queue anything that contradicts a rule Tait already made; flag the conflict instead.
Proposals in the older `team/<role>/rule-proposals.md` files count as Pending:
move them into the queue (with proof dug out of the review files) the
first time this runs, and leave a pointer behind.

## 4. Ask Tait
Show the Pending lessons as one short numbered list (one line each + its
proof in a few words), at most 10 at a time, oldest and best-proven first.
He answers like "yes 1 3, no 2, change 4: …".

## 5. Train
- **yes**: add it to every role it touches (`team/<role>/rules.md`, his OK
  and the proof as the why), a row in `team/TRAINING-LOG.md`, and move it to
  **Approved** in the queue with the date.
- **no**: move to **Rejected** with the date and his reason. Never re-propose it.
- **change**: rewrite it his way, then treat as yes.

## 6. Reuse first
Before building any graphic, sound choice or edit pattern, check what's
already approved and saved: the client's `graphics/INDEX.md` (including
`/reanimate` blocks), the Library, and Approved lessons.
