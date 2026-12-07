# The bridge

Connects the AI team (Paperclip, on Tait's Mac) to the Fully Social
dashboard (Supabase). Unify the System, Phase 3. See `bridge.py`'s header
for everything it does.

**Setup, once (Tait):** open `~/.config/fully-social/bridge.env` and paste
the Supabase secret ("service_role") key after `SUPABASE_SERVICE_ROLE_KEY=`
(Supabase → Project Settings → API Keys). That file is private to this Mac
and never goes in this repo. Then check: `python3 bridge/bridge.py status`.

**Run it:** `bridge/start.sh` starts Paperclip and the bridge together.
It checks the dashboard every 2 minutes while it's open.

**Tests:** `python3 bridge/test_bridge.py` (no network).

**"Post this now" reminders** (Tait, 2026-12-07; `post_reminders.py`,
`sounds.py`, migration 043). For the clients in `POST_REMINDER_CLIENTS`
(default `tait-allen`), every video approved for posting gets a slot (its
post date + post time, in the client's time zone; no date = the next open
posting day) and, at that minute, Telegram sends **POST THIS NOW**, the video
file, the caption on its own, and 2-3 trending sounds with **✅ Posted** /
**⏰ Remind me in 1 hour** buttons. You post by hand in Instagram so you can
add the sound. Commands: `bridge.py reminders due` (what's coming),
`reminders test --id <card>` (a harmless TEST copy), `reminders run`.

**Trending sounds:** add `APIFY_TOKEN=<your key>` to `bridge.env` (Apify →
Settings → API & Integrations → copy the Personal API token) and list the
creators to read in `bridge/sound-sources.json`. The bridge refreshes once a
week (~$0.30); `bridge.py sounds refresh` does it now, `sounds list` shows
them, `sounds pick --id <card>` shows what a card would get.
