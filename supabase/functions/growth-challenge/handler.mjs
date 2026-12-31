import {timingSafeEqual} from 'node:crypto';
import {publicBoard, sync} from './sync.mjs';

function allowed(req, secret) {
  if (!secret || secret.length < 32) return false;
  const enc = new TextEncoder();
  const supplied = enc.encode(req.headers.get('x-growth-cron') || '');
  const actual = enc.encode(secret);
  return supplied.length === actual.length && timingSafeEqual(supplied, actual);
}

export function makeHandler(env, request = fetch, clock = Date.now) {
  async function rpc(name, args) {
    const keys = JSON.parse(env('SUPABASE_SECRET_KEYS') || '{}');
    const modern = keys.default || Object.values(keys)[0];
    const key = modern || env('SUPABASE_SERVICE_ROLE_KEY');
    const root = env('SUPABASE_URL');
    if (!key || !root) throw new Error('No database connection');
    const headers = new Headers({'Content-Type':'application/json', apikey:key});
    if (!modern) headers.set('Authorization', 'Bearer ' + key);
    const res = await request(root + '/rest/v1/rpc/' + name, {
      method:'POST', headers, body:JSON.stringify(args), signal:AbortSignal.timeout(8000), redirect:'error'
    });
    if (!res.ok) throw new Error('Growth database unavailable');
    return res.json();
  }
  return async req => {
    const headers = {'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff'};
    const respond = (status, body) => Response.json(body, {status, headers});
    try {
      if (req.method === 'GET') {
        // A public, credential-free, read-only resource. Publishing is opt-in.
        headers['Access-Control-Allow-Origin'] = '*';
        if (env('GROWTH_PUBLIC') !== 'true') return respond(200,publicBoard(null));
        return respond(200,publicBoard(await rpc('growth_read', {})));
      }
      if (req.method !== 'POST') return respond(405, {error:'method'});
      if (!allowed(req,env('GROWTH_CRON_SECRET'))) return respond(403, {error:'forbidden'});
      // The caller cannot supply results, a URL, an account, or a cutoff.
      const result = await sync(env,request,rpc,clock);
      return respond(200,{result});
    } catch {
      // Upstream errors can contain accounts, post text, URLs or credentials.
      console.error('Growth Challenge request failed. Last published results retained.');
      return respond(503,{error:'unavailable'});
    }
  };
}
