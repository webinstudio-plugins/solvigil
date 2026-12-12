import { runMission, sendFailure } from "../lib/agent-missions.js";

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    return res.end();
  }
  try {
    const params = new URL(req.url, "http://localhost").searchParams;
    const mode = (params.get("mode") || "dd").toLowerCase();
    const result = await runMission(mode, Object.fromEntries(params), req);
    res.end(JSON.stringify(result));
  } catch (error) {
    sendFailure(res, error);
  }
}
