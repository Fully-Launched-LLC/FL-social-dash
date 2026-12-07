"""Trending sounds for the "Post this now" reminders (Tait, 2026-12-07: "message
me when to post and with the caption and trending audio to add"; sounds from
"both, mixed": creators in his niche plus broad trending).

Weekly (the bridge loop, or `bridge.py sounds refresh` now), for each client
in bridge/sound-sources.json:
  - niche: the client's niche creators' recent reels
  - broad: big general accounts that ride trends
are read with Apify's Instagram Reel Scraper (APIFY_TOKEN in bridge.env;
about $0.30 a run). Licensed songs only ("Original audio" is skipped), from
reels of the last 21 days, ranked by how many reels use them, then views.
Saved to ~/.config/fully-social/trending-sounds.json (local, never in this
public repo). This is a scheduled pull, a named exception to CLAUDE.md
principle 5 that Tait asked for, like the weekly topic finder.

At post time, pick(video, client) asks Claude on this Mac (`claude -p`, Tait's
own plan, no tools) to choose 2 niche sounds and 1 broad one that fit the
video's title, idea and caption, with a one-line why. If Claude can't be
reached it falls back to the top-ranked ones. Each sound carries its
Instagram audio page (instagram.com/reels/audio/<id>/: tap Use audio).
"""
import datetime as dt
import json
import pathlib
import re
import subprocess
import urllib.request

REPO = pathlib.Path(__file__).resolve().parents[1]
SOURCES = REPO / "bridge" / "sound-sources.json"
STORE = pathlib.Path.home() / ".config" / "fully-social" / "trending-sounds.json"
ACTOR = "apify~instagram-reel-scraper"
WEEK = dt.timedelta(days=7)
FRESH_DAYS = 21
CLAUDE = next((p for p in (pathlib.Path.home() / ".local/bin/claude", pathlib.Path("/opt/homebrew/bin/claude"), pathlib.Path("/usr/local/bin/claude")) if p.exists()), "claude")


def load_store():
    try:
        return json.loads(STORE.read_text())
    except Exception:
        return {}


def sources():
    try:
        return {k: v for k, v in json.loads(SOURCES.read_text()).items() if not k.startswith("_")}
    except Exception:
        return {}


# ── pure parts (tested) ─────────────────────────────────────────────────
def sound_of(item):
    """(key, song, artist) for a scraped reel's licensed song, or None."""
    m = item.get("musicInfo") or item.get("music_info") or {}
    if m.get("uses_original_audio") or item.get("usesOriginalAudio"):
        return None
    song = (m.get("song_name") or m.get("title") or item.get("songName") or "").strip()
    artist = (m.get("artist_name") or m.get("display_artist") or item.get("artistName") or "").strip()
    if not song or re.match(r"(?i)^original (audio|sound)", song):
        return None
    aid = str(m.get("audio_id") or m.get("audio_cluster_id") or item.get("audioId") or "").strip()
    return (aid or f"{song.lower()}|{artist.lower()}", song, artist, aid)


def rank(items, pool, now, fresh_days=FRESH_DAYS):
    agg = {}
    for it in items:
        s = sound_of(it)
        if not s:
            continue
        ts = it.get("timestamp") or it.get("takenAt")
        if ts:
            try:
                when = dt.datetime.fromisoformat(str(ts).replace("Z", "+00:00"))
                if now - when > dt.timedelta(days=fresh_days):
                    continue
            except ValueError:
                pass
        key, song, artist, aid = s
        a = agg.setdefault(key, {"song": song, "artist": artist, "audioId": aid, "pool": pool, "reels": 0, "views": 0, "creators": [],
                                 "link": f"https://www.instagram.com/reels/audio/{aid}/" if aid else "", "example": ""})
        a["reels"] += 1
        a["views"] += int(it.get("videoPlayCount") or it.get("videoViewCount") or it.get("playCount") or 0)
        who = it.get("ownerUsername") or ""
        if who and who not in a["creators"]:
            a["creators"].append(who)
        if not a["example"] and it.get("shortCode"):
            a["example"] = f"https://www.instagram.com/reel/{it['shortCode']}/"
    return sorted(agg.values(), key=lambda a: (-a["reels"], -a["views"]))


