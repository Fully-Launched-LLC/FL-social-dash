"""Auto-posting to Instagram and Facebook through Meta's Graph API.

Tait, 2026-11-30: "okay lets just start auto posting for tait allen". Only the
clients listed in AUTOPOST_CLIENTS (bridge.env) are posted; everyone else is
still posted by hand from the Posting queue.

How it works, every bridge loop:
  1. A video card that is Ready to post, with Instagram and/or Facebook among
     its platforms, a caption, and a post date of today or earlier, is posted
     once it is past AUTOPOST_TIME (Manila time, default 18:00).
  2. At most one video per client per day, so an overdue backlog goes out one
     a day instead of all at once.
  3. Instagram: the video goes up as a Reel (also shown on the grid). Meta
     downloads the file from a short-lived signed link to the dashboard's
     video storage, processes it (a few minutes), then the bridge publishes it
     on a later loop. Facebook: the video goes on the linked Page.
  4. What was posted is saved on the card (editor_brief.autopost) so nothing
     posts twice. When every platform on the card is done the card moves to
     Posted; a platform we can't post to (LinkedIn, TikTok) keeps it in Ready
     to post for a person to finish.
  5. Tait gets a Telegram message for every post and every problem.

Secrets live in ~/.config/fully-social/bridge.env, never in this (public) repo:
  META_APP_ID, META_APP_SECRET                 the Meta app (for `autopost connect`)
  META_<SLUG>_PAGE_ID / _IG_ID / _PAGE_TOKEN    written by `autopost connect`
  AUTOPOST_CLIENTS=tait-allen                   comma-separated portal addresses
  AUTOPOST_TIME=18:00                           earliest time of day to post (Manila)
  AUTOPOST_PAUSED=1                             stops all auto-posting
"""
import datetime as dt
import json
import re
import urllib.error
import urllib.parse
import urllib.request

GRAPH = "https://graph.facebook.com/v23.0"
MANILA = dt.timezone(dt.timedelta(hours=8))
META_PLATFORMS = {"instagram", "facebook"}
MAX_TRIES = 3


class MetaError(RuntimeError):
    pass


def graph(method, path, params=None, token=None):
    params = dict(params or {})
    if token:
        params["access_token"] = token
    data = urllib.parse.urlencode(params).encode()
    url = path if path.startswith("http") else f"{GRAPH}/{path.lstrip('/')}"
    if method == "GET":
        url, data = f"{url}?{data.decode()}", None
    req = urllib.request.Request(url, data=data, method=method)
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            return json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        body = e.read()[:600].decode(errors="replace")
        try:
            msg = json.loads(body)["error"]["message"]
        except Exception:
            msg = body
        raise MetaError(f"Meta {e.code}: {msg}")


def key(slug, name):
    return f"META_{re.sub(r'[^A-Z0-9]', '_', slug.upper())}_{name}"


def settings(env):
    clients = [c.strip() for c in (env.get("AUTOPOST_CLIENTS") or "").split(",") if c.strip()]
    hh, mm = (env.get("AUTOPOST_TIME") or "18:00").split(":")
    return clients, dt.time(int(hh), int(mm)), env.get("AUTOPOST_PAUSED", "") not in ("", "0", "false", "no")


def creds(env, slug):
    c = {k: env.get(key(slug, k.upper())) for k in ("page_id", "ig_id", "page_token")}
    return c if c["page_token"] and (c["page_id"] or c["ig_id"]) else None


