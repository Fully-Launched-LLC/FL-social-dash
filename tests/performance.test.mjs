// The Performance tab (Tait, 2026-12-28; migration 051) with the real
// api/send-performance.js behind it: Supabase is the test database, Resend is faked.
import { createRequire } from "module";
import { freshDb, makeHarness, checker } from "./harness.mjs";
const require = createRequire(import.meta.url), api = require("../api/send-performance.js");
const db = await freshDb();
const { openPage, settle, as } = makeHarness(db);
const counts = checker(), chk = (n, c, x) => counts.check(n, c, x);
const OP = "00000000-0000-0000-0000-00000000000a", CL = "00000000-0000-0000-0000-00000000000d";
const A = "d44e6fc3-dfea-42dc-902c-54724441040d", B = "d44e6fc3-dfea-42dc-902c-54724441040e";
await db.exec(`
  insert into auth.users (id,email,email_confirmed_at) values ('${OP}','tait@x.test',now()),('${CL}','pat@soap.test',now());
  insert into social_operators values ('${OP}','Tait','tait@x.test');
  insert into social_clients (id,name,slug,client_system,contact_name,contact_email) values ('${A}','Soap Shop','soap','self-serve','Pat Lee','pat@soap.test'),('${B}','No Email Co','noemail','self-serve','Al',null);
  insert into social_client_users (id,client_id,email) values ('${CL}','${A}','pat@soap.test');`);

Object.assign(process.env, { SUPABASE_URL: "https://sb.test", SUPABASE_SERVICE_ROLE_KEY: "service", SUPABASE_ANON_KEY: "anon", RESEND_API_KEY: "re", PORTAL_URL: "https://social.fullylaunched.com" });
const mails = []; let resendDown = false;
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url), json = (b, s = 200) => ({ ok: s < 400, status: s, json: async () => b, text: async () => JSON.stringify(b) });
  if (u.host === "api.resend.com") { if (resendDown) return json({ message: "Rate limited" }, 429); mails.push(JSON.parse(init.body)); return json({ id: "1" }); }
  if (u.pathname === "/auth/v1/user") { const t = init.headers.Authorization.slice(7); return t === "op" ? json({ id: OP, email: "tait@x.test" }) : t === "cl" ? json({ id: CL, email: "pat@soap.test" }) : json({}, 401); }
  const table = u.pathname.split("/").pop(), eq = [...u.searchParams].filter(([k, v]) => k !== "select" && v.startsWith("eq.")).map(([k, v]) => [k, v.slice(3)]);
  const where = eq.map(([k], i) => `${k}::text=$${i + 1}`).join(" and "), vals = eq.map(e => e[1]);
  if (init.method === "PATCH") {
    const b = JSON.parse(init.body), ks = Object.keys(b);
    await db.query(`update ${table} set ${ks.map((k, i) => `${k}=$${vals.length + i + 1}`)} where ${where}`, [...vals, ...ks.map(k => b[k])]);
    return json(null);
  }
  return json((await db.query(`select * from ${table} where ${where}`, vals)).rows);
};
const call = async (token, body) => {
  const res = { setHeader() {}, end(b) { this.body = JSON.parse(b); } };
  await api({ method: "POST", headers: { authorization: token ? "Bearer " + token : "" }, body }, res);
  return { status: res.statusCode, ...res.body };
};

const p = await openPage("operator/dashboard.html", OP, "https://fl.test/operator/dashboard.html", { fetch: async (u, o) => {
  const r = await call("op", JSON.parse(o.body));
  return { ok: r.status < 400, status: r.status, json: async () => r };
} });
const $ = s => p.d.querySelector(s);
const type = async (s, v) => { const e = $(s); e.value = v; e.dispatchEvent(new p.w.Event("change")); await settle(); };
const row = async (c, m) => (await db.query("select * from social_performance where client_id=$1 and month=$2", [c, m + "-01"])).rows[0];
const NOW = p.w.eval("perfMonths()[0]"), PREV = p.w.eval("perfMonths()[1]");
const pick = async m => { $("#perfMonth").value = m; $("#perfMonth").onchange(); await settle(); };

