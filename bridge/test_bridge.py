"""Tests for the bridge's decisions (no network): python3 bridge/test_bridge.py"""
import sys, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from bridge import plan_jobs, plan_style_jobs, plan_mood_sorts, questions_from_text, timeline, plan_dates, match_client, idea_title, months_ahead, plan_script_jobs, script_signature, card_folder_name, plan_edit_jobs, edit_signature, desk_message, agent_rows, needs_from_error, is_idea, strip_idea, team_lead_note, drive_files_to_trash
import bridge, tempfile
import datetime as dt

SINCE = "2026-10-21T12:00:00+00:00"
old = {"id": "a", "name": "Grad Gig", "slug": "gg", "created_at": "2026-09-01T00:00:00+00:00", "onboarding_questions": None}
new = {"id": "b", "name": "New Co", "slug": "new", "created_at": "2026-10-21T13:00:00+00:00", "onboarding_questions": None}
skip = {"id": "c", "name": "Skip", "slug": "skip", "created_at": "2026-10-21T13:00:00+00:00", "onboarding_questions": None, "skip_onboarding": True}
fails = 0
def check(name, cond, extra=None):
    global fails
    print(("ok   " if cond else "FAIL ") + name + ("" if cond or extra is None else f"  {extra}"))
    fails += not cond

j = plan_jobs([old, new, skip], [], [], SINCE)
check("only a new client (not skipping onboarding) gets questions", [c["id"] for c in j["questions"]] == ["b"])
j = plan_jobs([new], [{"client_id": "b", "questions_requested_at": "2026-10-21T13:01:00+00:00"}], [], SINCE)
check("questions asked once", j["questions"] == [])
j = plan_jobs([dict(new, onboarding_questions=[{"section": "x", "items": [{"q": "y"}]}])], [], [], SINCE)
check("client with questions already: none asked", j["questions"] == [])

ob_old = {"client_id": "a", "voice_memo_path": "a/voice-memo/old.m4a", "voice_memo_uploaded_at": "2026-09-28T00:00:00+00:00"}
ob_new = {"client_id": "b", "voice_memo_path": "b/voice-memo/new.m4a", "voice_memo_uploaded_at": "2026-10-21T14:00:00+00:00", "questions_requested_at": "x"}
j = plan_jobs([old, new], [ob_old, ob_new], [], SINCE)
check("only voice memos uploaded after install are imported", [m["path"] for m in j["import_memos"]] == ["b/voice-memo/new.m4a"])
ob_two = dict(ob_new, brand={"voice_memos": [{"path": "b/voice-memo/first.m4a", "uploaded_at": "2026-10-21T13:30:00+00:00"},
    {"path": "b/voice-memo/new.m4a", "uploaded_at": "2026-10-21T14:00:00+00:00"}, {"path": "a/voice-memo/theirs.m4a", "uploaded_at": "2026-10-21T14:00:00+00:00"}]})
j = plan_jobs([old, new], [ob_old, ob_two], [], SINCE)
check("every memo they recorded is imported once, only from their own folder", [m["path"] for m in j["import_memos"]] == ["b/voice-memo/first.m4a", "b/voice-memo/new.m4a"])
rec = {"id": "r1", "client_id": "b", "storage_path": "b/voice-memo/new.m4a", "transcript_status": "waiting"}
j = plan_jobs([old, new], [ob_old, ob_new], [rec], SINCE)
check("imported memo isn't imported twice", j["import_memos"] == [])
check("waiting recording gets transcribed", [r["id"] for r in j["transcribe"]] == ["r1"])
done = dict(rec, transcript_status="done", transcribed_at="2026-10-21T14:05:00+00:00")
j = plan_jobs([old, new], [ob_old, ob_new], [done], SINCE)
check("a new transcript starts the documents", [c["id"] for c in j["documents"]] == ["b"])
j = plan_jobs([old, new], [ob_old, dict(ob_new, docs_requested_at="2026-10-21T14:06:00+00:00")], [done], SINCE)
check("documents asked once per new transcript", j["documents"] == [])
call = {"id": "r2", "client_id": "b", "storage_path": "b/calls/c.m4a", "transcript_status": "done", "transcribed_at": "2026-10-22T10:00:00+00:00"}
j = plan_jobs([old, new], [ob_old, dict(ob_new, docs_requested_at="2026-10-21T14:06:00+00:00")], [done, call], SINCE)
check("a later call recording rebuilds the documents", [c["id"] for c in j["documents"]] == ["b"])

qs = questions_from_text("""## Your business
Note: Talk like you would to a friend.
- What do you sell?
- [story] A time a customer surprised you
## Your brand
- What colours do you use?""")
check("questions parse into sections", [s["section"] for s in qs] == ["Your business", "Your brand"])
check("note kept, story marked, ids unique", qs[0]["note"].startswith("Talk") and qs[0]["items"][1].get("story") is True and len({i["id"] for s in qs for i in s["items"]}) == 3)
check("no-note section has no note key", "note" not in qs[1])
# ── editing guidelines (Phase 4) ──
gg = {"id": "a", "name": "Grad Gig", "slug": "gg"}
brand_ok = {"client_id": "a", "kind": "brand_guidelines", "status": "approved"}
brand_desk = dict(brand_ok, status="on_desk")
guide = {"client_id": "a", "kind": "editing_guidelines", "status": "on_desk"}
j = plan_style_jobs([gg], [], [brand_desk], [])
check("no guidelines until the brand guidelines are approved", j["build"] == [] and j["update"] == [])
j = plan_style_jobs([gg], [], [brand_ok], [])
check("approved brand guidelines start the editing guidelines", [c["id"] for c in j["build"]] == ["a"])
j = plan_style_jobs([gg], [{"client_id": "a", "style_requested_at": "2026-10-21T15:00:00"}], [brand_ok], [])
check("asked once", j["build"] == [] and j["update"] == [])
mb_old = {"client_id": "a", "created_at": "2026-10-21T14:00:00", "used_at": None}
mb_new = {"client_id": "a", "created_at": "2026-10-21T16:00:00", "used_at": None}
j = plan_style_jobs([gg], [{"client_id": "a", "style_requested_at": "2026-10-21T15:00:00"}], [brand_ok, guide], [mb_old])
check("items already there when it was asked aren't a new update", j["update"] == [])
j = plan_style_jobs([gg], [{"client_id": "a", "style_requested_at": "2026-10-21T15:00:00"}], [brand_ok, guide], [mb_old, mb_new])
check("new moodboard items update the guidelines", [c["id"] for c in j["update"]] == ["a"])
j = plan_style_jobs([gg], [], [brand_ok, guide], [{"client_id": None, "created_at": "x", "used_at": None}])

# Moodboard groups (2026-10-22): new ungrouped drops → one sort job, not twice.
mb = [{"client_id": "a", "created_at": "2026-10-22T10:00", "section": None}, {"client_id": "a", "created_at": "2026-10-22T09:00", "section": "type"}]
check("ungrouped drop asks the Art Director", [c["id"] for c, _ in plan_mood_sorts([gg], mb, {})] == ["a"])
check("not asked twice for the same drops", plan_mood_sorts([gg], mb, {"a": "2026-10-22T10:00"}) == [])
check("grouped items need no sort", plan_mood_sorts([gg], mb[1:], {}) == [])
check("house moodboard items update the house style", j["house"] is True and j["update"] == [])

