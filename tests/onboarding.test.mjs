// Client onboarding end to end (migration 008, /welcome, the operator's
// Clients page and the client portal):
//   - the database: only that client (or an operator) can save its steps
//   - a new client clicks their invite and walks every step of /welcome
//   - the operator sees their progress and what they sent
//   - the client portal shows the documents and a way back into onboarding
//   - /welcome?mode=reset sets a new password for anyone
import { freshDb, makeHarness, checker } from "./harness.mjs";

const db = await freshDb();
const { as, openPage, settle } = makeHarness(db);
const counts = checker();
const chk = (n, cond, x) => counts.check(n, cond, x);

const OP = "00000000-0000-0000-0000-00000000000a", CL = "00000000-0000-0000-0000-00000000000d", CL2 = "00000000-0000-0000-0000-00000000000e", ED = "00000000-0000-0000-0000-00000000000b";
const NC = "d44e6fc3-dfea-42dc-902c-54724441040d", OTHER = "d44e6fc3-dfea-42dc-902c-54724441040e";
await db.exec(`
  insert into auth.users (id, email, email_confirmed_at) values ('${OP}','tait@x',now()),('${CL}','pat@newco.test',now()),('${CL2}','sam@other.test',now()),('${ED}','ed@x',now());
  insert into social_operators values ('${OP}','Tait','tait@x');
  insert into social_editors (id,name,email) values ('${ED}','Morgan','ed@x');
  update social_editors set setup_at = now(); -- they made their password (migration 013)
  insert into social_clients (id,name,slug,client_system,contact_name,contact_email) values
    ('${NC}','NewCo','newco','self-serve','Pat Lee','pat@newco.test'),
    ('${OTHER}','OtherCo','otherco','concierge','Sam','sam@other.test');
  insert into social_client_users (id,client_id,email) values ('${CL2}','${OTHER}','sam@other.test');
  insert into social_drive_folder_links (client_id, footage_uploads, important_documents, previous_content, root)
    values ('${NC}','https://drive/raw','https://drive/important','https://drive/previous','https://drive/root');
  insert into social_client_onboarding (client_id, invited_email, invited_at, invite_count) values ('${NC}','pat@newco.test',now(),1);
`);
const row = async () => (await db.query(`select * from social_client_onboarding where client_id='${NC}'`)).rows[0];

// ── The database rules ──
chk("another client can't save NewCo's steps", !!(await as(CL2, `select * from social_client_onboarding_save('${NC}','password','{}')`)).error);
chk("an editor can't either", !!(await as(ED, `select * from social_client_onboarding_save('${NC}','password','{}')`)).error);
chk("an operator can", !(await as(OP, `select * from social_client_onboarding_save('${OTHER}','footage','{}')`)).error);
chk("clients can't write the transcript themselves (no such step)", /Unknown step/.test((await as(CL2, `select * from social_client_onboarding_save('${OTHER}','transcript','{"text":"x"}')`)).error?.message || ""));
chk("unknown steps are refused", !!(await as(OP, `select * from social_client_onboarding_save('${NC}','hack','{}')`)).error);
chk("clients read only their own onboarding", (await as(CL2, `select count(*)::int n from social_client_onboarding`)).data[0].n === 1);
await db.exec(`insert into social_client_generated_docs (client_id, kind, title, body_md) values ('${OTHER}','customer_data','OtherCo: Customer Data','# x')`);
chk("clients read only their own documents", (await as(CL, `select count(*)::int n from social_client_generated_docs`)).data[0].n === 0);

