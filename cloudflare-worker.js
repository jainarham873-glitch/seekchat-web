// Optional free Cloudflare Worker CORS proxy for GitHub Pages / isroot.in
// Deploy at https://workers.cloudflare.com/, then set your Worker URL + "/v1" as Base URL in SeekChat Settings.

export default {
  async fetch(request) {
    const corsHeaders = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Authorization, Content-Type",
    };

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    const url = new URL(request.url);
    const upstreamUrl = "https://100milionseek.top" + url.pathname + url.search;

    const headers = new Headers();
    const auth = request.headers.get("Authorization");
    const contentType = request.headers.get("Content-Type");
    if (auth) headers.set("Authorization", auth);
    if (contentType) headers.set("Content-Type", contentType);

    const upstreamResp = await fetch(upstreamUrl, {
      method: request.method,
      headers,
      body: request.method === "GET" || request.method === "HEAD" ? undefined : request.body,
    });

    const respHeaders = new Headers(upstreamResp.headers);
    Object.entries(corsHeaders).forEach(([k, v]) => respHeaders.set(k, v));

    return new Response(upstreamResp.body, {
      status: upstreamResp.status,
      headers: respHeaders,
    });
  },
};
