// Posting plan with more than one post a day (043; Tait 2026-12-07: Fully Launched 3 reels a day).
import { readFileSync } from "fs"; import vm from "vm";
const ctx = { console, window: {}, document: { addEventListener(){}, querySelectorAll: () => [] }, localStorage: { getItem(){}, setItem(){} } }; vm.createContext(ctx);
vm.runInContext(readFileSync(new URL("../dashboards/template/shell.js", import.meta.url), "utf8") + "\nthis.cadenceWeeks=cadenceWeeks;this.cadenceSummary=cadenceSummary;this.cadenceGridHtml=cadenceGridHtml;this.cadencePerDay=cadencePerDay;", ctx);
const mk = (d, t, st) => ({ client: {}, video: { id: d + t, title: "v" + t, status: st, postDate: d, postTime: t, contentType: "video", editorBrief: {} } });
const today = "2026-12-14"; // a Monday
const vids = [mk("2026-12-14", "18:00", "ready_to_post"), mk("2026-12-14", "08:00", "ready_to_post"), mk("2026-12-14", "12:00", "ready_to_post"), mk("2026-12-15", "08:00", "ready_to_post")];
const w = ctx.cadenceWeeks(vids, 21, "2026-12-14", 1, today)[0];
const s = ctx.cadenceSummary(vids, 21, today);
let pass = 0, fail = 0;
const ok = (n, c) => { c ? pass++ : fail++; console.log((c ? "ok   " : "FAIL ") + n); };
ok("perDay 21 -> 3, 5 -> 1", ctx.cadencePerDay(21) === 3 && ctx.cadencePerDay(5) === 1);
ok("target 21, all 7 days are slots", w.target === 21 && w.days.length === 7 && w.days.every(d => d.slot));
ok("a day sorts by post time", w.days[0].videos.map(x => x.video.postTime).join() === "08:00,12:00,18:00");
ok("runway: Monday full, Tuesday short -> 1 day", s.runway === 1, s);
ok("gaps count missing posts (4 weeks of 21 minus 4 planned)", s.empty === 28 * 3 - 4, s.empty);
const html = ctx.cadenceGridHtml([w], today, { onEmpty: "x" });
ok("Tuesday says 2 more to plan", html.includes("2 more to plan"));
ok("Monday has no '3 on one day' warning", !html.includes("3 on one day"));
const s5 = ctx.cadenceSummary([mk("2026-12-14", null, "ready_to_post")], 5, today);
ok("5 a week unchanged: target 5, 1 a day", s5.target === 5 && s5.runway === 1);
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