// ── NewCo's contact clicks the invite: /welcome ──
let w = await openPage("welcome.html", CL, "https://fl.test/welcome", {
  fetch: async (u) => ({ ok: true, status: 200, json: async () => ({ ok: true }) }),
});
const $ = s => w.d.querySelector(s);
const cur = () => $("#stepBody section")?.dataset.current;
const nextBtn = () => $("#stepBody [data-next]");
const err = () => $("#stepBody [data-err]")?.textContent;
chk("the invite claims the login for NewCo", (await db.query(`select client_id from social_client_users where id='${CL}'`)).rows[0]?.client_id === NC);
chk("starts on Create your password: its own page, no step tabs", cur() === "password" && $("#stepBody h1").textContent === "Create your password" && !w.d.querySelector("#steps button"));
chk("both password boxes have a show-password button", w.d.querySelectorAll("#stepBody [data-eye]").length === 2);
$('[data-eye="pw1"]').click();
chk("show password reveals what they typed", $("#pw1").type === "text" && $('[data-eye="pw1"]').getAttribute("aria-label") === "Hide password");
$('[data-eye="pw1"]').click();
chk("…and hides it again", $("#pw1").type === "password");
$("#pw1").value = "short"; $("#pw2").value = "short"; nextBtn().click(); await settle();
chk("too-short password is caught", /8 characters/.test(err()) && cur() === "password");
$("#pw1").value = "longenough1"; $("#pw2").value = "different1"; nextBtn().click(); await settle();
chk("mismatched passwords are caught", /match/.test(err()));
$("#pw2").value = "longenough1"; nextBtn().click(); await settle();
chk("password saved with Supabase and recorded", w.ui.log.some(l => l.updateUser && l.updateUser.password === "longenough1") && !!(await row()).password_set_at && cur() === "welcome");
const tabs = () => Array.from(w.d.querySelectorAll("#steps button"));
chk("then the steps, with tabs: Welcome, Your brand, The questions, Inspiration (no Your footage)", tabs().map(b => b.textContent.replace("✓ ", "")).join("|") === "Welcome|Your brand|The questions|Inspiration", tabs().map(b => b.textContent));
chk("later steps are locked until the one before is done", tabs().slice(1).every(b => b.disabled && b.classList.contains("locked")));
tabs()[2].click(); await settle();
chk("clicking a locked step does nothing", cur() === "welcome");
chk("welcome says about 30 minutes, come back any time, with Start", /around 30 minutes/.test($("#stepBody").textContent) && /come back any time/.test($("#stepBody").textContent) && nextBtn().textContent === "Start");
nextBtn().click(); await settle();
chk("Start is recorded and opens Your brand", !!(await row()).started_at && cur() === "brand");
const bt = () => $("#stepBody").textContent;
chk("brand: footage part with the Drive link box and its two notes", !!$("#driveLink") && bt().includes("Please upload all of your footage to a Google Drive folder and drop the link for the folder here.") && bt().includes('Set the folder to "Anyone with the link can view" so we can open it.'));
chk("brand: or upload footage here, files or whole folders", bt().includes("Prefer to send it straight to us? Upload it here") && !!$('#stepBody .dropzone[data-zone="footage"] [data-pick-folder]') && !!$('#stepBody .dropzone[data-zone="footage"] [data-choose]'));
chk("brand: one big drop box for brand files, with what to drop in above it (round 2)", bt().includes("Drop in anything about your brand: logos, product photos, information about your brand, fonts and colors.")
  && w.d.querySelectorAll("#stepBody .dropzone").length === 2 && !!$('#stepBody .dropzone[data-zone="brand"]') && !w.d.querySelector('#stepBody .dropzone[data-zone^="brand_"]')
  && $('#stepBody .dropzone[data-zone="brand"] [data-choose]').textContent === "Upload files" && $('#stepBody .dropzone[data-zone="brand"]').textContent.includes("Drag and drop"));
chk("brand: Instagram, Facebook and TikTok boxes", ["instagram", "facebook", "tiktok"].every(k => !!$("#so_" + k)));
chk("brand: continue is off until something is added; 'I don't have any of these' is on", nextBtn().disabled && nextBtn().textContent === "Continue" && $("#stepBody [data-none]").textContent === "I don't have any of these" && !$("#stepBody [data-none]").disabled);
chk("brand: no em dashes in what the client reads", !/—/.test(bt()));
w.w.eval(`handleFiles("brand", [{ file: new File(["logo-bytes"], "Our Logo.png", { type: "image/png" }), rel: "Our Logo.png" }], () => render())`); await settle();
w.w.eval(`handleFiles("brand", [{ file: new File(["guide"], "brand guide.pdf", { type: "application/pdf" }), rel: "brand guide.pdf" }], () => render())`); await settle();
const ups = w.ui.log.filter(l => l.upload);
let r;
chk("brand files upload to the onboarding bucket, under brand/", ups.length === 2 && ups.every(u => u.upload.bucket === "onboarding" && /^[^/]+\/brand\/\d+-/.test(u.upload.path)) && ups.some(u => u.upload.path.startsWith(NC + "/brand/") && u.upload.path.endsWith("Our_Logo.png")), ups.map(u => u.upload.path));
r = await row();
chk("each upload is listed under the box with a tick, and saved as it lands", $('[data-list="brand"]').textContent.includes("✓ Our Logo.png") && $('[data-list="brand"]').textContent.includes("✓ brand guide.pdf")
  && r.brand.uploads.length === 2 && r.brand.uploads.every(f => !f.kind), r.brand);
