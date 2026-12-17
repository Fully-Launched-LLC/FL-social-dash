// Hide the Moodboard tab per client (migration 045; Tait, 2026-12-15, for
// Evercoat Painting): the portal drops the tab, other clients keep it, and
// the operator's Clients → Edit box saves it.
import { freshDb, makeHarness, checker } from "./harness.mjs";
import { readFileSync } from "node:fs";
const require045 = () => readFileSync(new URL("../supabase/migrations/045_hide_moodboard.sql", import.meta.url), "utf8");

const db = await freshDb();
const { openPage, settle } = makeHarness(db);
const counts = checker();
const chk = (n, cond, x) => counts.check(n, cond, x);

const OP = "00000000-0000-0000-0000-00000000000a", CL = "00000000-0000-0000-0000-00000000000d", CL2 = "00000000-0000-0000-0000-00000000000e";
const EV = "d44e6fc3-dfea-42dc-902c-54724441040d", GG = "d44e6fc3-dfea-42dc-902c-54724441040e";
await db.exec(`
  insert into auth.users (id, email, email_confirmed_at) values ('${OP}','tait@x',now()),('${CL}','ev@x.test',now()),('${CL2}','luke@gg.test',now());
  insert into social_operators values ('${OP}','Tait','tait@x');
  insert into social_clients (id,name,slug,client_system,contact_email,skip_onboarding) values
    ('${EV}','Evercoat Painting','evercoat-painting','self-serve','ev@x.test',true),
    ('${GG}','Grad Gig','grad-gig','self-serve','luke@gg.test',true);
`);
// 045's own update, run again now that Evercoat exists (it's safe to re-run).
await db.exec(require045());
await db.exec(`
  insert into social_client_users (id, client_id, email) values ('${CL}','${EV}','ev@x.test'), ('${CL2}','${GG}','luke@gg.test');
  insert into social_client_onboarding (client_id, invited_email, invited_at, invite_count, password_set_at, completed_at) values
    ('${EV}','ev@x.test',now(),1,now(),now()), ('${GG}','luke@gg.test',now(),1,now(),now());
`);
const hidden = async () => (await db.query(`select slug, hide_moodboard from social_clients order by slug`)).rows.map(r => r.slug + ":" + r.hide_moodboard).join();
chk("045 (safe to re-run) turns it on for Evercoat only", await hidden() === "evercoat-painting:true,grad-gig:false", await hidden());

const ev = await openPage("clients/portal.html", CL, "https://fl.test/clients/evercoat-painting");
chk("Evercoat's portal has no Moodboard tab", !ev.d.querySelector('.nav-item[data-view="moodboard"]') && !!ev.d.querySelector('.nav-item[data-view="calendar"]'));
chk("no page errors (Evercoat)", !ev.ui.errors.length, ev.ui.errors);
const gg = await openPage("clients/portal.html", CL2, "https://fl.test/clients/grad-gig");
// Since 2026-12-17 no client portal has a Moodboard tab (the five tabs).
chk("other clients don't have it either now", !gg.d.querySelector('.nav-item[data-view="moodboard"]') && !gg.d.getElementById("view-moodboard"));
const opv = await openPage("clients/portal.html", OP, "https://fl.test/clients/evercoat-painting");
chk("the operator viewing Evercoat's portal doesn't see it either", !opv.d.querySelector('.nav-item[data-view="moodboard"]'));

const op = await openPage("operator/dashboard.html", OP, "https://fl.test/operator/dashboard.html");
op.w.openClientPanel(GG); await settle();
chk("Clients → Edit has the box (off for Grad Gig)", op.d.getElementById("cpHideMood") && !op.d.getElementById("cpHideMood").checked);
op.d.getElementById("cpHideMood").checked = true;
op.d.getElementById("cpSave").click(); await settle();
chk("ticking it and saving hides it for Grad Gig", await hidden() === "evercoat-painting:true,grad-gig:true", await hidden());
chk("no page errors (operator)", !op.ui.errors.length, op.ui.errors);

console.log(`${counts.pass} passed, ${counts.fail} failed`);
process.exit(counts.fail ? 1 : 0);
