// The client portal's five tabs (Tait, 2026-12-17; migration 047): To Film,
// To Review, Ready to Post, Ideas, Content Calendar, each with a count; To
// Film grouped by where you'll film (talking heads, B-roll with its clip
// list, photos, film when it happens; editor_brief.filmGroup splits a kind
// by place) with progress; Ideas for every client (write an idea + the
// video that inspired it; drop a video with a note); Ready to Post
// (up to 3 caption ideas, each with Copy; Mark posted); the client's
// "Approve video". Round 2 (2026-12-17): "Film at the best quality" tips on
// To Film, the month's B-roll overview, and the Instagram quality setup.
import { freshDb, makeHarness, checker } from "./harness.mjs";

const db = await freshDb();
const { openPage, settle } = makeHarness(db);
const counts = checker();
const chk = (n, cond, x) => counts.check(n, cond, x);

const OP = "00000000-0000-0000-0000-00000000000a", CL = "00000000-0000-0000-0000-00000000000d", CL2 = "00000000-0000-0000-0000-00000000000e";
const AZ = "d44e6fc3-dfea-42dc-902c-54724441040d", EMPTY = "d44e6fc3-dfea-42dc-902c-54724441040e";
const plus = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
await db.exec(`
  insert into auth.users (id, email, email_confirmed_at) values ('${OP}','tait@x',now()),('${CL}','owner@soap.test',now()),('${CL2}','new@x.test',now());
  insert into social_operators values ('${OP}','Tait','tait@x');
  insert into social_clients (id,name,slug,client_system,contact_name,contact_email,skip_onboarding,personal_brand) values
    ('${AZ}','Soap Shop','soap-shop','self-serve','Sam','owner@soap.test',true,false),
    ('${EMPTY}','New Co','new-co','self-serve','Nia','new@x.test',true,false);
  insert into social_client_users (id, client_id, email) values ('${CL}','${AZ}','owner@soap.test'), ('${CL2}','${EMPTY}','new@x.test');
  insert into social_videos (client_id,title,status,filmed_by,concept_approved_at,post_date,due_to_film,editor_brief,hook,camera_questions,on_screen_caption,caption) values
    ('${AZ}','Why cold process','to_film','client',now(),'${plus(20)}','${plus(10)}','{"kind":"talking_head"}','Most soap is detergent.','What makes your soap different?',null,null),
    ('${AZ}','Old card, no kind','to_film','client',now(),'${plus(21)}','${plus(11)}','{}','Hook two',null,null,null),
    ('${AZ}','At the table','to_film','client',now(),'${plus(21)}','${plus(11)}','{"kind":"talking_head","filmGroup":"At the kitchen table","exampleUrl":"https://www.instagram.com/reel/ex1"}','Hook three',null,null,null),
    ('${AZ}','Cutting the loaf','to_film','client',now(),'${plus(22)}','${plus(12)}','{"kind":"broll","brollShots":["Pour the soap into the mould","1. Cut the loaf into bars","Stamp the logo","Wrap a bar","Line them on the shelf"]}',null,null,'Every bar is cut by hand',null),
    ('${AZ}','Product photos','to_film','client',now(),null,'${plus(13)}','{"kind":"photos","brollShots":"Bars on the shelf\\nYour hands wrapping one"}',null,null,null,null),
    ('${AZ}','Market day','to_film','client',now(),'${plus(24)}','${plus(5)}','{"kind":"event","eventDate":"${plus(6)}"}',null,null,null,null),
    ('${AZ}','Already filmed','ready_to_edit','client',now(),'${plus(15)}',null,'{}',null,null,null,null),
    ('${AZ}','Finished one','client_review','client',now(),'${plus(9)}',null,'{}',null,null,null,'Caption'),
    ('${AZ}','Approved one','ready_to_post','client',now(),'${plus(3)}',null,'{"captionDraft":{"captions":["Idea one: handmade every week.","Idea two: smell the lavender."]}}',null,null,null,'The caption Tait approved.'),
    ('${AZ}','Random video: my clip','with_editor','client',now(),'${plus(16)}',null,'{"source":"random_dump","clientNote":"Post on Jan 31 please","clientNoteReply":"Jan 31 is a Sunday, so we planned it for Sunday Jan 31."}',null,null,null,null);
`);
const vid = async t => (await db.query(`select * from social_videos where title=$1`, [t])).rows[0];

