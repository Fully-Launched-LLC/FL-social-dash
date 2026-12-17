"""The small-business content system (Tait, 2026-12-17).

"Helping small business owners become more known in their LOCAL communities
through social media." Consistency, not virality. Every client gets 6 posts
a week by default:

    2 talking heads   who they are as a person + what they're building
                      (a question to answer, hook, outline, script)
    2 B-roll          show what they do (day in the life, the process):
                      5 to 7 simple clips someone films of them working,
                      always with text on screen (this slot can also be a
                      skit or other fun content)
    2 carousels       storytelling in their own voice, with their photos;
                      every slide names the photo it needs

The owner films a month in about 2 hours (cards grouped by where they film)
and reviews it in about 2 hours. A Format Fit check after onboarding can
recommend a different split per client (skill `format-fit`); the default is
2/2/2.

Pure parts only (tested in test_bridge.py): the weekly mix, the posting
slots for a month, the checks on a month of cards, and reading a post date
out of a client's note on a video they dropped.

posts_per_week (migration 042) counts VIDEOS only (it drives the filming
nudges and "Post this now" reminders), so a 2/2/2 client is 4. Carousels
live in social_carousels and are planned on top of it.
"""
import datetime as dt
import re

# Card kinds the client portal reads from editor_brief.kind.
VIDEO_KINDS = ("talking_head", "broll", "photos", "event")
DEFAULT_MIX = {"talking_head": 2, "broll": 2, "carousel": 2}
BROLL_SHOTS = (5, 7)          # Tait: "5 to 7 clips they need to film"
PHOTO_SHOTS = (1, 12)
CAROUSEL_SLIDES = (3, 10)
MIX_ALIASES = {"th": "talking_head", "talking_head": "talking_head", "talkinghead": "talking_head", "talking": "talking_head",
               "broll": "broll", "b-roll": "broll", "b_roll": "broll", "br": "broll",
               "carousel": "carousel", "carousels": "carousel", "ca": "carousel"}
# Same as CADENCE_DAYS in shell.js / post_reminders.py (JS weekdays: 0 = Sunday).
CADENCE_DAYS = {1: [3], 2: [2, 4], 3: [1, 3, 5], 4: [1, 2, 4, 5], 5: [1, 2, 3, 4, 5], 6: [1, 2, 3, 4, 5, 6], 7: [0, 1, 2, 3, 4, 5, 6]}
CAROUSEL_DAY_ORDER = [3, 6, 0, 2, 4, 1, 5]    # Wed, Sat first: the days between the videos
NO_POST_DAYS = {(12, 24), (12, 25), (12, 31), (1, 1)}


# ── the weekly mix ──────────────────────────────────────────────────────
def parse_mix(text):
    """'talking_head=2 broll=2 carousel=2' or 'th=3,broll=1,carousel=2' ->
    {"talking_head": 3, "broll": 1, "carousel": 2}. Missing kinds are 0.
    At most 7 posts a week (one a day)."""
    mix = {"talking_head": 0, "broll": 0, "carousel": 0}
    found = False
    for key, n in re.findall(r"([A-Za-z_\-]+)\s*[=:]\s*(\d+)", text or ""):
        k = MIX_ALIASES.get(key.lower())
        if k:
            mix[k] = int(n)
            found = True
    if not found:
        raise ValueError(f"no mix in {text!r} (write it like talking_head=2 broll=2 carousel=2)")
    if not 1 <= sum(mix.values()) <= 7:
        raise ValueError("a week's mix must add up to 1 to 7 posts")
    return mix


def mix_from_format_fit(text):
    """The 'Mix:' line of a Format Fit result (skill format-fit), or None."""
    m = re.search(r"(?im)^\**\s*mix\s*:?\**\s*:?\s*(.+)$", text or "")
    if not m:
        return None
    try:
        return parse_mix(m.group(1))
    except ValueError:
        return None


