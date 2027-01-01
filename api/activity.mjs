import pg from "pg";

const { Pool } = pg;
let pool;
function getPool() {
  if (!pool) {
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: { rejectUnauthorized: false },
      max: 2,
    });
  }
  return pool;
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ ok: false, error: "Method not allowed." });
  const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
  const { role = "System", event = "" } = body;
  if (!event) return res.status(400).json({ ok: false, error: "event is required." });
  try {
    await getPool().query(`INSERT INTO activity_logs (role, event) VALUES ($1, $2)`, [String(role), String(event)]);
    return res.status(200).json({ ok: true });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
}
