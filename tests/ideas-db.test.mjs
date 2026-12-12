// Unify Phase 5 (migrations 026 + 029): the Content Idea Database page.
// Tait, 2026-10-22: just a place to drop ideas, star the ones to use soon,
// filter by client (migration 034 for stars). Add (with a screenshot), star
// and unstar, ideas on a card drop off, edit, delete. Operators only.
// Tait, 2026-12-09: Inbox | Ready to go columns (Approve / Back to inbox)
// and a search box. Tait, 2026-12-11: Approve makes a To film card (the
// question + a simple outline) and the idea leaves the page.
import { freshDb, makeHarness, checker, pickFile } from "./harness.mjs";

const db = await freshDb();
const { openPage, settle, as } = makeHarness(db);
const counts = checker();
const chk = (n, cond, x) => counts.check(n, cond, x);
const OP = "00000000-0000-0000-0000-00000000000a", CL = "00000000-0000-0000-0000-00000000000d";
const GG = "11111111-1111-1111-1111-111111111111", FL = "22222222-2222-2222-2222-222222222222";
await db.exec(`
  insert into auth.users (id) values ('${OP}'),('${CL}');
  insert into social_operators values ('${OP}','Tait','tait@x');
  insert into social_clients (id,name,slug,client_system) values ('${GG}','Grad Gig','gg','self-serve'),('${FL}','Fully Launched','fl','self-serve');
  insert into social_client_users (id,client_id,email) values ('${CL}','${GG}','gg@x');
  insert into social_ideas (client_id,title,body,source,source_detail,format,why,score) values
    ('${GG}','Is it too small to hire someone?','From r/Naperville','research','r/Naperville','Talking head','real question',8),
    ('${FL}','Founders who post daily','x','phone',null,null,null,null);
`);
chk("client can't read ideas", !(await as(CL, `select * from social_ideas`)).data.length);

const op = await openPage("operator/dashboard.html", OP, "https://fl.test/operator/dashboard.html");
const d = op.d;
d.querySelector('.nav-item[data-view="ideabank"]').click(); await settle();
const rows = () => [...d.querySelectorAll("#ideaDb [data-idea]")].map(r => r.querySelector(".idea-title").textContent);
const col = n => [...d.querySelectorAll("#ideaDb .idea-col")[n].querySelectorAll("[data-idea] .idea-title")].map(e => e.textContent);
const page = () => d.getElementById("view-ideabank").textContent;
chk("no status or source filters, no old board; one search box", !d.getElementById("ideaStatus") && !d.getElementById("ideaSource") && !d.getElementById("ideaQ") && !d.getElementById("ideaBoard") && !d.getElementById("ideaTabs") && !!d.getElementById("ideaSearch"));
chk("two columns: Inbox and Ready to go", [...d.querySelectorAll("#ideaDb .idea-col h2")].map(h => h.firstChild.textContent.trim()).join() === "Inbox,Ready to go");
chk("only Add idea at the top", [...d.querySelectorAll("#view-ideabank .page-actions button")].map(b => b.textContent).join() === "+ Add idea");
chk("every client's ideas, with the client named", rows().length === 2 && page().includes("Grad Gig") && page().includes("Fully Launched"), rows());
chk("each inbox idea has Star, Edit and Approve", [...d.querySelectorAll("#ideaDb [data-idea]")].every(r => [...r.querySelectorAll("button")].map(b => b.textContent).join() === "☆,Edit,Approve → To film"));
d.querySelector(`#ideaClients .chip[data-c="${GG}"]`).click(); await settle();
chk("client filter on the page narrows it", JSON.stringify(rows()) === JSON.stringify(["Is it too small to hire someone?"]) && d.querySelector(`#globalClientFilter .chip[data-c="${GG}"]`).classList.contains("active"), rows());

// Add an idea with a screenshot.
[...d.querySelectorAll("#view-ideabank .page-actions button")].find(b => b.textContent === "+ Add idea").click(); await settle();
chk("form opens on the filtered client", d.getElementById("ifClient").value === GG);
d.getElementById("ifBody").value = "Snow rules for seniors. What the city actually says.";
d.getElementById("ifLinks").value = "https://app.sandcastles.ai/v/123";
d.getElementById("ifSource").value = "sandcastles";
d.getElementById("ifDate").value = "2026-11-14";
pickFile(op, "ifFiles", "shot.png", "image/png");
d.getElementById("ifSave").click(); await settle(); await new Promise(r => setTimeout(r, 30)); await settle();
const added = (await db.query(`select title, body, links, source, requested_post_date, attachments, status, starred from social_ideas where source='sandcastles'`)).rows[0];
chk("idea saved: title from the first sentence, link, date, screenshot, not starred", added && added.title === "Snow rules for seniors." && added.links[0].includes("sandcastles") && String(added.requested_post_date).startsWith("2026-11-14") && added.attachments[0].kind === "image" && added.status === "new" && added.starred === false, added);
chk("screenshot went to the ideas bucket", op.ui.log.some(l => l.upload && l.upload.bucket === "ideas"));
chk("newest first", rows()[0].startsWith("Snow rules"), rows());