# ── ideas (Phase 5) ──
check("timeline: script P-13, film P-10, edit P-7", timeline("2026-11-20") == {"post": "2026-11-20", "script_due": "2026-11-07", "film_by": "2026-11-10", "edit_due": "2026-11-13"})
d = plan_dates("2026-11-01", 20)
check("20 post dates, all weekdays in November", len(d) == 20 and all(x.startswith("2026-11") and dt.date.fromisoformat(x).weekday() < 5 for x in d) and len(set(d)) == 20)
check("spread across the month", d[0] <= "2026-11-04" and d[-1] >= "2026-11-26", d)
d = plan_dates("2026-11-01", 20, ["2026-11-14"])
check("special request keeps its day (even a Saturday) and counts toward 20", "2026-11-14" in d and len(d) == 20)
cl = [{"name": "Grad Gig", "slug": "grad-gig"}, {"name": "Fully Launched", "slug": "fully-launched"}]
c, body = match_client("Grad Gig: snow shovelling for seniors", cl)
check("client name before a colon", c["slug"] == "grad-gig" and body == "snow shovelling for seniors")
c, body = match_client("fully launched - a hook about founders", cl)
check("lowercase name with a dash", c["slug"] == "fully-launched" and body == "a hook about founders")
c, body = match_client("Grad Gig - x", cl)
check("name with a dash", c["slug"] == "grad-gig" and body == "x")
c, body = match_client("Grad gig test idea: what Wheaton snow rules say", cl)
check("name at the start, colon later", c["slug"] == "grad-gig" and body == "test idea: what Wheaton snow rules say", body)
c, body = match_client("grad-gig snow rules", cl)
check("portal address with a dash, no colon", c["slug"] == "grad-gig" and body == "snow rules", body)
c, body = match_client("Graduation party ideas", cl)
check("a word that only starts like a client isn't a match", c is None)
c, body = match_client("just an idea with no client", cl)
check("no client named -> ask", c is None and body == "just an idea with no client")
check("idea title is the first sentence", idea_title("Snow rules for seniors. More detail here.") == "Snow rules for seniors.")
check("plans are for next month", months_ahead(dt.date(2026, 10, 21)) == "2026-11-01" and months_ahead(dt.date(2026, 12, 10)) == "2027-01-01")

# ── scripts (Phase 6) ──
v1 = {"id": "v1", "client_id": "a", "status": "scripting", "note": None, "editor_brief": {}}
v2 = {"id": "v2", "client_id": "a", "status": "script_review", "note": None, "editor_brief": {}}
j = plan_script_jobs([v1, v2], {})
check("new Scripting cards go to the Writer, grouped by client", list(j) == ["a"] and [v["id"] for v in j["a"]] == ["v1"])
j = plan_script_jobs([v1], {"v1": script_signature(v1)})
check("asked once", j == {})
back = dict(v1, editor_brief={"scriptNotes": [{"note": "punchier"}]})
check("Tait's send-back asks again", list(plan_script_jobs([back], {"v1": script_signature(v1)})) == ["a"])
client = dict(v1, note="change the ending")
check("client's requested changes ask again", list(plan_script_jobs([client], {"v1": script_signature(v1)})) == ["a"])
check("card folder name like Tait's", card_folder_name(20, {"title": 'Snow: rules?', "post_date": "2026-11-14"}) == "20. Snow rules (posts Nov 14)")

# ── editing (Phase 7) ──
r1 = {"id": "e1", "client_id": "a", "status": "ready_to_edit", "editor_id": None, "editor_brief": {}}
j = plan_edit_jobs([r1], {"a"}, set(), {})
check("footage in + guidelines approved -> the AI Editor starts", [v["id"] for v in j["start"]] == ["e1"])
j = plan_edit_jobs([r1], set(), set(), {})
check("guidelines not approved -> it waits (Tait's rule)", j["start"] == [] and [v["id"] for v in j["waiting"]] == ["e1"])
j = plan_edit_jobs([r1], {"a"}, {"e1"}, {})
check("clips still moving to Drive -> not yet", j["start"] == [] and j["waiting"] == [])
j = plan_edit_jobs([dict(r1, editor_id="human")], {"a"}, set(), {})
check("a human editor's card is left alone", j["start"] == [])
w = {"id": "e2", "client_id": "a", "status": "with_editor", "editor_id": None, "editor_brief": {"aiEditor": True}, "client_revision_rounds": 0}
check("with the AI Editor, nothing new -> nothing", plan_edit_jobs([w], {"a"}, set(), {"e2": edit_signature(w)})["revise"] == [])
w2 = dict(w, editor_brief={"aiEditor": True, "revisions": "0:12 louder"})
check("Tait's revisions -> revise", [v["id"] for v in plan_edit_jobs([w2], {"a"}, set(), {"e2": edit_signature(w)})["revise"]] == ["e2"])
w3 = dict(w, note="change the music", client_revision_rounds=1)
check("client's round -> revise", [v["id"] for v in plan_edit_jobs([w3], {"a"}, set(), {"e2": edit_signature(w)})["revise"]] == ["e2"])
check("sent to the AI Editor from the dashboard -> start", [v["id"] for v in plan_edit_jobs([w], {"a"}, set(), {})["revise"]] == ["e2"])
m = desk_message({"plan": [], "doc": ["d"], "script": ["s1", "s2"], "video": ["v"], "post": []}, {"s2"})
check("desk notice groups everything", m.startswith("On your desk: 1 document, 2 scripts, 1 video to review (1 new)."), m)

# ── agent room (Phase 8) ──
ags = [{"id": "e", "name": "Content Editor", "status": "running", "title": "Editor"}, {"id": "r", "name": "Content Researcher", "status": "idle"},
       {"id": "w", "name": "Content Writer", "status": "idle"}, {"id": "p", "name": "Content Poster", "status": "paused"}]
iss = [{"id": "1", "identifier": "FUL-40", "title": "Grad Gig: edit the video: Leaf rules", "status": "in_progress", "assigneeAgentId": "e", "updatedAt": "2"},
       {"id": "2", "identifier": "FUL-41", "title": "New Co: weekly research", "status": "todo", "assigneeAgentId": "r", "updatedAt": "1"}]
runs = {"r": {"status": "failed", "error": "Claude run failed: You've hit your session limit"}}
rows = {r["agent"]: r for r in agent_rows(ags, iss, runs, [{"id": "gg", "name": "Grad Gig"}], {"e": "Rendering v2"})}
check("working agent: its task, client, task id, last line", rows["Content Editor"]["status"] == "working" and rows["Content Editor"]["working_on"].endswith("Leaf rules") and rows["Content Editor"]["client_id"] == "gg" and rows["Content Editor"]["paperclip_task"] == "FUL-40" and rows["Content Editor"]["last_line"] == "Rendering v2")
check("failed run: stuck, and what Tait can do", rows["Content Researcher"]["status"] == "stuck" and "session limit" in rows["Content Researcher"]["stuck_on"] and "usage limit" in rows["Content Researcher"]["needs_from_tait"])
check("idle and paused", rows["Content Writer"]["status"] == "idle" and rows["Content Poster"]["status"] == "paused" and rows["Content Poster"]["paused"] is True)
soon = (dt.datetime.now(dt.timezone.utc)).isoformat()
iss2 = iss + [{"id": "3", "identifier": "FUL-42", "title": "Grad Gig: script 2 cards", "status": "in_progress", "assigneeAgentId": "w", "createdByAgentId": "e", "updatedAt": soon},
              {"id": "4", "identifier": "FUL-43", "title": "Approve: Grad Gig plan", "status": "in_review", "assigneeUserId": "local-board", "createdByAgentId": "w", "updatedAt": soon},
              {"id": "5", "identifier": "FUL-44", "title": "Old work", "status": "done", "assigneeAgentId": "r", "createdByUserId": "local-board", "updatedAt": "2020-01-01"}]
