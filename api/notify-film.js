// POST /api/notify-film { clientId, kind?, today? }  (operators, or the bridge on Tait's Mac)
//
// Emails the client's contact about the videos on their portal's To film
// tab (Tait, 2026-11-18; reworked 2026-11-30: "I need to stay on top of
// requesting content from Luke so that ideas are constantly going out").
//   kind "week" (default)  "Film these 5 this week": the soonest videos to
//                          film, as many as the client posts a week
//                          (social_clients.posts_per_week, 5 if unset),
//                          late ones first and marked. The bridge sends it
//                          on Mondays.
//   kind "tomorrow"        only the videos whose film-by day is tomorrow.
//                          The bridge sends it the day before.
// `today` is the client's own date (YYYY-MM-DD); the server's UTC date
// otherwise. To film is the portal's needsFilming(): a video (not a
// LinkedIn post) the client films, that is an idea sent to them (gate 1
// cleared, not in the idea bank), To film or Filmed but not uploaded.
// Nothing changes in the database.

const { need, rest, callerFrom, handler, portalUrl } = require("./_lib");
const { filmReminderEmail, sendEmail } = require("./_email");

const toFilm = (v, clientSystem) => {
  const filmedBy = v.filmed_by || (clientSystem === "concierge" ? "us" : "client");
  if (v.content_type === "linkedin_post" || filmedBy !== "client") return false;
  if (v.status === "concept_pending") return !!v.concept_approved_at && !(v.editor_brief && v.editor_brief.ideaBank);
  return v.status === "to_film" || v.status === "filmed";
};

const addDay = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

// Soonest first: late ones, then by film-by day, then by post date (no date last).
const soonest = (a, b) => (a.due_to_film || "9999").localeCompare(b.due_to_film || "9999") || (a.post_date || "9999").localeCompare(b.post_date || "9999");

// posts_per_week comes with migration 042; before it's run, ask without it.
async function clientRow(id) {
  const base = "social_clients?select=id,name,slug,contact_name,contact_email,client_system";
  try { return (await rest(base + ",posts_per_week&id=eq." + encodeURIComponent(id)))[0]; }
  catch (e) { return (await rest(base + "&id=eq." + encodeURIComponent(id)))[0]; }
}

module.exports = handler(async (req, { clientId, kind = "week", today }) => {
  need("SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY");
  const caller = await callerFrom(req);
  if (!caller.isOperator) { const e = new Error("Only operators can send this email."); e.status = 403; throw e; }
  if (!["week", "tomorrow"].includes(kind)) { const e = new Error("kind is week or tomorrow."); e.status = 400; throw e; }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today || "")) today = new Date().toISOString().slice(0, 10);

  const client = await clientRow(clientId || "");
  if (!client) { const e = new Error("Client not found."); e.status = 404; throw e; }
  const email = String(client.contact_email || "").trim().toLowerCase();
  if (!email) { const e = new Error(`Add ${client.name}'s contact email first.`); e.status = 400; throw e; }

  const all = await rest("social_videos?select=title,due_to_film,post_date,status,filmed_by,content_type,concept_approved_at,editor_brief&status=in.(concept_pending,to_film,filmed)&client_id=eq." + client.id + "&order=due_to_film.asc.nullslast,post_date.asc.nullslast");
  let videos = all.filter(v => toFilm(v, client.client_system)).sort(soonest);
  if (!videos.length) { const e = new Error(`${client.name} has no videos to film.`); e.status = 400; throw e; }
  let more = 0;
  if (kind === "tomorrow") {
    const tmw = addDay(today, 1);
    videos = videos.filter(v => v.due_to_film === tmw);
    if (!videos.length) { const e = new Error(`${client.name} has nothing to film by tomorrow.`); e.status = 400; throw e; }
  } else {
    const perWeek = Math.max(1, Number(client.posts_per_week) || 5);
    more = Math.max(0, videos.length - perWeek);
    videos = videos.slice(0, perWeek);
  }

  need("RESEND_API_KEY");
  const { subject, html, text } = filmReminderEmail({ contactName: client.contact_name, videos, portal: portalUrl(req), slug: client.slug, kind, more, today });
  const mail = await sendEmail({ to: email, subject, html, text });
  if (!mail.ok) { const e = new Error("The email didn't send (" + mail.message + ")."); e.status = 502; throw e; }
  return { sent: true, email, kind, count: videos.length, more, ...(mail.warning ? { warning: mail.warning } : {}) };
});

module.exports.toFilm = toFilm;
