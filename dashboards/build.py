#!/usr/bin/env python3
"""
Regenerates the dashboards, writing everything into dashboards/dist/ — the
one directory meant to be served (Vercel's Output Directory points here;
see vercel.json). Nothing outside dist/ is ever written by this script.

All three pages are shared, static shells: every client, video, editor, and
Drive link is read live from Supabase after login (social_videos is the
single source of truth). The only thing baked in at build time is the
shared shell code. No client data ever goes into the built HTML, since
dist/ is served publicly and the login gate only runs in the browser.

Rebuild after changing a template or shell.css/shell.js/auth.js. Adding
clients or videos never needs a rebuild.

Usage: python3 dashboards/build.py
"""
import json
import re
import shutil
from pathlib import Path

ROOT = Path(__file__).parent
TEMPLATE_DIR = ROOT / "template"
OPERATOR_DIR = ROOT / "operator"
DIST_DIR = ROOT / "dist"

SHELL_CSS = (TEMPLATE_DIR / "shell.css").read_text()
SHELL_JS = (TEMPLATE_DIR / "shell.js").read_text()
AUTH_JS = (TEMPLATE_DIR / "auth.js").read_text()


def ai_team():
    """The AI content team for the operator's Agent room tab, from
    team/team.json (public: names, jobs, statuses, hand-offs; no client data
    and none of Tait's private training). Every employee marked with an agent
    file must have one in .claude/agents/, so the page never shows a team
    member that doesn't exist."""
    team = json.loads((ROOT.parent / "team" / "team.json").read_text())
    agents_dir = ROOT.parent / ".claude" / "agents"
    for e in team["employees"]:
        if e.get("agent") and not (agents_dir / e["agent"]).is_file():
            raise SystemExit(f"team/team.json: {e['name']} points at .claude/agents/{e['agent']}, which doesn't exist")
    team.pop("_about", None)
    return team


def inline_shell(html):
    # Our HTML comments are notes to ourselves; don't serve them. Runs before
    # the shell code goes in, so it only ever touches the template.
    html = re.sub(r"[ \t]*<!--.*?-->\n?", "", html, flags=re.S)
    html = html.replace("/*__SHELL_CSS__*/", SHELL_CSS)
    html = html.replace("/*__SHELL_JS__*/", SHELL_JS)
    html = html.replace("/*__AUTH_JS__*/", AUTH_JS)
    html = html.replace("/*__AI_TEAM__*/null", json.dumps(ai_team()))
    return html


def write(rel_path, html):
    out_path = DIST_DIR / rel_path
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(html)
    print(f"built {out_path.relative_to(ROOT.parent)}")


def main():
    # vercel.json rewrites /clients/<slug> (and the older
    # /clients/<slug>/portal.html) to this one file; it reads the slug from
    # its own URL at runtime.
    write("clients/portal.html", inline_shell((TEMPLATE_DIR / "client-portal.template.html").read_text()))

    write("operator/dashboard.html", inline_shell((OPERATOR_DIR / "dashboard.template.html").read_text()))

    write("editor/dashboard.html", inline_shell((TEMPLATE_DIR / "editor-dashboard.template.html").read_text()))

    # A new client's onboarding, and the "Set a new password" page
    # (/welcome?mode=reset). vercel.json rewrites /welcome here.
    write("welcome.html", inline_shell((TEMPLATE_DIR / "welcome.template.html").read_text()))

    # TODO: Add robots.txt Disallow after Google drops /operator/ from its index, around March 2027

    # The Fully Launched logo (white, from fullylaunched.com), shown in each
    # page's sidebar and on the login screen.
    (DIST_DIR / "assets").mkdir(parents=True, exist_ok=True)
    shutil.copy(TEMPLATE_DIR / "logo-white.png", DIST_DIR / "assets" / "logo-white.png")
    print("built dashboards/dist/assets/logo-white.png")
    shutil.copytree(TEMPLATE_DIR / "motion", DIST_DIR / "assets" / "motion", dirs_exist_ok=True)
    print("built dashboards/dist/assets/motion/")

    # The practice video the client portal's walkthrough plays in its review
    # window (Tait, 2026-12-17): 12 s, self-made with ffmpeg, about 100 KB.
    shutil.copytree(TEMPLATE_DIR / "sample", DIST_DIR / "assets" / "sample", dirs_exist_ok=True)
    print("built dashboards/dist/assets/sample/")

    # Example carousel slides shown in the carousel guide (migration 022).
    examples = TEMPLATE_DIR / "carousel-examples"
    if examples.is_dir():
        shutil.copytree(examples, DIST_DIR / "assets" / "carousel-examples", dirs_exist_ok=True)
        print("built dashboards/dist/assets/carousel-examples/")


if __name__ == "__main__":
    main()