rows2 = {r["agent"]: r for r in agent_rows(ags, iss2, {}, [])}
check("live hand-off between agents is on the receiver", {"from": "Content Editor", "to": "Content Writer", "task": "Grad Gig: script 2 cards"} in rows2["Content Writer"]["handoffs"], rows2["Content Writer"]["handoffs"])
check("hand-off to Tait is on the sender", any(h["to"] == "Tait" for h in rows2["Content Writer"]["handoffs"]))
check("old finished work isn't drawn", rows2["Content Researcher"]["handoffs"] == [])
check("Apify out of credit is something Tait can fix", "Apify" in (needs_from_error("Apify: monthly usage limit exceeded, add credit") or ""))
check("an unknown error needs no action from Tait", needs_from_error("TypeError: x") is None)

# ── Telegram as the main channel ──
check("'idea …' is an idea", is_idea("idea Grad Gig: snow") and is_idea("Idea: Hesedea x") and is_idea("💡 Hesedea: y"))
check("anything else goes to Claude", not is_idea("use cream subtitles") and not is_idea("Hesedea: use cream") and not is_idea("ideally tomorrow"))
check("the idea word is stripped", strip_idea("idea: Grad Gig: snow") == "Grad Gig: snow" and strip_idea("💡 Hesedea - x") == "Hesedea - x")


# ── "Post this now" reminders (post_reminders.py) and trending sounds (sounds.py) ──
import post_reminders as pr, sounds as snd
from zoneinfo import ZoneInfo
NY = ZoneInfo("America/New_York")
ta = {"id": "t", "name": "Tait Allen", "slug": "tait-allen", "post_time": "10:00:00", "post_timezone": "America/New_York", "posts_per_week": None}
def card(**k):
    return dict({"id": "v1", "client_id": "t", "title": "TA8", "status": "ready_to_post", "content_type": "video", "caption": "cap",
                 "post_date": "2026-12-08", "post_time": None, "editor_brief": {}, "platform": ["instagram"]}, **k)
def acts(vs, now):
    return [(a, v["id"]) for a, v, c in pr.plan(vs, [ta], now)]
at = lambda y, mo, d, h, mi=0: dt.datetime(y, mo, d, h, mi, tzinfo=NY)
check("reminder: slot is 10:00 New York on the post date", pr.due_at(card(), ta) == at(2026, 12, 8, 10))
check("reminder: a card's own time beats the client's", pr.due_at(card(post_time="14:30:00"), ta) == at(2026, 12, 8, 14, 30))
check("reminder: 10:00 stays 10:00 across daylight saving (EDT in July)", pr.due_at(card(post_date="2027-07-06"), ta).utcoffset() == dt.timedelta(hours=-4))
check("reminder: nothing at 9:59", acts([card()], at(2026, 12, 8, 9, 59)) == [])
check("reminder: send at 10:00 exactly", acts([card()], at(2026, 12, 8, 10)) == [("send", "v1")])
check("reminder: still sent 3 hours late (Mac asleep)", acts([card()], at(2026, 12, 8, 13)) == [("send", "v1")])
check("reminder: over 12 hours late -> listed as overdue, not fired", acts([card()], at(2026, 12, 9, 23)) == [("overdue", "v1")])
check("reminder: overdue noted once", acts([card(editor_brief={"postReminder": {"slot": pr.slot_key(card(), ta), "overdueAt": "x"}})], at(2026, 12, 9, 23)) == [])
check("reminder: no caption -> told once", acts([card(caption="")], at(2026, 12, 8, 10)) == [("no_caption", "v1")])
told = {"postReminder": {"slot": pr.slot_key(card(), ta), "captionMissingAt": at(2026, 12, 8, 10).isoformat()}}
check("reminder: caption added a day later -> sent then", acts([card(editor_brief=told)], at(2026, 12, 9, 15)) == [("send", "v1")])
check("reminder: caption still missing -> quiet", acts([card(caption="", editor_brief=told)], at(2026, 12, 8, 11)) == [])
sent_eb = {"postReminder": {"slot": pr.slot_key(card(), ta), "sentAt": at(2026, 12, 8, 10).isoformat()}}
check("reminder: never sent twice", acts([card(editor_brief=sent_eb)], at(2026, 12, 8, 11)) == [])
check("reminder: one nudge 2 hours after", acts([card(editor_brief=sent_eb)], at(2026, 12, 8, 12)) == [("nudge", "v1")])
check("reminder: moving the date re-arms it", acts([card(post_date="2026-12-10", editor_brief=sent_eb)], at(2026, 12, 10, 10)) == [("send", "v1")])
snz = {"postReminder": {"slot": pr.slot_key(card(), ta), "snoozeUntil": at(2026, 12, 8, 11).isoformat()}}
check("reminder: snoozed waits an hour", acts([card(editor_brief=snz)], at(2026, 12, 8, 10, 30)) == [] and acts([card(editor_brief=snz)], at(2026, 12, 8, 11)) == [("send", "v1")])
check("reminder: no date -> gets scheduled", acts([card(post_date=None)], at(2026, 12, 8, 9)) == [("schedule", "v1")])
check("reminder: LinkedIn posts and other stages ignored", acts([card(content_type="linkedin_post"), card(id="v2", status="in_review")], at(2026, 12, 8, 10)) == [])
check("reminder: other clients ignored", pr.plan([card(client_id="zz")], [ta], at(2026, 12, 8, 10)) == [])
# Tue 2026-12-08 09:00: today's slot hasn't passed -> today; taken -> Wed
check("slot: today if 10:00 hasn't passed", pr.next_open_day({}, 5, at(2026, 12, 8, 9), dt.time(10)) == dt.date(2026, 12, 8))
check("slot: tomorrow once 10:00 passed", pr.next_open_day({}, 5, at(2026, 12, 8, 11), dt.time(10)) == dt.date(2026, 12, 9))
check("slot: skips days with a video and weekends", pr.next_open_day({"2026-12-11": 1}, 5, at(2026, 12, 10, 11), dt.time(10)) == dt.date(2026, 12, 14))
check("slot: 3 a week = Mon/Wed/Fri", pr.next_open_day({}, 3, at(2026, 12, 8, 11), dt.time(10)) == dt.date(2026, 12, 9))
check("slot: never Christmas Eve or Day", pr.next_open_day({}, 7, at(2026, 12, 23, 11), dt.time(10)) == dt.date(2026, 12, 26))
check("slot: 21 a week = 3 a day, every day", pr.next_open_day({"2026-12-12": 2}, 21, at(2026, 12, 11, 11), dt.time(10)) == dt.date(2026, 12, 12)
      and pr.next_open_day({"2026-12-12": 3}, 21, at(2026, 12, 11, 11), dt.time(10)) == dt.date(2026, 12, 13))
