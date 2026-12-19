const crypto = require("crypto");
const { sendBookingEmails } = require("./_mail");
const { redis, PRICES, slotError, normPhone, clean, send } = require("./_lib");

// POST /api/book  { date, start, svc, veh, name, phone, plate?, notes? }
// HSETNX makes the claim atomic: two people can never get the same slot.
module.exports = async (req, res) => {
  if (req.method !== "POST") return send(res, 405, { error: "POST only" });
  try {
    const b = req.body || {};
    const start = Number(b.start);
    const err = slotError(b.date, start);
    if (err) return send(res, 400, { error: err });
    if (!Object.hasOwn(PRICES, b.svc)) return send(res, 400, { error: "Invalid service" });
    const name = clean(b.name, 60);
    const phone = normPhone(b.phone);
    if (name.length < 2) return send(res, 400, { error: "Please enter your name" });
    if (!/^(\+?27|0)\d{9}$/.test(phone)) return send(res, 400, { error: "Enter a valid SA number" });

    const email = clean(b.email, 100).toLowerCase();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return send(res, 400, { error: "Enter a valid email address" });

    const booking = {
      id: "VCW-" + crypto.randomBytes(3).toString("hex").toUpperCase(),
      date: b.date,
      start,
      svc: b.svc,
      price: PRICES[b.svc], // price always set by the server
      name,
      email,
      phone,
      plate: clean(b.plate, 15),
      notes: clean(b.notes, 200),
      created: Date.now(),
    };
    const [claimed] = await redis([["HSETNX", "vcw:bookings:" + b.date, String(start), JSON.stringify(booking)]]);
    if (!claimed) return send(res, 409, { error: "Slot already taken" });
    await redis([["SADD", "vcw:dates", b.date]]);
    const mail = await sendBookingEmails(booking); // never throws; booking is already saved
    send(res, 200, { booking, email: mail });
  } catch (e) {
    send(res, 500, { error: e.message });
  }
};
