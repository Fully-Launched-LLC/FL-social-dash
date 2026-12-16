// Content Pipeline (Tait, 2026-12-15): the home page is a Kanban board per
// client (Idea → Scripting → Editing → Ready to Review → Ready to Post →
// Posted) with a runway: days of edited content left, Needs filming, Needs
// more ideas. Cards move by their arrows or by drag and drop.
import { freshDb, makeHarness, checker } from "./harness.mjs";

const db = await freshDb();
const { openPage, settle } = makeHarness(db);
const counts = checker();
const chk = (n, cond, x) => counts.check(n, cond, x);

const OP = "00000000-0000-0000-0000-00000000000a";
const LUKE = "33333333-3333-3333-3333-333333333333", BUSY = "44444444-4444-4444-4444-444444444444";
await db.exec(`
  insert into auth.users (id) values ('${OP}');
  insert into social_operators values ('${OP}','Tait','tait@x');
  insert into social_clients (id,name,slug,client_system) values ('${LUKE}','Luke Bothun','luke','self-serve'),('${BUSY}','Busy Co','busy','self-serve');
`);
// Luke: 15 cards to film, 1 clip uploaded, nothing edited → 0 days, Needs filming.
for (let n = 1; n <= 15; n++) await db.query(`insert into social_videos (client_id,title,status,filmed_by,post_date) values ($1,$2,'to_film','client',current_date + $3::int)`, [LUKE, `Film ${n}`, n + 3]);
await db.query(`insert into social_videos (client_id,title,status,filmed_by,post_date) values ($1,'Scheduling clip','ready_to_edit','client',current_date + 13)`, [LUKE]);
await db.query(`update social_videos set hook_options='["first hook","second hook"]', outline='step one', body='the script' where title='Film 3'`);
await db.query(`update social_videos set editor_brief='{"rawFootageUrl":"https://drive.google.com/drive/folders/f1"}' where title='Film 1'`);
await db.query(`insert into social_videos (client_id,title,status,content_type,platform) values ($1,'LinkedIn note','script_review','linkedin_post','{linkedin}')`, [LUKE]);
await db.query(`insert into social_ideas (client_id,title,source,status) values ($1,'Bank idea','tait','new')`, [LUKE]);
// Busy: 3 a week, 6 edited → 14 days; 1 idea → Needs more ideas.
await db.query(`update social_clients set posts_per_week = 3 where id = $1`, [BUSY]).catch(() => {});
for (let n = 1; n <= 6; n++) await db.query(`insert into social_videos (client_id,title,status) values ($1,$2,$3)`, [BUSY, `Edited ${n}`, n <= 2 ? "in_review" : "ready_to_post"]);
await db.query(`insert into social_videos (client_id,title,status) values ($1,'Old post','posted'),($1,'Busy idea','concept_pending')`, [BUSY]);

let op = await openPage("operator/dashboard.html", OP, "https://fl.test/operator/dashboard.html");
const d = () => op.d;
const text = el => (el ? el.textContent : "").replace(/\s+/g, " ").trim();
chk("Content Pipeline is the home page, first in the sidebar", d().getElementById("view-desk").classList.contains("active")
  && d().querySelector(".nav-item[data-view]").textContent.startsWith("Content Pipeline"));
const tile = id => text(d().querySelector(`[data-pc="${id}"]`));
chk("All clients: one tile per client with its runway", d().querySelectorAll(".pipe-client").length === 2);
chk("Luke: 0 days of content, Needs filming (red), ideas fine", tile(LUKE).includes("0 days of content") && tile(LUKE).includes("Needs filming") && !tile(LUKE).includes("Needs more ideas")
  && d().querySelector(`[data-pc="${LUKE}"] .pipe-days`).classList.contains("pipe-red"), tile(LUKE));
const busy3 = (await db.query(`select posts_per_week from social_clients where id=$1`, [BUSY])).rows[0]?.posts_per_week === 3;
chk("Busy: 6 edited at 3 a week = 14 days, filming fine, Needs more ideas", tile(BUSY).includes(busy3 ? "14 days of content" : "6 days of content") && !tile(BUSY).includes("Needs filming") === busy3 && tile(BUSY).includes("Needs more ideas"), tile(BUSY));

