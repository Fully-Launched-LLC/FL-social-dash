"""Keeping clients who film their own videos on schedule.

Tait, 2026-11-30: "I need to stay on top of requesting content from Luke so
that ideas are constantly going out" and "I need to be able to have
everything get planned on time." Grad Gig posts 5 videos a week.

Every bridge loop (after 8am in the client's own time):
  1. Monday: "Film these 5 this week" email (only FILM_EMAIL_CLIENTS), the soonest videos on their
     To film tab (as many as they post a week), late ones first
     (/api/notify-film kind=week). For every active client who films.
  2. The day before a film-by day: "Reminder: film these tomorrow"
     (kind=tomorrow). Never more than one filming email a day per client,
     so on Mondays the weekly one covers it.
  For the clients in FILM_NUDGE_CLIENTS (bridge.env, default grad-gig):
  3. A missed film-by day: the late card (and only that one) moves to the
     first open posting day at least 10 days out (film by = post - 10, edit
     by = post - 7), the move is noted on the card, and Tait gets a Telegram.
  4. Two or more videos behind: a Telegram to Tait ("Luke is 3 videos
     behind for Grad Gig: ..."), at most every 3 days.
  5. Less than 3 weeks of content scheduled: a Telegram to Tait and a draft
     plan for the next month on the dashboard, instead of waiting for the
     10th. At most once a week per client.

Emails (1, 2) go only to the clients in FILM_EMAIL_CLIENTS (empty by default:
Tait, 2026-11-30, "lets not worry about sending emails. right now i need to
make sure that the workflow is dialed."). 3-5 are internal and stay on.

The client's own time: CLIENT_TZ_<SLUG>=-6 in bridge.env (hours from UTC),
Manila (+8) when it isn't set. posts_per_week comes from social_clients
(migration 042), 5 when the column isn't there yet. It counts VIDEOS only
(Tait, 2026-12-17: a small business posts 6 a week, 2 talking heads + 2
B-roll + 2 carousels, so posts_per_week is 4; carousels are planned on top,
bridge/small_biz.py), and a moved card only lands on that cadence's posting
days (CADENCE_DAYS, as the Posting plan and post_reminders.py: 4 = Mon, Tue,
Thu, Fri).
"""
import datetime as dt
import math
import re

from post_reminders import CADENCE_DAYS

MANILA = 8
SEND_FROM_HOUR = 8
LATE_RUNWAY_DAYS = 10          # a moved card posts at least this far out (time to film + edit)
RUNWAY_WEEKS = 3
ESCALATE_EVERY_DAYS = 3
NO_POST_DAYS = {"12-24", "12-25", "12-31", "01-01"}   # a moved card never lands on these (MM-DD)


def env_list(env, name, default=""):
    return [c.strip() for c in (env.get(name, default) or "").split(",") if c.strip()]


def client_now(env, slug, now_utc=None):
    raw = env.get("CLIENT_TZ_" + re.sub(r"[^A-Z0-9]", "_", slug.upper()), "")
    try:
        hours = float(raw) if raw != "" else MANILA
    except ValueError:
        hours = MANILA
    now_utc = now_utc or dt.datetime.now(dt.timezone.utc)
    return now_utc.astimezone(dt.timezone(dt.timedelta(hours=hours)))


def fmt(d):
    d = dt.date.fromisoformat(str(d)[:10]) if d else None
    return f"{d:%a} {d:%b} {d.day}" if d else "no date"


def to_film(v, system):
    """Same rule as the portal's needsFilming() and api/notify-film.js."""
    by = v.get("filmed_by") or ("us" if system == "concierge" else "client")
    if v.get("content_type") == "linkedin_post" or by != "client":
        return False
    eb = v.get("editor_brief") or {}
    if v["status"] == "concept_pending":
        return bool(v.get("concept_approved_at")) and not eb.get("ideaBank")
    return v["status"] in ("to_film", "filmed")


def counts_on_calendar(v):
    eb = v.get("editor_brief") or {}
    return (v.get("content_type") in (None, "video") and v.get("post_date") and v["status"] not in ("rejected",)
            and not eb.get("ideaBank") and not eb.get("deleteRequested"))