chk("brand: continue turns on once something's added, and the 'none' button turns off", !nextBtn().disabled && $("#stepBody [data-none]").disabled);
w.ui.log.length = 0;
w.w.eval(`handleFiles("footage", [{ file: new File(["video-bytes"], "clip1.mov", { type: "video/quicktime" }), rel: "Shoot 1/clip1.mov" }], () => render())`); await settle();
const fUp = w.ui.log.find(l => l.upload);
chk("footage keeps its folder path, at full quality (sent as-is)", fUp && fUp.upload.path.startsWith(NC + "/footage/") && fUp.upload.path.endsWith("/Shoot_1/clip1.mov") && fUp.upload.size === 11 && fUp.upload.type === "video/quicktime", fUp);
r = await row();
chk("footage files are saved as they land", r.footage.files.length === 1 && !r.footage_done_at);
$("#driveLink").value = "https://drive.google.com/drive/folders/abc"; $("#driveLink").dispatchEvent(new w.w.Event("input"));
$("#so_instagram").value = "@newco"; $("#so_instagram").dispatchEvent(new w.w.Event("input"));
chk("Your brand ends with an optional 'Anything else we should know?' box", /Anything else we should know\?/.test([...w.w.document.querySelectorAll("#stepBody .card")].pop().textContent) && /never want us to post/.test($("#anythingElse").placeholder));
$("#anythingElse").value = "Never post our kids. Sale on Jan 9"; $("#anythingElse").dispatchEvent(new w.w.Event("input"));
// Another upload re-draws the page: what they typed stays.
w.w.eval(`handleFiles("brand", [{ file: new File(["f"], "Brand.otf", { type: "font/otf" }), rel: "Brand.otf" }], () => render())`); await settle();
chk("typing survives an upload landing", $("#driveLink").value === "https://drive.google.com/drive/folders/abc" && $("#so_instagram").value === "@newco" && $("#anythingElse").value === "Never post our kids. Sale on Jan 9");
nextBtn().click(); await settle();
r = await row();
chk("the anything-else note is saved", r.brand.anything_else === "Never post our kids. Sale on Jan 9", r.brand);
chk("continue saves brand files, socials, the Drive link and the footage", r.brand.done === true && r.brand.files === "uploaded" && r.brand.uploads.length === 3 && r.brand.socials.instagram === "@newco" && !r.brand.socials.facebook
  && r.footage.drive_link === "https://drive.google.com/drive/folders/abc" && r.footage.files.length === 1 && !!r.footage_done_at && !r.completed_at && cur() === "questions", [r.brand, r.footage]);
chk("questions: an eye-catching note box, for a browser that can't record", !!$("#stepBody .ob-note") && $("#stepBody .ob-note").textContent.includes("Record a voice memo on your phone answering the questions below, then upload it here.")
  && !/bottom/i.test($("#stepBody").textContent)
  && $("#stepBody .ob-note").textContent.includes("Talk the way you'd explain it to a friend.") && $("#stepBody .ob-note").textContent.includes("Don't feel the need to answer all the questions, but the more information, the better."));
chk("the questions are all there on one page", w.d.querySelectorAll("#stepBody .qitem").length === 30 && $("#stepBody").textContent.includes("What just happened in their life or business right before they found you"));
chk("story prompts are marked, with the 'name it, tell it on camera' note", w.d.querySelectorAll("#stepBody .qitem.story").length === 6 && $("#stepBody").textContent.includes("we'll ask you on camera"));
chk("the voice memo is on the same page, no texting a number", !!$("#stepBody [data-memo]") && !$("#stepBody").textContent.includes("980-312-1255") && !w.d.querySelector('[data-step="memo"]'));
chk("the voice memo box is at the top, right under the note, before the questions", (() => { const kids = [...w.d.querySelectorAll("#stepBody section > *")]; const note = kids.indexOf($("#stepBody .ob-note")), memoAt = kids.indexOf($("#stepBody .memo-card")), qs = kids.findIndex(k => k.querySelector && k.querySelector(".qitem")); return note >= 0 && memoAt === note + 1 && qs > memoAt; })());
chk("no recorder in this browser: upload a recording instead", !$('[data-bar="record"]') && !!$("#stepBody [data-memo-pick]"));
chk("the recording bar is hidden when this browser can't record", $("#recBar").classList.contains("hidden"));
// A browser that can record (a stand-in microphone): the bar at the top holds every recording button (Tait, 2026-12-28).
w.w.eval(`
  window.MediaRecorder = class { constructor(s) { this.state = "inactive"; this.mimeType = "audio/webm"; } static isTypeSupported() { return false; }
    start() { this.state = "recording"; } pause() { this.state = "paused"; } resume() { this.state = "recording"; } stop() { this.state = "inactive"; this.ondataavailable && this.ondataavailable({ data: new Blob(["x"]) }); this.onstop && this.onstop(); } };
  if (!URL.createObjectURL) URL.createObjectURL = () => "blob:memo";
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] }) } });
  render();`);