def week_pattern(mix=None):
    """{JS weekday: kind}. Videos go on the usual cadence days for that many
    videos (4 = Mon, Tue, Thu, Fri), alternating talking head and B-roll;
    carousels fill the days in between (Wed, Sat first)."""
    mix = mix or DEFAULT_MIX
    th, br, ca = mix.get("talking_head", 0), mix.get("broll", 0), mix.get("carousel", 0)
    n_video = th + br
    days = {}
    if n_video:
        order = []
        while th or br:
            if th: order.append("talking_head"); th -= 1
            if br: order.append("broll"); br -= 1
        for d, kind in zip(CADENCE_DAYS[min(7, n_video)], order):
            days[d] = kind
    free = [d for d in CAROUSEL_DAY_ORDER if d not in days]
    for d in free[:ca]:
        days[d] = "carousel"
    return days


def plan_slots(month_first, mix=None):
    """Every posting slot in the month: [{"post_date": iso, "kind": ...}],
    in date order. Holidays in NO_POST_DAYS are skipped."""
    first = dt.date.fromisoformat(str(month_first)[:10]).replace(day=1)
    nxt = (first.replace(day=28) + dt.timedelta(days=4)).replace(day=1)
    pattern = week_pattern(mix)
    out = []
    d = first
    while d < nxt:
        kind = pattern.get((d.weekday() + 1) % 7)
        if kind and (d.month, d.day) not in NO_POST_DAYS:
            out.append({"post_date": d.isoformat(), "kind": kind})
        d += dt.timedelta(days=1)
    return out


# ── checking a month of cards ───────────────────────────────────────────
def _lines(x):
    if isinstance(x, str):
        x = [l for l in x.splitlines()]
    return [re.sub(r"^\s*(\d+[.)]|[-*•])\s*", "", str(l)).strip() for l in (x or []) if str(l).strip()]


def numbered(lines):
    return "\n".join(f"{i}. {l}" for i, l in enumerate(lines, 1))


def check_video_kind(item):
    """Checks one video card's kind-specific fields. Returns (editor_brief
    additions, column additions, warnings). Raises ValueError on a card
    that can't go on the client's To Film."""
    kind = item.get("kind")
    title = item.get("title") or "(untitled)"
    if kind is None:
        return {}, {}, []
    if kind not in VIDEO_KINDS:
        raise ValueError(f"{title}: kind must be one of {', '.join(VIDEO_KINDS)}")
    eb, cols, warn = {"kind": kind}, {}, []
    shots = _lines(item.get("broll_shots") or item.get("brollShots"))
    if kind == "talking_head":
        if not (item.get("camera_questions") or "").strip():
            raise ValueError(f"{title}: a talking head needs the question they answer on camera (camera_questions)")
    elif kind == "broll":
        lo, hi = BROLL_SHOTS
        if not lo <= len(shots) <= hi:
            raise ValueError(f"{title}: B-roll needs {lo} to {hi} clips in broll_shots (has {len(shots)})")
        if not (item.get("script") or "").strip():
            raise ValueError(f"{title}: B-roll always has text on screen: put the on-screen words in script")
        if not item.get("example_url"):
            warn.append(f"{title}: no example video (example_url); find one the owner can copy")
    elif kind == "photos":
        lo, hi = PHOTO_SHOTS
        if not lo <= len(shots) <= hi:
            raise ValueError(f"{title}: a photo card needs {lo} to {hi} photos in broll_shots (has {len(shots)})")
    elif kind == "event":
        if not shots and not (item.get("camera_questions") or "").strip():
            raise ValueError(f"{title}: an event card needs clips to grab (broll_shots) or a question to answer (camera_questions)")
    if shots:
        eb["brollShots"] = shots
        if not (item.get("filming_instructions") or "").strip():
            what = "Photos to take" if kind == "photos" else "Clips to film (a few seconds each; anyone can film you)"
            cols["filming_instructions"] = f"{what}:\n{numbered(shots)}"
    if item.get("filming_group"):
        eb["filmGroup"] = str(item["filming_group"]).strip()
    if item.get("idea_id"):
        eb["ideaId"] = item["idea_id"]
    return eb, cols, warn


