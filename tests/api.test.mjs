// The /api functions (api/invite.js, api/voice-memo.js) with every outside
// service faked: Supabase (auth, database, storage), Resend, OpenAI and
// Anthropic. Checks who's allowed, what gets called, and what's saved.
import { createRequire } from "module";
import { checker } from "./harness.mjs";
const require = createRequire(import.meta.url);
const counts = checker();
const chk = (n, cond, x) => counts.check(n, cond, x);

const ENV = { SUPABASE_URL: "https://sb.test", SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: "service", PORTAL_URL: "https://social.fullylaunched.com" };
function setEnv(extra = {}) {
  for (const k of ["SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY", "PORTAL_URL", "RESEND_API_KEY", "EMAIL_FROM", "RESET_EMAIL_FROM", "OPENAI_API_KEY", "ANTHROPIC_API_KEY", "ANTHROPIC_MODEL"]) delete process.env[k];
  Object.assign(process.env, ENV, extra);
}

// A fake world: users by token, tables, and outside services.
function world(o) {
  const calls = [];
  const json = (body, status = 200) => ({ ok: status < 400, status, headers: { get: () => "audio/mp4" }, json: async () => body, text: async () => (typeof body === "string" ? body : JSON.stringify(body)), arrayBuffer: async () => new ArrayBuffer(8) });
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url), method = init.method || "GET";
    calls.push({ url: u, method, body: init.body, headers: init.headers || {} });
    if (u.endsWith("/auth/v1/user")) { const t = String(init.headers.Authorization).split(" ")[1]; return o.users[t] ? json(o.users[t]) : json({ msg: "bad jwt" }, 401); }
    if (u.includes("/rest/v1/social_operators")) return json(o.operators.filter(id => u.includes(id)).map(id => ({ id })));
    if (u.includes("/rest/v1/social_client_users")) return json((o.clientUsers || []).filter(x => u.includes(x.id)).map(x => ({ client_id: x.client_id })));
    if (u.includes("/rest/v1/social_clients") && u.includes("contact_email=ilike.")) return json((o.clients || []).filter(c => c.contact_email && u.includes("ilike." + encodeURIComponent(c.contact_email.toLowerCase())) && !u.includes("neq." + c.id)));
    if (u.includes("/rest/v1/social_client_members") && method === "GET") return json((o.members || []).filter(m => u.includes("ilike." + encodeURIComponent(m.email))));
    if (u.includes("/rest/v1/social_clients")) return json((o.clients || []).filter(c => u.includes(c.id)));
    if (u.includes("/rest/v1/social_client_onboarding") && method === "GET") return json(o.onboarding && (!u.includes("invited_email=") || u.includes("invited_email=eq." + encodeURIComponent(o.onboarding.invited_email))) ? [o.onboarding] : []);
    if (u.includes("/rest/v1/social_client_documents") && method === "GET") return json(o.docLinks || []);
    if (u.includes("/rest/v1/social_editors") && method === "GET") return json((o.editors || []).filter(e => u.includes(e.id) || u.includes(encodeURIComponent(e.email))));
    if (u.includes("/auth/v1/admin/users")) return o.adminDenied ? json({ message: "invalid" }, 401) : json({ users: [] });
    if (u.includes("/rest/v1/social_videos") && method === "GET" && u.includes("status=in.(")) return json(o.filmVideos || []);
    if (u.includes("/rest/v1/social_videos") && method === "GET") return json(u.includes("status=eq.concept_pending") ? (o.cardVideos || []) : (o.reviewVideos || []));
    if (u.includes("/rest/v1/social_client_generated_docs") && method === "GET" && o.builtDocs) return json(o.builtDocs);
    if (u.includes("/rest/v1/")) return json(null, 201);
    if (u.includes("/auth/v1/admin/generate_link")) return o.generateLink(JSON.parse(init.body), json);
    if (u.startsWith("https://api.resend.com")) return o.resend ? o.resend(JSON.parse(init.body), json) : json({ id: "email_1" });
    if (u.includes("/storage/v1/object/onboarding-audio/")) return json("audio");
    if (u.startsWith("https://api.openai.com")) return o.transcribe ? o.transcribe(json) : json(o.transcript);
    if (u.startsWith("https://api.anthropic.com")) { const p = JSON.parse(init.body).messages[0].content; return json({ content: [{ type: "text", text: p.includes("Customer Data") && p.includes("voice-of-customer") ? o.customerData : o.yourVoice }] }); }
    return json({ error: "unexpected " + u }, 500);
  };
  return calls;
}
async function call(mod, token, body) {
  const req = { method: "POST", headers: token ? { authorization: "Bearer " + token, host: "x.test" } : { host: "x.test" }, body };
  const res = { statusCode: 0, headers: {}, body: "", setHeader(k, v) { this.headers[k] = v; }, end(b) { this.body = b; } };
  await mod(req, res);
  return { status: res.statusCode, body: JSON.parse(res.body) };
}