# ── one-time setup ──────────────────────────────────────────────────────
def connect(env, slug, user_token, page_name=None):
    """Turn the short-lived token from Graph API Explorer into a Page token that
    doesn't expire, find the Page and its Instagram account, and return the
    lines to save in bridge.env."""
    app_id, secret = env.get("META_APP_ID"), env.get("META_APP_SECRET")
    if not app_id or not secret:
        raise MetaError("Add META_APP_ID and META_APP_SECRET to bridge.env first (Meta app → App settings → Basic).")
    long = graph("GET", "oauth/access_token", {"grant_type": "fb_exchange_token", "client_id": app_id,
                                               "client_secret": secret, "fb_exchange_token": user_token})["access_token"]
    pages = graph("GET", "me/accounts", {"fields": "id,name,access_token,instagram_business_account{id,username}",
                                         "limit": 100}, long).get("data", [])
    if page_name:
        pages = [p for p in pages if page_name.lower() in p["name"].lower()]
    if not pages:
        raise MetaError("No Facebook Page found for that login. Make sure you picked the Page when you gave the app access.")
    if len(pages) > 1:
        raise MetaError("More than one Page: run again with --page and part of its name: " + ", ".join(p["name"] for p in pages))
    p = pages[0]
    ig = p.get("instagram_business_account") or {}
    lines = {key(slug, "PAGE_ID"): p["id"], key(slug, "PAGE_TOKEN"): p["access_token"]}
    if ig.get("id"):
        lines[key(slug, "IG_ID")] = ig["id"]
    return lines, p["name"], ig.get("username")


def check_connection(env, slug):
    c = creds(env, slug)
    if not c:
        return [f"{slug}: not connected (run: bridge.py autopost connect --client {slug} --token <token>)"]
    out = []
    if c["page_id"]:
        out.append(f"Facebook Page: {graph('GET', c['page_id'], {'fields': 'name'}, c['page_token'])['name']}")
    if c["ig_id"]:
        ig = graph("GET", c["ig_id"], {"fields": "username"}, c["page_token"])
        lim = graph("GET", f"{c['ig_id']}/content_publishing_limit", {"fields": "quota_usage,config"}, c["page_token"]).get("data", [{}])[0]
        out.append(f"Instagram: @{ig.get('username')} (posts used in the last 24 h: {lim.get('quota_usage', '?')}"
                   f" of {(lim.get('config') or {}).get('quota_total', '?')})")
    else:
        out.append("Instagram: not linked to this Page (switch it to a Professional account and link it to the Page)")
    return out


# ── posting ─────────────────────────────────────────────────────────────
def signed_url(sb, path, seconds=6 * 3600):
    r = sb._req("POST", f"/storage/v1/object/sign/review/{urllib.parse.quote(path)}", {"expiresIn": seconds})
    return sb.url + "/storage/v1" + r["signedURL"]


def platforms_of(v):
    p = v.get("platform") or []
    return {x.lower() for x in (p if isinstance(p, list) else [p])}


def wanted(v, c):
    have = set()
    if c.get("ig_id"):
        have.add("instagram")
    if c.get("page_id"):
        have.add("facebook")
    return platforms_of(v) & META_PLATFORMS & have


def step_instagram(sb, v, c, rec, video_url):
    """Start the upload, or check on it and publish it when Meta is done. Returns a log line or None."""
    if rec.get("permalink") or rec.get("media_id"):
        return None
    if not rec.get("container"):
        r = graph("POST", f"{c['ig_id']}/media", {"media_type": "REELS", "video_url": video_url(),
                                                  "caption": v["caption"], "share_to_feed": "true"}, c["page_token"])
        rec["container"] = r["id"]
        rec["started"] = dt.datetime.now(dt.timezone.utc).isoformat()
        return f"autopost: {v['title']} uploading to Instagram"
    s = graph("GET", rec["container"], {"fields": "status_code,status"}, c["page_token"])
    if s.get("status_code") == "FINISHED":
        m = graph("POST", f"{c['ig_id']}/media_publish", {"creation_id": rec["container"]}, c["page_token"])
        rec["media_id"] = m["id"]
        rec["permalink"] = graph("GET", m["id"], {"fields": "permalink"}, c["page_token"]).get("permalink")
        rec["at"] = dt.datetime.now(dt.timezone.utc).isoformat()
        return f"autopost: {v['title']} posted to Instagram {rec['permalink']}"
    if s.get("status_code") in ("ERROR", "EXPIRED"):
        rec.pop("container", None)
        raise MetaError(f"Instagram couldn't process the video: {s.get('status') or s.get('status_code')}")
    return None   # IN_PROGRESS: look again next loop