def carousel_row(client_id, item, position=0):
    """A carousel for social_carousels (migrations 022 + 035). Every slide
    names the photo it needs, so the client's photo lands on the right
    slide."""
    title = item.get("title")
    if not title:
        raise ValueError("every carousel needs a title")
    if item.get("post_date"):
        dt.date.fromisoformat(item["post_date"])
    slides = item.get("slides") or []
    lo, hi = CAROUSEL_SLIDES
    if not lo <= len(slides) <= hi:
        raise ValueError(f"{title}: a carousel needs {lo} to {hi} slides (has {len(slides)})")
    clean = []
    for n, s in enumerate(slides, 1):
        if not isinstance(s, dict) or not (s.get("text") or "").strip():
            raise ValueError(f"{title}: slide {n} needs its words (text)")
        if not (s.get("photo") or "").strip():
            raise ValueError(f"{title}: slide {n} needs the photo it uses (photo: an onboarding file, or what to shoot)")
        clean.append({"text": s["text"].strip(), "photo": s["photo"].strip()})
    if not (item.get("caption") or "").strip():
        raise ValueError(f"{title}: a carousel needs its caption")
    notes = item.get("notes") or ""
    if item.get("idea_id"):
        notes = (notes + "\n" if notes else "") + f"From idea {item['idea_id']}"
    return {"client_id": client_id, "title": title, "format": item.get("format") or "Story carousel",
            "category": item.get("category"), "answers": item.get("answers"), "perspective": item.get("perspective"),
            "cta": item.get("cta"), "slides": clean, "caption": item["caption"].strip(), "notes": notes or None,
            "status": "idea", "post_date": item.get("post_date"), "position": position}


def edit_by(post, today):
    """Edit-due for a post date: 7 days before it (Tait's rule), or as soon
    as there's room when the post is sooner (a client's dropped video with
    a near date): two days before it, never before today."""
    seven = post - dt.timedelta(days=7)
    if seven > today:
        return seven
    return max(today, post - dt.timedelta(days=2))


# ── reading a post date from a client's note ────────────────────────────
MONTHS = {m: i for i, ms in enumerate([("jan", "january"), ("feb", "february"), ("mar", "march"), ("apr", "april"), ("may",),
                                        ("jun", "june"), ("jul", "july"), ("aug", "august"), ("sep", "sept", "september"),
                                        ("oct", "october"), ("nov", "november"), ("dec", "december")], 1) for m in ms}
WEEKDAYS = {n: i for i, ns in enumerate([("mon", "monday"), ("tue", "tues", "tuesday"), ("wed", "weds", "wednesday"),
                                          ("thu", "thur", "thurs", "thursday"), ("fri", "friday"), ("sat", "saturday"),
                                          ("sun", "sunday")]) for n in ns}
WEEKDAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
_MONTH_RE = r"(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?"
_DAY_RE = r"(\d{1,2})(?:st|nd|rd|th)?"
# Full weekday names only (plus tues/thurs): "sat" or "sun" alone are everyday words.
_WD_RE = r"\b(monday|tuesday|tues|wednesday|thursday|thurs|friday|saturday|sunday)\b"


def nice(d):
    return f"{WEEKDAY_NAMES[d.weekday()]} {d:%B} {d.day}"


def _upcoming(month, day, year, today):
    """The date; without a year, the next one on or after today."""
    if year:
        year = int(year)
        year += 2000 if year < 100 else 0
        return dt.date(year, month, day)
    d = dt.date(today.year, month, day)
    return d if d >= today else dt.date(today.year + 1, month, day)


