const crypto = require("crypto");
const { redis, todaySA, slotError, allSlots, clean, send } = require("./_lib");

// Admin API. Every call carries { user, pin, action, ... }.
//   list                              -> { bookings (incl. blocks), role, name }
//   cancel   { date, start }          -> remove one booking/block        (manager, staff)
//   block    { date, slots, label }   -> slots = "all" | [startMinutes]  (manager)
//   unblock  { date, starts }         -> remove blocks only              (manager)
//
// Logins live in the ADMIN_USERS env var on Vercel: "noelee:123456:manager,vusi:654321:manager"
// (role is "manager" or "staff"; staff can view and cancel but not block/unblock).
// Fallback: a single ADMIN_PIN env var creates one manager login called "admin".
const sha = (s) => crypto.createHash("sha256").update(String(s)).digest();

function users() {
  const raw = process.env.ADMIN_USERS;
  if (raw)
    return raw.split(",").map((x) => x.trim()).filter(Boolean).map((x) => {
      const [n, p, r] = x.split(":");
      return { name: (n || "").toLowerCase(), pin: p || "", role: r === "staff" ? "staff" : "manager" };
    });
  if (process.env.ADMIN_PIN) return [{ name: "admin", pin: process.env.ADMIN_PIN, role: "manager" }];
  return [];
}

function login(user, pin) {
  const list = users();
  if (!list.length) return null; // server not configured
  const u = list.find((x) => x.name === String(user || "").trim().toLowerCase());
  const same = crypto.timingSafeEqual(sha(pin), sha(u ? u.pin : "\u0000no-such-user"));
  return same && u ? u : false;
}

const validDate = (d) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d);

module.exports = async (req, res) => {
  if (req.method !== "POST") return send(res, 405, { error: "POST only" });
  try {
    const b = req.body || {};
    // Brute-force guard: 10 wrong tries per IP, then locked for 15 minutes.
    const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
    const failKey = "vcw:fail:" + ip;
    const [tries] = await redis([["GET", failKey]]);
    if (Number(tries) >= 10) return send(res, 429, { error: "Too many attempts. Try again in 15 minutes." });

    const u = login(b.user, b.pin);
    if (u === null) return send(res, 500, { error: "Admin logins are not set on the server (ADMIN_USERS)" });
    if (!u) {
      await redis([["INCR", failKey], ["EXPIRE", failKey, 900]]);
      return send(res, 401, { error: "Wrong name or PIN" });
    }
    const manager = u.role === "manager";

    if (b.action === "cancel") {
      if (!validDate(b.date)) return send(res, 400, { error: "Invalid date" });
      await redis([["HDEL", "vcw:bookings:" + b.date, String(Number(b.start))]]);
      return send(res, 200, { ok: true });
    }

    if (b.action === "block") {
      if (!manager) return send(res, 403, { error: "Managers only" });
      if (!validDate(b.date)) return send(res, 400, { error: "Invalid date" });
      const starts = b.slots === "all" ? allSlots() : Array.isArray(b.slots) ? b.slots.map(Number) : [];
      if (!starts.length) return send(res, 400, { error: "Pick at least one time" });
      const label = clean(b.label, 40) || "Blocked";
      const usable = [];
      for (const s of starts) {
        const e = slotError(b.date, s);
        if (e === "That time has already passed") continue; // silently skip past slots
        if (e) return send(res, 400, { error: e });
        usable.push(s);
      }
      const key = "vcw:bookings:" + b.date;
      const out = await redis(
        usable.map((s) => [
          "HSETNX", key, String(s),
          JSON.stringify({ id: "BLK-" + crypto.randomBytes(3).toString("hex").toUpperCase(), blocked: true, label, name: label, phone: "", price: 0, svc: "", date: b.date, start: s, by: u.name, created: Date.now() }),
        ])
      );
      if (usable.length) await redis([["SADD", "vcw:dates", b.date]]);
      const conflicts = usable.filter((_, i) => !out[i]);
      return send(res, 200, { blocked: usable.length - conflicts.length, conflicts });
    }

    if (b.action === "unblock") {
      if (!manager) return send(res, 403, { error: "Managers only" });
      if (!validDate(b.date) || !Array.isArray(b.starts)) return send(res, 400, { error: "Invalid request" });
      const key = "vcw:bookings:" + b.date;
      const starts = b.starts.map(Number);
      const [vals] = await redis([["HMGET", key, ...starts.map(String)]]);
      // only ever delete blocks here, never a customer's booking
      const del = starts.filter((_, i) => vals[i] && JSON.parse(vals[i]).blocked);
      if (del.length) await redis([["HDEL", key, ...del.map(String)]]);
      return send(res, 200, { ok: true, removed: del.length });
    }

    // default: list
    const [allDates] = await redis([["SMEMBERS", "vcw:dates"]]);
    const dates = (allDates || []).filter((d) => d >= todaySA()).sort();
    const rows = dates.length ? await redis(dates.map((d) => ["HVALS", "vcw:bookings:" + d])) : [];
    send(res, 200, { bookings: rows.flat().map((s) => JSON.parse(s)), role: u.role, name: u.name });
  } catch (e) {
    send(res, 500, { error: e.message });
  }
};
