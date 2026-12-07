// Example reels on content cards (Tait, 2026-12-07): "add a place where they
// can drop a link for the example reel ... so that when they build out the
// content plan, they can show the person the example that they want to build".
// editor_brief.exampleUrl, one link per line; operator, client and editor see it.
import { freshDb, makeHarness, checker } from "./harness.mjs";

const db = await freshDb();
const { openPage, settle } = makeHarness(db);
const counts = checker();
const chk = (n, cond, x) => counts.check(n, cond, x);

const OP = "00000000-0000-0000-0000-00000000000a", ED = "00000000-0000-0000-0000-00000000000b", CL = "00000000-0000-0000-0000-00000000000d";
const GG = "d44e6fc3-dfea-42dc-902c-54724441040d";
const REEL = "https://www.instagram.com/reel/DfuhfgpRQxa/", REEL2 = "https://www.tiktok.com/@x/video/1";
await db.exec(`
  insert into auth.users (id) values ('${OP}'),('${ED}'),('${CL}');
  insert into social_operators values ('${OP}','Tait','tait@x');
  insert into social_editors (id,name,email) values ('${ED}','Morgan','m@x');
  update social_editors set setup_at = now();
  insert into social_clients (id,name,slug,client_system) values ('${GG}','Grad Gig','test-grad-gig','self-serve');
  insert into social_client_users (id,client_id,email) values ('${CL}','${GG}','gg@x');
  insert into social_drive_folder_links (client_id, footage_uploads, final_edits) values ('${GG}','https://drive.google.com/drive/folders/raw','https://drive/final');
  insert into social_videos (client_id,title,status,filmed_by,concept_approved_at,editor_id,due_to_film,post_date,hook,body,editor_brief) values
    ('${GG}','Plan me','to_film','client',now(),null,'2026-12-20','2026-12-30','The hook','The script','{"instructions":"Cut it","keepMe":"yes"}'),
    ('${GG}','Editing','with_editor','us',now(),'${ED}',null,'2026-12-31','H','S','{"instructions":"Cut","exampleUrl":"${REEL}"}');
`);
const row = async t => (await db.query("select editor_brief from social_videos where title=$1", [t])).rows[0];
const idOf = async t => (await db.query("select id from social_videos where title=$1", [t])).rows[0].id;

const op = await openPage("operator/dashboard.html", OP, "https://fl.test/operator/dashboard.html");
op.w.openVideoForm(await idOf("Plan me")); await settle();
const f = op.d.querySelector('#videoModalBox [data-f="exampleUrl"]');
chk("form: an Example reel box, right under the hook", !!f && f.closest("#videoModalBox").textContent.includes("Example reel")
  && op.d.querySelector('#videoModalBox [data-f="hook"]').compareDocumentPosition(f) & 4);
f.value = "the one with the dog"; op.d.getElementById("vfSave").click(); await settle();
chk("form: a non-link is caught, nothing saved", op.d.getElementById("vfError").textContent.includes("https://") && !(await row("Plan me")).editor_brief.exampleUrl);
f.value = `  ${REEL}\n\n${REEL2} `; op.d.getElementById("vfSave").click(); await settle();
let eb = (await row("Plan me")).editor_brief;
chk("form: saves the links, one per line, and keeps the rest of editor_brief", eb.exampleUrl === REEL + "\n" + REEL2 && eb.keepMe === "yes" && eb.instructions === "Cut it", eb);

op.w.openOperatorVideoModal(await idOf("Plan me")); await settle();
const btns = Array.from(op.d.querySelectorAll("#videoModalBox a[data-example]"));
chk("card: a Watch button per example, opening in a new tab", btns.length === 2 && btns[0].href === REEL && btns[1].href === REEL2 && btns[0].target === "_blank"
  && btns[0].textContent.includes("Watch the example 1"), btns.map(b => b.textContent));

op.w.openVideoForm(await idOf("Plan me")); await settle();
chk("form: shows the saved links again", op.d.querySelector('#videoModalBox [data-f="exampleUrl"]').value === REEL + "\n" + REEL2);
op.d.querySelector('#videoModalBox [data-f="exampleUrl"]').value = REEL;
op.d.getElementById("vfSave").click(); await settle();
chk("form: one link is fine", (await row("Plan me")).editor_brief.exampleUrl === REEL);
op.w.openOperatorVideoModal(await idOf("Plan me")); await settle();
chk("card: one example says Watch the example", Array.from(op.d.querySelectorAll("#videoModalBox a[data-example]")).map(a => a.textContent.trim()).join() === "▶ Watch the example");

const cl = await openPage("clients/portal.html", CL, "https://fl.test/clients/test-grad-gig");
const clBtn = cl.d.querySelector("a[data-example]");
chk("client: sees Watch the example on the card to film, and no paste box", clBtn?.href === REEL && clBtn.closest("body").textContent.includes("Example viral reel") && !cl.d.getElementById("vmExample"), clBtn && clBtn.href);

const ed = await openPage("editor/dashboard.html", ED, "https://fl.test/editor/dashboard.html");
const edBtn = ed.d.querySelector("a[data-example]");
chk("editor: sees the example next to the editing instructions", edBtn?.href === REEL && ed.d.body.textContent.includes("Make it look like this"));

op.w.openVideoForm(await idOf("Plan me")); await settle();
op.d.querySelector('#videoModalBox [data-f="exampleUrl"]').value = "";
op.d.getElementById("vfSave").click(); await settle();
chk("form: emptying the box removes the example", !(await row("Plan me")).editor_brief.exampleUrl);
op.w.openOperatorVideoModal(await idOf("Plan me")); await settle();
chk("card: no example yet, but the section and its paste box are always there", !op.d.querySelector("#videoModalBox a[data-example]")
  && op.d.getElementById("videoModalBox").textContent.includes("Example viral reel") && !!op.d.getElementById("vmExample"));

// Paste the link right on the card (Tait, 2026-12-07: "there should be a section right in here").
op.d.getElementById("vmExample").value = "not a link"; op.d.getElementById("vmExampleSave").click(); await settle();
chk("card box: a non-link is caught", op.d.getElementById("vmExampleMsg").textContent.includes("https://") && !(await row("Plan me")).editor_brief.exampleUrl);
op.d.getElementById("vmExample").value = REEL2; op.d.getElementById("vmExampleSave").click(); await settle();
eb = (await row("Plan me")).editor_brief;
chk("card box: Save link saves it and keeps the rest of editor_brief", eb.exampleUrl === REEL2 && eb.keepMe === "yes", eb);
chk("card box: the card reopens with the Watch button and the link in the box", op.d.querySelector("#videoModalBox a[data-example]")?.href === REEL2 && op.d.getElementById("vmExample").value === REEL2);
op.d.getElementById("vmExample").value = ""; op.d.getElementById("vmExampleSave").click(); await settle();
chk("card box: emptying it removes the link", !(await row("Plan me")).editor_brief.exampleUrl);
op.w.openOperatorVideoModal(await idOf("Editing")); await settle();
chk("card box: on a card with the editor too", !!op.d.getElementById("vmExample") && op.d.querySelector("#videoModalBox a[data-example]")?.href === REEL);

chk("no page errors", ![op, ed, cl].some(p => p.ui.errors.length) && !op.ui.alerts.length, [op.ui.errors, ed.ui.errors, cl.ui.errors, op.ui.alerts]);
console.log(`${counts.pass} passed, ${counts.fail} failed`);
process.exit(counts.fail ? 1 : 0);