const p = await openPage("clients/portal.html", CL, "https://fl.test/clients/soap-shop");
const $ = s => p.d.querySelector(s), $$ = s => [...p.d.querySelectorAll(s)];
const navs = () => $$(".nav-item").filter(n => n.style.display !== "none").map(n => n.textContent.trim().replace(/\s+/g, " "));

// ── The sidebar ──
chk("five tabs with counts: To Film, To Review, Ready to Post, Ideas, Content Calendar", navs().join("|") === "To Film6|To Review1|Ready to Post1|Submit Ideas1|Content Calendar1", navs());
chk("no To Do, no Moodboard, no Documents for a client", !$('.nav-item[data-view="videos"]') && !$('.nav-item[data-view="moodboard"]') && !$("#view-moodboard") && $("#docsNav").style.display === "none");
chk("counts that need them are lit; Ideas and Calendar aren't", $("#navFilmN").classList.contains("has") && $("#navReviewN").classList.contains("has") && !$("#navCalN").classList.contains("has") && !$("#navIdeasN").classList.contains("has"));
chk("it opens on To Film (something to film)", $(".view.active").id === "view-film" && $('.nav-item.active').dataset.view === "film");

// ── To Film ──
const groups = () => $$("#listToFilm .film-group").map(g => g.dataset.kind + "@" + g.dataset.place + ":" + [...g.querySelectorAll(".card [data-open]")].map(b => b.textContent).join(","));
chk("grouped by kind, then place (filmGroup first, the usual place last); an old card without a kind is a talking head",
  groups().join("|") === "talking_head@At the kitchen table:At the table|talking_head@At your desk:Why cold process,Old card, no kind|broll@At work:Cutting the loaf|photos@Anywhere:Product photos|event@On the day:Market day", groups());
chk("each group says where", $('.film-group[data-place="At the kitchen table"] .film-where').textContent === "At the kitchen table" && $('.film-group[data-kind="broll"] .film-where').textContent === "At work");
chk("progress: 3 of 9 filmed (filmed ones this month, plus the 6 left)", /3 of 9 filmed/.test($("#filmProgress").textContent) && /6 to go/.test($("#filmProgress").textContent), $("#filmProgress").textContent);
const broll = $('.film-group[data-kind="broll"] .card:not(.broll-overview)');
chk("a B-roll card lists its clips, numbered, cleaned of their own numbers", [...broll.querySelectorAll(".shot-list li")].map(l => l.textContent).join("|") === "Pour the soap into the mould|Cut the loaf into bars|Stamp the logo|Wrap a bar|Line them on the shelf");
chk("…says someone can film them and the words go on screen", /Have someone film you/.test(broll.textContent) && /Words on screen/.test(broll.textContent) && /Every bar is cut by hand/.test(broll.textContent));
chk("…and has Upload footage + Video has been filmed on the card", !!broll.querySelector("[data-upload]") && [...broll.querySelectorAll("button")].some(b => b.textContent === "Video has been filmed"));
const photos = $('.film-group[data-kind="photos"] .card:not(.broll-overview)');
chk("a photos card: its shot list from lines, Upload photos, Photos are uploaded", /Photos to take \(2\)/.test(photos.textContent) && /Upload photos/.test(photos.textContent) && [...photos.querySelectorAll("button")].some(b => b.textContent === "Photos are uploaded"));
const ev = $('.film-group[data-kind="event"] .card:not(.broll-overview)');
chk("an event card says the day to film it", /Film it on/.test(ev.querySelector(".film-when").textContent));
const th = $('.film-group[data-place="At your desk"] .card');
chk("a talking head shows the question and the hook", /What makes your soap different\?/.test(th.textContent) && /Most soap is detergent\./.test(th.textContent));
chk("an example video shows on its card", !!$('.film-group[data-place="At the kitchen table"] a[href="https://www.instagram.com/reel/ex1"]'));
// Film at the best quality (round 2).
const tips = $("#filmTips details");
chk("To Film starts with 'Film at the best quality', open, above the progress", tips && tips.open && /Film at the best quality/.test(tips.querySelector("summary").textContent)
  && $("#filmTips").compareDocumentPosition($("#filmProgress")) & 4, tips && tips.outerHTML.slice(0, 120));