// Star: saved, and starred ideas go to the top.
const btnIn = (title, txt) => [...[...d.querySelectorAll("#ideaDb [data-idea]")].find(r => r.textContent.includes(title)).querySelectorAll("button")].find(b => b.textContent === txt);
btnIn("Naperville", "☆").click(); await settle(); await new Promise(r => setTimeout(r, 20)); await settle();
const st = (await db.query(`select starred, starred_at from social_ideas where title like 'Is it too small%'`)).rows[0];
chk("star saves with the time", st.starred === true && !!st.starred_at, st);
chk("starred idea goes to the top", rows()[0] === "Is it too small to hire someone?" && !!btnIn("Naperville", "★"), rows());
chk("sidebar shows the starred count", d.getElementById("navBankN").textContent === "★ 1" && !d.getElementById("navBankN").hidden);
btnIn("Naperville", "★").click(); await settle(); await new Promise(r => setTimeout(r, 20)); await settle();
chk("unstar saves", (await db.query(`select starred, starred_at from social_ideas where title like 'Is it too small%'`)).rows[0].starred === false && rows()[0].startsWith("Snow rules"));

// An idea approved before 12-11 sits in Ready to go with Send to film.
await db.exec(`update social_ideas set status='approved' where title like 'Is it too small%'`);
await op.w.loadLiveData(); await settle();
chk("older approved idea sits in Ready to go", col(1).join() === "Is it too small to hire someone?" && !!btnIn("Naperville", "Send to film →"), [col(0), col(1)]);
btnIn("Naperville", "← Back to inbox").click(); await settle(); await new Promise(r => setTimeout(r, 20)); await settle();
chk("back to inbox saves status new", (await db.query(`select status from social_ideas where title like 'Is it too small%'`)).rows[0].status === "new" && !col(1).length && col(0).includes("Is it too small to hire someone?"));
// Tait, 2026-12-11 (3): an idea with a pack shows the question, 3 ranked
// hooks with their structure, the outline and the script; Edit changes a hook.
const PACK = { question: "Is it too small to hire someone?", outline: ["Hook", "The straight answer", "One example"], script: "Line one.\nLine two.",
  hooks: [{ text: "Hook A", structure: "Direct answer first", why: "clear" }, { text: "Hook B", structure: "Who + question" }, { text: "Hook C", structure: "Myth then truth" }] };
await db.query(`update social_ideas set pack = $1 where title like 'Is it too small%'`, [JSON.stringify(PACK)]);
await op.w.loadLiveData(); await settle();
const nap = () => [...d.querySelectorAll("#ideaDb [data-idea]")].find(r => r.textContent.includes("Naperville"));
chk("pack shows question, ranked hooks with structure, outline and script", nap().querySelector(".pack-q").textContent === PACK.question
  && [...nap().querySelectorAll(".pack-hooks li")].map(l => l.querySelector("[data-pk]").textContent).join() === "Hook A,Hook B,Hook C"
  && nap().querySelector(".pack-structure").textContent === "Structure: Direct answer first"
  && nap().querySelector(".pack-outline").textContent === "1. Hook\n2. The straight answer\n3. One example" && nap().querySelector(".pack-script").textContent === PACK.script);
