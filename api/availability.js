const { redis, openDates, send } = require("./_lib");

// GET /api/availability -> { taken: { "2026-12-21": [420, 465], ... } }
// Public: only start times, no customer data.
module.exports = async (req, res) => {
  try {
    const dates = openDates();
    const results = await redis(dates.map((d) => ["HKEYS", "vcw:bookings:" + d]));
    const taken = {};
    dates.forEach((d, i) => (taken[d] = (results[i] || []).map(Number)));
    send(res, 200, { taken });
  } catch (e) {
    send(res, 500, { error: e.message });
  }
};