def fallback_pick(pool_sounds):
    niche = [s for s in pool_sounds if s["pool"] == "niche"][:2]
    broad = [s for s in pool_sounds if s["pool"] == "broad"][:1]
    return niche + broad or pool_sounds[:3]


def parse_pick(text, candidates):
    """Claude's answer: a JSON list of {"n": <number>, "why": "..."}."""
    m = re.search(r"\[.*\]", text or "", re.S)
    if not m:
        return []
    out = []
    for p in json.loads(m.group(0)):
        i = int(p.get("n", 0)) - 1
        if 0 <= i < len(candidates) and candidates[i] not in out:
            out.append(dict(candidates[i], why=str(p.get("why") or "")[:160]))
    return out[:3]


# ── network parts ───────────────────────────────────────────────────────
def scrape(token, usernames, per_account=12):
    body = json.dumps({"username": usernames, "resultsLimit": per_account}).encode()
    req = urllib.request.Request(f"https://api.apify.com/v2/acts/{ACTOR}/run-sync-get-dataset-items?timeout=600",
                                 data=body, headers={"Content-Type": "application/json", "Authorization": f"Bearer {token}"})
    with urllib.request.urlopen(req, timeout=660) as r:
        return json.loads(r.read() or b"[]")


def refresh(env, now=None, only=None):
    """Scrape every client's sources. Returns log lines."""
    token = (env.get("APIFY_TOKEN") or "").strip()
    if not token:
        return ["sounds: no APIFY_TOKEN in bridge.env, so no refresh (see bridge/README.md)"]
    now = now or dt.datetime.now(dt.timezone.utc)
    store, log = load_store(), []
    for slug, src in sources().items():
        if only and slug != only:
            continue
        found = []
        for pool in ("niche", "broad"):
            names = [n.lstrip("@").strip() for n in src.get(pool, []) if n.strip()]
            if names:
                found += rank(scrape(token, names), pool, now)[:15]
        if not found:
            log.append(f"sounds: {slug} has no creators listed in bridge/sound-sources.json")
            continue
        store[slug] = {"refreshedAt": now.isoformat(), "sounds": found}
        log.append(f"sounds: {slug} refreshed, {sum(s['pool'] == 'niche' for s in found)} niche + {sum(s['pool'] == 'broad' for s in found)} broad")
    STORE.parent.mkdir(parents=True, exist_ok=True)
    STORE.write_text(json.dumps(store, indent=1))
    return log


def weekly(env, notify, now=None):
    """Called every bridge loop: refreshes a client's sounds once a week."""
    now = now or dt.datetime.now(dt.timezone.utc)
    if not (env.get("APIFY_TOKEN") or "").strip():
        return []
    store, log = load_store(), []
    for slug in sources():
        last = (store.get(slug) or {}).get("refreshedAt")
        if last and now - dt.datetime.fromisoformat(last) < WEEK:
            continue
        lines = refresh(env, now, only=slug)
        log += lines
        if lines and "refreshed" in lines[-1]:
            notify("🎵 " + lines[-1].replace("sounds: ", "Trending sounds: "))
    return log


def pick(video, client):
    sounds = (load_store().get(client["slug"]) or {}).get("sounds") or []
    if not sounds:
        return []
    cands = [s for s in sounds if s["pool"] == "niche"][:12] + [s for s in sounds if s["pool"] == "broad"][:8]
    listing = "\n".join(f"{i}. [{s['pool']}] {s['song']} – {s['artist']} ({s['reels']} reels)" for i, s in enumerate(cands, 1))
    prompt = (f"Pick trending Instagram sounds for a reel. Reel title: {video.get('title')}\n"
              f"Caption: {(video.get('caption') or '')[:600]}\nOn-screen text: {video.get('on_screen_caption') or ''}\n"
              f"Creator's style: {client['name']}'s brand.\n\nTrending sounds:\n{listing}\n\n"
              "Choose 2 [niche] and 1 [broad] whose mood fits this reel (energy, emotion, pacing; a talking-head reel needs "
              "music that sits under a voice). Answer ONLY with JSON: [{\"n\": <number>, \"why\": \"<under 15 words>\"}, ...]")
    try:
        out = subprocess.run([str(CLAUDE), "-p", "--model", "sonnet", prompt], capture_output=True, text=True, timeout=180)
        chosen = parse_pick(out.stdout, cands)
        if chosen:
            return chosen
    except Exception:
        pass
    return fallback_pick(cands)
