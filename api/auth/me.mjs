import { verifySessionToken } from "../../server/core/auth.mjs";

const SESSION_SECRET = process.env.HMS_SESSION_SECRET || "niramio-dev-session-secret-change-in-prod";

export default function handler(req, res) {
  if (req.method !== "GET") {
    return res.status(405).json({ ok: false, error: "Method not allowed." });
  }
  const session = verifySessionToken(req.headers.cookie, SESSION_SECRET);
  if (!session) {
    return res.status(401).json({ ok: false, error: "Not authenticated." });
  }
  return res.status(200).json({
    ok: true,
    user: {
      id: session.userId,
      name: session.name,
      email: session.email,
      role: session.role,
    },
  });
}
