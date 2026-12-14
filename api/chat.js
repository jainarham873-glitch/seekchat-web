export const config = {
  runtime: "edge",
};

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
  "Access-Control-Expose-Headers":
    "x-quota-limit, x-quota-used, x-quota-remaining, x-quota-reset",
};

const UPSTREAM_BASE = "https://100milionseek.top/v1";
const UPSTREAM_URL = UPSTREAM_BASE + "/chat/completions";
const RETRYABLE_STATUSES = new Set([429, 502, 503, 504]);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithRetry(headers, bodyText, maxAttempts = 3) {
  let lastResp = null;
  let lastErr = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const resp = await fetch(UPSTREAM_URL, {
        method: "POST",
        headers,
        body: bodyText,
      });

      if (!RETRYABLE_STATUSES.has(resp.status) || attempt === maxAttempts) {
        return { resp, err: null };
      }

      lastResp = resp;
      let waitMs = attempt * 3500;
      try {
        const cloneText = await resp.text();
        const parsed = JSON.parse(cloneText);
        const retrySec = Number(parsed?.error?.retry_after_s);
        if (Number.isFinite(retrySec) && retrySec > 0) {
          waitMs = Math.min(retrySec * 1000, 11000);
        }
      } catch {
        // use default backoff
      }
      await sleep(waitMs);
    } catch (err) {
      lastErr = err;
      if (attempt < maxAttempts) {
        await sleep(attempt * 2000);
      }
    }
  }

  return { resp: lastResp, err: lastErr };
}

export default async function handler(request) {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  if (request.method === "GET") {
    try {
      const headers = new Headers();
      const auth = request.headers.get("Authorization");
      if (auth) headers.set("Authorization", auth);
      const upstreamResp = await fetch(UPSTREAM_BASE + "/models", {
        method: "GET",
        headers,
      });
      const respHeaders = new Headers(CORS_HEADERS);
      const upstreamCT = upstreamResp.headers.get("Content-Type");
      if (upstreamCT) respHeaders.set("Content-Type", upstreamCT);
      ["x-quota-limit", "x-quota-used", "x-quota-remaining", "x-quota-reset"].forEach((h) => {
        const v = upstreamResp.headers.get(h);
        if (v) respHeaders.set(h, v);
      });
      respHeaders.set("Cache-Control", "no-store");
      return new Response(upstreamResp.body, {
        status: upstreamResp.status,
        headers: respHeaders,
      });
    } catch (err) {
      return new Response(
        JSON.stringify({ error: { message: err?.message || "Failed to fetch models." } }),
        { status: 502, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
      );
    }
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
    const { resp, err } = await fetchWithRetry(headers, bodyText, 2);
    if (!resp) {
      return new Response(
        JSON.stringify({ error: { message: err?.message || "Upstream proxy request failed." } }),
        { status: 502, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
      );
    }
    const respHeaders = new Headers(CORS_HEADERS);
    const upstreamCT = resp.headers.get("Content-Type");
    if (upstreamCT) respHeaders.set("Content-Type", upstreamCT);
    respHeaders.set("Cache-Control", "no-store");
    return new Response(resp.body, {
      status: resp.status,
      headers: respHeaders,
    });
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
        const { resp: upstreamResp, err } = await fetchWithRetry(headers, bodyText, 3);
        clearInterval(timer);

        if (!upstreamResp) {
          const msg = err?.message || "Upstream request failed after retries.";
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify({ error: { message: msg } })}\n\ndata: [DONE]\n\n`)
          );
          controller.close();
          return;
        }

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