const invite = require("../api/invite.js");
const build = require("../api/build-documents.js");
const inviteEditor = require("../api/invite-editor.js");
const forgot = require("../api/forgot-password.js");
const notifyReview = require("../api/notify-review.js");
const notifyFilm = require("../api/notify-film.js");
const C1 = "11111111-1111-1111-1111-111111111111", C2 = "22222222-2222-2222-2222-222222222222";
const base = {
  users: { opTok: { id: "op1", email: "tait@x" }, clTok: { id: "cl1", email: "pat@x" }, edTok: { id: "ed1", email: "ed@x" } },
  operators: ["op1"], clientUsers: [{ id: "cl1", client_id: C1 }],
  clients: [{ id: C1, name: "NewCo", slug: "newco", contact_name: "Pat Lee", contact_email: "Pat@NewCo.test" }, { id: C2, name: "NoEmail", slug: "noemail", contact_email: null }],
};

// ── invite ──
setEnv();
let calls = world({ ...base, generateLink: (b, json) => json({ action_link: "https://sb.test/verify?type=invite&token=t1" }) });
let r = await call(invite, null, { clientId: C1 });
chk("invite: not signed in → 401", r.status === 401);
r = await call(invite, "clTok", { clientId: C1 });
chk("invite: a client can't send invites → 403", r.status === 403);
r = await call(invite, "opTok", { clientId: C2 });
chk("invite: no contact email → 400 with a clear message", r.status === 400 && /contact email/.test(r.body.error), r.body);
calls = world({ ...base, generateLink: (b, json) => json({ action_link: "https://sb.test/verify?type=invite&token=t1" }) });
r = await call(invite, "opTok", { clientId: C1 });
const gl = calls.find(c => c.url.includes("generate_link"));
chk("invite: new login → invite link to /welcome, email lowercased", JSON.parse(gl.body).type === "invite" && JSON.parse(gl.body).email === "pat@newco.test" && JSON.parse(gl.body).redirect_to === "https://social.fullylaunched.com/welcome?client=newco");
{ const { inviteEmail } = require("../api/_email.js"); const e = inviteEmail({ contactName: "Luke Bothun", clientName: "Grad Gig", link: "https://x", portal: "https://social.fullylaunched.com", returning: false });
  chk("invite: new-client email: logo, 'Welcome to your Fully Social dashboard', 'Hi Luke, we are excited to start working with Grad Gig.', Start here at the bottom", e.subject === "Welcome to your Fully Social dashboard" && e.html.includes("Welcome to your Fully Social dashboard") && e.html.includes("Hi Luke,") && e.html.includes("We are excited to start working with Grad Gig.") && e.html.includes("/assets/motion/email-logo.gif") && e.html.trim().endsWith("</html>") && e.html.lastIndexOf(">Start here<") > e.html.lastIndexOf("excited"), e.subject);
  chk("invite: exactly one link in the email (the Start here button)", (e.html.match(/href=/g) || []).length === 1 && e.html.includes('href="https://x"'));
  chk("invite: liquid glass: navy page, the moving logo, a glass card, a gold pill", /<body style="margin:0;padding:0;background:#04101f" bgcolor="#04101f">/.test(e.html) && e.html.includes("/assets/motion/email-logo.gif") && !e.html.includes("logo-platinum.gif") && e.html.includes("border-radius:24px") && e.html.includes("border-radius:999px"));
  chk("invite: plain-text version says the same", e.text.includes("Hi Luke,") && e.text.includes("We are excited to start working with Grad Gig.") && e.text.includes("Start here: https://x"), e.text); }
chk("invite: no email service yet → the link comes back to copy", r.status === 200 && r.body.sent === false && r.body.link.includes("token=t1") && /RESEND_API_KEY/.test(r.body.reason), r.body);
chk("invite: recorded on their onboarding", calls.some(c => c.url.includes("social_client_onboarding?on_conflict=client_id") && JSON.parse(c.body).invite_count === 1));

setEnv({ RESEND_API_KEY: "re_1" });
calls = world({ ...base, generateLink: (b, json) => b.type === "invite" ? json({ msg: "A user with this email address has already been registered" }, 422) : json({ properties: { action_link: "https://sb.test/verify?type=magiclink&token=t2" } }) });
r = await call(invite, "opTok", { clientId: C1 });
const mail = calls.find(c => c.url.startsWith("https://api.resend.com"));
const m = mail && JSON.parse(mail.body);
chk("invite: existing login but onboarding not finished → still the welcome email with Start here", r.body.sent === true && r.body.returning === false && m.subject === "Welcome to your Fully Social dashboard" && m.html.includes(">Start here<") && m.html.includes("token=t2"), m && m.subject);
chk("invite: replies go to Tait", m && /tait@fullylaunched.com/.test(m.reply_to), m && m.reply_to);
{ const c2 = world({ ...base, onboarding: { client_id: C1, invite_count: 1, completed_at: "2026-10-01T00:00:00Z" }, generateLink: (b, json) => b.type === "invite" ? json({ msg: "already registered" }, 422) : json({ properties: { action_link: "https://sb.test/verify?type=magiclink&token=t9" } }) });
  const r2 = await call(invite, "opTok", { clientId: C1 }); const m2 = JSON.parse(c2.find(c => c.url.startsWith("https://api.resend.com")).body);
  chk("invite: existing login who finished onboarding → the sign-in email", r2.body.returning === true && m2.subject === "Your Fully Social dashboard sign-in link" && m2.html.includes(">Sign in<") && !m2.html.includes("Start here"), m2.subject); }