check("reminder: message says POST THIS NOW with the title", pr.post_message(card(), ta, at(2026, 12, 8, 10), at(2026, 12, 8, 10)).startswith("🎬 POST THIS NOW\nTait Allen: TA8"))
check("reminder: late message says when it was due", "it was due Tue Dec 8, 10:00 AM EST" in pr.post_message(card(), ta, at(2026, 12, 8, 10), at(2026, 12, 8, 13)))
check("reminder: buttons carry the card id", "rp:posted:v1" in pr.buttons("v1") and "rp:snooze:v1" in pr.buttons("v1"))
now0 = dt.datetime(2026, 12, 7, tzinfo=dt.timezone.utc)
reels = [{"musicInfo": {"song_name": "Nightcall", "artist_name": "Kavinsky", "audio_id": "111"}, "videoPlayCount": 5000, "ownerUsername": "a", "timestamp": "2026-12-01T00:00:00Z", "shortCode": "X1"},
         {"musicInfo": {"song_name": "Nightcall", "artist_name": "Kavinsky", "audio_id": "111"}, "videoPlayCount": 100, "ownerUsername": "b", "timestamp": "2026-12-02T00:00:00Z"},
         {"musicInfo": {"song_name": "Original audio", "artist_name": "a", "audio_id": "9"}, "videoPlayCount": 9e9, "timestamp": "2026-12-02T00:00:00Z"},
         {"musicInfo": {"song_name": "Old Song", "artist_name": "z", "audio_id": "222"}, "videoPlayCount": 9e8, "timestamp": "2026-09-01T00:00:00Z"},
         {"musicInfo": {"uses_original_audio": True, "song_name": "x"}},
         {"musicInfo": {"song_name": "Midnight City", "artist_name": "M83", "audio_id": "333"}, "videoPlayCount": 90000, "ownerUsername": "c", "timestamp": "2026-12-03T00:00:00Z"}]
rk = snd.rank(reels, "niche", now0)
check("sounds: original audio and old reels skipped; most-used first", [r["song"] for r in rk] == ["Nightcall", "Midnight City"], rk)
check("sounds: counts reels, views, creators, audio page link", rk[0]["reels"] == 2 and rk[0]["views"] == 5100 and rk[0]["creators"] == ["a", "b"] and rk[0]["link"] == "https://www.instagram.com/reels/audio/111/")
cands = rk + [dict(rk[0], song="Broad Hit", pool="broad")]
check("sounds: Claude's pick parsed in its order, with why", [p["song"] for p in snd.parse_pick('Sure: [{"n": 2, "why": "slow build"}, {"n": 3, "why": "x"}]', cands)] == ["Midnight City", "Broad Hit"])
check("sounds: a bad answer gives nothing (then the fallback)", snd.parse_pick("no idea", cands) == [] and snd.parse_pick('[{"n": 99}]', cands) == [])
check("sounds: fallback = top 2 niche + top broad", [p["song"] for p in snd.fallback_pick(cands)] == ["Nightcall", "Midnight City", "Broad Hit"])
check("sounds: message lists links and asks for Posted", "instagram.com/reels/audio/111" in pr.sounds_message(rk) and "✅ Posted" in pr.sounds_message(rk))
check("sounds: empty list still tells him where to find one", "Add audio → Trending" in pr.sounds_message([]))
_eb = bridge.caption_draft({"kind": "broll"}, "One", "Two", "Three", "On screen", "Cover")
check("captions put: 3 caption ideas, best first, the rest of editor_brief kept", _eb["captionDraft"]["captions"] == ["One", "Two", "Three"] and _eb["kind"] == "broll" and _eb["captionDraft"]["onScreenCaption"] == "On screen", _eb)
check("captions put: blanks and repeats dropped", bridge.caption_draft({}, "One", " ", "One")["captionDraft"]["captions"] == ["One"])
check("captions put: --caption2 only still works", bridge.caption_draft({}, "One", "Two")["captionDraft"]["captions"] == ["One", "Two"])
try:
    bridge.caption_draft({}, "One", "Two", "Three \u2014 dash"); check("captions put: an em dash is refused", False)
except ValueError:
    check("captions put: an em dash is refused", True)
print("all passed" if not fails else f"{fails} failed")
note = team_lead_note([{"text": "L1-64 yes", "voice": False, "files": []},
                       {"text": "use the light yellow", "voice": True, "files": ["/c/tg-x.jpg"]}])
check("Team Lead note keeps every message in order", note.index("L1-64 yes") < note.index("use the light yellow"))
check("Team Lead note marks voice notes and lists files", "🎤 voice note: use the light yellow" in note and "file: /c/tg-x.jpg" in note)
check("Team Lead note asks for a reply first", "telegram send" in note)

# ── Abandon video: only this video's own Drive files go to the trash ──
with tempfile.TemporaryDirectory() as d:
    fin = pathlib.Path(d)
    (fin / "Bad cut.mp4").write_text("x"); (fin / "Keep me.mp4").write_text("x")
    (fin / "old").mkdir(); (fin / "old" / "v1.mp4").write_text("x"); (fin / "old" / "other.mp4").write_text("x")
    ids = {str(fin / "old" / "v1.mp4"): "DRV1", str(fin / "old" / "other.mp4"): "DRV9"}
    real = bridge.drive_id
    bridge.drive_id = lambda p: ids.get(str(p))
    v = {"editor_brief": {"finishedCopy": {"name": "Bad cut.mp4"}}, "final_cut_url": None}
    got = sorted(p.name for p in drive_files_to_trash(v, [{"file_id": "DRV1"}, {"file_id": None}], fin))
    bridge.drive_id = real
    check("abandon: its approved copy and its versions' Drive files, nothing else", got == ["Bad cut.mp4", "v1.mp4"], got)
    check("abandon: nothing when the video was never on Drive", drive_files_to_trash({"editor_brief": {}}, [], fin) == [])
    check("abandon: no folder, nothing", drive_files_to_trash(v, [], None) == [])

