"""'Post this now' reminders on Telegram (Tait, 2026-12-07).

"As soon as I approve a video, the system [adds] it to ... the place where it
was scheduled. Then I want you to message me the moment it's supposed to be
posted. If it's scheduled for 10 am on a Tuesday, I want you to send me the
message at 10 am on a Tuesday and say, 'Post this now.'" He wants the caption
and trending audio to add, so he posts by hand in the Instagram app (no API
can add trending audio). Posting stays manual (CLAUDE.md principle 6): this
only reminds.

For clients in POST_REMINDER_CLIENTS (bridge.env, default tait-allen), every
bridge loop, for each video card in Ready to post:

  1. No post date yet: it gets the next open posting day (the client's
     posts_per_week weekdays, CADENCE_DAYS like the Posting plan; 5 when
     unset) and Tait gets "On the calendar: <title>, <day> at <time>".
  2. Its slot is post_date + post_time (the card's, else the client's
     post_time, else 10:00) in the client's post_timezone (else
     America/New_York; migration 043).
  3. At the slot: "🎬 POST THIS NOW", then the video file (Telegram's 50 MB
     bot limit; a 24-hour download link when bigger), the caption on its own
     so it copies in one tap, and 2 to 3 trending sounds picked for it
     (bridge/sounds.py), with ✅ Posted and ⏰ 1 hour buttons.
  4. No caption at the slot: one "time to post, but no caption yet"; the full
     message goes as soon as a caption is added.
  5. Not marked posted 2 hours later: one nudge.
  6. A slot missed by more than CATCH_UP_HOURS (the Mac was off, or the card
     was approved late): no burst of reminders; one message lists them so he
     picks new dates, and each fires at its new slot.

✅ Posted moves the card to Posted (as Mark posted does). Everything sent is
saved on the card (editor_brief.postReminder), so nothing goes twice. Moving
the date or time after a reminder went re-arms it.
"""
import datetime as dt
import json
from zoneinfo import ZoneInfo

DEFAULT_TZ = "America/New_York"
DEFAULT_TIME = "10:00"
CATCH_UP_HOURS = 12
NUDGE_AFTER = dt.timedelta(hours=2)
SNOOZE = dt.timedelta(hours=1)
TG_FILE_LIMIT = 49 * 1024 * 1024
# Same as CADENCE_DAYS in dashboards/template/shell.js (JS weekdays: 0 = Sunday).
CADENCE_DAYS = {1: [3], 2: [2, 4], 3: [1, 3, 5], 4: [1, 2, 4, 5], 5: [1, 2, 3, 4, 5], 6: [1, 2, 3, 4, 5, 6], 7: [0, 1, 2, 3, 4, 5, 6]}
NO_POST_DAYS = {(12, 24), (12, 25), (12, 31), (1, 1)}   # as the filming nudges (filming.py)


# ── pure parts (tested in test_bridge.py) ───────────────────────────────
def enabled(env):
    return {s.strip() for s in (env.get("POST_REMINDER_CLIENTS") or "tait-allen").split(",") if s.strip()}


def zone(c):
    try:
        return ZoneInfo(c.get("post_timezone") or DEFAULT_TZ)
    except Exception:
        return ZoneInfo(DEFAULT_TZ)


def slot_time(v, c):
    raw = str(v.get("post_time") or c.get("post_time") or DEFAULT_TIME)
    h, m = (raw.split(":") + ["0"])[:2]
    return dt.time(int(h), int(m))


def due_at(v, c):
    """The moment the card should be posted (aware), or None without a date."""
    if not v.get("post_date"):
        return None
    day = dt.date.fromisoformat(str(v["post_date"])[:10])
    return dt.datetime.combine(day, slot_time(v, c), tzinfo=zone(c))


def slot_key(v, c):
    d = due_at(v, c)
    return d.isoformat() if d else None


