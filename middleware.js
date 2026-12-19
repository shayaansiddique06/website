// Forwards Ploy form messages and visit tracking (/_ploy/...) to the Ploy site.
// A plain rewrite in vercel.json passes the visitor's Origin header along, and
// Ploy quietly drops form messages whose Origin is not its own address, so this
// forwards the request without it. Everything else on the site is untouched.
// See https://docs.ploy.ai/custom-domains/behind-your-own-proxy

const PLOY_ORIGIN = "https://my-site-ad5ba772.ploy.build";

export const config = {
  matcher: ["/_ploy/:path*"],
};

const DROP_REQUEST_HEADERS = ["origin", "host", "connection", "content-length"];
const DROP_RESPONSE_HEADERS = ["content-encoding", "content-length", "transfer-encoding", "connection"];

export default async function middleware(request) {
  const url = new URL(request.url);
  const headers = new Headers(request.headers);
  for (const name of DROP_REQUEST_HEADERS) headers.delete(name);

  const hasBody = request.method !== "GET" && request.method !== "HEAD";
  const upstream = await fetch(PLOY_ORIGIN + url.pathname + url.search, {
    method: request.method,
    headers,
    body: hasBody ? await request.arrayBuffer() : undefined,
    redirect: "manual",
  });

  const responseHeaders = new Headers(upstream.headers);
  for (const name of DROP_RESPONSE_HEADERS) responseHeaders.delete(name);
  const location = responseHeaders.get("location");
  if (location && location.startsWith(PLOY_ORIGIN)) {
    responseHeaders.set("location", location.slice(PLOY_ORIGIN.length) || "/");
  }

  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: responseHeaders,
  });
}