# PAPERCLIP=off (Tait, 2026-11-05): no agent tasks, the rest still runs.
with tempfile.TemporaryDirectory() as d:
    cfg = pathlib.Path(d) / "bridge.env"; cfg.write_text("PAPERCLIP=off\n")
    real_cfg, real_state, real_fns = bridge.CONFIG, bridge.STATE, {}
    bridge.CONFIG, bridge.STATE = cfg, pathlib.Path(d) / "state.json"
    calls, ran = [], []
    class FakeSB:
        def select(self, table, q=""):
            if table == "social_clients": return [dict(new, created_at="2099-01-01T00:00:00+00:00", status="active")]
            if table == "social_videos" and "scripting" in q: return [{"id": "v1", "client_id": "b", "title": "T", "status": "scripting", "note": None, "post_date": None, "editor_brief": {}}]
            return []
        def update(self, *a): calls.append(("update",) + a)
        def insert(self, *a, **k): calls.append(("insert",) + a)
    for name in ("move_footage", "copy_finished", "delete_abandoned", "notify_tait", "notify_clients", "remind_film", "handle_telegram", "link_previews"):
        real_fns[name] = getattr(bridge, name)
        setattr(bridge, name, (lambda n: lambda *a, **k: ran.append(n) or [])(name))
    real_topics = bridge.topics.weekly   # the weekly topic finder fetches the web; not what this test checks
    bridge.topics.weekly = lambda *a, **k: ran.append("topics") or []
    real_req = bridge.urllib.request.urlopen
    bridge.urllib.request.urlopen = lambda *a, **k: calls.append(("http",) + a) or (_ for _ in ()).throw(RuntimeError("no network"))
    try:
        log = bridge.check(FakeSB(), verbose=False)
        check("paperclip off: no agent tasks, no calls to Paperclip", not any(c[0] == "http" for c in calls) and not any("->" in l for l in log), (calls, log))
        check("paperclip off: footage, finished videos and notifications still run", {"move_footage", "copy_finished", "notify_tait", "notify_clients", "remind_film", "handle_telegram"} <= set(ran), ran)
        check("paperclip off: nothing marked as asked (so turning it back on picks them up)", not any(c[0] in ("insert", "update") for c in calls), calls)
        try: bridge.paperclip("GET", "/x"); refused = False
        except RuntimeError as e: refused = "off" in str(e)
        check("paperclip() refuses while off", refused)
    finally:
        bridge.urllib.request.urlopen = real_req
        bridge.topics.weekly = real_topics
        for n, f in real_fns.items(): setattr(bridge, n, f)
        bridge.CONFIG, bridge.STATE = real_cfg, real_state

# The posting queue (Tait, 2026-11-06).
vq = [{"id": "v2", "title": "B", "post_date": "2026-12-02", "platform": ["instagram", "facebook"], "caption": "cap B", "editor_brief": {"finishedCopy": {"name": "B.mp4"}}},
      {"id": "v1", "title": "A", "post_date": "2026-12-01", "platform": ["linkedin"], "caption": "cap A", "on_screen_caption": "on A", "editor_brief": {"finishedCopy": {"name": "A.mp4"}}},
      {"id": "v3", "title": "C", "post_date": "2026-12-03", "platform": [], "caption": "", "editor_brief": {"finishedCopy": {"name": "C.mp4"}}},
      {"id": "v4", "title": "D", "post_date": "2026-12-04", "platform": [], "caption": "", "editor_brief": {}}]
rows = bridge.posting_rows(vq, {"A.mp4": "idA", "B.mp4": "idB"})
check("posting queue: soonest first, only videos with a Drive file", [r["card_id"] for r in rows] == ["v1", "v2"], rows)
check("posting queue: link, download link, caption and platforms", rows[0]["video_link"] == "https://drive.google.com/file/d/idA/view" and rows[0]["download_link"].endswith("id=idA") and rows[0]["caption"] == "cap A" and rows[1]["platforms"] == "instagram, facebook")

lq = [{"id": "p1", "title": "Post", "post_date": "2026-11-30", "platform": None, "content_type": "linkedin_post", "caption": "the whole post",
       "editor_brief": {"finishedCopy": {"sig": "x", "name": "LinkedIn - Post.txt", "photo": "LinkedIn - Post.jpeg"}}},
      {"id": "p2", "title": "Words only", "post_date": "2026-11-29", "platform": ["linkedin"], "content_type": "linkedin_post", "caption": "just words",
       "editor_brief": {"finishedCopy": {"sig": "y", "name": "LinkedIn - Words only.txt", "photo": None}}},
      {"id": "p3", "title": "Photo syncing", "post_date": "2026-11-28", "platform": ["linkedin"], "content_type": "linkedin_post", "caption": "c",
       "editor_brief": {"finishedCopy": {"sig": "z", "name": "LinkedIn - Photo syncing.txt", "photo": "LinkedIn - Photo syncing.png"}}}]
rows = bridge.posting_rows(lq, {"LinkedIn - Post.txt": "t1", "LinkedIn - Post.jpeg": "ph1", "LinkedIn - Words only.txt": "t2", "LinkedIn - Photo syncing.txt": "t3"})
check("posting queue: LinkedIn posts listed, waits for the photo to sync", [r["card_id"] for r in rows] == ["p2", "p1"], rows)
check("posting queue: LinkedIn post = whole post as caption + photo link, no video link",
      rows[1]["type"] == "linkedin_post" and rows[1]["caption"] == "the whole post" and rows[1]["platforms"] == "linkedin"
      and rows[1]["photo_link"] == "https://drive.google.com/file/d/ph1/view" and rows[1]["video_link"] == "" and rows[0]["photo_link"] == "", rows)
check("linkedin signature changes with the words", bridge.linkedin_signature({"caption": "a"}) != bridge.linkedin_signature({"caption": "b"}))
check("posting queue: videos are type video", bridge.posting_rows(vq, {"A.mp4": "idA", "B.mp4": "idB"})[0]["type"] == "video")


# ── Filming nudges (Tait, 2026-11-18 + 2026-11-30, bridge/filming.py) ──
import filming
UTC = dt.timezone.utc
def card(i, post, film, status="concept_pending", **k):
    return {**dict(id=i, client_id="gg", title=f"Video {i}", status=status, post_date=post, due_to_film=film, due_to_edit=None,
                   filmed_by="client", content_type="video", concept_approved_at="2026-11-01", editor_brief={}), **k}
class FilmSB:
    def __init__(self, vids, plans=()):
        self.vids, self.plans, self.updates, self.inserts = vids, list(plans), [], []
    def select(self, table, q=""):
        if table == "social_clients":
            return [{"id": "gg", "name": "Grad Gig", "slug": "grad-gig", "contact_name": "Luke Bothun", "client_system": "self-serve", "posts_per_week": 5},
                    {"id": "mw", "name": "Matteo", "slug": "matteo", "contact_name": "Matteo W", "client_system": "self-serve"}]
        if table == "social_monthly_plans": return self.plans
        return [v for v in self.vids if ("post_date=is.null" in q) == (v["post_date"] is None)]
    def update(self, table, match, patch): self.updates.append((match["id"], patch))
    def insert(self, table, row, **k): self.inserts.append(row)
sent, texts = [], []
email = lambda cid, kind, today: sent.append((cid, kind, today)) or {"count": 5}
mon = dt.datetime(2026, 11, 30, 2, 0, tzinfo=UTC)       # Monday, 10am Manila
vids = [card("late1", "2026-12-03", "2026-11-23"), card("late2", "2026-12-08", "2026-11-28"),
        card("soon", "2026-12-16", "2026-12-06")] + [card(f"f{i}", f"2027-01-{i:02d}", f"2026-12-{i+10:02d}") for i in range(4, 9)]
