// The B-roll library (Tait, 2026-12-28; migration 052): who can see it, the
// operator's and editor's B-roll page, and the client's link to their folder.
// The tagging itself (bridge/broll.py) is tested in bridge/test_bridge.py.
import { freshDb, makeHarness, checker } from "./harness.mjs";
const db = await freshDb();
const { openPage, settle, as } = makeHarness(db);
const counts = checker(), chk = (n, c, x) => counts.check(n, c, x);
const id = n => "00000000-0000-0000-0000-0000000000" + n, OP = id("0a"), ED = id("0b"), OLD = id("0c"), CL = id("0d");
const A = "d44e6fc3-dfea-42dc-902c-54724441040d", B = "d44e6fc3-dfea-42dc-902c-54724441040e", LINK = "https://drive.google.com/drive/folders/soapBroll";
await db.exec(`
  insert into auth.users (id,email,email_confirmed_at) select x, x||'@x.test', now() from unnest(array['${OP}','${ED}','${OLD}','${CL}']::uuid[]) x;
  insert into social_operators values ('${OP}','Tait','tait@x.test');
  insert into social_editors (id,name,email,active) values ('${ED}','Ed','ed@x.test',true),('${OLD}','Old','old@x.test',false);
  insert into social_clients (id,name,slug,client_system) values ('${A}','Soap Shop','soap','self-serve'),('${B}','Paint Co','paint','self-serve');
  insert into social_client_users (id,client_id,email) values ('${CL}','${A}','pat@soap.test');
  insert into social_drive_folder_links (client_id,footage_uploads,broll_library) values ('${A}','https://drive.google.com/drive/folders/raw','${LINK}'),('${B}',null,'https://drive.google.com/drive/folders/paintBroll')
    on conflict (client_id) do update set footage_uploads=excluded.footage_uploads, broll_library=excluded.broll_library;
  insert into social_broll (client_id,drive_file_id,file_name,status,title,description,clip_group,tags,moments,seconds,thumb_path,removed_at) values
    ('${A}','f1','IMG_1.MOV','ready','Hands pouring soap <b>','Two hands pour soap into a mold.','Hands at work','{pouring,close up}','[{"from":2,"to":6.5,"what":"The pour"}]',72.4,'a/1.jpg',null),
    ('${A}','f2','IMG_2.MOV','ready','Shelf of bars','Bars on a shelf.','Product','{wide}','[]',8,'a/2.jpg',null),
    ('${A}','f3','IMG_3.MOV','new',null,null,null,'{}','[]',null,null,null),
    ('${A}','f4','IMG_4.MOV','ready','Deleted clip',null,'Product','{}','[]',5,null,now()),
    ('${B}','f5','IMG_5.MOV','ready','Rolling a wall','A roller paints a wall.','Hands at work','{roller}','[]',9,'b/5.jpg',null);`);

const n = async uid => ((await as(uid, "select id from social_broll")).data || []).length;
chk("operators and active editors can read every client's clips", await n(OP) === 5 && await n(ED) === 5);
chk("a client and a deactivated editor can read none", await n(CL) === 0 && await n(OLD) === 0);
await as(ED, "update social_broll set title='x'"); await as(ED, "delete from social_broll");
chk("an editor can't change or delete clips", (await db.query("select count(*)::int n from social_broll where title='x'")).rows[0].n === 0 && await n(OP) === 5);
const folders = async uid => ((await as(uid, "select * from social_broll_folders()")).data || []).length;
chk("folder links: operators and active editors only", await folders(OP) === 2 && await folders(ED) === 2 && await folders(CL) === 0 && await folders(OLD) === 0);
const link = async (uid, c) => (await as(uid, "select social_client_broll_folder($1) l", [c])).data[0].l;
chk("a client gets their own folder link, never another client's", await link(CL, A) === LINK && await link(CL, B) === null && await link(ED, A) === null);
chk("editors still can't read the other Drive links", ((await as(ED, "select * from social_drive_folder_links")).data || []).length === 0);

const text = e => e.textContent.replace(/\s+/g, " ");
const ed = await openPage("editor/dashboard.html", ED, "https://fl.test/editor/dashboard.html"); await settle();
const $ = s => ed.d.querySelector(s), cards = () => [...ed.d.querySelectorAll("#brollBody .broll-clip")];
const search = q => { $("#brollQ").value = q; $("#brollQ").oninput({ target: $("#brollQ") }); };
chk("editor: B-roll tab with every client's clips, none that left Drive", !!$('.nav-item[data-view="broll"]') && cards().length === 4 && !/Deleted clip/.test(text($("#brollBody"))));
chk("a new clip says it's being sorted; typed text can't become HTML", /IMG_3\.MOV.*Being sorted/.test(text($("#brollBody"))) && !$("#brollBody .broll-clip b b"));
search("close pouring"); chk("search matches tags, every word", cards().length === 1 && /Hands pouring/.test(text(cards()[0])));
search("zebra"); chk("search with no match says so", !cards().length && /No clips match/.test(text($("#brollBody"))));
search(""); $('[data-bgroup="Hands at work"]').click(); chk("group filter", cards().length === 2);
$(`[data-bclient="${A}"]`).click(); chk("client filter, with that client's Drive link", cards().length === 3 && $(`#brollBody a[href="${LINK}"]`));
cards()[0].closest("#brollGrid").querySelector("[data-broll]"); [...cards()].find(c => /Hands pouring/.test(c.textContent)).click(); await settle();
const m = $("#videoModalBox");
chk("a clip opens: what it is, parts worth using, the file in Drive", /Two hands pour/.test(text(m)) && /0:02 to 0:06 The pour/.test(text(m)) && /1:12/.test(text(m)) && !!m.querySelector('a[href="https://drive.google.com/file/d/f1/view"]'), text(m));
chk("no page errors (editor)", !ed.ui.errors.length, ed.ui.errors);

const op = await openPage("operator/dashboard.html", OP, "https://fl.test/operator/dashboard.html"); await settle();
chk("operator: every clip, no second client switch", op.d.querySelectorAll("#brollBody .broll-clip").length === 4 && !op.d.querySelector("[data-bclient]"));
op.w.eval(`globalClientFilter='${B}'; renderAll()`);
chk("operator: follows the client switch at the top", op.d.querySelectorAll("#brollBody .broll-clip").length === 1 && /Rolling a wall/.test(text(op.d.querySelector("#brollBody"))));
chk("no page errors (operator)", !op.ui.errors.length, op.ui.errors);

const portal = async () => { const p = await openPage("clients/portal.html", CL, "https://fl.test/clients/soap"); await settle(); return p; };
let cp = await portal();
chk("client: a link to drop B-roll any time", !!cp.d.querySelector(`#brollDrop a[href="${LINK}"]`) && !cp.ui.errors.length, cp.ui.errors);
await db.exec(`update social_drive_folder_links set broll_library=null where client_id='${A}'`);
cp = await portal(); chk("client: nothing shows until their folder is set up", cp.d.querySelector("#brollDrop").innerHTML === "");
console.log(`${counts.pass} passed, ${counts.fail} failed`);
process.exit(counts.fail ? 1 : 0);