const bar = k => $(`#recBar [data-bar="${k}"]`), barText = () => $("#recBar").textContent;
const barKeys = () => [...w.d.querySelectorAll("#recBar [data-bar]")].map(b => b.dataset.bar).join("|");
chk("the bar is on screen before they start, with Record", !$("#recBar").classList.contains("hidden") && barKeys() === "record" && /Tap Record at the top/.test($("#stepBody .ob-note").textContent));
bar("record").click(); await settle();
chk("recording: the bar shows the time and Stop", /Recording\s*0:0\d/.test(barText()) && barKeys() === "stop");
bar("stop").click(); await settle();
chk("Stop offers Save, Keep recording or Restart", /Stopped at 0:0\d/.test(barText()) && barKeys() === "save|keep|restart" && nextBtn().disabled);
bar("keep").click(); await settle();
chk("Keep recording carries on with the same recording", /Recording/.test(barText()) && w.w.eval("recorder.state") === "recording");
bar("stop").click(); await settle(); bar("restart").click(); await settle();
chk("Restart asks first", /start over\?/.test(barText()) && barKeys() === "restart-yes|restart-no");
bar("restart-no").click(); await settle();
chk("…No keeps the recording", barKeys() === "save|keep|restart");
bar("restart").click(); await settle(); bar("restart-yes").click(); await settle();
chk("…Yes deletes it, ready to record again", barKeys() === "record" && !(await row()).voice_memo_path);
chk("questions: continue is off until the voice memo is saved", nextBtn().disabled && nextBtn().textContent === "Continue");
w.ui.log.length = 0;
bar("record").click(); await settle(); bar("stop").click(); await settle(); bar("save").click(); await settle();
r = await row();
const memoUp = w.ui.log.find(l => l.upload);
chk("the voice memo uploads to NewCo's voice-memo folder and is recorded", memoUp && memoUp.upload.path.startsWith(NC + "/voice-memo/") && memoUp.upload.path.endsWith(".webm") && r.voice_memo_path === memoUp.upload.path && !!r.voice_memo_uploaded_at, memoUp);
chk("saved shows on the page, and continue turns on", /Your voice memo is saved/.test($("#stepBody").textContent) && !nextBtn().disabled && /✓ Voice memo saved/.test(barText()) && barKeys() === "record|continue" && bar("record").textContent === "Record another one");
bar("record").click(); await settle();
chk("Record another one: continue waits until it's saved", nextBtn().disabled && barKeys() === "stop");
bar("stop").click(); await settle(); bar("save").click(); await settle();
{ const r2 = await row();
  chk("…it's added to the first, never replaces it", r2.brand.voice_memos.length === 2 && r2.brand.voice_memos[0].path === r.voice_memo_path && r2.brand.voice_memos[1].path === r2.voice_memo_path && r2.brand.socials.instagram === "@newco" && /saved \(2\)/.test(barText()), r2.brand); }
bar("continue").click(); await settle();
chk("the bar is gone after the questions", $("#recBar").classList.contains("hidden"));
const spots = () => w.d.querySelectorAll("#stepBody .insp-spot");
const typeIn = (el, v) => { el.value = v; el.dispatchEvent(new w.w.Event("input")); };
chk("then Inspiration: 3 spots, each a link box and a 'What do you like about it?' box (round 2)", cur() === "style" && $("#stepBody h1").textContent === "Inspiration" && spots().length === 3
  && [...spots()].every(sp => sp.querySelector("[data-insp-link]").placeholder === "Paste a link to a video or account you like" && sp.textContent.includes("What do you like about it?")) && !$("#styleLinks"));
chk("…'+ Add another', 'Or just tell us what you like', Build it for me and the finish button", $("#stepBody [data-insp-add]").textContent === "+ Add another" && $("#stepBody").textContent.includes("Or just tell us what you like")
  && $("#inspWords").placeholder === "Calm videos with soft music, close-ups of hands working."
  && $("#stepBody [data-none]").textContent === "I don't have any inspiration. Build it for me." && nextBtn().textContent === "I'm done, take me to my portal" && nextBtn().disabled);
chk("inspiration: no em dashes", !/—/.test($("#stepBody").textContent));
typeIn($("#inspNote0"), "the close-ups");
chk("a note alone doesn't turn finish on", nextBtn().disabled);
typeIn($("#inspWords"), "Calm videos with soft music");
chk("words alone turn finish on", !nextBtn().disabled);
typeIn($("#inspWords"), "");
typeIn($("#inspLink0"), "https://www.instagram.com/reel/abc");
chk("finish turns on once a link is pasted", !nextBtn().disabled);
$("#stepBody [data-insp-add]").click(); await settle();
chk("+ Add another adds a 4th spot and keeps what they typed", spots().length === 4 && $("#inspLink0").value === "https://www.instagram.com/reel/abc" && $("#inspNote0").value === "the close-ups");
typeIn($("#inspLink3"), "@soapmaker");
typeIn($("#inspWords"), "Calm videos with soft music");
w.ui.errors.length = 0;
nextBtn().click(); await settle();
r = await row();
chk("finishing saves their inspiration (brand kept) and marks onboarding done", r.brand.style.done && !r.brand.style.build_for_me && r.brand.style.links.join("|") === "https://www.instagram.com/reel/abc|@soapmaker"
  && r.brand.style.items.length === 2 && r.brand.style.items[0].note === "the close-ups" && r.brand.style.items[1].link === "@soapmaker" && r.brand.style.notes === "Calm videos with soft music" && r.brand.socials.instagram === "@newco" && !!r.completed_at, r.brand);
chk("…then it heads to the portal (no page errors besides leaving the page)", w.ui.errors.some(e => /navigation/i.test(e)) && w.ui.errors.every(e => /navigation/i.test(e)), w.ui.errors);