chk("…4K for iPhone and Android, window light, no overhead lights, selfie camera, wipe the lens", ["Settings → Camera → Record Video → 4K at 30 fps", "Video size → UHD / 4K", "window to your left or right", "never behind you", "Turn off overhead lights", "selfie camera", "eye level", "Wipe the lens", "quiet spot"].every(x => tips.textContent.includes(x)));
chk("…no em dashes", !/—/.test(tips.textContent));
tips.open = false; tips.dispatchEvent(new p.w.Event("toggle"));
p.w.renderToFilm();
chk("closing it is remembered in this browser", !$("#filmTips details").open);
// The month's B-roll overview: under the B-roll heading, before its cards.
const bo = $('.film-group[data-kind="broll"] .broll-overview');
chk("This month's B-roll: under the B-roll heading, before the cards", bo && /This month's B-roll: capture these whenever you're working/.test(bo.textContent) && bo.previousElementSibling.classList.contains("film-group-head") && bo.nextElementSibling.classList.contains("card") && !bo.nextElementSibling.classList.contains("broll-overview"));
const boLines = () => [...bo.querySelectorAll(".bo-group")].map(g => g.querySelector(".bo-place").textContent + ": " + [...g.querySelectorAll(".bo-text")].map(t => t.textContent).join(", "));
chk("…every clip from the B-roll cards, then the photos, grouped by place", boLines().join(" | ") === "In your workshop: Pour the soap into the mould, Cut the loaf into bars, Stamp the logo, Wrap a bar, Line them on the shelf | Photos to take: Bars on the shelf, Your hands wrapping one", boLines());
chk("…each line says which video it's for", bo.querySelector(".bo-for").textContent === "For: Cutting the loaf" && [...bo.querySelectorAll(".bo-for")].pop().textContent === "For: Product photos");

// ── To Review: "Approve video" ──
$('.nav-item[data-view="review"]').click(); await settle();
chk("To Review shows the finished video", $(".view.active").id === "view-review" && $$("#listReview .card").length === 1);
$("#listReview [data-review]").click(); await settle();
const rvBtns = () => [...p.d.querySelectorAll("#videoModalBox .rv-actions button")].map(b => b.textContent);
chk("the review window's button is Approve video", rvBtns().includes("Approve video") && !rvBtns().includes("Approve for posting"), rvBtns());
[...p.d.querySelectorAll("#videoModalBox .rv-actions button")].find(b => b.textContent === "Approve video").click(); await settle();
chk("Approve video moves it to Ready to Post", (await vid("Finished one")).status === "ready_to_post");
chk("…and says so", /Ready to Post/.test(p.d.getElementById("videoModalBox").textContent));
p.w.closeVideoModal();
chk("the counts follow: To Review 0, Ready to Post 2", $("#navReviewN").textContent === "0" && $("#navPostN").textContent === "2" && !$("#navReviewN").classList.contains("has"));

// ── Ready to Post ──
$('.nav-item[data-view="post"]').click(); await settle();
const postCard = t => $$("#listPost .post-card").find(c => c.textContent.includes(t));
chk("in post-date order, with how to post and how to schedule", $$("#listPost .post-card [data-open]").map(b => b.textContent).join("|") === "Approved one|Finished one" && /How to post a video on Instagram/.test($("#howToPost").textContent) && /How to schedule a post/.test($("#howToPost").textContent));
const how = $("#howToPost").textContent;
chk("how to post: a one-time Upload at highest quality setup first", /Do this once: turn on "Upload at highest quality"/.test(how) && how.includes("Settings and activity") && how.includes("Data usage and media quality") && how.indexOf("Upload at highest quality") < how.indexOf("Tap Download"));
chk("how to post: AirDrop, no email; pick one of the 3 captions", how.includes("Tap Download on the video below. On a computer, AirDrop it to your phone.") && !/email/i.test(how) && how.includes("Pick one of the 3 captions below, tap Copy, and paste it in."));
const caps = () => [...postCard("Approved one").querySelectorAll(".cap-text")].map(c => c.textContent);
chk("three caption ideas: Tait's caption first, then the AI's", caps().join("|") === "The caption Tait approved.|Idea one: handmade every week.|Idea two: smell the lavender.", caps());
chk("each has only a Copy button (no Use this caption, no text box)", postCard("Approved one").querySelectorAll("[data-use-cap]").length === 0 && postCard("Approved one").querySelectorAll(".cap-idea button").length === 3
  && [...postCard("Approved one").querySelectorAll(".cap-idea button")].every(b => b.textContent === "Copy") && !postCard("Approved one").querySelector(".cap-ideas textarea, .cap-ideas input") && !/Use this caption/.test(postCard("Approved one").textContent));
