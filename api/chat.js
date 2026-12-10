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
    return new Response(JSON.stringify({ error: { message: "Method not allowed" } }), {
      status: 405,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  }

  try {
    const bodyText = await request.text();
    const headers = new Headers();
    const auth = request.headers.get("Authorization");
    const contentType = request.headers.get("Content-Type") || "application/json";
    if (auth) headers.set("Authorization", auth);
    headers.set("Content-Type", contentType);
    headers.set("Accept", "text/event-stream, application/json");

    const upstreamResp = await fetch("https://100milionseek.top/v1/chat/completions", {
      method: "POST",
      headers,
      body: bodyText,
    });

    const respHeaders = new Headers(CORS_HEADERS);
    const upstreamCT = upstreamResp.headers.get("Content-Type");
    if (upstreamCT) respHeaders.set("Content-Type", upstreamCT);
    respHeaders.set("Cache-Control", "no-store");

    return new Response(upstreamResp.body, {
      status: upstreamResp.status,
      headers: respHeaders,
    });
  } catch (err) {
    return new Response(
      JSON.stringify({
        error: { message: err?.message || "Upstream proxy request failed." },
      }),
      {
        status: 502,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      }
    );
  }
}
