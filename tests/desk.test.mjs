// Unify the System, Phase 2: My desk (5 queues) and one page per client
// (Overview, Documents, Footage, Videos), clicking the real built operator
// dashboard. Data from migration 026.
import { freshDb, makeHarness, checker } from "./harness.mjs";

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
  insert into social_drive_folder_links (client_id, footage_uploads) values ('${GG}','https://drive.google.com/drive/folders/raw');
`);
const one = async (sql, p = []) => (await db.query(sql, p)).rows[0];
const plan = (await one(`insert into social_monthly_plans (client_id, month, status, brief_md) values ($1,'2026-11-01','on_desk','**20 ideas** for November') returning id`, [GG])).id;
const i1 = (await one(`insert into social_ideas (client_id,title,source,format,why,plan_id,status,score) values ($1,'Leaf rules','research','Local guide','city page','${plan}','in_plan',8) returning id`, [GG])).id;
const i2 = (await one(`insert into social_ideas (client_id,title,source,plan_id,status) values ($1,'Shovel','tait','${plan}','in_plan') returning id`, [GG])).id;
const s1 = (await one(`insert into social_videos (client_id,title,status,hook,body,outline,camera_questions,filmed_by) values ($1,'Leaf rules card','script_review','h','s','o','q','client') returning id`, [GG])).id;
const s2 = (await one(`insert into social_videos (client_id,title,status,filmed_by) values ($1,'Shovel card','script_review','client') returning id`, [GG])).id;
await db.query(`insert into social_videos (client_id,title,status) values ($1,'Edit me','in_review'),($1,'Post me','ready_to_post'),($2,'FL edit','in_review'),($1,'Luke filmed','ready_to_edit')`, [GG, FL]);
// The client approved 'Post me' from their portal (the audit log's approve_final, by a client).
await db.query(`insert into social_status_audit_log (video_id,client_id,action,from_status,to_status,changed_by_role) select id,client_id,'approve_final','client_review','ready_to_post','client' from social_videos where title='Post me'`);
const doc = (await one(`insert into social_client_generated_docs (client_id,kind,title,body_md,status,built_by) values ($1,'brand_guidelines','Brand guidelines','# Orange #F15523','on_desk','Account Manager') returning id`, [GG])).id;
await db.query(`insert into social_footage (client_id,kind,name,drive_url) values ($1,'broll','office.mov','https://drive/x')`, [GG]);

let op = await openPage("operator/dashboard.html", OP, "https://fl.test/operator/dashboard.html");
const d = () => op.d;
chk("Content Pipeline (the old My desk) is the home page", d().getElementById("view-desk").classList.contains("active") && d().getElementById("crumbPage").textContent === "Content Pipeline");
chk("sidebar order: My desk first, then Content Ideas, Clients, Content Calendar; no To Do page", [...d().querySelectorAll(".nav-item[data-view]")].map(n => n.dataset.view).join(",").startsWith("desk,ideabank,clients,calendar") && !d().getElementById("view-todo"));
const tiles = () => [...d().querySelectorAll("#deskTiles .desk-tile")].map(t => t.textContent.trim());
chk("7 queues with counts (all clients)", JSON.stringify(tiles()) === JSON.stringify(["2Ideas to review", "2Scripts to review", "1Documents to review", "1Ready to edit", "2Videos to review", "0Carousels to review", "1Content to post"]), tiles());
chk("nav shows the desk total", d().getElementById("navDeskN").textContent === "9");
chk("plan shows its brief and ideas", d().getElementById("deskIdeas").textContent.includes("20 ideas") && d().getElementById("deskIdeas").textContent.includes("Format: Local guide"));

// Client filter narrows the desk.
d().querySelector(`#globalClientFilter .chip[data-c="${FL}"]`).click(); await settle();
chk("client filter narrows the queues", JSON.stringify(tiles()) === JSON.stringify(["0Ideas to review", "0Scripts to review", "0Documents to review", "0Ready to edit", "1Videos to review", "0Carousels to review", "0Content to post"]), tiles());
d().querySelector(`#globalClientFilter .chip[data-c="all"]`).click(); await settle();

// Ideas: approve one, reject one.
const ideaBtn = (txt, n = 0) => [...d().querySelectorAll("#deskIdeas button")].filter(b => b.textContent === txt)[n];
ideaBtn("Approve").click(); await settle();
ideaBtn("Reject").click(); await settle();
const ideas = (await db.query(`select title, status from social_ideas order by title`)).rows;
chk("approve / reject each idea", ideas.find(i => i.title === "Leaf rules").status === "approved" && ideas.find(i => i.title === "Shovel").status === "rejected", ideas);
ideaBtn("Approve the rest and close the plan").click(); await settle();
chk("closing the plan approves it and takes it off the desk", (await one(`select status from social_monthly_plans where id=$1`, [plan])).status === "approved" && tiles()[0] === "0Ideas to review", tiles());

