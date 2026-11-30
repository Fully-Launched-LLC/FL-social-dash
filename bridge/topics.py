"""The weekly local topic finder (Tait, 2026-11-30: "I need a better way to
find good topics that Grad Gig can talk about"; "do all of that").

Generic niche research ran dry for Grad Gig, so this finder looks where a local
service business's topics actually come from. For each client with a
`clients/<slug>/topic-finder.json` it gathers raw finds from:

  1. What people hire them for: the client's own job-request list (`jobs`,
     e.g. Luke's monthly list) plus an optional private export dropped in
     `clients/<slug>/sources/private/` (gitignored): `jobs*.csv` and
     `reviews*.csv`, see EXPORT_FORMAT. Tagged "From <client>'s job requests".
  2. The local calendar: `seasonal` moments in the next 8 weeks (school breaks,
     snow, holidays, the college calendar), each with the jobs it drives.
  3. Local questions: Reddit search on the area's subreddits (public RSS, no
     key; Reddit often rate-limits, and then the run says so and moves on).
  4. Outliers: YouTube Shorts far above their channel's usual views, for the
     packaging (`bridge.py youtube outliers`, needs YOUTUBE_API_KEY).

The bridge only gathers (no AI here, Claude-free): it writes the finds to
`clients/<slug>/research/private/topic-finds/<date>.md` (gitignored) and texts
Tait "N new <client> topics found". Turning finds into ideas is a Claude job
(team-playbook → Content Researcher): Tait says "write <client> ideas" and
Claude files 10-15 with `bridge.py idea add --source research`, deduped against
existing ideas and cards, never inventing client facts.
"""
import csv
import datetime as dt
import json
import pathlib
import re
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

REPO = pathlib.Path(__file__).resolve().parents[1]
UA = "Mozilla/5.0 (Macintosh) fully-social-topic-finder/1.0"
WINDOW_DAYS = 56
EXPORT_FORMAT = """Optional exports from the client, saved in clients/<slug>/sources/private/ (gitignored):
  jobs-YYYY-MM.csv     one row per job request:  date, category, title, description, town
  reviews-YYYY-MM.csv  one row per review:       date, category, stars, review_text, first_name_or_initial
Only `category` (jobs) and `review_text` (reviews) are required; extra columns are ignored."""


def config(slug):
    p = REPO / "clients" / slug / "topic-finder.json"
    return json.loads(p.read_text()) if p.exists() else None


def clients_with_finder():
    return sorted(p.parent.name for p in (REPO / "clients").glob("*/topic-finder.json"))


def _mmdd(s, year):
    m, d = map(int, s.split("-"))
    return dt.date(year, m, d)


def seasonal(cfg, today):
    """Moments that overlap the next WINDOW_DAYS days (windows may wrap the new year)."""
    end, out = today + dt.timedelta(days=WINDOW_DAYS), []
    for s in cfg.get("seasonal", []):
        for y in (today.year - 1, today.year, today.year + 1):
            a, b = _mmdd(s["from"], y), _mmdd(s["to"], y)
            if b < a:
                b = _mmdd(s["to"], y + 1)
            if a <= end and b >= today:
                out.append(dict(s, starts=a.isoformat(), ends=b.isoformat()))
                break
    return out


def own_data(slug):
    """Counts by category from the client's private exports, plus review lines."""
    priv = REPO / "clients" / slug / "sources" / "private"
    cats, reviews = {}, []
    for f in sorted(priv.glob("jobs*.csv")):
        for row in csv.DictReader(f.open(newline="", encoding="utf-8-sig")):
            c = (row.get("category") or "").strip().lower()
            if c:
                cats[c] = cats.get(c, 0) + 1
    for f in sorted(priv.glob("reviews*.csv")):
        for row in csv.DictReader(f.open(newline="", encoding="utf-8-sig")):
            t = (row.get("review_text") or "").strip()
            if t:
                reviews.append({"category": (row.get("category") or "").strip(), "stars": row.get("stars"), "text": t})
    return cats, reviews


def reddit(cfg, seen, limit_per=5):
    finds, notes = [], []
    for sub in cfg.get("subreddits", []):
        for q in cfg.get("reddit_queries", []):
            url = (f"https://www.reddit.com/r/{sub}/search.rss?" +
                   urllib.parse.urlencode({"q": q, "restrict_sr": "on", "sort": "top", "t": "month"}))
            try:
                with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=20) as r:
                    root = ET.fromstring(r.read())
            except urllib.error.HTTPError as e:
                if e.code == 429:
                    notes.append("Reddit rate-limited this run (429); skipped the rest.")
                    return finds, notes
                continue
            except Exception:
                continue
            ns = {"a": "http://www.w3.org/2005/Atom"}
            for e in root.findall("a:entry", ns)[:limit_per]:
                link = (e.find("a:link", ns).get("href") if e.find("a:link", ns) is not None else "")
                if not link or link in seen:
                    continue
                seen.add(link)
                finds.append({"sub": sub, "query": q, "title": (e.findtext("a:title", "", ns) or "").strip(), "link": link})
            time.sleep(2)
    return finds, notes