chk("invite: branded email sent from Fully Launched", m && m.to[0] === "pat@newco.test" && /Fully Launched/.test(m.from) && m.html.includes("token=t2") && m.html.includes("https://social.fullylaunched.com/assets/motion/email-logo.gif") && m.html.includes("#C4AB82"), m && m.subject);
chk("invite: plain-text version too", m && m.text.includes("token=t2"));

calls = world({ ...base, generateLink: (b, json) => json({ action_link: "https://sb.test/auth/v1/verify?token=t5", hashed_token: "hash5" }) });
r = await call(invite, "opTok", { clientId: C1 });
{ const mm = JSON.parse(calls.find(c => c.url.startsWith("https://api.resend.com")).body);
  chk("invite: Start here links to our own site (no supabase.co link), so it doesn't look like phishing", mm.html.includes('href="https://social.fullylaunched.com/welcome?client=newco&amp;token_hash=hash5&amp;type=invite"') && !mm.html.includes("sb.test") && mm.text.includes("https://social.fullylaunched.com/welcome?client=newco&token_hash=hash5&type=invite"), mm.html.match(/href="[^"]*"/g)); }
setEnv({ RESEND_API_KEY: "re_1", EMAIL_FROM: "Fully Launched <hello@fullylaunched.om>" });
calls = world({ ...base, generateLink: (b, json) => json({ action_link: "https://sb.test/verify?type=invite&token=t3" }),
  resend: (b, json) => b.from.includes("fullylaunched.om>") ? json({ message: "The fullylaunched.om domain is not verified." }, 403) : json({ id: "email_2" }) });
r = await call(invite, "opTok", { clientId: C1 });
const froms = calls.filter(c => c.url.startsWith("https://api.resend.com")).map(c => JSON.parse(c.body).from);
chk("invite: EMAIL_FROM on an unverified domain → resent from the default, with a warning", r.body.sent === true && froms.length === 2 && froms[1] === "Fully Launched <hello@fullylaunched.com>" && /Fix EMAIL_FROM/.test(r.body.warning), r.body);
calls = world({ ...base, generateLink: (b, json) => json({ action_link: "https://sb.test/verify?type=invite&token=t4" }), resend: (b, json) => json({ message: "Rate limited" }, 429) });
r = await call(invite, "opTok", { clientId: C1 });
chk("invite: other Resend errors → the link to copy, no retry", r.body.sent === false && r.body.link.includes("token=t4") && calls.filter(c => c.url.startsWith("https://api.resend.com")).length === 1, r.body);

setEnv(); delete process.env.SUPABASE_SERVICE_ROLE_KEY;
world(base);
r = await call(invite, "opTok", { clientId: C1 });
chk("invite: not set up → 503 naming the missing key", r.status === 503 && /SUPABASE_SERVICE_ROLE_KEY/.test(r.body.error), r.body);

// ── build documents from a pasted transcript ──
const TRANSCRIPT = "Our best customer is a busy parent who never has a minute to spare. They told us we just need somebody we can trust in the house. The dream is that the evenings belong to the family again. ".repeat(3);
const docs = {
  customerData: '# NewCo: Customer Data\n## 1. Pains, verbatim\n1. "never has a minute to spare"\n*Founder, on time.*\n2. "we are drowning in paperwork every single week"\n*Founder.*\n3. "we just need somebody ... trust in the house"\n*Founder.*',
  yourVoice: "# NewCo: Your Voice\n## Pillars (3) [To confirm]\n### Trust — at home\n\"the evenings belong to the family again\"",
};
setEnv({ ANTHROPIC_API_KEY: "sk-a" });
calls = world({ ...base, onboarding: { client_id: C1, brand: { fonts: "Inter", anything_else: "Never post our kids" }, answers: { best: "Busy parents" } }, ...docs });
r = await call(build, "clTok", { clientId: C1, transcript: TRANSCRIPT });
chk("build: a client can't → 403 (team only)", r.status === 403);
r = await call(build, "opTok", { clientId: C1, transcript: "too short" });
chk("build: too-short transcript → 400", r.status === 400 && /too short/.test(r.body.error));
calls = world({ ...base, onboarding: { client_id: C1, brand: { fonts: "Inter", anything_else: "Never post our kids" }, answers: { best: "Busy parents" } }, ...docs });
r = await call(build, "opTok", { clientId: C1, transcript: TRANSCRIPT });
chk("build: pasted transcript → built", r.status === 200 && r.body.ok === true, r.body);
chk("build: no transcription service is called", !calls.some(c => c.url.startsWith("https://api.openai.com")));
const savedT = calls.find(c => c.url.includes("social_client_onboarding?on_conflict=client_id"));
chk("build: the transcript is saved", savedT && JSON.parse(savedT.body).transcript === TRANSCRIPT.trim());
const prompts = calls.filter(c => c.url.startsWith("https://api.anthropic.com")).map(c => JSON.parse(c.body));
chk("build: Claude builds both documents from the transcript", prompts.length === 2 && prompts.every(p => p.messages[0].content.includes(TRANSCRIPT.slice(0, 60)) && /Never invent/.test(p.messages[0].content)));
chk("build: Customer Data uses Tait's prompt word for word", prompts.some(p => p.messages[0].content.startsWith("You are my voice-of-customer analyst. I am pasting in transcripts from real calls with my customers.")));
chk("build: form notes and brand are context, never quotes", prompts.every(p => p.messages[0].content.includes("Busy parents") && p.messages[0].content.includes("Never post our kids") && /never as recording quotes/.test(p.messages[0].content)));
const saved = calls.filter(c => c.url.includes("social_client_generated_docs")).map(c => JSON.parse(c.body));
const cd = saved.find(d => d.kind === "customer_data"), yv = saved.find(d => d.kind === "your_voice");
chk("build: both documents saved", cd && yv && cd.title === "NewCo: Customer Data" && yv.title === "NewCo: Your Voice");
chk("build: real quotes pass (with ... cuts)", !/never has a minute to spare" \*\(check/.test(cd.body_md) && !/trust in the house" \*\(check/.test(cd.body_md), cd.body_md);
chk("build: a quote that isn't in the transcript is flagged", /drowning in paperwork every single week" \*\(check: not word for word in the recording\)\*/.test(cd.body_md) && r.body.flaggedQuotes === 1, cd.body_md);
chk("build: no em dashes survive", !yv.body_md.includes("—"));
chk("build: status ready", calls.filter(c => c.method === "PATCH").map(c => JSON.parse(c.body)).at(-1).docs_status === "ready");

calls = world({ ...base, onboarding: { client_id: C1, transcript: TRANSCRIPT }, ...docs });
r = await call(build, "opTok", { clientId: C1 });
chk("build: rebuild uses the saved transcript", r.status === 200 && calls.filter(c => c.url.startsWith("https://api.anthropic.com")).length === 2);

setEnv();
calls = world({ ...base, onboarding: { client_id: C1 }, ...docs });
r = await call(build, "opTok", { clientId: C1, transcript: TRANSCRIPT });
const lastNoKey = calls.filter(c => c.method === "PATCH").map(c => JSON.parse(c.body)).at(-1);
chk("build: no Anthropic key → failed, naming it (OpenAI never needed)", r.status === 503 && /ANTHROPIC_API_KEY/.test(r.body.error) && !/OPENAI/.test(r.body.error) && lastNoKey.docs_status === "failed", r.body);


// ── invite-editor ──
setEnv({ RESEND_API_KEY: "re_1" });
calls = world({ ...base, generateLink: (b, json) => json({ id: "ed9", email: b.email, hashed_token: "h9" }) });
r = await call(inviteEditor, "clTok", { name: "Sam", email: "sam@x.test" });
chk("invite-editor: a client can't invite editors → 403", r.status === 403);
r = await call(inviteEditor, "opTok", { name: "", email: "sam@x.test" });
chk("invite-editor: needs a name", r.status === 400 && /name/.test(r.body.error));
r = await call(inviteEditor, "opTok", { name: "Sam Rivera", email: "Sam@X.test" });
{ const gl = JSON.parse(calls.find(c => c.url.includes("generate_link")).body);
  chk("invite-editor: link to the editor page's setup, email lowercased", gl.type === "invite" && gl.email === "sam@x.test" && gl.redirect_to === "https://social.fullylaunched.com/editor/dashboard.html?setup=1", gl);
  const up = calls.find(c => c.url.includes("social_editors?on_conflict=id"));
  const row = up && JSON.parse(up.body);
  chk("invite-editor: adds the editor row for the new login, active, invite counted", row && row.id === "ed9" && row.name === "Sam Rivera" && row.email === "sam@x.test" && row.active === true && row.invite_count === 1 && !!row.invited_at, row);
  const m = JSON.parse(calls.find(c => c.url.startsWith("https://api.resend.com")).body);
  chk("invite-editor: 'Welcome to the Fully Launched editor dashboard', 'We are excited to have you on the team.', one 'Click to set up your dashboard' button on our own site",
    r.body.sent === true && m.to[0] === "sam@x.test" && m.subject === "Welcome to the Fully Launched editor dashboard" && m.html.includes("Hi Sam,") && m.html.includes("We are excited to have you on the team.") && m.html.includes(">Click to set up your dashboard<")
    && m.html.includes('href="https://social.fullylaunched.com/editor/dashboard.html?setup=1&amp;token_hash=h9&amp;type=invite"') && (m.html.match(/href=/g) || []).length === 1 && m.text.includes("Click to set up your dashboard: https://social.fullylaunched.com/editor/dashboard.html?setup=1&token_hash=h9&type=invite"), m.subject); }
calls = world({ ...base, editors: [{ id: "ed9", name: "Sam Rivera", email: "sam@x.test", invite_count: 1 }], generateLink: (b, json) => b.type === "invite" ? json({ msg: "already registered" }, 422) : json({ id: "ed9", properties: { hashed_token: "h10" } }) });
r = await call(inviteEditor, "opTok", { editorId: "ed9" });
{ const row = JSON.parse(calls.find(c => c.url.includes("social_editors?on_conflict=id")).body); const m = JSON.parse(calls.find(c => c.url.startsWith("https://api.resend.com")).body);
  chk("invite-editor: Resend uses their row, counts again, sign-in link for an existing login", r.body.sent === true && row.invite_count === 2 && m.html.includes("token_hash=h10&amp;type=email"), [row, r.body]); }
calls = world({ ...base, generateLink: (b, json) => b.type === "invite" ? json({ msg: "already registered" }, 422) : json({ id: "cl1", properties: { hashed_token: "h11" } }) });
r = await call(inviteEditor, "opTok", { name: "Pat", email: "pat@newco.test" });
chk("invite-editor: a client's login can't become an editor (and nothing is saved or sent)", r.status === 400 && /client/.test(r.body.error) && !calls.some(c => c.url.includes("social_editors?on_conflict")) && !calls.some(c => c.url.startsWith("https://api.resend.com")), r.body);

// ── forgot password (no login needed) ──
{
  setEnv({ RESEND_API_KEY: "re_1" });
  const ED_ID = "e1", NOBODY = "n1", PEND = "p1";
  // Supabase only makes a recovery link for an email that has a login.
  const logins = { "op@fl.test": "u-op", "ed@fl.test": ED_ID, "cl@newco.test": "u-cl", "stranger@x.test": NOBODY, "pat@newco.test": PEND };
  const fw = extra => world({ ...base, editors: [{ id: ED_ID, email: "ed@fl.test" }], operators: ["u-op"], clientUsers: [{ id: "u-cl", client_id: C1 }],
    onboarding: { client_id: C1, invited_email: "pat@newco.test", invited_at: "2026-10-01T00:00:00Z" },
    generateLink: (b, json) => logins[b.email] ? json({ id: logins[b.email], email: b.email, hashed_token: "rh-" + logins[b.email] }) : json({ msg: "User not found" }, 404), ...extra });
  const sent = c => c.filter(x => x.url.startsWith("https://api.resend.com")).map(x => JSON.parse(x.body));
  for (const [who, email, id] of [["an operator", "op@fl.test", "u-op"], ["an editor", "ED@fl.test ", ED_ID], ["a client's login", "cl@newco.test", "u-cl"], ["an invited client who hasn't signed in yet", "pat@newco.test", PEND]]) {
    const c = fw(); const r = await call(forgot, null, { email });
    const m = sent(c)[0];
    chk(`forgot: ${who} gets the email`, r.status === 200 && m && m.to[0] === email.trim().toLowerCase(), r.body);
    if (who === "an operator") {
      const gl = JSON.parse(c.find(x => x.url.includes("generate_link")).body);
      chk("forgot: a recovery link (never creates a login)", gl.type === "recovery");
      chk("forgot: sent from Tait", m.from === "Tait Allen <tait@fullylaunched.com>", m.from);
      chk("forgot: 'Hey, you forgot your password? Click right here to change your password.'", m.html.includes("Hey, you forgot your password?") && m.html.includes("Click right here to change your password.") && m.text.includes("Click right here to change your password"));
      chk("forgot: the button opens our own Set a new password page", m.html.includes('href="https://social.fullylaunched.com/welcome?mode=reset&amp;token_hash=rh-u-op&amp;type=recovery"') && !m.html.includes("sb.test"), m.html.match(/href="[^"]*"/g));
    }
  }
  let c = fw(); let r = await call(forgot, null, { email: "nobody@x.test" });
  const same = r.body.message;
  chk("forgot: an email with no login → nothing sent", r.status === 200 && sent(c).length === 0, r.body);
  c = fw(); r = await call(forgot, null, { email: "stranger@x.test" });
  chk("forgot: a login Tait never added (not operator, editor, client or invited) → nothing sent", r.status === 200 && sent(c).length === 0, r.body);
  chk("forgot: same answer either way (doesn't reveal who has an account)", r.body.message === same && /Check your inbox/.test(same));
  c = fw({ editors: [] }); r = await call(forgot, null, { email: "ed@fl.test" });
  chk("forgot: a deactivated editor → nothing sent", sent(c).length === 0);
  c = fw(); r = await call(forgot, null, { email: "not-an-email" });
  chk("forgot: a bad email → 400", r.status === 400 && sent(c).length === 0);
  c = fw({ resend: (b, json) => json({ message: "Rate limited" }, 429) }); r = await call(forgot, null, { email: "op@fl.test" });
  chk("forgot: the email fails → says so", r.status === 500 && /couldn't send/.test(r.body.error), r.body);
  setEnv({ RESEND_API_KEY: "re_1", RESET_EMAIL_FROM: "Tait <tait@other.test>" });
  c = fw({ resend: (b, json) => b.from.includes("other.test") ? json({ message: "The other.test domain is not verified." }, 403) : json({ id: "x" }) });
  r = await call(forgot, null, { email: "op@fl.test" });
  chk("forgot: an unverified sender → falls back to the Fully Launched default", r.status === 200 && sent(c).at(-1).from === "Fully Launched <hello@fullylaunched.com>", sent(c).map(x => x.from));
}

// ── notify-review: "You have N videos ready to review" ──
{
  setEnv({ RESEND_API_KEY: "re_1" });
  const vids = [{ title: "Grad Gig Local", post_date: "2026-10-19" }, { title: "Student vs. Contractor", post_date: "2026-10-21" }, { title: "How to Sign up", post_date: "2026-10-23" }];
  let c = world({ ...base, reviewVideos: vids }); let r = await call(notifyReview, null, { clientId: C1 });
  chk("notify-review: not signed in → 401", r.status === 401);
  r = await call(notifyReview, "clTok", { clientId: C1 });
  chk("notify-review: a client can't send it → 403", r.status === 403);
  r = await call(notifyReview, "opTok", { clientId: C2 });
  chk("notify-review: no contact email → 400", r.status === 400 && /contact email/.test(r.body.error), r.body);
  c = world({ ...base, reviewVideos: [] }); r = await call(notifyReview, "opTok", { clientId: C1 });
  chk("notify-review: nothing waiting → 400, no email", r.status === 400 && /nothing waiting/.test(r.body.error) && !c.some(x => x.url.startsWith("https://api.resend.com")), r.body);
  c = world({ ...base, reviewVideos: vids }); r = await call(notifyReview, "opTok", { clientId: C1 });
  const q = c.find(x => x.url.includes("/rest/v1/social_videos"));
  chk("notify-review: only this client's client_review videos", q && q.url.includes("status=eq.client_review") && q.url.includes("client_id=eq." + C1), q && q.url);
  const m = JSON.parse(c.find(x => x.url.startsWith("https://api.resend.com")).body);
  chk("notify-review: sent to the contact, says 3", r.status === 200 && r.body.sent === true && r.body.count === 3 && m.to[0] === "pat@newco.test" && m.subject === "You have 3 videos ready to review", [r.body, m.subject]);
  chk("notify-review: branded, greets by first name, lists each video with its day, one button to the portal", m.html.includes("/assets/motion/email-logo.gif") && m.html.includes("background:#04101f") && m.html.includes("Hi Pat,") && m.html.includes("ready to review in your Fully Social portal") && m.html.includes("Grad Gig Local") && m.html.includes("Mon, Oct 19") && m.html.includes('href="https://social.fullylaunched.com/clients/newco"') && m.html.includes(">Review them<"), m.html.length);
  chk("notify-review: plain-text version too", m.text.includes("Hi Pat,") && m.text.includes("- How to Sign up (posts Fri, Oct 23)") && m.text.includes("Review them: https://social.fullylaunched.com/clients/newco"), m.text);
  const one = require("../api/_email.js").reviewReadyEmail({ contactName: "", videos: [vids[0]], portal: "https://p", slug: "x" });
  chk("notify-review: one video → '1 video', no name → 'Hi there,'", one.subject === "You have 1 video ready to review" && one.html.includes("Hi there,"));
  c = world({ ...base, reviewVideos: vids, resend: (b, json) => json({ message: "Rate limited" }, 429) }); r = await call(notifyReview, "opTok", { clientId: C1 });
  chk("notify-review: the email fails → says so", r.status === 502 && /didn't send/.test(r.body.error), r.body);
  // (Unify Phase 7) Cards waiting for approval, and the bridge signing with the service key.
  c = world({ ...base, reviewVideos: [], cardVideos: [vids[0], vids[1]] }); r = await call(notifyReview, "opTok", { clientId: C1 });
  const mc = JSON.parse(c.find(x => x.url.startsWith("https://api.resend.com")).body);
  chk("notify-review: cards to approve on their own", r.status === 200 && r.body.count === 2 && mc.subject === "You have 2 content cards ready to approve" && mc.html.includes(">Open your portal<"), [r.body, mc.subject]);
  c = world({ ...base, reviewVideos: [vids[0]], cardVideos: [vids[1]] }); r = await call(notifyReview, "opTok", { clientId: C1 });
  const mb = JSON.parse(c.find(x => x.url.startsWith("https://api.resend.com")).body);
  chk("notify-review: both in one email", mb.subject === "You have 1 video to review and 1 content card to approve" && mb.html.includes("Videos to review") && mb.html.includes("Content cards to approve"), mb.subject);
  c = world({ ...base, reviewVideos: vids }); r = await call(notifyReview, process.env.SUPABASE_SERVICE_ROLE_KEY, { clientId: C1 });
  chk("notify-review: the bridge signs with the service key", r.status === 200 && !c.some(x => x.url.includes("/auth/v1/user")), [r.status, r.body]);
  c = world({ ...base, reviewVideos: vids }); r = await call(notifyReview, "sb_secret_abc", { clientId: C1 });
  chk("notify-review: the bridge's newer sb_secret_ key is checked with Supabase's admin API", r.status === 200 && c.some(x => x.url.includes("/auth/v1/admin/users")), [r.status, r.body]);
  c = world({ ...base, reviewVideos: vids, adminDenied: true }); r = await call(notifyReview, "sb_secret_wrong", { clientId: C1 });
  chk("notify-review: a key Supabase refuses → 401, no email", r.status === 401 && !c.some(x => x.url.startsWith("https://api.resend.com")), [r.status, r.body]);
}

// ── notify-film: "You have N videos ready to film" (Tait, 2026-11-18) ──
{
  setEnv({ RESEND_API_KEY: "re_1" });
  const sent = { status: "concept_pending", concept_approved_at: "2026-11-09T00:00:00Z", content_type: "video" };
  const film = [
    { ...sent, title: "20 hours of invoices to 30 seconds", due_to_film: "2026-11-24" },
    { status: "to_film", content_type: "video", title: "AI isn't a chatbot" },
    { status: "filmed", content_type: "video", filmed_by: "client", title: "Be The Bear" },
    { ...sent, title: "Not sent yet", concept_approved_at: null },
    { ...sent, title: "Banked idea", editor_brief: { ideaBank: { from: "concept_pending" } } },
    { ...sent, title: "We film this one", filmed_by: "us" },
    { ...sent, title: "A LinkedIn post", content_type: "linkedin_post" },
  ];
  let c = world({ ...base, filmVideos: film }); let r = await call(notifyFilm, null, { clientId: C1 });
  chk("notify-film: not signed in → 401", r.status === 401);
  r = await call(notifyFilm, "clTok", { clientId: C1 });
  chk("notify-film: a client can't send it → 403", r.status === 403);
  r = await call(notifyFilm, "opTok", { clientId: C2 });
  chk("notify-film: no contact email → 400", r.status === 400 && /contact email/.test(r.body.error), r.body);
  c = world({ ...base, filmVideos: film.slice(3) }); r = await call(notifyFilm, "opTok", { clientId: C1 });
  chk("notify-film: nothing to film (unsent, banked, we-film, posts) → 400, no email", r.status === 400 && /no videos to film/.test(r.body.error) && !c.some(x => x.url.startsWith("https://api.resend.com")), r.body);
  c = world({ ...base, filmVideos: film }); r = await call(notifyFilm, "opTok", { clientId: C1 });
  const q = c.find(x => x.url.includes("/rest/v1/social_videos"));
  chk("notify-film: only this client's videos", q && q.url.includes("client_id=eq." + C1), q && q.url);
  const m = JSON.parse(c.find(x => x.url.startsWith("https://api.resend.com")).body);
  chk("notify-film: sent to the contact, counts only the To film videos", r.status === 200 && r.body.count === 3 && m.to[0] === "pat@newco.test" && m.subject === "Film these 3 videos this week", [r.body, m.subject]);
  chk("notify-film: branded, greets by name, lists each video with its film-by day, button to the portal", m.html.includes("/assets/motion/email-logo.gif") && m.html.includes("Hi Pat,") && m.html.includes("to film this week") && m.html.includes("20 hours of invoices") && m.html.includes("Tue, Nov 24") && !m.html.includes("Not sent yet") && !m.html.includes("Banked idea") && !m.html.includes("A LinkedIn post") && m.html.includes('href="https://social.fullylaunched.com/clients/newco"') && m.html.includes(">See what to film<"), m.html.length);
  chk("notify-film: plain-text version too", m.text.includes("- AI isn't a chatbot") && m.text.includes("See what to film: https://social.fullylaunched.com/clients/newco"), m.text);
  chk("notify-film: a concierge client's videos default to us", !notifyFilm.toFilm({ status: "to_film", content_type: "video" }, "concierge") && notifyFilm.toFilm({ status: "to_film", content_type: "video" }, "self-serve"));
  // Tait, 2026-11-30: "Film these 5 this week" (as many as they post a week, late first) and "film these tomorrow".
  const many = [1, 2, 3, 4, 5, 6, 7].map(i => ({ ...sent, title: "Video " + i, due_to_film: "2026-12-0" + i, post_date: "2026-12-1" + i }));
  many.push({ ...sent, title: "Missed one", due_to_film: "2026-11-23", post_date: "2026-12-03" });
  c = world({ ...base, filmVideos: many }); r = await call(notifyFilm, "opTok", { clientId: C1, today: "2026-11-30" });
  let mm = JSON.parse(c.find(x => x.url.startsWith("https://api.resend.com")).body);
  chk("notify-film week: 5 a week by default, late one first and marked, + N more", r.body.count === 5 && r.body.more === 3 && mm.subject === "Film these 5 videos this week" && mm.text.indexOf("Missed one (LATE: was due Mon, Nov 23") < mm.text.indexOf("Video 1") && mm.text.includes("Video 1 (film by tomorrow") && !mm.text.includes("Video 5") && mm.text.includes("3 more are waiting"), mm.text);
  c = world({ ...base, filmVideos: many, clients: base.clients.map(x => x.id === C1 ? { ...x, posts_per_week: 3 } : x) }); r = await call(notifyFilm, "opTok", { clientId: C1, today: "2026-11-30" });
  chk("notify-film week: follows the client's posts_per_week", r.body.count === 3 && r.body.more === 5, r.body);
  c = world({ ...base, filmVideos: many }); r = await call(notifyFilm, "opTok", { clientId: C1, kind: "tomorrow", today: "2026-12-02" });
  mm = JSON.parse(c.find(x => x.url.startsWith("https://api.resend.com")).body);
  chk("notify-film tomorrow: only what's due tomorrow", r.status === 200 && r.body.count === 1 && mm.subject === "Reminder: film this video tomorrow" && mm.text.includes("Video 3") && !mm.text.includes("Video 2"), [r.body, mm.subject]);
  c = world({ ...base, filmVideos: many }); r = await call(notifyFilm, "opTok", { clientId: C1, kind: "tomorrow", today: "2026-12-20" });
  chk("notify-film tomorrow: nothing due tomorrow → 400, no email", r.status === 400 && /nothing to film by tomorrow/.test(r.body.error) && !c.some(x => x.url.startsWith("https://api.resend.com")), r.body);
  r = await call(notifyFilm, "opTok", { clientId: C1, kind: "someday" });
  chk("notify-film: unknown kind → 400", r.status === 400, r.body);
  c = world({ ...base, filmVideos: film, resend: (b, json) => json({ message: "Rate limited" }, 429) }); r = await call(notifyFilm, "opTok", { clientId: C1 });
  chk("notify-film: the email fails → says so", r.status === 502 && /didn't send/.test(r.body.error), r.body);
}

// ── invite someone else on the client's team (a member, migration 039) ──
{
  setEnv({ RESEND_API_KEY: "re_test" });
  let c = world({ ...base, generateLink: (b, json) => json({ properties: { hashed_token: "h1" } }) });
  let r = await call(invite, "opTok", { clientId: C1, email: " Sam@Board.test ", name: "Sam Ruiz" });
  const sent = c.find(x => x.url.startsWith("https://api.resend.com")), m = sent && JSON.parse(sent.body);
  const added = c.find(x => x.url.endsWith("/rest/v1/social_client_members") && x.method === "POST");
  chk("member: saved as a member of that client, email lowercased", added && JSON.parse(added.body).client_id === C1 && JSON.parse(added.body).email === "sam@board.test" && JSON.parse(added.body).invite_count === 1, added && added.body);
  chk("member: the contact isn't changed and their onboarding isn't touched", !c.some(x => x.url.includes("/rest/v1/social_clients") && x.method !== "GET") && !c.some(x => x.url.includes("social_client_onboarding")));
  chk("member: the welcome email, to them, in their own name, with a link to /welcome for that client", r.body.sent === true && r.body.member === true && m.to[0] === "sam@board.test" && m.html.includes("Hi Sam,") && m.html.includes("NewCo") && m.html.includes("/welcome?client=newco"), [r.body, m && m.to]);
  c = world({ ...base, members: [{ id: "m1", client_id: C1, email: "sam@board.test", name: "Sam Ruiz", invite_count: 1 }], generateLink: (b, json) => json({ properties: { hashed_token: "h2" } }) });
  r = await call(invite, "opTok", { clientId: C1, email: "sam@board.test" });
  const patch = c.find(x => x.url.includes("social_client_members?id=eq.m1") && x.method === "PATCH");
  chk("member: inviting them again resends it and counts it", r.body.sent === true && patch && JSON.parse(patch.body).invite_count === 2 && !c.some(x => x.url.endsWith("/rest/v1/social_client_members") && x.method === "POST"));
  c = world({ ...base, clients: [...base.clients, { id: C2, name: "Other", slug: "other", contact_email: "sam@board.test" }], generateLink: (b, json) => json({ properties: { hashed_token: "h3" } }) });
  r = await call(invite, "opTok", { clientId: C1, email: "sam@board.test", name: "Sam" });
  chk("member: an email that already opens another client's dashboard → 400, nothing sent", r.status === 400 && /different dashboard/.test(r.body.error) && !c.some(x => x.url.startsWith("https://api.resend.com")), r.body);
  r = await call(invite, "clTok", { clientId: C1, email: "x@y.test" });
  chk("member: a client can't add people (operators only)", r.status === 403);
  c = world({ ...base, generateLink: (b, json) => json({ properties: { hashed_token: "h4" } }) });
  r = await call(invite, "opTok", { clientId: C1, email: "pat@newco.test" });
  chk("member: the contact's own email is the usual contact invite", r.body.sent === true && !r.body.member && c.some(x => x.url.includes("social_client_onboarding?on_conflict=client_id")));
}

console.log(`${counts.pass} passed, ${counts.fail} failed`);
process.exit(counts.fail ? 1 : 0);