def next_open_day(taken, per_week, now_local, time_of_day):
    """First posting day from today (today only if its time hasn't passed)
    with room: one video a day, or ceil(per_week / 7) when over 7 a week
    (cadencePerDay in shell.js). taken: {date iso: videos already that day}."""
    per_week = int(per_week or 5)
    days = CADENCE_DAYS.get(max(1, min(7, per_week)), CADENCE_DAYS[5])
    per_day = -(-per_week // 7) if per_week > 7 else 1
    d = now_local.date()
    if now_local.time() >= time_of_day:
        d += dt.timedelta(days=1)
    for _ in range(400):
        if (d.weekday() + 1) % 7 in days and taken.get(d.isoformat(), 0) < per_day and (d.month, d.day) not in NO_POST_DAYS:
            return d
        d += dt.timedelta(days=1)
    return None


def plan(videos, clients, now):
    """What to do this loop: a list of (action, video, client).
    Actions: schedule, send, no_caption, nudge, overdue."""
    by_id = {c["id"]: c for c in clients}
    out = []
    for v in videos:
        c = by_id.get(v.get("client_id"))
        if not c or v.get("status") != "ready_to_post" or v.get("content_type") == "linkedin_post":
            continue
        r = (v.get("editor_brief") or {}).get("postReminder") or {}
        if not v.get("post_date"):
            out.append(("schedule", v, c))
            continue
        key = slot_key(v, c)
        if r.get("slot") != key:   # new card, or its date/time moved: start fresh
            r = {}
        due = due_at(v, c)
        if r.get("sentAt"):
            if not r.get("nudgedAt") and now - dt.datetime.fromisoformat(r["sentAt"]) >= NUDGE_AFTER:
                out.append(("nudge", v, c))
            continue
        when = max(due, dt.datetime.fromisoformat(r["snoozeUntil"])) if r.get("snoozeUntil") else due
        if now < when:
            continue
        late = now - when > dt.timedelta(hours=CATCH_UP_HOURS)
        if late and not r.get("snoozeUntil") and not r.get("captionMissingAt"):
            if not r.get("overdueAt"):
                out.append(("overdue", v, c))
            continue
        if not (v.get("caption") or "").strip():
            if not r.get("captionMissingAt"):
                out.append(("no_caption", v, c))
            continue
        out.append(("send", v, c))
    return out


def nice_when(d):
    return d.strftime("%a %b %-d, %-I:%M %p ") + (d.tzname() or "")


def post_message(v, c, due, now):
    late = now - due
    head = "🎬 POST THIS NOW" + (f" (it was due {nice_when(due)})" if late > dt.timedelta(minutes=15) else "")
    plats = ", ".join(p.capitalize() for p in (v.get("platform") or []) if p != "linkedin") or "Instagram"
    lines = [head, f"{c['name']}: {v.get('title') or 'Untitled'}", f"Post on: {plats}"]
    if (v.get("on_screen_caption") or "").strip():
        lines.append(f"On-screen text: {v['on_screen_caption'].strip()}")
    lines.append("Next: the video, the caption to copy, and sounds to add.")
    return "\n".join(lines)


def sounds_message(sounds):
    if not sounds:
        return ("🎵 No trending sounds on file yet (bridge.py sounds refresh). "
                "Pick one in Instagram: Add audio → Trending.\n\nTap ✅ Posted once it's up.")
    lines = ["🎵 Sounds to add (tap a link → Use audio):"]
    for i, s in enumerate(sounds, 1):
        tag = "trending broadly" if s.get("pool") == "broad" else "trending in your niche"
        lines.append(f"{i}. {s['song']} – {s.get('artist') or 'unknown'} ({tag}, {s.get('reels', 0)} reels)"
                     + (f"\n   Why: {s['why']}" if s.get("why") else "")
                     + (f"\n   {s['link']}" if s.get("link") else ""))
    lines.append("\nTap ✅ Posted once it's up.")
    return "\n".join(lines)


def buttons(video_id):
    return json.dumps({"inline_keyboard": [[{"text": "✅ Posted", "callback_data": f"rp:posted:{video_id}"},
                                            {"text": "⏰ Remind me in 1 hour", "callback_data": f"rp:snooze:{video_id}"}]]})


# ── doing it ────────────────────────────────────────────────────────────
def _save(sb, v, c, **fields):
    eb = dict(v.get("editor_brief") or {})
    r = dict(eb.get("postReminder") or {})
    if r.get("slot") != slot_key(v, c):
        r = {}
    r.update(fields, slot=slot_key(v, c))
    eb["postReminder"] = r
    sb.update("social_videos", {"id": v["id"]}, {"editor_brief": eb})
    v["editor_brief"] = eb


def _video_file(sb, v):
    """(bytes, name) when small enough for Telegram, else (None, signed link)."""
    latest = (sb.select("social_video_versions", f"select=version,storage_path&video_id=eq.{v['id']}&storage_path=not.is.null&order=version.desc&limit=1") or [None])[0]
    if not latest:
        return None, None
    data = sb.download("review", latest["storage_path"])
    name = (v.get("title") or "video").replace("/", "-")[:60] + "." + (latest["storage_path"].rsplit(".", 1)[-1] or "mp4")
    if len(data) <= TG_FILE_LIMIT:
        return data, name
    signed = sb._req("POST", f"/storage/v1/object/sign/review/{latest['storage_path']}", {"expiresIn": 86400})
    return None, sb.url + "/storage/v1" + (signed.get("signedURL") or signed.get("signedUrl"))


def send(sb, v, c, now, tg_text, tg_file, pick_sounds, test=False):
    """The four messages: POST THIS NOW, the video, the caption, the sounds
    with ✅ Posted / ⏰ buttons. test=True labels it TEST and its buttons
    point at no card, so tapping them changes nothing."""
    log, due = [], due_at(v, c) or now
    try:
        sounds = pick_sounds(v, c) or []
    except Exception as e:
        sounds = []
        log.append(f"post reminders: sounds failed ({e})")
    v["_sounds"] = sounds
    tg_text(("🧪 TEST (nothing is due)\n" if test else "") + post_message(v, c, due, now))
    try:
        data, where = _video_file(sb, v)
        if data:
            tg_file(data, where, v.get("title") or "")
        elif where:
            tg_text(f"📹 The video is over Telegram's 50 MB limit. Download it (link works for 24 hours):\n{where}")
        else:
            tg_text("📹 I couldn't find the finished file. Download it from the dashboard (My desk → Videos to post → Download).")
    except Exception as e:
        tg_text(f"📹 I couldn't attach the video ({e}). Download it from the dashboard (My desk → Videos to post → Download).")
    tg_text((v.get("caption") or "").strip() or "(no caption yet)")
    tg_text(sounds_message(sounds), buttons("test" if test else v["id"]))
    return log


def run(sb, env, tg_text, tg_file, pick_sounds, now=None):
    """One loop. tg_text(text, markup=None), tg_file(data, name, caption):
    Telegram senders from bridge.py. pick_sounds(video, client) -> sounds."""
    on = enabled(env)
    if not on:
        return []
    now = now or dt.datetime.now(dt.timezone.utc)
    try:
        clients = [c for c in sb.select("social_clients", "select=id,name,slug,posts_per_week,post_time,post_timezone&status=eq.active") if c["slug"] in on]
    except RuntimeError as e:
        if "post_time" in str(e) or "post_timezone" in str(e):
            return []   # migration 043 isn't run yet: wait quietly
        raise
    if not clients:
        return []
    ids = ",".join(c["id"] for c in clients)
    videos = sb.select("social_videos", f"select=id,client_id,title,status,content_type,platform,caption,on_screen_caption,post_date,post_time,editor_brief&client_id=in.({ids})&status=neq.rejected")
    log, overdue = [], []
    for action, v, c in plan(videos, clients, now):
        if action == "schedule":
            taken = {}
            for x in videos:
                if x["client_id"] == c["id"] and x.get("post_date") and x.get("content_type") != "linkedin_post":
                    taken[str(x["post_date"])[:10]] = taken.get(str(x["post_date"])[:10], 0) + 1
            day = next_open_day(taken, c.get("posts_per_week"), now.astimezone(zone(c)), slot_time(v, c))
            if not day:
                continue
            sb.update("social_videos", {"id": v["id"]}, {"post_date": day.isoformat()})
            v["post_date"] = day.isoformat()
            tg_text(f"📅 On the calendar: {c['name']}: {v.get('title')}\nPosts {nice_when(due_at(v, c))}. I'll message you then.")
            log.append(f"post reminders: scheduled {v.get('title')} for {day}")
        elif action == "overdue":
            overdue.append((v, c))
        elif action == "no_caption":
            tg_text(f"🎬 Time to post {c['name']}: {v.get('title')} ({nice_when(due_at(v, c))}), but it has no caption yet.\n"
                    "Add it on the dashboard (My desk → Videos to post → Add caption) and I'll send the video, caption and sounds right away.")
            _save(sb, v, c, captionMissingAt=now.isoformat())
            log.append(f"post reminders: {v.get('title')} has no caption")
        elif action == "send":
            log += send(sb, v, c, now, tg_text, tg_file, pick_sounds)
            _save(sb, v, c, sentAt=now.isoformat(), sounds=v.get("_sounds") or [], snoozeUntil=None)
            log.append(f"post reminders: sent {v.get('title')}")
        elif action == "nudge":
            tg_text(f"⏳ Still to post: {c['name']}: {v.get('title')} (was due {nice_when(due_at(v, c))}).", buttons(v["id"]))
            _save(sb, v, c, nudgedAt=now.isoformat())
            log.append(f"post reminders: nudged {v.get('title')}")
    if overdue:
        lines = [f"• {c['name']}: {v.get('title')} (was due {nice_when(due_at(v, c))})" for v, c in overdue]
        tg_text("⚠️ These post times passed while I wasn't watching, so I didn't send them:\n" + "\n".join(lines)
                + "\n\nGive each a new date (and time) on the dashboard and I'll message you then, or tap ✅ Posted on any you already posted.")
        for v, c in overdue:
            _save(sb, v, c, overdueAt=now.isoformat())
        log.append(f"post reminders: {len(overdue)} overdue")
    return log


def handle_button(sb, data, now=None):
    """A ✅ Posted / ⏰ tap (callback_data rp:<what>:<card id>). Returns the reply."""
    _, what, vid = data.split(":", 2)
    if vid == "test":
        return "That was a test button: nothing changed."
    now = now or dt.datetime.now(dt.timezone.utc)
    v = (sb.select("social_videos", f"select=id,client_id,title,status,post_date,post_time,editor_brief&id=eq.{vid}") or [None])[0]
    if not v:
        return "That card is gone."
    if what == "posted":
        if v["status"] == "posted":
            return "Already marked posted ✓"
        sb.update("social_videos", {"id": vid}, {"status": "posted"})
        return f"Marked posted ✓ {v.get('title')}"
    if what == "snooze":
        c = (sb.select("social_clients", f"select=id,post_time,post_timezone&id=eq.{v['client_id']}") or [{}])[0]
        _save(sb, v, c, sentAt=None, nudgedAt=None, overdueAt=None, snoozeUntil=(now + SNOOZE).isoformat())
        return "OK, I'll remind you in an hour."
    return "?"