chk("no caption is picked until they copy one", !postCard("Approved one").querySelector(".cap-idea.chosen"));
chk("Watch the video and Download", !!postCard("Approved one").querySelector("[data-watch]") && !!postCard("Approved one").querySelector("[data-download]"));
postCard("Approved one").querySelector('[data-copy-cap="2"]').click(); await settle();
chk("Copy copies it and marks it as the one they're using", postCard("Approved one").querySelector(".cap-idea.chosen .cap-text").textContent === "Idea two: smell the lavender.");
postCard("Approved one").querySelector("[data-mark-posted]").click(); await settle();
p.d.getElementById("cfYes").click(); await settle();
const posted = await vid("Approved one");
chk("Mark posted: posted, with the caption they picked kept (047), Tait's caption untouched", posted.status === "posted" && posted.editor_brief.postedCaption === "Idea two: smell the lavender." && posted.editor_brief.postedBy === "client" && posted.caption === "The caption Tait approved.", posted);
chk("…logged as the client's mark_posted", (await db.query(`select * from social_status_audit_log where video_id='${posted.id}' and action='mark_posted'`)).rows[0]?.changed_by_role === "client");
chk("…and it says so", /Marked posted/.test(p.d.getElementById("videoModalBox").textContent));
p.w.closeVideoModal();
chk("Ready to Post count 1", $("#navPostN").textContent === "1");