ON = {"FILM_EMAIL_CLIENTS": "grad-gig"}
import copy; filming.run(FilmSB(copy.deepcopy(vids)), {}, {}, email, texts.append, now_utc=mon)
check("filming: no emails by default (FILM_EMAIL_CLIENTS empty)", sent == [], sent)
texts.clear()
sb = FilmSB(vids); st = {}
log = filming.run(sb, st, ON, email, texts.append, now_utc=mon)
check("filming: Monday email only to FILM_EMAIL_CLIENTS, once", sorted(sent) == [("gg", "week", "2026-11-30")], sent)
moved = dict(sb.updates)
check("filming: late cards move to the first open weekday >= 10 days out, film/edit by follow", moved["late1"]["post_date"] == "2026-12-10"
      and moved["late1"]["due_to_film"] == "2026-11-30" and moved["late1"]["due_to_edit"] == "2026-12-03"
      and moved["late2"]["post_date"] == "2026-12-11" and "soon" not in moved, moved)
check("filming: the move is noted on the card", moved["late1"]["editor_brief"]["filmMoves"][0]["missed"] == "2026-11-23", moved["late1"])
check("filming: Tait gets one Telegram for the moves and one for 2+ behind", any("missed 2 film-by" in t for t in texts) and any("Luke is 2 videos behind for Grad Gig" in t for t in texts), texts)
sent.clear(); texts.clear(); n = len(sb.updates)
filming.run(sb, st, ON, email, texts.append, now_utc=mon + dt.timedelta(hours=3))
check("filming: nothing twice the same day (email, moves, alerts)", sent == [] and len(sb.updates) == n and texts == [], (sent, texts))
tue = dt.datetime(2026, 12, 1, 2, 0, tzinfo=UTC)
sb2 = FilmSB([card("t", "2026-12-12", "2026-12-02")]); st2 = {}; sent.clear()
filming.run(sb2, st2, ON, email, texts.append, now_utc=tue)
check("filming: day-before reminder when a film-by day is tomorrow", ("gg", "tomorrow", "2026-12-01") in sent, sent)
sent.clear(); filming.run(sb2, st2, ON, email, texts.append, now_utc=dt.datetime(2026, 12, 1, 23, 30, tzinfo=UTC))
check("filming: before 8am client time, no email", sent == [], sent)
check("filming: CLIENT_TZ_<SLUG> sets the client's day", filming.client_now({"CLIENT_TZ_GRAD_GIG": "-6"}, "grad-gig", mon).date() == dt.date(2026, 11, 29))
sb3 = FilmSB([card("x", "2026-12-04", "2026-11-24")]); texts.clear()
filming.run(sb3, {}, {}, email, texts.append, now_utc=mon)
check("filming: runway under 3 weeks -> Telegram + a draft plan for the month the content runs out in (no plan yet)",
      any("of content left" in t and 'plan Grad Gig' in t for t in texts) and sb3.inserts and sb3.inserts[0]["status"] == "draft"
      and sb3.inserts[0]["month"] == "2026-12-01", (texts, sb3.inserts))
sb5 = FilmSB([card("z", "2026-12-04", None)], plans=[{"client_id": "gg", "month": "2026-12-01", "status": "approved"}])
filming.run(sb5, {}, {}, email, texts.append, now_utc=mon)
check("filming: runway skips a month that already has a plan", sb5.inserts and sb5.inserts[0]["month"] == "2027-01-01", sb5.inserts)
check("filming: moves skip Christmas and full weeks", filming.open_slot([card("a", "2026-12-21", None), card("b", "2026-12-22", None),
      card("c", "2026-12-23", None), card("d", "2026-12-24", None)], 5, dt.date(2026, 12, 21)) == dt.date(2026, 12, 28))
sb4 = FilmSB([card("y", "2026-12-04", "2026-11-24", client_id="mw")]); texts.clear()
sb4.vids[0]["client_id"] = "mw"; filming.run(sb4, {}, {}, email, texts.append, now_utc=mon)
check("filming: moves/alerts only for FILM_NUDGE_CLIENTS (default grad-gig)", sb4.updates == [] and not any("Matteo" in t or "missed" in t for t in texts), (sb4.updates, texts))
sent.clear(); log = filming.run(FilmSB(copy.deepcopy(vids)), {}, {}, email, texts.append, now_utc=mon, dry=True)
check("filming: --dry says emails are off and what it would have sent", any(l.startswith("(dry) emails: off; would have sent Grad Gig [week]") for l in log) and sent == [], log)
check("filming: --dry changes and sends nothing", not any(isinstance(x, tuple) for x in log) and all(l.startswith("(dry)") or l.startswith("film missed") or l.startswith("runway") for l in log), log)
_mc = {"id": "c1"}
_card = {"title": "T", "hook": "h", "script": "s", "camera_questions": "q?", "post_date": "2026-12-21"}
check("cards add: post_time goes on the card", bridge.month_card_row(_mc, dict(_card, post_time="08:00"))["post_time"] == "08:00")
check("cards add: no post_time leaves it to the client's time", "post_time" not in bridge.month_card_row(_mc, _card))
try:
    bridge.month_card_row(_mc, dict(_card, post_time="8am")); check("cards add: a bad post_time is refused", False)
except ValueError:
    check("cards add: a bad post_time is refused", True)
check("cards add: example_url goes in editor_brief", bridge.month_card_row(_mc, dict(_card, example_url="https://www.instagram.com/reel/abc/"))["editor_brief"].get("exampleUrl") == "https://www.instagram.com/reel/abc/")
check("cards add: several example links, one per line", bridge.month_card_row(_mc, dict(_card, example_url=["https://a.test/1", "https://a.test/2"]))["editor_brief"]["exampleUrl"] == "https://a.test/1\nhttps://a.test/2")
try:
    bridge.month_card_row(_mc, dict(_card, example_url="instagram reel")); check("cards add: a non-link example is refused", False)
except ValueError:
    check("cards add: a non-link example is refused", True)

# ── the small-business system (Tait, 2026-12-17) ──
import small_biz
def raises(fn):
    try:
        fn(); return False
    except ValueError:
        return True
jan = small_biz.plan_slots("2027-01-01")
check("small biz: 2/2/2 = talking heads Mon+Thu, B-roll Tue+Fri, carousels Wed+Sat",
      small_biz.week_pattern() == {1: "talking_head", 2: "broll", 4: "talking_head", 5: "broll", 3: "carousel", 6: "carousel"}, small_biz.week_pattern())
check("small biz: January 2027 skips New Year's Day and has 25 posts", len(jan) == 25 and jan[0] == {"post_date": "2027-01-02", "kind": "carousel"}, jan[:2])
check("small biz: a full week is 6 posts", sum(1 for x in jan if "2027-01-04" <= x["post_date"] <= "2027-01-10") == 6)
check("small biz: parse a Format Fit mix", small_biz.parse_mix("th=3, broll=1, carousel=2") == {"talking_head": 3, "broll": 1, "carousel": 2})
check("small biz: a mix over 7 a week is refused", raises(lambda: small_biz.parse_mix("talking_head=4 broll=3 carousel=2")))
check("small biz: Mix line read from format-fit.md", small_biz.mix_from_format_fit("# Format Fit\n**Mix:** talking_head=1 broll=3 carousel=2\n") == {"talking_head": 1, "broll": 3, "carousel": 2})
check("small biz: no Mix line -> None (default 2/2/2 is used)", small_biz.mix_from_format_fit("nothing here") is None)
_shots = ["Hands cutting the soap", "Pouring into the mould", "Stamping the logo", "Wrapping a bar", "Shelf at the market"]
_br = {"title": "How a bar is made", "kind": "broll", "hook": "From pot to shelf", "script": "Every bar starts here", "broll_shots": _shots, "post_date": "2027-01-05",
       "filming_group": "In the workshop", "example_url": "https://www.instagram.com/reel/x/"}