// The invite link from our own email: /welcome?token_hash=…&type=invite signs in on the page.
const tok = await openPage("welcome.html", CL, "https://fl.test/welcome?client=newco&token_hash=hash123&type=invite");
const vo = tok.ui.log.find(l => l.verifyOtp);
chk("an invite link with token_hash signs in on our page (verifyOtp) and drops it from the address", vo && vo.verifyOtp.token_hash === "hash123" && vo.verifyOtp.type === "invite" && !tok.w.location.search.includes("token_hash") && tok.w.location.search.includes("client=newco"), vo);
// An invite link opened a second time (already used / expired).
const exp = await openPage("welcome.html", null, "https://fl.test/welcome?client=newco#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired");
chk("an expired or used link says so on the sign-in screen", /expired or was already used/.test(exp.d.getElementById("authError").textContent) && !exp.w.location.hash, exp.d.getElementById("authError").textContent);

// Coming back later: every step open, on the last one, with what they sent filled in.
w = await openPage("welcome.html", CL, "https://fl.test/welcome");
chk("returning after finishing: all steps open, on the last step", w.d.querySelector("#stepBody section").dataset.current === "style" && Array.from(w.d.querySelectorAll("#steps button")).every(b => !b.disabled));
w.d.querySelector('#steps [data-step="brand"]').click(); await settle();
chk("…Your brand shows what they sent", w.d.getElementById("driveLink").value === "https://drive.google.com/drive/folders/abc" && w.d.getElementById("so_instagram").value === "@newco" && w.d.querySelector('[data-list="brand"]').textContent.includes("Our Logo.png") && w.d.querySelector('[data-list="footage"]').textContent.includes("clip1.mov"));

// "I don't have any of these" moves on too (a client who hasn't started).
await db.exec(`update social_client_onboarding set started_at=now(), password_set_at=now() where client_id='${OTHER}'`);
w = await openPage("welcome.html", CL2, "https://fl.test/welcome");
chk("every client gets the brand step now", w.d.querySelector("#stepBody section").dataset.current === "brand");
w.d.querySelector("#stepBody [data-none]").click(); await settle();
const o2 = (await db.query(`select brand, footage, footage_done_at from social_client_onboarding where client_id='${OTHER}'`)).rows[0];
chk("'I don't have any of these' is saved and goes to the questions", o2.brand.files === "none" && o2.brand.done === true && o2.footage.none === true && w.d.querySelector("#stepBody section").dataset.current === "questions", o2);
// "Build it for me" finishes too.
await db.exec(`update social_client_onboarding set voice_memo_path='${OTHER}/voice-memo/x.m4a' where client_id='${OTHER}'`);
w = await openPage("welcome.html", CL2, "https://fl.test/welcome");
chk("with the voice memo in, they land on Inspiration", w.d.querySelector("#stepBody section").dataset.current === "style");
w.d.querySelector("#stepBody [data-none]").click(); await settle();
const o3 = (await db.query(`select brand, completed_at from social_client_onboarding where client_id='${OTHER}'`)).rows[0];
chk("'Build it for me' is saved and finishes onboarding", o3.brand.style.build_for_me === true && o3.brand.style.done && o3.brand.files === "none" && !!o3.completed_at, o3);
await db.exec(`update social_client_onboarding set completed_at=null, brand = brand - 'style' where client_id='${OTHER}'`);

// Someone halfway through the older steps (questions done, Your footage not) lands on Inspiration.
await db.exec(`update social_client_onboarding set brand='{"files":"uploaded","uploads":[],"done":true}', footage='{}', footage_done_at=null where client_id='${OTHER}'`);
w = await openPage("welcome.html", CL2, "https://fl.test/welcome");
chk("an older client who finished the questions but not footage lands on Inspiration", w.d.querySelector("#stepBody section").dataset.current === "style");
await db.exec(`update social_client_onboarding set completed_at=now() where client_id='${OTHER}'`);

// Later, Tait adds their documents by hand and the transcript (as he would on the operator dashboard).
await db.exec(`insert into social_client_documents (client_id, title, url, position) values ('${NC}','NewCo: Customer Data (Google Doc)','https://docs.google.com/document/d/cd',0);
  update social_client_onboarding set docs_status='ready', transcript='we never have time' where client_id='${NC}';
  insert into social_client_generated_docs (client_id, kind, title, body_md) values
  ('${NC}','customer_data','NewCo: Customer Data','# NewCo: Customer Data\n## 1. Pains, verbatim\n1. "we never have time"\n*Founder, on time.*'),
  ('${NC}','your_voice','NewCo: Your Voice','# NewCo: Your Voice\n- **Pillar** [To confirm]')`);