// Before 047 is run, the database doesn't know mark_posted: a plain message.
const realRpc = p.w.sbClient.rpc;
p.w.sbClient.rpc = async (fn, args) => fn === "social_client_video_action" ? { data: null, error: { message: 'Unknown action "mark_posted".' } } : realRpc(fn, args);
postCard("Finished one").querySelector("[data-mark-posted]").click(); await settle();
p.d.getElementById("cfYes").click(); await settle();
chk("before 047: 'isn't switched on yet', nothing changes", /isn't switched on yet/.test(p.d.getElementById("videoModalBox").textContent) && (await vid("Finished one")).status === "ready_to_post");
p.w.sbClient.rpc = realRpc; p.w.closeVideoModal();

// ── Ideas: write an idea ──
$('.nav-item[data-view="ideas"]').click(); await settle();
chk("Ideas: the box, the question with Yes / No, a hidden link box", /I want to make a video talking about the time in my life when/.test($("#ideaText").placeholder) && /Is there a video that inspired you\?/.test($("#ideaForm").textContent) && $("#ideaLinkWrap").style.display === "none");
chk("a dropped video shows their note and our reply", /Your note: Post on Jan 31 please/.test($("#dumpList").textContent) && /Our reply: Jan 31 is a Sunday/.test($("#dumpList").textContent));
$("#ideaInspNo").checked = true; $("#ideaInspNo").dispatchEvent(new p.w.Event("change"));
chk("No: nothing opens", $("#ideaLinkWrap").style.display === "none");
$("#ideaInspYes").checked = true; $("#ideaInspYes").dispatchEvent(new p.w.Event("change"));
chk("Yes: the link box opens and No is unticked", $("#ideaLinkWrap").style.display === "" && !$("#ideaInspNo").checked);
$("#ideaText").value = "I want to make a video talking about the time in my life when I made my first bar.";
$("#ideaSubmit").click(); await settle();
chk("Yes without a link asks for it", /Paste the link/.test($("#ideaMsg").textContent) && !(await db.query("select 1 from social_ideas")).rows.length);
$("#ideaLink").value = "https://www.instagram.com/reel/abc";
$("#ideaSubmit").click(); await settle();
const idea = (await db.query(`select * from social_ideas where client_id='${AZ}'`)).rows[0];
chk("the idea is saved for a business client (not a personal brand): source client, the link with it", idea && idea.source === "client" && idea.status === "new" && idea.body.includes("first bar") && idea.links.join() === "https://www.instagram.com/reel/abc", idea);
chk("…the form clears and thanks them", !$("#ideaText").value && $("#ideaLinkWrap").style.display === "none" && /Thanks for the idea/.test(p.d.getElementById("videoModalBox").textContent));
p.w.closeVideoModal();
chk("…it shows under What you've sent us, with its status and the link", /first bar/.test($("#dumpList").textContent) && /next month's plan/.test($("#dumpList").textContent) && !!$('#dumpList a[href="https://www.instagram.com/reel/abc"]'));
chk("…and the Ideas count is 2", $("#navIdeasN").textContent === "2");

// ── Ideas: drop a video with a note ──
$("#dumpNote").value = "I'd love to post this on Saturday, January 31st.";
const pick = $("#dumpFile");
Object.defineProperty(pick, "files", { value: [new p.w.File(["mov"], "market stall.MOV", { type: "video/quicktime" })], configurable: true });
pick.dispatchEvent(new p.w.Event("change")); await settle();
const dropped = await vid("Random video: market stall");
chk("dropping a video makes a card straight into editing, with the note in editor_brief.clientNote", dropped && dropped.status === "ready_to_edit" && dropped.editor_brief.source === "random_dump" && dropped.editor_brief.clientNote === "I'd love to post this on Saturday, January 31st.", dropped);
chk("…on Instagram and Facebook (a business, not a personal brand)", dropped && dropped.platform.join() === "instagram,facebook", dropped && dropped.platform);
chk("…the note box clears, and the list shows the note", !$("#dumpNote").value && /Your note: I'd love to post this on Saturday/.test($("#dumpList").textContent));
chk("…Ideas count 3", $("#navIdeasN").textContent === "3");

// ── An empty client: opens on To Film, zeros everywhere ──
const e = await openPage("clients/portal.html", CL2, "https://fl.test/clients/new-co");
const enav = [...e.d.querySelectorAll(".nav-item")].filter(n => n.style.display !== "none").map(n => n.textContent.trim().replace(/\s+/g, " "));
chk("nothing waiting: every count is 0, opens on To Film with a plain empty line", enav.join("|") === "To Film0|To Review0|Ready to Post0|Submit Ideas0|Content Calendar0" && e.d.querySelector(".view.active").id === "view-film" && /Nothing to film right now/.test(e.d.getElementById("listToFilm").textContent), enav);
await db.exec(`insert into social_videos (client_id,title,status,filmed_by,concept_approved_at,post_date) values ('${EMPTY}','To check','client_review','client',now(),'${plus(9)}')`);
const r = await openPage("clients/portal.html", CL2, "https://fl.test/clients/new-co");
chk("only a review waiting: opens on To Review", r.d.querySelector(".view.active").id === "view-review" && r.d.getElementById("navReviewN").textContent === "1");

// ── The month's B-roll overview: duplicates merged, places, ticks (round 2) ──
const CL3 = "00000000-0000-0000-0000-00000000000f", MK = "d44e6fc3-dfea-42dc-902c-54724441040f";
await db.exec(`
  insert into auth.users (id, email, email_confirmed_at) values ('${CL3}','mk@x.test',now());
  insert into social_clients (id,name,slug,client_system,contact_name,contact_email,skip_onboarding,personal_brand) values ('${MK}','Market Co','market-co','self-serve','Mo','mk@x.test',true,false);
  insert into social_client_users (id, client_id, email) values ('${CL3}','${MK}','mk@x.test');
  insert into social_videos (client_id,title,status,filmed_by,concept_approved_at,post_date,due_to_film,editor_brief) values
    ('${MK}','Wrapping day','to_film','client',now(),'${plus(20)}','${plus(10)}','{"kind":"broll","filmGroup":"At the kitchen table","brollShots":["Wrap a bar (5 sec)","Tie the ribbon"]}'),
    ('${MK}','Gift boxes','to_film','client',now(),'${plus(21)}','${plus(11)}','{"kind":"broll","filmGroup":"At the kitchen table","brollShots":["wrap a bar!","Close the box"]}'),
    ('${MK}','How we cut','to_film','client',now(),'${plus(22)}','${plus(12)}','{"kind":"broll","brollShots":["Cut the loaf"]}'),
    ('${MK}','Far off','to_film','client',now(),'${plus(90)}','${plus(80)}','{"kind":"broll","brollShots":["A clip for much later"]}'),
    ('${MK}','Saturday market','to_film','client',now(),null,'${plus(5)}','{"kind":"event","brollShots":["Setting up the stall"]}'),
    ('${MK}','Photos for: Our story','to_film','client',now(),null,'${plus(6)}','{"kind":"photos","filmGroup":"At the kitchen table","brollShots":["Wrap a bar"]}');
`);
const m = await openPage("clients/portal.html", CL3, "https://fl.test/clients/market-co");
const mbo = () => m.d.querySelector("#listToFilm .broll-overview");
const mGroups = () => [...mbo().querySelectorAll(".bo-group")].map(g => g.querySelector(".bo-place").textContent + ": " + [...g.querySelectorAll(".bo-line")].map(l => l.querySelector(".bo-text").textContent + " [" + l.querySelector(".bo-for").textContent + "]").join(", "));
chk("overview: the same clip on two cards is one line with both videos; filmGroup first, else In your workshop / At the market; photos last; cards to film after next month left out",
  mGroups().join(" | ") === "At the kitchen table: Wrap a bar (5 sec) [For: Wrapping day, Gift boxes], Tie the ribbon [For: Wrapping day], Close the box [For: Gift boxes] | In your workshop: Cut the loaf [For: How we cut] | At the market: Setting up the stall [For: Saturday market] | Photos to take: Wrap a bar [For: Our story]", mGroups());
chk("overview: sits in the first B-roll group, once", m.d.querySelectorAll("#listToFilm .broll-overview").length === 1 && mbo().closest(".film-group").dataset.kind === "broll");
chk("…and the cards below are unchanged (each still lists its own clips)", [...m.d.querySelectorAll('#listToFilm .film-group[data-kind="broll"] .card .shot-list')].length === 4);
chk("overview: 0 of 6 captured to start", /0 of 6 captured/.test(mbo().textContent));
const tick = mbo().querySelector(".bo-line input");
tick.checked = true; tick.dispatchEvent(new m.w.Event("change"));
chk("ticking a line crosses it off and counts it", mbo().querySelector(".bo-line").classList.contains("done") && /1 of 6 captured/.test(mbo().textContent));
m.w.renderToFilm();
chk("ticks are kept in this browser (per client and line)", mbo().querySelector(".bo-line input").checked && /1 of 6 captured/.test(mbo().textContent) && Array.from({ length: m.w.localStorage.length }, (_, i) => m.w.localStorage.key(i)).some(k => k.startsWith("fl-broll-tick:" + MK + ":")));
chk("overview: no em dashes", !/—/.test(mbo().textContent));

// ── The operator sees the same tabs, plus Documents ──
const op = await openPage("clients/portal.html", OP, "https://fl.test/clients/soap-shop");
const onav = [...op.d.querySelectorAll(".nav-item")].filter(n => n.style.display !== "none").map(n => n.dataset.view);
chk("operator: the five tabs plus Documents", onav.join() === "film,review,post,ideas,calendar,documents", onav);

// ── The database (047) ──
const as = async (uid, sql) => {
  await db.exec("begin");
  await db.query(`select set_config('role', 'authenticated', true)`);
  await db.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uid })]);
  try { return { rows: (await db.query(sql)).rows }; } catch (err) { return { error: err.message }; }
  finally { await db.exec("commit"); }
};
const toFilm = await vid("Why cold process");
chk("mark_posted only from Ready to post", /Can't mark posted/.test((await as(CL, `select social_client_video_action('${toFilm.id}','mark_posted')`)).error || ""));
chk("a client can't mark another client's video posted", /Video not found/.test((await as(CL2, `select social_client_video_action('${posted.id}','mark_posted')`)).error || ""));
chk("the other moves are still checked (approve_final refused from to_film)", /Can't approve final/.test((await as(CL, `select social_client_video_action('${toFilm.id}','approve_final')`)).error || ""));
chk("drop a video without a note still works (two arguments)", !(await as(CL2, `select social_client_random_video('a.mov','${EMPTY}/random/a.mov')`)).error);
chk("a file outside their own folder is refused", /isn't in your Ideas folder/.test((await as(CL2, `select social_client_random_video('a.mov','${AZ}/random/a.mov')`)).error || ""));
chk("a client still can't add an idea as Tait, or starred", !!(await as(CL2, `insert into social_ideas (client_id,title,source) values ('${EMPTY}','x','tait')`)).error
  && !!(await as(CL2, `insert into social_ideas (client_id,title,source,starred) values ('${EMPTY}','x','client',true)`)).error);

chk("no page errors", ![...p.ui.errors, ...e.ui.errors, ...r.ui.errors, ...op.ui.errors, ...m.ui.errors, ...p.ui.alerts].length, [p.ui.errors, e.ui.errors, r.ui.errors, op.ui.errors, m.ui.errors, p.ui.alerts]);
console.log(`${counts.pass} passed, ${counts.fail} failed`);
process.exit(counts.fail ? 1 : 0);