def open_slot(cards, per_week, earliest, skip_id=None):
    """The first day on or after `earliest` with room for one more video:
    up to 7 a week, only the cadence's posting days (CADENCE_DAYS: 5 =
    weekdays, 4 = Mon/Tue/Thu/Fri), one a day; more than 7, any day. And
    never more than per_week in that Monday-to-Sunday week."""
    per_day = 1 if per_week <= 7 else math.ceil(per_week / 7)
    days = set(CADENCE_DAYS.get(per_week, range(7)))   # JS weekdays, 0 = Sunday
    by_day, by_week = {}, {}
    for v in cards:
        if v["id"] == skip_id or not counts_on_calendar(v):
            continue
        d = dt.date.fromisoformat(str(v["post_date"])[:10])
        by_day[d] = by_day.get(d, 0) + 1
        wk = d - dt.timedelta(days=d.weekday())
        by_week[wk] = by_week.get(wk, 0) + 1
    d = earliest
    for _ in range(366):
        wk = d - dt.timedelta(days=d.weekday())
        if d.strftime("%m-%d") not in NO_POST_DAYS and ((d.weekday() + 1) % 7 in days) and by_day.get(d, 0) < per_day and by_week.get(wk, 0) < per_week:
            return d
        d += dt.timedelta(days=1)
    return earliest


def runway_days(cards, today, per_week):
    """How many days of posting the scheduled videos cover, at per_week."""
    n = sum(1 for v in cards if counts_on_calendar(v) and str(v["post_date"])[:10] >= today.isoformat())
    return round(n / max(per_week, 1) * 7), n


def next_plan_month(cards, plans_for_client, today):
    """The month to plan: the one after the last scheduled post (or next
    month), skipping months that already have a plan."""
    dates = [dt.date.fromisoformat(str(v["post_date"])[:10]) for v in cards if counts_on_calendar(v)]
    start = max([today] + dates) + dt.timedelta(days=1)
    m = start.replace(day=1)
    have = {str(p["month"])[:7] for p in plans_for_client}
    while m.isoformat()[:7] in have:
        m = (m.replace(day=28) + dt.timedelta(days=4)).replace(day=1)
    return m


def per_week_of(c):
    try:
        return max(1, int(c.get("posts_per_week") or 5))
    except (TypeError, ValueError):
        return 5


def load(sb):
    try:
        clients = sb.select("social_clients", "select=id,name,slug,contact_name,client_system,posts_per_week&status=eq.active")
    except RuntimeError:   # before migration 042
        clients = sb.select("social_clients", "select=id,name,slug,contact_name,client_system&status=eq.active")
    vids = sb.select("social_videos", "select=id,client_id,title,status,post_date,due_to_film,due_to_edit,filmed_by,"
                                      "content_type,concept_approved_at,editor_brief&post_date=not.is.null")
    vids += sb.select("social_videos", "select=id,client_id,title,status,post_date,due_to_film,due_to_edit,filmed_by,"
                                       "content_type,concept_approved_at,editor_brief&post_date=is.null&status=in.(concept_pending,to_film,filmed)")
    plans = sb.select("social_monthly_plans", "select=client_id,month,status")
    return clients, vids, plans