// A brand file from before round 2 (one drop spot per kind) still shows, grouped.
await db.exec(`update social_client_onboarding set brand = jsonb_set(brand, '{uploads}', (brand->'uploads') || '[{"name":"Old Logo.png","size":5,"path":"${NC}/brand/logos/1-Old_Logo.png","kind":"logos"}]'::jsonb) where client_id='${NC}'`);
// ── Operator: progress, what they sent, preview ──
const op = await openPage("operator/dashboard.html", OP, "https://fl.test/operator/dashboard.html");
const ncRow = Array.from(op.d.querySelectorAll("#allClientsList .row")).find(r => r.textContent.includes("NewCo"));
chk("Clients list shows onboarding progress, and only Open portal", ncRow.textContent.includes("✓ Onboarding complete") && ncRow.querySelectorAll(".ob-bar span.on").length === 6 && !ncRow.querySelector("button") && [...ncRow.querySelectorAll("a.btn")].map(a => a.textContent).join() === "Open portal", ncRow.textContent);
ncRow.querySelector("b.video-card").click(); await settle();
Array.from(op.d.querySelectorAll("#view-client button")).find(b => b.textContent === "Onboarding").click(); await settle();
const box = op.d.getElementById("videoModalBox").textContent;
chk("Onboarding view: every voice memo they saved", box.includes("Voice memo 1") && box.includes("Voice memo 2"));
chk("Onboarding view: the anything-else note", box.includes("Anything else we should know") && box.includes("Never post our kids. Sale on Jan 9"));
chk("Onboarding view: brand files, voice memo player, footage and Drive link, transcript, preview", box.includes("Brand files (4)") && box.includes("Logos (1)") && box.includes("Other brand files (3)") && box.includes("What they like about it: the close-ups") && box.includes("In their words: Calm videos with soft music") && box.includes("Social media") && box.includes("Instagram: @newco") && box.includes("Inspiration") && box.includes("@soapmaker") && !!op.d.querySelector('#videoModalBox a[href^="https://signed/' + NC + '/brand/"]') && !!op.d.querySelector('#videoModalBox audio[src^="https://signed/' + NC + '/voice-memo/"]') && box.includes("Download the voice memo") && box.includes("https://drive.google.com/drive/folders/abc") && box.includes("1 file uploaded") && !op.d.getElementById("obSendDocs")
  && op.d.getElementById("obTranscript").value === "we never have time" && !!op.d.querySelector('#videoModalBox a[href="/welcome?client=newco"]'), box.slice(0, 300));
op.w.closeVideoModal();
// Pasting a transcript and building: too short is caught, a real one goes to the document service.
const opB = await openPage("operator/dashboard.html", OP, "https://fl.test/operator/dashboard.html", {
  fetch: async (u, o) => ({ ok: true, status: 200, json: async () => ({ ok: true, flaggedQuotes: 0 }) }),
});
opB.w.confirm = () => true;
opB.w.openOnboarding(NC); await settle();
chk("no Email them their documents button (no Drive links to clients, 2026-10-15)", !opB.d.getElementById("obSendDocs"));
opB.w.closeVideoModal();
opB.ui.log.length = 0;
opB.w.openOnboarding(OTHER); await settle();
opB.d.getElementById("obTranscript").value = "too short"; opB.d.getElementById("obBuild").click(); await settle();
chk("a too-short transcript is caught before sending", /too short/.test(opB.d.getElementById("obErr").textContent) && !opB.ui.log.some(l => l.fetch));
const TR = "Our best customer is a busy parent. ".repeat(10);
opB.d.getElementById("obTranscript").value = TR; opB.d.getElementById("obBuild").click(); await settle();
// With migration 027 the team builds the documents: the pasted transcript
// becomes a done recording that the bridge on Tait's Mac picks up.
const pr = (await db.query("select transcript_status, transcript from social_onboarding_recordings where client_id=$1 and name='Pasted transcript'", [OTHER])).rows[0];
chk("Save and ask the team: the pasted transcript is saved for the bridge", pr && pr.transcript_status === "done" && pr.transcript === TR.trim() && !opB.ui.log.some(l => l.fetch === "/api/build-documents"), pr);
// New client form: email is required; creating sends the invite.
const opI = await openPage("operator/dashboard.html", OP, "https://fl.test/operator/dashboard.html", {
  fetch: async (u, o) => ({ ok: true, status: 200, json: async () => ({ sent: false, link: "https://supabase/verify?token=abc", reason: "Email sending isn't set up yet (RESEND_API_KEY). Copy the link and send it yourself.", email: "jo@fresh.test" }) }),
});
opI.d.getElementById("newClientBtn").click(); await settle();
opI.d.getElementById("cpName").value = "FreshCo"; opI.d.getElementById("cpName").dispatchEvent(new opI.w.Event("input"));
opI.d.getElementById("cpSave").click(); await settle();
chk("new client needs a contact email", /contact email/.test(opI.d.getElementById("cpError").textContent) && !(await db.query("select 1 from social_clients where name='FreshCo'")).rows.length);
opI.d.getElementById("cpContactEmail").value = "jo@fresh.test"; opI.d.getElementById("cpImportant").value = "https://drive/fresh-important";
opI.d.getElementById("cpSave").click(); await settle();
const fresh = (await db.query("select c.id, f.important_documents from social_clients c left join social_drive_folder_links f on f.client_id=c.id where c.name='FreshCo'")).rows[0];
chk("created with its folders", fresh && fresh.important_documents === "https://drive/fresh-important");
chk("…and its invite is sent right away", opI.ui.log.some(l => l.fetch === "/api/invite" && JSON.parse(l.body).clientId === fresh.id));
chk("no email service yet: the link is there to copy", opI.d.getElementById("videoModalBox").textContent.includes("Send this link yourself") && opI.d.getElementById("invLink").value === "https://supabase/verify?token=abc");

