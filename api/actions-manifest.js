import { actionHeaders } from "../lib/action-headers.js";

export default function handler(req, res) {
  actionHeaders(res);
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    return res.end();
  }
  res.end(JSON.stringify({
    rules: [
      { pathPattern: "/", apiPath: "/api/actions/guard" },
      { pathPattern: "/api/actions/guard", apiPath: "/api/actions/guard" },
      { pathPattern: "/api/actions/guard*", apiPath: "/api/actions/guard*" },
    ],
  }));
}
