// To film used to be grouped by category with a filter (Tait, 2026-10-02).
// Since 2026-12-17 it's grouped by where you'll film (editor_brief.kind;
// see portal-tabs.test.mjs): older cards with a category in their title and
// no kind are all talking heads, in film-by order, with no category filter.
import { freshDb, makeHarness, checker } from "./harness.mjs";

const db = await freshDb();
const { openPage, settle } = makeHarness(db);
const counts = checker();
const chk = (n, cond, x) => counts.check(n, cond, x);

const CL = "00000000-0000-0000-0000-00000000000e", FL = "00000000-0000-0000-0000-0000000000f1";
const CL2 = "00000000-0000-0000-0000-00000000000f", GG = "00000000-0000-0000-0000-0000000000f2";
await db.exec(`
  insert into auth.users (id) values ('${CL}'), ('${CL2}');
  insert into social_clients (id,name,slug,client_system) values ('${FL}','Fully Launched','test-fl','self-serve'), ('${GG}','Grad Gig','test-gg','self-serve');
  insert into social_client_users (id,client_id,email) values ('${CL}','${FL}','fl@x'), ('${CL2}','${GG}','gg@x');
  insert into social_videos (client_id,title,status,filmed_by,concept_approved_at,post_date,due_to_film) values
    ('${FL}','E-commerce · M2 · More marketplaces','to_film','client',now(),'2026-10-21','2026-10-07'),
    ('${FL}','AI Systems · A2 · The 8 PM invoice problem','to_film','client',now(),'2026-10-19','2026-10-05'),
    ('${FL}','Social Media · O1 · What do I post?','concept_pending','client',now(),'2026-10-20','2026-10-06'),
    ('${FL}','AI Systems · B12 · An afternoon, not weeks','to_film','client',now(),'2026-10-20','2026-10-06'),
    ('${FL}','Recreate this Instagram reel','to_film','client',now(),null,null),
    ('${GG}','Is this job too small? · Part 1','to_film','client',now(),'2026-10-20','2026-10-06');
`);

const p = await openPage("clients/portal.html", CL, "https://fl.test/clients/test-fl");
const titles = () => Array.from(p.d.querySelectorAll("#listToFilm .card [data-open]")).map(b => b.textContent);
chk("no category filter row any more", !p.d.getElementById("filmCats") && !p.d.querySelector("#listToFilm .film-cat-head"));
chk("older cards without a kind are one Talking heads group", Array.from(p.d.querySelectorAll("#listToFilm .film-group")).map(g => g.dataset.kind).join() === "talking_head" && titles().length === 5);
chk("…in film-by order, undated last", titles()[0].startsWith("AI Systems · A2") && titles()[4] === "Recreate this Instagram reel", titles());
const g = await openPage("clients/portal.html", CL2, "https://fl.test/clients/test-gg");
chk("another client sees only their own", g.d.querySelectorAll("#listToFilm .card").length === 1);

chk("no page errors", ![...p.ui.errors, ...g.ui.errors, ...p.ui.alerts, ...g.ui.alerts].length, [p.ui.errors, g.ui.errors]);
console.log(`${counts.pass} passed, ${counts.fail} failed`);
process.exit(counts.fail ? 1 : 0);