r = bridge.month_card_row(_mc, _br)
check("cards add: B-roll card keeps kind, clips and group", r["editor_brief"]["kind"] == "broll" and r["editor_brief"]["brollShots"] == _shots and r["editor_brief"]["filmGroup"] == "In the workshop", r["editor_brief"])
check("cards add: B-roll needs no camera question; clip list becomes the filming steps", r["filming_instructions"].startswith("Clips to film") and "5. Shelf at the market" in r["filming_instructions"], r["filming_instructions"])
check("cards add: B-roll with 4 clips is refused", raises(lambda: bridge.month_card_row(_mc, dict(_br, broll_shots=_shots[:4]))))
check("cards add: B-roll with 8 clips is refused", raises(lambda: bridge.month_card_row(_mc, dict(_br, broll_shots=_shots + ["a", "b", "c"]))))
check("cards add: B-roll without on-screen words is refused", raises(lambda: bridge.month_card_row(_mc, dict(_br, script=""))))
check("cards add: numbered clip lines are cleaned", bridge.month_card_row(_mc, dict(_br, broll_shots="1. a\n2) b\n- c\n4. d\n5. e"))["editor_brief"]["brollShots"] == ["a", "b", "c", "d", "e"])
_th = dict(_card, kind="talking_head", idea_id="idea-1")
check("cards add: talking head keeps kind and the idea it came from", bridge.month_card_row(_mc, _th)["editor_brief"] == {"kind": "talking_head", "ideaId": "idea-1"}, bridge.month_card_row(_mc, _th)["editor_brief"])
check("cards add: talking head without a question is refused", raises(lambda: bridge.month_card_row(_mc, dict(_th, camera_questions=""))))
check("cards add: an unknown kind is refused", raises(lambda: bridge.month_card_row(_mc, dict(_card, kind="skit"))))
_ph = {"title": "Photos for: Why I started", "kind": "photos", "broll_shots": ["You at the stove", "Your first batch"], "film_by": "2027-01-03"}
r = bridge.month_card_row(_mc, _ph)
check("cards add: photo card needs no hook, script or post date", r["editor_brief"]["kind"] == "photos" and r["due_to_film"] == "2027-01-03" and r["post_date"] is None, r)
_ca = {"type": "carousel", "title": "Why I started", "post_date": "2027-01-06", "caption": "The story.", "idea_id": "idea-2",
       "slides": [{"text": "It started in my kitchen", "photo": "onboarding: kitchen.jpg"}, {"text": "The first batch failed", "photo": "Shoot: your first bar"},
                  {"text": "Now it's in 3 shops", "photo": "onboarding: shop-shelf.jpg"}]}
cards, cars, warn = bridge.month_rows(_mc, [_card, _br, _ca])
check("cards add: carousels go to social_carousels with their slides", len(cards) == 2 and len(cars) == 1 and cars[0]["status"] == "idea"
      and cars[0]["slides"][1] == {"text": "The first batch failed", "photo": "Shoot: your first bar"} and cars[0]["post_date"] == "2027-01-06", cars)
check("cards add: a slide without its photo is refused", raises(lambda: bridge.month_rows(_mc, [dict(_ca, slides=_ca["slides"][:2] + [{"text": "x"}])])))
check("cards add: a carousel with 2 slides is refused", raises(lambda: bridge.month_rows(_mc, [dict(_ca, slides=_ca["slides"][:2])])))
check("cards add: B-roll with no example video is a warning, not an error", bridge.month_rows(_mc, [dict(_br, example_url=None)])[2] != [] and warn == [], warn)

# reading a client's note on a dropped video
T = dt.date(2026, 12, 17)
n = small_biz.note_post_date("Hey, I'd really love to post this on Saturday, January 31st.", T)
check("note: Saturday January 31st -> Jan 31 2027 (a Sunday), flagged, Saturday 30th offered",
      n["date"] == "2027-01-31" and n["mismatch"] and n["nearest"] == "2027-01-30" and "Sunday" in n["reply"] and "Saturday January 30" in n["reply"], n)
check("note: 1/9 is January 9 (next year)", small_biz.note_post_date("can this go out 1/9", T)["date"] == "2027-01-09")
check("note: 'the 3rd' is the next 3rd", small_biz.note_post_date("post it on the 3rd", T)["date"] == "2027-01-03")
check("note: a weekday alone is the coming one", small_biz.note_post_date("post this Friday", T)["date"] == "2026-12-18")
check("note: tomorrow", small_biz.note_post_date("Tomorrow please!", T)["date"] == "2026-12-18")
check("note: 31 January 2027", small_biz.note_post_date("31 January 2027", T)["date"] == "2027-01-31")
check("note: matching weekday is not flagged", not small_biz.note_post_date("Friday, January 29", T)["mismatch"])
check("note: no date -> None ('sat in the sun' is not a weekday)", small_biz.note_post_date("I sat in the sun and filmed this, add music", T) is None)
check("note: impossible date -> None", small_biz.note_post_date("Feb 30", T) is None)
check("note: a past date with a year is flagged past", small_biz.note_post_date("December 1, 2026", T)["past"])
v = {"id": "v1", "title": "Random video: market", "status": "ready_to_edit", "post_date": "2026-12-31",
     "editor_brief": {"source": "random_dump", "clientNote": "I'd love to post this on Saturday, January 31st"}}
patch, msg = bridge.plan_client_note(v, T)
check("client note: post date from the note, edit by 7 days before", patch["post_date"] == "2027-01-31" and patch["due_to_edit"] == "2027-01-24", patch)
check("client note: the mismatch goes to Tait and a reply is saved for the client", msg and "Sunday" in msg and patch["editor_brief"]["clientNoteReply"].startswith("You asked for Saturday"), (msg, patch))
check("client note: read once (same note -> nothing to do)", bridge.plan_client_note(dict(v, editor_brief=patch["editor_brief"]), T) is None)
check("client note: a changed note is read again", bridge.plan_client_note(dict(v, editor_brief=dict(patch["editor_brief"], clientNote="actually Feb 2")), T)[0]["post_date"] == "2027-02-02")
p2, m2 = bridge.plan_client_note(dict(v, editor_brief={"clientNote": "post tomorrow"}), T)
check("client note: a near date edits as soon as possible and tells Tait", p2["post_date"] == "2026-12-18" and p2["due_to_edit"] == "2026-12-17" and m2, (p2, m2))
p3, m3 = bridge.plan_client_note(dict(v, editor_brief={"clientNote": "add my logo at the end"}), T)
check("client note: no date keeps the post date, marks it read", "post_date" not in p3 and p3["editor_brief"]["clientNoteRead"] == "add my logo at the end" and m3 is None)
check("client note: posted cards are left alone", bridge.plan_client_note(dict(v, status="posted"), T) is None)
check("small biz: edit by 7 days out, else 2 days before, never before today", small_biz.edit_by(dt.date(2026, 12, 30), T) == dt.date(2026, 12, 23)
      and small_biz.edit_by(dt.date(2026, 12, 21), T) == dt.date(2026, 12, 19) and small_biz.edit_by(T, T) == T)