// ── Client portal: documents and the way back into onboarding ──
await db.exec(`update social_client_onboarding set completed_at=null where client_id='${NC}'`);
const cl = await openPage("clients/portal.html", CL, "https://fl.test/clients/newco");
chk("unfinished onboarding, password made: the portal sends them back to /welcome (Tait, 2026-12-17)", cl.ui.errors.some(e => /navigation/i.test(e)) && !cl.d.querySelector("#listAll .card"));
const opv = await openPage("clients/portal.html", OP, "https://fl.test/clients/newco");
chk("an operator viewing it sees the Finish setting up card instead, with no mention of footage", opv.d.getElementById("onboardBanner").textContent.includes("Finish setting up") && !/footage/i.test(opv.d.getElementById("onboardBanner").textContent) && opv.d.querySelector('#onboardBanner a[href="/welcome?client=newco"]'));
await db.exec(`update social_client_onboarding set completed_at=now() where client_id='${NC}'`);
const clDone = await openPage("clients/portal.html", CL, "https://fl.test/clients/newco");
chk("once finished, the portal opens (no redirect, no card)", !clDone.ui.errors.some(e => /navigation/i.test(e)) && !clDone.d.getElementById("onboardBanner").textContent.trim());
chk("no Documents page in the client portal (operators only, 2026-10-15)", clDone.d.getElementById("docsNav").style.display === "none" && !clDone.d.querySelector("#docsList .row"));

// Straight from onboarding: the walkthrough, then "bookmark this page".
// One video they film themselves, with its own footage folder.
await db.exec(`insert into social_videos (client_id,title,hook,outline,body,filming_instructions,status,filmed_by,concept_approved_at,post_date,due_to_film,platform,editor_brief) values
  ('${NC}','Why we started','We almost quit.','- the start\n- the turn','The whole script.','Talking head. Question to ask: "Why did you start?"','to_film','client',now(),'2026-12-20','2026-12-06','{instagram}','{"rawFootageUrl":"https://drive.google.com/drive/folders/why"}');`);
const tp = await openPage("clients/portal.html", CL, "https://fl.test/clients/newco?tour=1");
const tc = () => tp.d.getElementById("tourCard");
const ringed = () => { const s = tp.d.getElementById("tourSpot"); return s && s.style.display !== "none"; };
chk("the portal opens with a walkthrough, starting at To Film", !!tc() && tc().querySelector("h2").textContent === "To Film" && tc().textContent.includes("Step 1 of 19") && /about 2 hours/.test(tc().textContent) && ringed(), tc() && tc().textContent);
chk("…and drops ?tour=1 from the address, so a reload doesn't repeat it", !tp.w.location.search.includes("tour"));
const seen = [], text = {}, onPage = {};
const practice = {};
for (let k = 0; k < 19; k++) {
  const h = tc().querySelector("h2").textContent;
  seen.push(h); text[h] = tc().textContent;
  const box = tp.d.getElementById("videoModalBox"), open = !tp.d.getElementById("videoModalRoot").classList.contains("hidden");
  if (open && box.classList.contains("modal-wide")) practice[h] = { title: box.querySelector("h2").textContent, comments: box.querySelectorAll(".rv-note").length, del: box.querySelectorAll(".rv-del").length,
    src: (box.querySelector("video.rv-video") || {}).src || "", ringed: (tp.d.getElementById("tourSpot") || {}).style?.display !== "none" };
  onPage[h] = tp.d.querySelector(".view.active").id;
  tc().querySelector("[data-tour-next]").click(); await settle();
}
const REVIEW_STEPS = ["2. Watch it", "3. Pause where you want a change", "4. Check the playhead", "5. Type it", "6. Add comment", "7. Whole video", "8. Send", "9. Or approve", "Your comments"];
chk("it walks To Film (its groups, a card, uploading), To Review, the 9 review steps one by one, opting out, Ready to Post, Ideas, Content Calendar (no Documents, no footage folder)",
  seen.join("|") === ["To Film", "Talking heads", "Each card is one video", "Upload on each card", "To Review", "1. Open a video", ...REVIEW_STEPS, "Or skip reviewing", "Ready to Post", "Ideas", "Content Calendar"].join("|"), seen);
const pw = practice["2. Watch it"] || {};
chk("no finished video yet: the review steps run in a practice window that plays a real sample video, with one sample comment",
  pw.title === "Practice: review a video" && /\/assets\/sample\/practice-video\.mp4$/.test(pw.src) && pw.comments === 1 && pw.del === 1, practice);
