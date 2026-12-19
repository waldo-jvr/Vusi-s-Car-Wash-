// Shared helpers for the API. Files starting with "_" are not exposed as routes.
// Vercel's database add-on may prefix the variable names (e.g. STORAGE_KV_REST_API_URL), so match any prefix.
function findEnv(...suffixes) {
  const k = Object.keys(process.env).find((n) => suffixes.some((s) => n === s || n.endsWith("_" + s)) && process.env[n]);
  return k ? process.env[k] : undefined;
}
const URL_ = findEnv("KV_REST_API_URL", "UPSTASH_REDIS_REST_URL");
const TOKEN = findEnv("KV_REST_API_TOKEN", "UPSTASH_REDIS_REST_TOKEN");

// Run Redis commands (Upstash REST pipeline). Each command is an array, e.g. ["HGET","k","f"].
async function redis(cmds) {
  if (!URL_ || !TOKEN) throw new Error("Database not configured");
  const r = await fetch(URL_ + "/pipeline", {
    method: "POST",
    headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json" },
    body: JSON.stringify(cmds),
  });
  if (!r.ok) throw new Error("Database error " + r.status);
  const out = await r.json();
  return out.map((x) => {
    if (x.error) throw new Error(x.error);
    return x.result;
  });
}

/* ---- Business rules (keep in sync with CFG/SERVICES in index.html) ---- */
const OPEN_DAYS = [1, 5]; // Monday, Friday
const START = 7 * 60, END = 17 * 60, SLOT = 45, WEEKS = 8;
const PRICES = { express: 125, engine: 180, valet: 300 }; // flat price, any vehicle
const SERVICE_NAMES = { express: "Express Wash", engine: "Engine Wash & Dry", valet: "Valet (full foam & leather)" };

// South Africa is UTC+2 all year (no daylight saving).
const nowSA = () => new Date(Date.now() + 2 * 3600e3);
const todaySA = () => nowSA().toISOString().slice(0, 10);
const minutesSA = () => nowSA().getUTCHours() * 60 + nowSA().getUTCMinutes();

function slotError(date, start) {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return "Invalid date";
  const d = new Date(date + "T00:00:00Z");
  if (isNaN(d)) return "Invalid date";
  if (!OPEN_DAYS.includes(d.getUTCDay())) return "We are only open on Mondays and Fridays";
  if (!Number.isInteger(start) || start < START || start + SLOT > END || (start - START) % SLOT)
    return "Invalid time slot";
  const today = todaySA();
  if (date < today || (date === today && start <= minutesSA())) return "That time has already passed";
  const max = new Date(nowSA().getTime() + WEEKS * 7 * 864e5).toISOString().slice(0, 10);
  if (date > max) return "Too far ahead to book";
  return null;
}

function allSlots() {
  const out = [];
  for (let m = START; m + SLOT <= END; m += SLOT) out.push(m);
  return out;
}

function openDates() {
  const out = [];
  for (let i = 0; i <= WEEKS * 7; i++) {
    const d = new Date(nowSA().getTime() + i * 864e5);
    if (OPEN_DAYS.includes(d.getUTCDay())) out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

const normPhone = (p) => String(p || "").replace(/[\s-]/g, "");
const clean = (s, n) => String(s || "").replace(/[\u0000-\u001f<>]/g, " ").trim().slice(0, n);

function send(res, code, body) {
  res.setHeader("Cache-Control", "no-store");
  res.status(code).json(body);
}

module.exports = { redis, PRICES, SERVICE_NAMES, slotError, allSlots, openDates, todaySA, normPhone, clean, send, SLOT };