check("filming: 4 a week moves only onto Mon/Tue/Thu/Fri", filming.open_slot([], 4, dt.date(2026, 12, 16)) == dt.date(2026, 12, 17)
      and filming.open_slot([card("a", "2026-12-17", None)], 4, dt.date(2026, 12, 16)) == dt.date(2026, 12, 18))
check("edit jobs: a photos card is never sent to the editor", bridge.plan_edit_jobs([{"id": "p", "client_id": "c", "status": "ready_to_edit", "editor_brief": {"kind": "photos"}}], {"c"}, set(), {})["start"] == [])
# The B-roll library (Tait, 2026-12-28; bridge/broll.py), with a pretend Drive.
import broll
check("b-roll: stills are spread out, never at the ends", broll.frame_times(8) == [1, 3, 5, 7] and len(broll.frame_times(600)) == 12 and broll.frame_times(None) == [0], broll.frame_times(8))
ans = broll.parse_answer('Sure! {"title": "Hands pouring", "group": "hands at WORK", "tags": ["Close Up", "close up", "soap"], "moments": [{"from": 2, "to": 99, "what": "The pour"}, {"from": 5, "to": 5, "what": "x"}, {"what": "y"}]}', 20, ["Hands at work"])
check("b-roll: Claude's answer is cleaned up", ans["clip_group"] == "Hands at work" and ans["tags"] == ["close up", "soap"] and ans["moments"] == [{"from": 2.0, "to": 20.0, "what": "The pour"}], ans)
check("b-roll: no usable answer is None", broll.parse_answer("I can't see it", 5, []) is None and broll.parse_answer('{"title": ""}', 5, []) is None)
check("b-roll: a group is always a safe folder name", broll.clean_group("../../etc/x") == "Etc x" and broll.clean_group("") == "Other" and "/" not in broll.clean_group("a/b"), broll.clean_group("../../etc/x"))

class BrollSB:
    def __init__(self, links, videos=()): self.links, self.videos, self.rows, self.uploads = links, list(videos), [], []
    def select(self, table, q=""):
        if table == "social_drive_folder_links": return self.links
        if table == "social_clients": return [{"id": "c1", "name": "Soap", "slug": "soap"}]
        if table == "social_videos": return self.videos
        return [dict(r) for r in self.rows]
    def insert(self, table, row, **k):
        r = dict({"id": f"r{len(self.rows)}", "status": "new", "clip_group": None, "removed_at": None}, **row); self.rows.append(r); return [dict(r)]
    def update(self, table, match, patch):
        for r in self.rows:
            if r["id"] == match["id"]: r.update(patch)
with tempfile.TemporaryDirectory() as d:
    lib, card = pathlib.Path(d) / "lib", pathlib.Path(d) / "card"
    (lib / "My own folder").mkdir(parents=True); card.mkdir()
    for f in (lib / "a.mov", lib / "b.mov", lib / "My own folder" / "c.mp4", card / "d.mov", lib / "notes.txt", lib / "syncing.mov"): f.write_text(f.name)
    ids = {}   # like Drive: a file keeps its id when it moves
    did = lambda p: "local-1" if p.name == "syncing.mov" else ids.setdefault(p.read_text(), "id-" + p.read_text()) if p.is_file() else None
    sbx = BrollSB([{"client_id": "c1", "broll_library": "https://x/folders/lib", "footage_uploads": "https://x/folders/raw"}],
                  [{"id": "v1", "editor_brief": {"kind": "broll", "rawFootageUrl": "https://x/folders/card"}}])
    where = {"lib": lib, "card": card}
    asked, real_look = [], broll.look_at
    def look(sb, row, info, name, groups, secs, ask):
        asked.append(info["path"].name)
        if info["path"].name == "b.mov": raise RuntimeError("bad file")
        return {"title": info["path"].name, "clip_group": "Hands at work", "tags": [], "moments": [], "status": "ready"}
    def claude_down(*a): raise broll.ClaudeUnavailable("usage limit")
    broll.look_at = look
    try:
        stx, clock = {}, [1000.0]
        go = lambda: broll.sync(sbx, stx, lambda i, s: where.get(i), bridge.folder_id_of, did, None, now=lambda: clock[0])
        by = lambda n: next((r for r in sbx.rows if r["file_name"] == n), None)
        go()
        check("b-roll: only finished clips are listed", sorted(r["file_name"] for r in sbx.rows) == ["a.mov", "b.mov", "c.mp4", "d.mov"], sbx.rows)
        check("b-roll: a dropped clip is filed into its group", (lib / "Hands at work" / "a.mov").exists() and not (lib / "a.mov").exists())
        check("b-roll: a clip already in a folder stays, under that folder's name", (lib / "My own folder" / "c.mp4").exists() and by("c.mp4")["clip_group"] == "My own folder")
        check("b-roll: a card's clip is listed but never moved", (card / "d.mov").exists() and by("d.mov")["source"] == "card" and by("d.mov")["video_id"] == "v1")
        n = len(asked); go()
        check("b-roll: waits 10 minutes between looks", len(asked) == n)
        for _ in range(3): clock[0] += 700; go()
        check("b-roll: a clip is looked at once; a bad one three times, then marked", asked.count("a.mov") == 1 and asked.count("b.mov") == 3 and by("b.mov")["status"] == "failed" and (lib / "b.mov").exists(), asked)
        (lib / "Hands at work" / "a.mov").rename(lib / "My own folder" / "a.mov"); clock[0] += 700; go()
        check("b-roll: moved by hand in Drive: we follow, and don't move it back", by("a.mov")["clip_group"] == "My own folder" and (lib / "My own folder" / "a.mov").exists() and len(sbx.rows) == 4)
        where.pop("card"); clock[0] += 700; go()
        check("b-roll: a card folder that won't open isn't treated as deleted clips", not by("d.mov")["removed_at"])
        where["card"] = card
        (lib / "My own folder" / "a.mov").rename(pathlib.Path(d) / "a.mov"); clock[0] += 700; go(); gone = by("a.mov")["removed_at"]
        (pathlib.Path(d) / "a.mov").rename(lib / "My own folder" / "a.mov"); clock[0] += 700; go()
        check("b-roll: taken out of Drive it's hidden, put back it returns", bool(gone) and not by("a.mov")["removed_at"])
        where.pop("lib"); clock[0] += 700; go()
        check("b-roll: Drive not running: nothing is marked gone", not any(r["removed_at"] for r in sbx.rows))
        where["lib"] = lib; (lib / "e.mov").write_text("e.mov"); broll.look_at = claude_down; clock[0] += 700; out = go()
        check("b-roll: Claude unavailable: the clip waits, tried again in an hour", by("e.mov")["status"] == "new" and stx["broll"]["next"] == clock[0] + 3600 and "hour" in out[-1], out)
        (lib / "Hands at work" / "e.mov").write_text("other"); broll.look_at = look; clock[0] += 3700; go()
        check("b-roll: never writes over a file with the same name", (lib / "Hands at work" / "e.mov").read_text() == "other" and (lib / "Hands at work" / "e (2).mov").read_text() == "e.mov")
    finally:
        broll.look_at = real_look
print("all passed" if not fails else f"{fails} failed")
sys.exit(1 if fails else 0)
