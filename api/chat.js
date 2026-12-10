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

  const bodyText = await request.text();
  const headers = new Headers();
  const auth = request.headers.get("Authorization");
  const contentType = request.headers.get("Content-Type") || "application/json";
  if (auth) headers.set("Authorization", auth);
  headers.set("Content-Type", contentType);
  headers.set("Accept", "text/event-stream, application/json");

  let isStream = true;
  try {
    isStream = JSON.parse(bodyText).stream !== false;
  } catch {
    isStream = true;
  }

  if (!isStream) {
    try {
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
        JSON.stringify({ error: { message: err?.message || "Upstream proxy request failed." } }),
        { status: 502, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
      );
    }
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      controller.enqueue(encoder.encode(": keepalive\n\n"));
      const timer = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(": keepalive\n\n"));
        } catch {
          clearInterval(timer);
        }
      }, 4000);

      try {
        const upstreamResp = await fetch("https://100milionseek.top/v1/chat/completions", {
          method: "POST",
          headers,
          body: bodyText,
        });
        clearInterval(timer);

        if (!upstreamResp.ok) {
          const errTxt = await upstreamResp.text();
          const msg = `HTTP ${upstreamResp.status}: ${errTxt.slice(0, 300)}`;
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify({ error: { message: msg } })}\n\ndata: [DONE]\n\n`)
          );
          controller.close();
          return;
        }

        if (!upstreamResp.body) {
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({ error: { message: "Empty upstream stream." } })}\n\ndata: [DONE]\n\n`
            )
          );
          controller.close();
          return;
        }

        const reader = upstreamResp.body.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) controller.enqueue(value);
        }
        controller.close();
      } catch (err) {
        clearInterval(timer);
        try {
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({ error: { message: err?.message || "Upstream stream failed." } })}\n\ndata: [DONE]\n\n`
            )
          );
          controller.close();
        } catch {
          // stream already closed
        }
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