chk("…every review step is inside it", REVIEW_STEPS.every(h => practice[h] && practice[h].title === "Practice: review a video"), practice);
chk("…each step says one thing, in Tait's words",
  /Press play and watch the whole video/.test(text["2. Watch it"]) && /Pause right there/.test(text["3. Pause where you want a change"]) && /dot on the bar/.test(text["4. Check the playhead"])
  && /box on the right/.test(text["5. Type it"]) && /Don't click Send yet/.test(text["6. Add comment"]) && /like the music/.test(text["7. Whole video"])
  && /Send changes to the editor/.test(text["8. Send"]) && /Approve video/.test(text["9. Or approve"]) && /Click a video under/.test(text["1. Open a video"]), text);
chk("…and the practice window saves nothing", (await db.query("select count(*)::int n from social_video_comments")).rows[0].n === 0);
chk("…opening each tab as it goes", onPage["To Film"] === "view-film" && onPage["To Review"] === "view-review" && onPage["Ready to Post"] === "view-post" && onPage["Ideas"] === "view-ideas" && onPage["Content Calendar"] === "view-calendar", onPage);
chk("…explains the hook, outline and script, uploading on each card, and filming it their way",
  /Hook.*Outline.*Script/s.test(text["Each card is one video"]) && /script.*outline.*question/is.test(text["Each card is one video"]) && /Upload footage/.test(text["Upload on each card"]));
chk("then: bookmark social.fullylaunched.com (this site) to come back and sign in", tc().textContent.includes("Bookmark this page") && tc().textContent.includes("fl.test") && /email and the password/.test(tc().textContent));
tc().querySelector("[data-tour-done]").click();
chk("Got it closes it, back on To Film", !tc() && !tp.d.getElementById("tourVeil") && !tp.d.getElementById("tourSpot") && tp.d.querySelector(".view.active").id === "view-film");
const noTour = await openPage("clients/portal.html", CL, "https://fl.test/clients/newco");
chk("no walkthrough on a normal visit", !noTour.d.getElementById("tourCard"));

// ── Forgot password → /welcome?mode=reset works for anyone ──
const ed = await openPage("welcome.html", ED, "https://fl.test/welcome?mode=reset");
chk("reset page: just the new password step", ed.d.querySelector("#stepBody h1").textContent === "Set a new password" && !ed.d.querySelector("#steps button"));
ed.d.getElementById("pw1").value = "brandnew99"; ed.d.getElementById("pw2").value = "brandnew99";
ed.d.querySelector("#stepBody [data-next]").click(); await settle();
chk("reset saves the new password", ed.ui.log.some(l => l.updateUser && l.updateUser.password === "brandnew99"));
const login = await openPage("operator/dashboard.html", OP, "https://fl.test/operator/dashboard.html", {
  fetch: async () => ({ ok: true, status: 200, json: async () => ({ ok: true, message: "If that email has a Fully Launched login, we just sent it a link to create a new password. Check your inbox." }) }),
});
chk("login: no 'Email me a sign-in link' option", !login.d.getElementById("authMagic") && !/sign-in link/i.test(login.d.getElementById("authGate").textContent));
chk("login: 'Forgot password? Create a new one.'", login.d.getElementById("authForgot").textContent === "Forgot password? Create a new one.");
login.d.getElementById("authEmail").value = "someone@x"; login.d.getElementById("authForgot").click(); await settle();
const rs = login.ui.log.find(l => l.fetch === "/api/forgot-password");
chk("Forgot password asks our server (not Supabase) to send the email", rs && JSON.parse(rs.body).email === "someone@x" && !login.ui.log.some(l => l.reset || l.otp), login.ui.log);
chk("…and says to check the inbox", /Check your inbox/.test(login.d.getElementById("authError").textContent));

// Before migration 008 is run: saving a client still works (the new folder columns are skipped).
await db.exec(`alter table social_drive_folder_links drop column root, drop column important_documents, drop column previous_content`);
const old = await openPage("operator/dashboard.html", OP, "https://fl.test/operator/dashboard.html");
Array.from(old.d.querySelectorAll("#allClientsList .row")).find(r => r.textContent.includes("OtherCo")).querySelector("b.video-card").click(); await settle();
Array.from(old.d.querySelectorAll("button")).find(b => b.textContent === "Edit client").click(); await settle();
old.d.getElementById("cpFootage").value = "https://drive/other-raw"; old.d.getElementById("cpImportant").value = "https://drive/x";
old.d.getElementById("cpSave").click(); await settle();
chk("before migration 008, editing a client still saves", (await db.query(`select footage_uploads from social_drive_folder_links where client_id='${OTHER}'`)).rows[0]?.footage_uploads === "https://drive/other-raw" && !old.d.getElementById("cpError").textContent, old.d.getElementById("cpError").textContent);

console.log(`${counts.pass} passed, ${counts.fail} failed`);
process.exit(counts.fail ? 1 : 0);
