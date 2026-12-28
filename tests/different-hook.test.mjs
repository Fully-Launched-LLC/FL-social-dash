// The question-first content card (Tait, 2026-12-28; migration 050): the
// question, then View script with the best hook in bold; Different hook and
// Ask us for a new hook; B-roll with no question; Tait answering a request.
import { freshDb, makeHarness, checker } from "./harness.mjs";
const db = await freshDb();
const { openPage, settle, as } = makeHarness(db);
const counts = checker(), chk = (n, c, x) => counts.check(n, c, x);
const OP = "00000000-0000-0000-0000-00000000000a", CL = "00000000-0000-0000-0000-00000000000d", CL2 = "00000000-0000-0000-0000-00000000000e";
const A = "d44e6fc3-dfea-42dc-902c-54724441040d", B = "d44e6fc3-dfea-42dc-902c-54724441040e";
const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const Q = "What makes your soap different?", H = ["Most soap isn't soap.", "Read the label on your soap.", "I quit store soap in 2019."];
const id = n => `10000000-0000-0000-0000-00000000000${n}`;
await db.exec(`
  insert into auth.users (id,email,email_confirmed_at) values ('${OP}','tait@x',now()),('${CL}','a@x.test',now()),('${CL2}','b@x.test',now());
  insert into social_operators values ('${OP}','Tait','tait@x');
  insert into social_clients (id,name,slug,client_system,contact_email,skip_onboarding) values ('${A}','Soap Shop','soap','self-serve','a@x.test',true),('${B}','Other','other','self-serve','b@x.test',true);
  insert into social_client_users (id,client_id,email) values ('${CL}','${A}','a@x.test'),('${CL2}','${B}','b@x.test');`);
const add = (n, title, status, brief, hook, opts, q, body, screen) => db.query(`insert into social_videos (id,client_id,title,status,filmed_by,concept_approved_at,post_date,due_to_film,editor_brief,hook,hook_options,camera_questions,body,on_screen_caption,outline,filming_instructions)
  values ($1,'${A}',$2,$3,'client',now(),'${day(20)}','${day(10)}',$4,$5,$6,$7,$8,$9,'1. SECRET OUTLINE','Sit by a window')`, [id(n), title, status, JSON.stringify(brief), hook, JSON.stringify(opts), q, body, screen]);
await add(1, Q, "to_film", { kind: "talking_head", exampleUrl: "https://www.instagram.com/reel/x" }, H[0], H, Q, "Most soap isn't soap! It's detergent. <b>Ours</b> cures six weeks.", null);
await add(2, "Pouring day", "to_film", { kind: "broll", brollShots: ["Pour the soap", "Cut the bars"] }, "Watch this pour", [], "Should not show?", null, "Six weeks to make one bar");
await add(3, "One hook", "to_film", { kind: "talking_head" }, "Only hook", [], "Why soap?", "Because.", null);
await add(4, "Edited", "with_editor", { kind: "talking_head" }, H[0], H, Q, "x", null);
const row = async n => (await db.query("select * from social_videos where id=$1", [id(n)])).rows[0];

