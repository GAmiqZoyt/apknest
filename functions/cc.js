// Cloudflare Pages Function: tells the page which country the visitor is in.
// Available at /cc on Cloudflare Pages (free plan: 100,000 requests/day).
export function onRequest({ request }) {
  return new Response(JSON.stringify({ country: (request.cf && request.cf.country) || '' }), {
    headers: { 'content-type': 'application/json', 'cache-control': 'private, max-age=3600' },
  });
}
