// Booking e-mails via Resend (https://resend.com). Needs RESEND_API_KEY.
// Optional: MAIL_FROM (verified sender), MANAGER_EMAIL (defaults to Noelee), VUSI_PHONE.
const { SLOT, SERVICE_NAMES } = require("./_lib");

const MANAGER = () => process.env.MANAGER_EMAIL || "noelee@spesnet.co.za";
const PHONE = () => process.env.VUSI_PHONE || "076 580 7715";
const hm = (m) => String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function describe(b) {
  const date = new Date(b.date + "T00:00:00Z").toLocaleDateString("en-ZA", {
    weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
  });
  return { date, time: `${hm(b.start)} – ${hm(b.start + SLOT)}`, service: SERVICE_NAMES[b.svc] || b.svc };
}

function ics(b) {
  const d = b.date.replace(/-/g, "");
  const t = (m) => `${d}T${String(Math.floor(m / 60)).padStart(2, "0")}${String(m % 60).padStart(2, "0")}00`;
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Vusi Car Wash//EN", "BEGIN:VEVENT",
    `UID:${b.id}@vusis-car-wash`, `DTSTAMP:${t(0)}`,
    `DTSTART;TZID=Africa/Johannesburg:${t(b.start)}`, `DTEND;TZID=Africa/Johannesburg:${t(b.start + SLOT)}`,
    `SUMMARY:Car wash - ${describe(b).service}`, "LOCATION:Vusi's Car Wash", "END:VEVENT", "END:VCALENDAR",
  ].join("\r\n");
}

function html(b, forManager) {
  const x = describe(b);
  const rows = [
    ["Reference", b.id], ["Service", x.service], ["Date", x.date], ["Time", x.time], ["Price", "R" + b.price + " (pay on the day)"],
  ];
  if (forManager) {
    rows.push(["Customer", b.name], ["Cellphone", b.phone]);
    if (b.email) rows.push(["Email", b.email]);
    if (b.plate) rows.push(["Number plate", b.plate]);
    if (b.notes) rows.push(["Notes", b.notes]);
  }
  const tr = rows.map(([k, v]) => `<tr><td style="padding:6px 14px 6px 0;color:#667">${k}</td><td style="padding:6px 0"><b>${esc(v)}</b></td></tr>`).join("");
  const intro = forManager
    ? `New booking for Vusi's Car Wash.`
    : `Hi ${esc(b.name.split(" ")[0])}, your car wash is booked. See you then!`;
  const outro = forManager ? "" : `<p style="color:#667">Need to change something? Call Vusi on ${esc(PHONE())}.</p>`;
  return `<div style="font-family:system-ui,Segoe UI,sans-serif;max-width:480px"><h2 style="color:#0a7bb0">Vusi's Car Wash</h2><p>${intro}</p><table>${tr}</table>${outro}</div>`;
}

async function sendOne(payload) {
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: "Bearer " + process.env.RESEND_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!r.ok) throw new Error("mail " + r.status + " " + (await r.text()).slice(0, 200));
}

// Never throws: a mail problem must not undo a booking.
async function sendBookingEmails(b) {
  if (!process.env.RESEND_API_KEY) return { customer: false, manager: false, skipped: true };
  const from = process.env.MAIL_FROM || "Vusi's Car Wash <onboarding@resend.dev>";
  const x = describe(b);
  const attachments = [{ filename: "car-wash.ics", content: Buffer.from(ics(b)).toString("base64") }];
  const jobs = [
    sendOne({ from, to: [MANAGER()], reply_to: b.email || undefined, subject: `New booking: ${x.date} ${x.time} - ${b.name}`, html: html(b, true), attachments }),
  ];
  if (b.email) {
    jobs.push(sendOne({ from, to: [b.email], reply_to: MANAGER(), subject: `Your car wash is booked - ${x.date} at ${hm(b.start)}`, html: html(b, false), attachments }));
  }
  const res = await Promise.allSettled(jobs);
  res.forEach((r) => r.status === "rejected" && console.error(r.reason.message));
  return { manager: res[0].status === "fulfilled", customer: b.email ? res[1].status === "fulfilled" : false };
}

module.exports = { sendBookingEmails };