def step_facebook(sb, v, c, rec, video_url):
    if rec.get("post_id"):
        return None
    r = graph("POST", f"{c['page_id']}/videos", {"file_url": video_url(), "description": v["caption"],
                                                 "title": v["title"][:255]}, c["page_token"])
    rec["post_id"] = r["id"]
    rec["permalink"] = f"https://www.facebook.com/{r['id']}"
    rec["at"] = dt.datetime.now(dt.timezone.utc).isoformat()
    return f"autopost: {v['title']} posted to Facebook {rec['permalink']}"


def run(sb, st, env, notify, now=None, dry=False, only_id=None):
    """One pass. notify(text) texts Tait. Returns log lines."""
    clients, at, paused = settings(env)
    log = []
    if paused or not clients:
        return log
    now = (now or dt.datetime.now(MANILA)).astimezone(MANILA)
    today = now.date().isoformat()
    last = st.setdefault("autopost_last", {})
    warned = st.setdefault("autopost_warned", {})
    for slug in clients:
        c = creds(env, slug)
        if not c:
            continue
        cl = (sb.select("social_clients", f"select=id,name&slug=eq.{urllib.parse.quote(slug)}") or [None])[0]
        if not cl:
            continue
        q = (f"select=id,title,caption,platform,post_date,status,content_type,editor_brief&client_id=eq.{cl['id']}"
             f"&status=eq.ready_to_post&post_date=lte.{today}&order=post_date.asc,created_at.asc")
        if only_id:
            q = f"select=id,title,caption,platform,post_date,status,content_type,editor_brief&id=eq.{only_id}&client_id=eq.{cl['id']}"
        for v in sb.select("social_videos", q):
            if v.get("content_type") not in (None, "video"):
                continue
            plats = wanted(v, c)
            if not plats:
                continue
            eb = v.get("editor_brief") or {}
            ap = eb.setdefault("autopost", {})
            todo = [p for p in sorted(plats) if not (ap.get(p) or {}).get("permalink") and (ap.get(p) or {}).get("tries", 0) < MAX_TRIES]
            in_flight = any((ap.get(p) or {}).get("container") for p in todo)
            if not todo:
                continue
            if not in_flight and not only_id and not dry:
                if now.time() < at or last.get(slug) == today:
                    break           # not time yet / already posted one today: nothing more for this client
            if not (v.get("caption") or "").strip():
                if not dry and warned.get(v["id"]) != today:
                    warned[v["id"]] = today
                    notify(f"Auto-post skipped \"{v['title']}\": it has no caption. Add one on the card and it goes out on the next run.")
                log.append(f"autopost: {v['title']} has no caption, skipped")
                continue
            ver = (sb.select("social_video_versions", f"select=storage_path&video_id=eq.{v['id']}&storage_path=not.is.null"
                                                       f"&order=version.desc&limit=1") or [None])[0]
            if not ver:
                log.append(f"autopost: {v['title']} has no video file, skipped")
                continue
            if dry:
                log.append(f"autopost (dry run): would post {v['title']} to {', '.join(todo)}")
                break
            link = {}
            video_url = lambda: link.setdefault("u", signed_url(sb, ver["storage_path"]))
            for p in todo:
                rec = ap.setdefault(p, {})
                try:
                    line = (step_instagram if p == "instagram" else step_facebook)(sb, v, c, rec, video_url)
                    if line:
                        log.append(line)
                        if "posted to" in line:
                            last[slug] = today
                            notify(f"Posted \"{v['title']}\" to {p.title()}: {rec.get('permalink')}")
                except MetaError as e:
                    rec["tries"] = rec.get("tries", 0) + 1
                    rec["error"] = str(e)[:300]
                    log.append(f"autopost: {v['title']} {p} failed ({rec['tries']}/{MAX_TRIES}): {e}")
                    notify(f"Auto-post to {p.title()} failed for \"{v['title']}\" (try {rec['tries']} of {MAX_TRIES}): {e}")
            patch = {"editor_brief": eb}
            done = {p for p in plats if (ap.get(p) or {}).get("permalink")}
            if done == plats and not (platforms_of(v) - plats):
                patch["status"] = "posted"
                log.append(f"autopost: {v['title']} -> Posted")
            sb.update("social_videos", {"id": v["id"]}, patch)
            break                   # one video per client per pass
    return log