chk("an idea with no pack says it's not written yet", [...d.querySelectorAll("#ideaDb [data-idea]")].find(r => r.textContent.includes("Snow rules")).querySelector(".pack-missing"));
chk("an idea with a pack has Delete instead of Edit", !!btnIn("Naperville", "Delete") && !btnIn("Naperville", "Edit"));
nap().querySelector('[data-pk="h1"]').textContent = "Hook B, sharper";
nap().querySelector('[data-pk="h1"]').dispatchEvent(new op.w.FocusEvent("focusout", { bubbles: true, relatedTarget: null })); await settle(); await new Promise(r => setTimeout(r, 30)); await settle();
const saved = (await db.query(`select pack from social_ideas where title like 'Is it too small%'`)).rows[0].pack;
chk("editing a hook on the card saves it and keeps the rest", saved.hooks[1].text === "Hook B, sharper" && saved.hooks[0].why === "clear" && saved.script === PACK.script && saved.outline.length === 3, saved);
// Tait, 2026-12-11: edit right on the card. Typing in a hook and clicking
// away saves it; outline numbers are stripped; nothing changed = no save.
const h3 = nap().querySelector('[data-pk="h2"]');
chk("hooks, question, outline and script are editable in place", ["q", "h0", "s0", "o", "script"].every(k => nap().querySelector(`[data-pk="${k}"]`).getAttribute("contenteditable")));
h3.textContent = "Hook C, edited inline";
nap().querySelector('[data-pk="o"]').textContent = "1. Hook\n2. The straight answer\n3. One example\n4. A new step";
h3.dispatchEvent(new op.w.FocusEvent("focusout", { bubbles: true, relatedTarget: null })); await settle(); await new Promise(r => setTimeout(r, 30)); await settle();
const inl = (await db.query(`select pack from social_ideas where title like 'Is it too small%'`)).rows[0].pack;
chk("inline edit saves the hook and the new outline step", inl.hooks[2].text === "Hook C, edited inline" && inl.hooks[1].text === "Hook B, sharper" && inl.outline.join("|") === "Hook|The straight answer|One example|A new step" && inl.hooks[0].why === "clear", inl);
chk("the card says Saved", nap().querySelector(".pack-saved").textContent === "Saved");
// Approve → To film: a card titled with the question, the pack's hooks, outline and script; the idea is used.
btnIn("Naperville", "Approve → To film").click(); await settle(); await new Promise(r => setTimeout(r, 30)); await settle();
const card = (await db.query(`select v.id, v.title, v.status, v.outline, v.hook, v.hook_options, v.body, v.camera_questions, v.filming_instructions, v.idea_id, i.status istatus, i.video_id from social_videos v join social_ideas i on i.id = v.idea_id where i.title like 'Is it too small%'`)).rows[0];
chk("approve makes a To film card with the question as its title", card && card.status === "to_film" && card.title === "Is it too small to hire someone?", card);
chk("the card has the 3 hooks (best first), numbered outline, script, question and filming note", card && card.hook === "Hook A" && JSON.stringify(card.hook_options) === JSON.stringify(["Hook A", "Hook B, sharper", "Hook C, edited inline"])
  && card.outline === "1. Hook\n2. The straight answer\n3. One example\n4. A new step" && card.body === PACK.script && card.camera_questions === PACK.question && card.filming_instructions.startsWith("This video is you answering"), card);
chk("the idea is used, linked to the card, and leaves the page", card && card.istatus === "used" && card.video_id === card.id && !rows().some(r => r.includes("too small")), rows());
// Search narrows both columns.
const sb = d.getElementById("ideaSearch"); sb.value = "snow"; sb.dispatchEvent(new op.w.Event("input")); await settle();
chk("search narrows the list", rows().join() === "Snow rules for seniors.", rows());
sb.value = ""; sb.dispatchEvent(new op.w.Event("input")); await settle();

// Edit, delete.
btnIn("Snow rules", "Edit").click(); await settle();
d.getElementById("ifFormat").value = "Local guide"; d.getElementById("ifSave").click(); await settle();
chk("edit saves", (await db.query(`select format from social_ideas where source='sandcastles'`)).rows[0].format === "Local guide");
btnIn("Snow rules", "Edit").click(); await settle();
[...d.querySelectorAll(".modal-box button")].find(b => b.textContent === "Delete").click(); await settle();
chk("delete removes it", !(await db.query(`select 1 from social_ideas where source='sandcastles'`)).rows.length);
// Tait, 2026-12-11: the client's card reads how to film it, the question,
// the 3 hooks, the outline, then the script (only if needed).
const cl = await openPage("clients/portal.html", CL, "https://fl.test/clients/gg");
const ct = cl.d.body.textContent;
const at = x => ct.indexOf(x);
chk("client card order: how to film, question, hooks, outline, script", at("This video is you answering") > -1 && at("This video is you answering") < at("Question to answer on camera")
  && at("Question to answer on camera") < at("3 hooks, best first") && at("3 hooks, best first") < at("Outline") && at("Outline") < at("just talking naturally will look a lot better") , ct.slice(0, 1500));
chk("no page errors", !op.ui.errors.length, op.ui.errors);
console.log(`${counts.pass} passed, ${counts.fail} failed`);
process.exit(counts.fail ? 1 : 0);