// Scripts: client can't see them yet; approve → client sees the whole card.
chk("client can't see a card in Script review", !(await as(CL, `select id from social_videos where id=$1`, [s1])).data.length);
const scriptBtn = (vid, txt) => [...d().querySelectorAll(`#deskScripts .vrow[data-id="${vid}"] button`)].find(b => b.textContent === txt);
scriptBtn(s1, "Approve script").click(); await settle();
const card = (await as(CL, `select status, hook, body, outline, camera_questions from social_videos where id=$1`, [s1])).data[0];
chk("approved script goes to the client with the whole card", card && card.status === "concept_pending" && card.camera_questions === "q", card);
scriptBtn(s2, "Send back").click(); await settle();
d().querySelector("#sbNote").value = "Punchier hook";
d().querySelector("#sbGo").click(); await settle();
const back = await one(`select status, note, editor_brief from social_videos where id=$1`, [s2]);
chk("send back: to Scripting with the note", back.status === "scripting" && back.note === "Punchier hook" && back.editor_brief.scriptNotes[0].note === "Punchier hook", back);
chk("scripts queue now empty", tiles()[1] === "0Scripts to review");
const log = (await db.query(`select action, from_status, to_status from social_status_audit_log where video_id=$1 order by id`, [s1])).rows;
chk("script approval is logged as gate 1", log.some(l => l.action === "approve_concept" && l.from_status === "concept_pending"), log);

// Documents: client can't read it until approved.
chk("client can't read brand guidelines on the desk", !(await as(CL, `select id from social_client_generated_docs`)).data.length);
[...d().querySelectorAll("#deskDocs button")].find(b => b.textContent === "Approve").click(); await settle();
chk("approved brand guidelines: off the desk, client can read", tiles()[2] === "0Documents to review" && (await as(CL, `select kind from social_client_generated_docs`)).data.length === 1);

// Tait, 2026-11-10: footage the client uploaded shows on the desk at once.
chk("ready to edit lists the filmed video with Send to editor", d().getElementById("deskEdit").textContent.includes("Luke filmed") && [...d().querySelectorAll("#deskEdit button")].some(b => b.textContent === "Send to editor"));
// Videos to review / post keep the existing buttons.
chk("videos to review have Review & comment", [...d().querySelectorAll("#deskVideos button")].some(b => b.textContent === "Review & comment"));
chk("videos to post have Mark posted", d().getElementById("deskPost").textContent.includes("Mark posted"));
// Tait, 2026-10-28: three buttons, no Drive: Finished video, Download, Mark posted.
const postBtns = [...d().querySelectorAll("#deskPost button")].map(b => b.textContent);
chk("videos to post: Finished video, Download, Mark posted (+ Add caption when it has none)", postBtns.join() === "Add caption,Finished video,Download,Mark posted", postBtns);
// Tait, 2026-10-28: "when luke approves a video, add a note on this section saying client has approved it, no more edits neccesary."
chk("a video the client approved says so on Videos to post", d().getElementById("deskPost").textContent.includes("Grad Gig approved it") && d().getElementById("deskPost").textContent.includes("No more edits necessary."), d().getElementById("deskPost").textContent);
chk("videos to post link nowhere into Drive", !d().querySelector("#deskPost a[href*='drive.google']"));
[...d().querySelectorAll("#deskPost button")].find(b => b.textContent === "Finished video").click(); await settle();
chk("Finished video opens the review window with Send back", !!d().querySelector(".rv") && [...d().querySelectorAll(".rv-actions button")].some(b => /Send back to the editor/.test(b.textContent)), [...d().querySelectorAll(".rv-actions button")].map(b => b.textContent));
op.w.closeVideoModal(); await settle();

// Tait, 2026-11-11: approve a video now, add the caption later.
chk("a video to post with no caption says Caption needed", d().getElementById("deskPost").textContent.includes("Caption needed"));
[...d().querySelectorAll("#deskPost button")].find(b => b.textContent === "Add caption").click(); await settle();
d().querySelector('#videoModalBox [data-f="caption"]').value = "Later caption";
d().querySelector("#acSave").click(); await settle();
chk("Add caption saves it without moving the video", (await one(`select status, caption from social_videos where title='Post me'`)).caption === "Later caption" && (await one(`select status from social_videos where title='Post me'`)).status === "ready_to_post");
chk("then the reminder goes", !d().getElementById("deskPost").textContent.includes("Caption needed"));
const editMe = (await one(`select id from social_videos where title='Edit me'`)).id;
[...d().querySelectorAll(`#deskVideos .vrow[data-id="${editMe}"] button`)].find(b => b.textContent === "Approve & add captions").click(); await settle();
chk("the approve window only asks for the caption (Tait, 2026-12-15)", !d().getElementById("aeLater") && !d().querySelector('#videoModalBox [data-f="onScreenCaption"]') && !d().querySelector('#videoModalBox [data-f="platform"]') && !d().querySelector('#videoModalBox [data-f="postDate"]') && !!d().querySelector('#videoModalBox [data-f="caption"]'));
chk("…with no caption ideas when the agent hasn't written any", !d().querySelector("#videoModalBox .cap-ideas"));
d().getElementById("aeSave").click(); await settle();
chk("…and won't approve without one", /Write the caption first/.test(d().getElementById("aeError").textContent) && (await one(`select status from social_videos where id=$1`, [editMe])).status !== "client_review");
d().querySelector('#videoModalBox [data-f="caption"]').value = "My caption";
d().getElementById("aeSave").click(); await settle();
const later = await one(`select status, caption from social_videos where id=$1`, [editMe]);
chk("Approve with the caption: on to the client", later.status === "client_review" && later.caption === "My caption", later);
// Tait, 2026-12-15: the agent's two caption ideas sit above the box; the box starts empty.
const ev = op.w.findVideo(editMe).video;
ev.caption = null; ev.editorBrief = Object.assign({}, ev.editorBrief, { captionDraft: { caption: "Idea one", captions: ["Idea one", "Idea two"] } });
op.w.approveEdit(editMe); await settle();
chk("two caption ideas show above the caption box", [...d().querySelectorAll("#videoModalBox .cap-idea")].map(x => x.firstElementChild.textContent).join("|") === "Idea one|Idea two"
  && d().querySelector('#videoModalBox [data-f="caption"]').value === "");
