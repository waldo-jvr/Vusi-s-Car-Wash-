const { redis, normPhone, send } = require("./_lib");

// POST /api/cancel { id, date, start, phone }
// A customer can cancel only if booking reference AND phone number both match.
module.exports = async (req, res) => {
  if (req.method !== "POST") return send(res, 405, { error: "POST only" });
  try {
    const { id, date, start, phone } = req.body || {};
    if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return send(res, 400, { error: "Invalid booking" });
    const key = "vcw:bookings:" + date;
    const [raw] = await redis([["HGET", key, String(Number(start))]]);
    if (!raw) return send(res, 404, { error: "Booking not found" });
    const b = JSON.parse(raw);
    if (b.blocked || b.id !== id || b.phone !== normPhone(phone)) return send(res, 403, { error: "Details don't match" });
    await redis([["HDEL", key, String(b.start)]]);
    send(res, 200, { ok: true });
  } catch (e) {
    send(res, 500, { error: e.message });
  }
};
