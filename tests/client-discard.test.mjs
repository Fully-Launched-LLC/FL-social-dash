// Tait, 2026-12-11: personal brands (Luke, Matteo) can "Delete idea" on a
// To film card they film themselves, so they don't have to film it. It goes
// through social_client_video_action('reject') (to 'rejected', note logged).
import { freshDb, makeHarness, checker } from "./harness.mjs";

const db = await freshDb();
const { openPage, settle } = makeHarness(db);
const counts = checker();
const chk = (n, cond, x) => counts.check(n, cond, x);

const PB = "00000000-0000-0000-0000-0000000000a1", GG = "00000000-0000-0000-0000-0000000000a2";
const U1 = "00000000-0000-0000-0000-0000000000b1", U2 = "00000000-0000-0000-0000-0000000000b2";
await db.exec(`
  insert into auth.users (id) values ('${U1}'), ('${U2}');
  insert into social_clients (id,name,slug,client_system,personal_brand) values ('${PB}','Luke','test-luke','self-serve',true), ('${GG}','Grad Gig','test-gg','self-serve',false);
  insert into social_client_users (id,client_id,email) values ('${U1}','${PB}','l@x'), ('${U2}','${GG}','g@x');
  insert into social_videos (client_id,title,status,filmed_by,concept_approved_at) values
    ('${PB}','Can AI handle HVAC scheduling?','to_film','client',now()),
    ('${PB}','Keep this one','to_film','client',now()),
    ('${GG}','Snow day plan','to_film','client',now());
`);

async function openCard(p, title) {
  [...p.d.querySelectorAll("#listToFilm .card [data-open]")].find(b => b.textContent === title).click(); await settle();
}
const btn = (p, txt) => [...p.d.querySelectorAll("button")].find(b => b.textContent === txt);
const titles = p => [...p.d.querySelectorAll("#listToFilm .card [data-open]")].map(b => b.textContent);

const p = await openPage("clients/portal.html", U1, "https://fl.test/clients/test-luke");
await openCard(p, "Can AI handle HVAC scheduling?");
chk("personal brand's To film card has a red Delete idea", !!btn(p, "Delete idea") && btn(p, "Delete idea").classList.contains("danger"));
btn(p, "Delete idea").click(); await settle();
chk("it asks first", !!p.d.getElementById("cfYes") && p.d.body.textContent.includes("Delete this idea?"));
p.d.getElementById("cfYes").click(); await settle(); await new Promise(r => setTimeout(r, 30)); await settle();
const row = (await db.query(`select status, note from social_videos where title = 'Can AI handle HVAC scheduling?'`)).rows[0];
chk("deleting discards the card with a note", row.status === "rejected" && row.note.startsWith("Deleted by the client"), row);
chk("it leaves the To film list; the other stays", titles(p).join() === "Keep this one", titles(p));
chk("the client is told it's gone", p.d.body.textContent.includes("Idea deleted"));
const log = (await db.query(`select action from social_status_audit_log where to_status = 'rejected'`)).rows;
chk("the delete is in the audit log", log.length === 1 && log[0].action === "reject", log);

const g = await openPage("clients/portal.html", U2, "https://fl.test/clients/test-gg");
await openCard(g, "Snow day plan");
chk("a business client (not a personal brand) has no Delete idea", !btn(g, "Delete idea") && !!btn(g, "Video has been filmed"));
chk("no page errors", !p.ui.errors.length && !g.ui.errors.length, [p.ui.errors, g.ui.errors]);
console.log(`${counts.pass} passed, ${counts.fail} failed`);
process.exit(counts.fail ? 1 : 0);