d().querySelectorAll("#videoModalBox [data-use-cap]")[1].click();
chk("…Use this puts it in the box to edit", d().querySelector('#videoModalBox [data-f="caption"]').value === "Idea two");
op.w.closeVideoModal(); await settle();

// One client's page.
d().querySelector('.nav-item[data-view="clients"]').click(); await settle();
d().querySelector("#allClientsList b.video-card").click(); await settle();
chk("client page opens with tabs", d().getElementById("view-client").classList.contains("active") && [...d().querySelectorAll("#cpTabs .chip")].map(c => c.textContent).join(",") === "Overview,Documents,Moodboard,Footage,Videos,Carousels");
chk("Open their portal links to their portal", d().getElementById("cpPortal").getAttribute("href") === "/clients/fl" || d().getElementById("cpPortal").getAttribute("href") === "/clients/gg");
const openClient = async id => { op.w.openClientPage(id); await settle(); };
await openClient(GG);
d().querySelector('#cpTabs [data-cptab="docs"]').click(); await settle();
const docRows = [...d().querySelectorAll("#cpBody .doc-row")].map(r => r.textContent.replace(/\s+/g, " ").trim());
chk("Documents tab lists the 5 documents", docRows.length >= 5 && docRows[0].includes("Brand guidelines") && docRows[0].includes("Approved") && docRows[4].includes("Content research"), docRows);
[...d().querySelectorAll("#cpBody .doc-row")][1].querySelector("button").click(); await settle();
d().querySelector("#docEditBtn").click(); d().querySelector("#docEdit").value = "Parents near Wheaton"; d().querySelector("#docEditBtn").click(); await settle();
chk("write a new document (ICP) from the client page", (await one(`select status, body_md from social_client_generated_docs where client_id=$1 and kind='icp'`, [GG]))?.body_md === "Parents near Wheaton");
chk("client can't read the ICP", (await as(CL, `select kind from social_client_generated_docs`)).data.every(x => x.kind === "brand_guidelines"));
d().querySelector('#cpTabs [data-cptab="footage"]').click(); await settle();
chk("Footage tab shows the b-roll library", d().getElementById("cpBody").textContent.includes("office.mov"));
d().querySelector('#cpTabs [data-cptab="videos"]').click(); await settle();
chk("Videos tab lists this client's videos only", d().getElementById("cpBody").textContent.includes("Edit me") && !d().getElementById("cpBody").textContent.includes("FL edit"));
chk("no page errors", !op.ui.errors.length, op.ui.errors);

// Due soon (Tait, 2026-10-22): Tait's next step on each video, overdue or
// due within 3 days, soonest first; the rest stay out.
await db.query(`insert into social_videos (client_id,title,status,post_date) values
  ($1,'Post today','ready_to_post',current_date),($1,'Post later','ready_to_post',current_date + 20),($1,'Late post','ready_to_post',current_date - 2)`, [GG]);
op = await openPage("operator/dashboard.html", OP, "https://fl.test/operator/dashboard.html");
const dueTitles = [...d().querySelectorAll("#deskDue .vrow b.video-card")].map(b => b.textContent);
chk("Due soon lists overdue and due-now videos, soonest first", dueTitles.join() === "Late post,Post today", dueTitles);
const dueText = d().getElementById("deskDue").textContent.toLowerCase();
chk("each says what to do and when", dueText.includes("post it · overdue since") && dueText.includes("post it · today,"), dueText);
chk("Due soon is marked when it has something", d().getElementById("deskDueCard").classList.contains("due-hot"));
chk("no page errors after Due soon", !op.ui.errors.length, op.ui.errors);

console.log(`${counts.pass} passed, ${counts.fail} failed`);
process.exit(counts.fail ? 1 : 0);