def run(sb, st, env, send_email, notify, dry=False, now_utc=None):
    """One pass. send_email(client_id, kind, today) calls /api/notify-film;
    notify(text) texts Tait. In dry mode nothing is sent or changed: the log
    says what would happen."""
    log = []
    nudge = set(env_list(env, "FILM_NUDGE_CLIENTS", "grad-gig"))
    # Emails are off unless a client is listed (Tait, 2026-11-30: "lets not
    # worry about sending emails. right now i need to make sure that the
    # workflow is dialed.").
    mail_to = set(env_list(env, "FILM_EMAIL_CLIENTS", ""))
    if dry:
        log.append("(dry) emails: " + (f"on for {', '.join(sorted(mail_to))}, off for everyone else" if mail_to
                                       else "off for every client (FILM_EMAIL_CLIENTS is empty)"))
    clients, vids, plans = load(sb)
    emailed = st.setdefault("film_emailed", {})          # client id -> date of the last filming email
    missed = st.setdefault("film_missed", {})            # card id -> the film-by day already handled
    escalated = st.setdefault("film_escalated", {})      # client id -> date
    runway = st.setdefault("runway_asked", {})           # client id -> date
    for c in clients:
        now = client_now(env, c["slug"], now_utc)
        today = now.date()
        cards = [v for v in vids if v["client_id"] == c["id"]]
        films = sorted([v for v in cards if to_film(v, c.get("client_system"))],
                       key=lambda v: (v.get("due_to_film") or "9999", v.get("post_date") or "9999"))
        per_week = per_week_of(c)
        who = (c.get("contact_name") or c["name"]).split()[0]
        say = (lambda t: log.append("(dry) telegram: " + t)) if dry else notify

        # 1 + 2: the filming emails, only for FILM_EMAIL_CLIENTS (none by default).
        mail_on = c["slug"] in mail_to
        if films and (mail_on or dry) and now.hour >= SEND_FROM_HOUR and emailed.get(c["id"]) != today.isoformat():
            tmw = (today + dt.timedelta(days=1)).isoformat()
            kind = "week" if today.weekday() == 0 else ("tomorrow" if any(v.get("due_to_film") == tmw for v in films) else None)
            if kind:
                if dry:
                    shown = films[:per_week] if kind == "week" else [v for v in films if v.get("due_to_film") == tmw]
                    log.append(f"(dry) emails: {'on' if mail_on else 'off'}; {'would send' if mail_on else 'would have sent'} {c['name']} [{kind}]: " + "; ".join(
                        f"{v['title']} (film by {fmt(v.get('due_to_film'))}{', LATE' if (v.get('due_to_film') or '9') < today.isoformat() else ''}, posts {fmt(v.get('post_date'))})" for v in shown))
                else:
                    try:
                        out = send_email(c["id"], kind, today.isoformat())
                        log.append(f"film email: {c['name']} [{kind}] ({out.get('count', '?')} videos)")
                        emailed[c["id"]] = today.isoformat()
                    except Exception as e:
                        log.append(f"film email {c['name']}: {e}")
                        if "no videos to film" in str(e) or "nothing to film" in str(e):
                            emailed[c["id"]] = today.isoformat()

        if c["slug"] not in nudge:
            continue

        # 3: missed film-by days -> move just that card to the next open day.
        late = [v for v in films if v.get("due_to_film") and v["due_to_film"] < today.isoformat()]
        moves = []
        for v in late:
            if missed.get(v["id"]) == v["due_to_film"]:
                continue
            new = open_slot(cards, per_week, today + dt.timedelta(days=LATE_RUNWAY_DAYS), skip_id=v["id"])
            film_by, edit_by = new - dt.timedelta(days=10), new - dt.timedelta(days=7)
            moves.append(f"\"{v['title']}\" (was due {fmt(v['due_to_film'])}): posts {fmt(v['post_date'])} -> {fmt(new)}, film by {fmt(film_by)}")
            if not dry:
                eb = v.get("editor_brief") or {}
                eb.setdefault("filmMoves", []).append({"from": v["post_date"], "to": new.isoformat(), "missed": v["due_to_film"],
                                                       "at": today.isoformat(), "why": "film-by day missed"})
                sb.update("social_videos", {"id": v["id"]}, {"post_date": new.isoformat(), "due_to_film": film_by.isoformat(),
                                                             "due_to_edit": edit_by.isoformat(), "editor_brief": eb})
                missed[v["id"]] = film_by.isoformat()
            v.update(post_date=new.isoformat(), due_to_film=film_by.isoformat())   # later slots see it
        if moves:
            say(f"{who} missed {len(moves)} film-by date{'s' if len(moves) > 1 else ''} for {c['name']}. Moved to the next open days:\n- " + "\n- ".join(moves))
            log.append(f"film missed: {c['name']}: {len(moves)} moved")

        # 4: two or more behind -> tell Tait (every few days while it lasts).
        recent = [v for v in cards if to_film(v, c.get("client_system")) and any(
            (today - dt.date.fromisoformat(m["at"])).days <= 14 for m in (v.get("editor_brief") or {}).get("filmMoves", []))]
        behind = {v["id"]: v for v in late + recent}
        last = escalated.get(c["id"])
        if len(behind) >= 2 and (not last or (today - dt.date.fromisoformat(last)).days >= ESCALATE_EVERY_DAYS):
            say(f"{who} is {len(behind)} videos behind for {c['name']}: " + "; ".join(v["title"] for v in behind.values())
                + ". Worth a nudge or a filming session this week.")
            if not dry:
                escalated[c["id"]] = today.isoformat()

        # 5: runway under 3 weeks -> ask for the next plan now.
        days, n = runway_days(cards, today, per_week)
        last = runway.get(c["id"])
        if days < RUNWAY_WEEKS * 7 and (not last or (today - dt.date.fromisoformat(last)).days >= 7):
            mine = [p for p in plans if p["client_id"] == c["id"]]
            month = next_plan_month(cards, mine, today)
            label = f"{month:%B}"
            say(f"{c['name']} has {days} day{'' if days == 1 else 's'} of content left ({n} video{'' if n == 1 else 's'} scheduled at {per_week} a week). "
                f"Say \"plan {c['name']} {label}\" and I'll build it.")
            if not dry:
                try:
                    sb.insert("social_monthly_plans", {"client_id": c["id"], "month": month.isoformat(), "status": "draft"})
                except RuntimeError as e:
                    log.append(f"runway plan {c['name']}: {e}")
                runway[c["id"]] = today.isoformat()
            log.append(f"runway: {c['name']} {days} days left -> plan {month.isoformat()[:7]}" + (" (dry)" if dry else ""))
        elif dry:
            log.append(f"(dry) runway {c['name']}: {days} days scheduled ({n} videos at {per_week}/week), fine")
    return log