d().querySelector(`[data-pc="${LUKE}"]`).click(); await settle();
const cols = () => [...d().querySelectorAll(".pipe-col")].map(c => [c.dataset.col, c.querySelectorAll(".pipe-card").length]);
chk("clicking a client opens their board: 6 columns", JSON.stringify(cols().map(c => c[0])) === JSON.stringify(["idea", "scripting", "editing", "review", "post", "posted"]), cols());
chk("each card in its column", JSON.stringify(cols().map(c => c[1])) === JSON.stringify([1, 16, 1, 0, 0, 0]), cols());
chk("eyebrow and runway at the top", text(d().getElementById("pipeEyebrow")) === "Luke Bothun" && text(d().getElementById("pipeRunway")).includes("0 days of content") && text(d().getElementById("pipeRunway")).includes("Needs filming"));

const card = title => [...d().querySelectorAll(".pipe-card")].find(c => text(c.querySelector(".t")) === title);
const status = async title => (await db.query(`select status from social_videos where title=$1`, [title])).rows[0]?.status;

// Arrow: Editing → Ready to Review.
card("Scheduling clip").querySelector('[data-mv="review"]').click(); await settle();
chk("› moves a card one column right", await status("Scheduling clip") === "in_review" && card("Scheduling clip")?.closest(".pipe-col").dataset.col === "review");

// Drag and drop: To film → Editing sets footage dates.
const drag = async (title, col) => {
  const c = card(title), target = d().querySelector(`.pipe-col[data-col="${col}"]`), w = op.w;
  c.dispatchEvent(new w.Event("dragstart", { bubbles: true }));
  target.dispatchEvent(new w.Event("dragover", { bubbles: true, cancelable: true }));
  target.dispatchEvent(new w.Event("drop", { bubbles: true, cancelable: true }));
  await settle();
};
await drag("Film 1", "editing");
const f1 = (await db.query(`select status, due_to_edit from social_videos where title='Film 1'`)).rows[0];
chk("dragging a card into Editing moves it there, with an edit-by date", f1.status === "ready_to_edit" && !!f1.due_to_edit, f1);
await drag("Film 2", "posted");
chk("drag straight to Posted", await status("Film 2") === "posted");

// An idea from the bank becomes a to-film card.
card("Bank idea").querySelector('[data-mv="scripting"]').click(); await settle();
const idea = (await db.query(`select status, video_id from social_ideas where title='Bank idea'`)).rows[0];
chk("moving an idea makes its video card (To film)", idea.status === "used" && (await db.query(`select status from social_videos where id=$1`, [idea.video_id])).rows[0]?.status === "to_film");

// LinkedIn posts skip filming and editing.
await drag("LinkedIn note", "editing");
chk("a LinkedIn post can't go to Editing", await status("LinkedIn note") === "script_review" && op.ui.alerts.some(a => a.includes("LinkedIn posts aren't filmed")));
await drag("LinkedIn note", "post");
chk("a LinkedIn post can go to Ready to Post", await status("LinkedIn note") === "ready_to_post");

// Type tabs.
d().querySelector('[data-pt="linkedin"]').click(); await settle();
chk("LinkedIn tab shows only LinkedIn posts", d().querySelectorAll(".pipe-card").length === 1);
d().querySelector('[data-pt="all"]').click(); await settle();

// Clicking a card opens it.
card("Film 3").click(); await settle();
chk("clicking a card opens the video", !!d().querySelector(".modal-backdrop") && text(d().querySelector(".modal-backdrop")).includes("Film 3"));
chk("the page is just the board: the old desk lists are hidden", d().getElementById("pipeWaiting").hidden && !d().querySelector("#view-desk details"));
const modal = () => text(d().querySelector(".modal-backdrop"));
chk("a To film card shows its hooks, outline and script, no footage yet", modal().includes("Hooks") && modal().includes("first hook") && modal().includes("Outline") && modal().includes("step one") && !modal().includes("Raw footage") && !modal().includes("Finished video"), modal());
op.w.closeVideoModal(); await settle();
card("Film 1").click(); await settle();
chk("an Editing card adds the raw footage", modal().includes("Raw footage") && !!d().querySelector('.modal-backdrop a[href="https://drive.google.com/drive/folders/f1"]') && !modal().includes("Finished video"), modal());
op.w.closeVideoModal(); await settle();
card("Scheduling clip").click(); await settle();
chk("a Ready to Review card opens straight to the review player (Tait, 2026-12-16)", modal().includes("Edit review") && !modal().includes("Open full card"), modal());
chk("cards show their title on the dark glass card", card("Scheduling clip").querySelector(".t").textContent.includes("Scheduling clip"));
op.w.closeVideoModal(); await settle();

chk("no page errors", !op.ui.errors.length, op.ui.errors);

console.log(`${counts.pass} passed, ${counts.fail} failed`);
process.exit(counts.fail ? 1 : 0);