def youtube(cfg, key, outliers_fn, seen):
    if not key:
        return [], ["No YOUTUBE_API_KEY: skipped outliers."]
    finds = []
    for q in cfg.get("youtube_queries", []):
        try:
            text = outliers_fn(key, q, days=365, limit=4)
        except Exception as e:
            return finds, [f"YouTube: {e}"]
        for line in text.splitlines():
            m = re.match(r"([\d.]+)x · ([\d,]+) views · (.*) · (.*) · (https://youtu\.be/\S+)", line)
            if m and float(m.group(1)) >= 3 and m.group(5) not in seen:
                seen.add(m.group(5))
                finds.append({"query": q, "x": float(m.group(1)), "views": m.group(2), "title": m.group(3),
                              "channel": m.group(4), "link": m.group(5)})
    return finds, []


def existing_titles(sb, client_id):
    rows = sb.select("social_videos", f"select=title&client_id=eq.{client_id}")
    rows += sb.select("social_ideas", f"select=title&client_id=eq.{client_id}")
    return sorted({(r.get("title") or "").strip() for r in rows if r.get("title")})


def find(sb, slug, st, youtube_key=None, outliers_fn=None, today=None):
    """Gather this week's raw finds; write the report; return (count, path, notes)."""
    cfg = config(slug)
    if not cfg:
        raise RuntimeError(f"No clients/{slug}/topic-finder.json")
    today = today or dt.date.today()
    seen = set(st.setdefault("topics_seen", {}).setdefault(slug, []))
    c = (sb.select("social_clients", f"select=id,name&slug=eq.{urllib.parse.quote(slug)}") or [None])[0]
    have = existing_titles(sb, c["id"]) if c else []
    moments = seasonal(cfg, today)
    cats, reviews = own_data(slug)
    rd, n1 = reddit(cfg, seen)
    yt, n2 = youtube(cfg, youtube_key, outliers_fn, seen) if outliers_fn else ([], [])
    st["topics_seen"][slug] = sorted(seen)[-2000:]
    name = cfg.get("client", slug)
    L = [f"# {name}: topic finds, {today.isoformat()}", "",
         "Raw finds for the Content Researcher. Turn the best into 10-15 ideas "
         f"(`bridge.py idea add --client {slug} --source research ...`), each with where it came from, a format and why. "
         "Skip anything already below under 'Already on the board'. Never add facts about the client that aren't in brain.md/sources.", ""]
    L += [f"## 1. What people hire {name} for ({cfg.get('jobs_source', 'their own list')})", ""]
    L += [f"- {j}" for j in cfg.get("jobs", [])]
    if cats:
        L += ["", "From the private jobs export (count by category):"] + [f"- {k}: {v}" for k, v in sorted(cats.items(), key=lambda x: -x[1])]
    if reviews:
        L += ["", "Review lines (private export; quote only with the client's OK):"] + [f"- [{r['category']}, {r['stars']}*] {r['text'][:240]}" for r in reviews[:25]]
    L += ["", "## 2. The local calendar, next 8 weeks", ""]
    L += [f"- {m['starts']} to {m['ends']}: {m['moment']} (jobs: {', '.join(m['jobs']) or 'all'}; {m['source']})" for m in moments]
    L += ["", "## 3. Local questions (Reddit)", ""]
    L += [f"- r/{f['sub']} [{f['query']}]: {f['title']} {f['link']}" for f in rd] or ["- none this run"]
    L += ["", "## 4. Outliers (packaging, YouTube)", ""]
    L += [f"- {f['x']:.1f}x, {f['views']} views: {f['title']} ({f['channel']}) {f['link']}" for f in yt] or ["- none this run"]
    notes = n1 + n2
    if notes:
        L += ["", "## Notes", ""] + [f"- {n}" for n in notes]
    L += ["", "## Already on the board (don't repeat)", ""] + [f"- {t}" for t in have]
    out = REPO / "clients" / slug / "research" / "private" / "topic-finds" / f"{today.isoformat()}.md"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text("\n".join(L) + "\n")
    count = len(moments) + len(rd) + len(yt) + len(cats)
    return count, out, notes


def weekly(sb, st, env, notify, youtube_key=None, outliers_fn=None, today=None):
    """Called from the bridge loop: once a week per client with a topic-finder.json."""
    today = today or dt.date.today()
    log, last = [], st.setdefault("topics_last", {})
    wanted = [s.strip() for s in (env.get("TOPIC_FINDER_CLIENTS") or ",".join(clients_with_finder())).split(",") if s.strip()]
    for slug in wanted:
        if last.get(slug) and (today - dt.date.fromisoformat(last[slug])).days < 7:
            continue
        try:
            n, path, notes = find(sb, slug, st, youtube_key, outliers_fn, today)
        except Exception as e:
            log.append(f"topics {slug}: {e}")
            continue
        last[slug] = today.isoformat()
        name = (config(slug) or {}).get("client", slug)
        notify(f"{n} new {name} topic finds this week (local calendar, Reddit, outliers, their job list). "
               f"Say \"write {name} ideas\" to Claude and they become ideas in Content Ideas.")
        log.append(f"topics {slug}: {n} finds -> {path.relative_to(REPO)}")
    return log