def note_post_date(note, today):
    """The post date a client asked for in a note ("I'd love to post this on
    Saturday, January 31st"), or None when the note names no day.

    Returns {"date": iso, "said": the words, "weekday": the weekday they
    named or None, "mismatch": bool, "nearest": iso of the closest date
    with the weekday they named (when it doesn't match), "past": bool,
    "reply": a short line for the client}. When the date and the weekday
    disagree, the DATE wins (Tait, 2026-12-17) and the reply asks them to
    say if they meant the other day."""
    try:
        return _note_post_date(note, today)
    except ValueError:   # "February 30th"
        return None


def _note_post_date(note, today):
    text = (note or "").strip()
    low = text.lower()
    if not low:
        return None
    date, said = None, None
    m = re.search(r"\b(\d{4})-(\d{2})-(\d{2})\b", low)
    if m:
        date, said = dt.date(int(m[1]), int(m[2]), int(m[3])), m.group(0)
    if not date:
        m = re.search(_MONTH_RE + r"\s+" + _DAY_RE + r"\b(?:,?\s*(\d{4}))?", low)
        if m:
            date, said = _upcoming(MONTHS[m[1][:3]], int(m[2]), m[3], today), m.group(0)
    if not date:
        m = re.search(r"\b" + _DAY_RE + r"\s+(?:of\s+)?" + _MONTH_RE + r"(?:,?\s*(\d{4}))?", low)
        if m:
            date, said = _upcoming(MONTHS[m[2][:3]], int(m[1]), m[3], today), m.group(0)
    if not date:
        m = re.search(r"\b(\d{1,2})/(\d{1,2})(?:/(\d{2,4}))?\b", low)   # US style, month first
        if m and 1 <= int(m[1]) <= 12:
            date, said = _upcoming(int(m[1]), int(m[2]), m[3], today), m.group(0)
    if not date:
        m = re.search(r"\bthe\s+" + _DAY_RE + r"\b", low)
        if m and 1 <= int(m[1]) <= 31:
            day = int(m[1]); d = today.replace(day=1)
            for _ in range(13):   # this month's or the next month that has that day
                try:
                    cand = d.replace(day=day)
                    if cand >= today:
                        date, said = cand, m.group(0); break
                except ValueError:
                    pass
                d = (d.replace(day=28) + dt.timedelta(days=4)).replace(day=1)
    if not date:
        m = re.search(r"\b(today|tonight|tomorrow)\b", low)
        if m:
            date, said = today + dt.timedelta(days=0 if m[1] in ("today", "tonight") else 1), m.group(0)
    wd_m = re.search(_WD_RE, low)
    weekday = WEEKDAYS.get(wd_m[1]) if wd_m else None
    if not date and weekday is not None:
        ahead = (weekday - today.weekday()) % 7 or 7
        date, said = today + dt.timedelta(days=ahead), wd_m.group(0)
    if not date:
        return None
    out = {"date": date.isoformat(), "said": text[low.find(said):low.find(said) + len(said)] if said in low else said,
           "weekday": WEEKDAY_NAMES[weekday] if weekday is not None else None, "mismatch": False, "nearest": None,
           "past": date < today}
    if weekday is not None and date.weekday() != weekday:
        back = (date.weekday() - weekday) % 7
        nearest = date - dt.timedelta(days=back) if back <= 3 else date + dt.timedelta(days=7 - back)
        out.update(mismatch=True, nearest=nearest.isoformat())
        out["reply"] = (f"You asked for {WEEKDAY_NAMES[weekday]}, {date:%B} {date.day}. {date:%B} {date.day} is a "
                        f"{WEEKDAY_NAMES[date.weekday()]}, so we planned it for {nice(date)}. "
                        f"If you meant {nice(nearest)}, just tell us.")
    elif out["past"]:
        out["reply"] = f"{nice(date)} has already passed, so we'll post it as soon as it's edited. Tell us if you'd like another day."
    else:
        out["reply"] = f"Got it: we planned this for {nice(date)}."
    return out
