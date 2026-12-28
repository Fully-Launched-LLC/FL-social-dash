// POST /api/send-performance { clientId, month: "YYYY-MM", mode }  (operators only)
//
// The monthly performance email (Tait, 2026-12-28), from the numbers and
// summary saved on the Performance tab (social_performance, migration 051).
// Nothing sends it on its own.
//   mode "preview"  returns { subject, html, to }; sends nothing
//   mode "test"     sends it to the signed-in operator only
//   mode "send"     sends it to the client's contact email, and marks it sent

const { need, rest, callerFrom, handler, portalUrl } = require("./_lib");
const { performanceEmail, sendEmail } = require("./_email");

const fail = (status, message) => { const e = new Error(message); e.status = status; throw e; };

module.exports = handler(async (req, { clientId, month, mode }) => {
  need("SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY");
  const caller = await callerFrom(req);
  // A person presses the button: not the bridge.
  if (!caller.isOperator || caller.bridge) fail(403, "Only operators can send this email.");
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month || "")) fail(400, "Pick a month.");
  if (!["preview", "test", "send"].includes(mode)) fail(400, "mode is preview, test or send.");

  const [client] = await rest("social_clients?select=id,name,slug,contact_name,contact_email&id=eq." + encodeURIComponent(clientId || ""));
  if (!client) fail(404, "Client not found.");
  const [row] = await rest(`social_performance?select=*&client_id=eq.${client.id}&month=eq.${month}-01`);
  if (!row) fail(400, "Fill in some numbers first.");
  const d = new Date(month + "-01T12:00:00Z"); d.setUTCMonth(d.getUTCMonth() - 1);
  const [previous] = await rest(`social_performance?select=*&client_id=eq.${client.id}&month=eq.${d.toISOString().slice(0, 7)}-01`);

  const mail = performanceEmail({ contactName: client.contact_name, clientName: client.name, row, previous, portal: portalUrl(req) });
  if (mail.empty) fail(400, "Fill in some numbers first.");
  const contact = String(client.contact_email || "").trim().toLowerCase();
  if (mode === "preview") return { subject: mail.subject, html: mail.html, to: contact };

  const to = mode === "test" ? caller.user.email : contact;
  if (!to) fail(400, `Add ${client.name}'s contact email first.`);
  need("RESEND_API_KEY");
  const out = await sendEmail({ to, subject: (mode === "test" ? "[Test] " : "") + mail.subject, html: mail.html, text: mail.text });
  if (!out.ok) fail(502, "The email didn't send (" + out.message + ").");
  let warning = out.warning;
  if (mode === "send") {
    // It has gone out: failing to note that mustn't look like a failed send.
    try { await rest("social_performance?id=eq." + row.id, { method: "PATCH", prefer: "return=minimal", body: { email_sent_at: new Date().toISOString(), email_sent_to: to } }); }
    catch (e) { warning = "The email went out, but the dashboard couldn't mark it as sent. Don't send it again."; }
  }
  return { sent: true, email: to, ...(warning ? { warning } : {}) };
});