const p = await openPage("clients/portal.html", CL, "https://fl.test/clients/soap");
const card = t => [...p.d.querySelectorAll("#listToFilm .card")].find(c => c.querySelector("[data-open]") && c.querySelector("[data-open]").textContent === t);
let c = card(Q);
const text = () => c.textContent;
chk("the tab is called Submit Ideas", /^Submit Ideas/.test(p.d.querySelector('[data-view="ideas"]').textContent) && p.d.querySelector("#view-ideas h1").textContent === "Submit Ideas");
chk("the question is first, with the answer-naturally note", c.querySelector(".q-text").textContent === Q && text().indexOf("Answer this question") < text().indexOf("Posts") && /the way you'd say it to a friend/.test(text()));
chk("a title that is the question isn't said twice", c.querySelector("[data-open]").style.display === "none" && card("One hook").querySelector("[data-open]").style.display !== "none");
chk("the script is closed behind View script", !c.querySelector(".script-box").open && c.querySelector("summary").textContent === "View script");
chk("…only the best hook, in bold at the start, not repeated by the script", c.querySelector(".script-hook b").textContent === H[0] && c.querySelector(".script-rest").textContent.startsWith("It's detergent.") && !text().includes(H[1]));
chk("the script is shown as text, never as HTML", !c.querySelector(".script-rest b"));
chk("no outline; how to film it and the example stay", !/SECRET OUTLINE/.test(text()) && /Sit by a window/.test(text()) && !!c.querySelector('a[href*="instagram.com/reel/x"]'));
const b = card("Pouring day");
chk("B-roll: no question, clips and words on screen stay", !b.querySelector(".q-first") && !/Should not show/.test(b.textContent) && /Pour the soap/.test(b.textContent) && /Six weeks to make one bar/.test(b.textContent));

chk("Ask isn't offered until they've seen every hook", !c.querySelector("[data-hook-ask]"));
c.querySelector("[data-hook-next]").click(); await settle();
chk("Different hook shows the next one and saves it", c.querySelector(".script-hook b").textContent === H[1] && (await row(1)).hook === H[1] && (await row(1)).status === "to_film" && c.querySelector(".script-rest").textContent.startsWith("It's detergent."));
c.querySelector("[data-hook-next]").click(); await settle();
chk("after the last one they can ask for a new hook", c.querySelector(".script-hook b").textContent === H[2] && !!c.querySelector("[data-hook-ask]"));
c.querySelector("[data-hook-ask]").click();
c.querySelector("[data-hook-form] textarea").value = "Shorter please";
c.querySelector("[data-hook-send]").click(); await settle();
let r = await row(1);
chk("the request is saved with their note; the card stays on To Film", r.editor_brief.hookRequest.note === "Shorter please" && r.editor_brief.kind === "talking_head" && r.status === "to_film" && /We're writing you a new hook/.test(c.textContent) && !c.querySelector("[data-hook-ask]"), r.editor_brief);
chk("a card with one hook offers Ask straight away", !card("One hook").querySelector("[data-hook-next]") && !!card("One hook").querySelector("[data-hook-ask]"));

const call = (u, v, h) => as(u, `select * from social_client_video_hook($1,$2,null)`, [v, h]);
chk("another client can't touch it", !!(await call(CL2, id(1), H[0])).error);
chk("only a hook written for the card", /isn't on this card/.test((await call(CL, id(1), "Buy now")).error?.message || ""));
chk("not once it's filmed", /already filmed/.test((await call(CL, id(4), H[1])).error?.message || ""));

const op = await openPage("operator/dashboard.html", OP, "https://fl.test/operator/dashboard.html");
op.w.eval(`globalClientFilter = "${A}"; renderPipeline()`); await settle();
const pc = () => op.d.querySelector(`.pipe-card[data-id="${id(1)}"]`);
chk("Tait sees 'Wants a new hook' on the card", /Wants a new hook/.test(pc().textContent));
op.w.eval(`openPipeCard("video", "${id(1)}")`);
const m = op.d.getElementById("videoModalBox");
chk("…with their note", /They want a new hook/.test(m.textContent) && /Shorter please/.test(m.textContent));
m.querySelector("#pcHook").value = "Your soap is fake."; m.querySelector("#pcHookSave").click(); await settle();
r = await row(1);
chk("his new hook goes first and answers the request", r.hook === "Your soap is fake." && r.hook_options.length === 4 && r.hook_options[0] === r.hook && !/Wants a new hook/.test(pc().textContent), r.hook_options);
const p2 = await openPage("clients/portal.html", CL, "https://fl.test/clients/soap");
chk("the client sees the new hook", p2.d.querySelector("#listToFilm").textContent.includes("Your soap is fake.") && !/We're writing you a new hook/.test(p2.d.querySelector("#listToFilm").textContent));
chk("no page errors", !p.ui.errors.length && !op.ui.errors.length, [p.ui.errors, op.ui.errors]);
console.log(`${counts.pass} passed, ${counts.fail} failed`);
process.exit(counts.fail ? 1 : 0);