chk("Performance is in the menu, and nobody's month is filled in", !!$('.nav-item[data-view="performance"]') && /Soap Shop.*Not filled in yet/s.test($("#perfBody").textContent));
$(`[data-perf-client="${A}"]`).click(); await settle();
await pick(PREV); await type("#pf_views", "10,000"); await type("#pf_likes", "500");
await pick(NOW);
chk("a new month starts empty", $("#pf_views").value === "" && !(await row(A, NOW)));
await type("#pf_views", "12.4k"); await type("#pf_likes", "400"); await type("#pf_comments", "1"); await type("#pf_shares", "0");
await type("#pf_new_followers", "45"); await type("#pf_sales", "$3,200.50"); await type("#pf_sales_note", "12 orders <b>");
await type('[data-top="title"][data-i="0"]', "Why cold process"); await type('[data-top="views"][data-i="0"]', "4,000");
await type('[data-top="link"][data-i="0"]', "https://www.instagram.com/reel/x");
let r = await row(A, NOW);
chk("each box saves on its own", r && Number(r.views) === 12400 && Number(r.likes) === 400 && Number(r.sales) === 3200.5 && Number(r.new_followers) === 45 && r.top_videos.length === 1 && r.top_videos[0].views === 4000, r);
chk("an empty box isn't a zero", r && r.saves === null && Number(r.shares) === 0 && r.shares !== null);
chk("changes from last month show", /up 24% from/.test($('[data-change="views"]').textContent) && /down 20% from/.test($('[data-change="likes"]').textContent) && $('[data-change="comments"]').textContent === "");
await type("#pf_views", "lots");
chk("something that isn't a number is refused and marked", /Check Views/.test($("#perfMsg").textContent) && $("#pf_views").classList.contains("perf-bad") && Number((await row(A, NOW)).views) === 12400);
await type("#pf_views", "12400"); await type('[data-top="link"][data-i="1"]', "javascript:alert(1)");
chk("a link has to be a web link", /link for video 2/.test($("#perfMsg").textContent) && (await row(A, NOW)).top_videos.length === 1);
await type('[data-top="link"][data-i="1"]', "");
$("#perfDraft").click(); await settle(); await settle();
const sum = $("#perfSummary").value;
chk("Write it for me: from the numbers only", /your videos got 12,400 views, up 24% from/.test(sum) && /400 likes, 1 comment and 0 shares/.test(sum) && /45 new followers/.test(sum)
  && /\$3,200\.50/.test(sum) && /"Why cold process" with 4,000 views/.test(sum) && !/saves?/.test(sum) && !/—/.test(sum), sum);
chk("…and it's saved", (await row(A, NOW)).summary === sum);

$("#perfSummary").focus(); $("#perfSummary").value = "half typed"; p.w.renderAll();
chk("a refresh doesn't wipe what's being typed", $("#perfSummary").value === "half typed");
$("#perfSummary").value = sum; $("#perfSummary").blur();

$("#perfPreview").click(); await settle(); await settle();
const html = ($("iframe.perf-mail") || {}).srcdoc || "";
chk("the preview shows who it goes to, and sends nothing", /To pat@soap\.test/.test($("#videoModalBox").textContent) && !mails.length && $("iframe.perf-mail").hasAttribute("sandbox"), $("#videoModalBox").textContent);
chk("the email: name, numbers, last month, sales, top video", ["Hi Pat,", ">12,400<", "10,000 in", "New followers", "$3,200.50", "Why cold process", "https://www.instagram.com/reel/x"].every(t => html.includes(t)) && !html.includes("Saves"));
chk("typed text can't become HTML in the email", html.includes("12 orders &lt;b&gt;") && !html.includes("12 orders <b>"));
$("#pmTest").click(); await settle(); await settle();
chk("Send me a test goes only to Tait, and isn't marked sent", mails.length === 1 && mails[0].to.join() === "tait@x.test" && mails[0].subject.startsWith("[Test]") && !(await row(A, NOW)).email_sent_at, mails.map(m => m.to));
$("#pmSend").click(); await settle();
chk("Send asks first", mails.length === 1);
[...p.d.querySelectorAll("button")].find(b => b.textContent === "Send it").click(); await settle(); await settle(); await settle();
r = await row(A, NOW);
chk("then it goes to the client once, and is marked sent", mails.length === 2 && mails[1].to.join() === "pat@soap.test" && !!r.email_sent_at && r.email_sent_to === "pat@soap.test"
  && $("#pmSend").disabled && /Emailed to pat@soap\.test/.test($("#perfSent").textContent), $("#videoModalBox").textContent);

chk("not signed in: refused", (await call("", { clientId: A, month: NOW, mode: "send" })).status === 401);
chk("a client can't send or preview", (await call("cl", { clientId: A, month: NOW, mode: "preview" })).status === 403);
chk("a client can't read it", (await as(CL, "select * from social_performance")).data.length === 0);
chk("the bridge can't send it", (await call("service", { clientId: A, month: NOW, mode: "send" })).status === 403);
await db.query(`insert into social_performance (client_id,month,views) values ($1,$2,5)`, [B, NOW + "-01"]);
r = await call("op", { clientId: B, month: NOW, mode: "send" });
chk("no contact email: nothing is sent", r.status === 400 && /contact email/.test(r.error) && mails.length === 2);
chk("an empty month can't be sent", (await call("op", { clientId: B, month: PREV, mode: "send" })).status === 400);
resendDown = true; r = await call("op", { clientId: A, month: NOW, mode: "send" });
chk("a failed email says so", r.status === 502 && /didn't send/.test(r.error));
chk("no page errors", !p.ui.errors.length, p.ui.errors);
console.log(`${counts.pass} passed, ${counts.fail} failed`);
process.exit(counts.fail ? 1 : 0);
