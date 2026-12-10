export const config = {
  runtime: "edge",
};

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
};

export default async function handler(request) {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  if (request.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  }

  const headers = new Headers();
  const auth = request.headers.get("Authorization");
  const contentType = request.headers.get("Content-Type") || "application/json";
  if (auth) headers.set("Authorization", auth);
  headers.set("Content-Type", contentType);

  const upstreamResp = await fetch("https://100milionseek.top/v1/chat/completions", {
    method: "POST",
    headers,
    body: request.body,
  });

  const respHeaders = new Headers(CORS_HEADERS);
  const upstreamCT = upstreamResp.headers.get("Content-Type");
  if (upstreamCT) respHeaders.set("Content-Type", upstreamCT);
  respHeaders.set("Cache-Control", "no-store");

  return new Response(upstreamResp.body, {
    status: upstreamResp.status,
    headers: respHeaders,
  });
}
