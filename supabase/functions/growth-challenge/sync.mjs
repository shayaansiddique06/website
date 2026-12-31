// Server-side only. Input is a complete cumulative snapshot, never hourly deltas.
// These are the public vocabulary, in alphabetical order, not an enrollment list.
export const aliases = ["Apex","Arc","Axiom","Axis","Chord","Comet","Delta","Echo","Flux","Halo","Helix","Ion","Kite","Lumen","Nova","Orbit","Phase","Prism","Pulse","Quasar","Ray","Solace","Spiral","Vector","Zenith"];
const id = x => typeof x === 'string' && /^[A-Za-z0-9_.:-]{1,120}$/.test(x);
const count = x => Number.isSafeInteger(x) && x >= 0 && x <= 999999999;
const check = ok => { if (!ok) throw new Error('Invalid growth snapshot'); };
function instant(s) {
  check(typeof s === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(s));
  const t = Date.parse(s);
  check(Number.isFinite(t) && new Date(t).toISOString() === s.replace('Z', '.000Z'));
  return t;
}

// One participant can have several authorized accounts. No account or campaign
// may represent two aliases. Ploy keeps the identity and token mappings private.
export function compile(config, feed, now) {
  const start = instant(config.start);
  const end = instant(config.end);
  const cutoff = instant(feed.asOf);
  check(start < end && cutoff > start && cutoff <= end && cutoff <= now);
  check(now - cutoff <= 15 * 60 * 1000 && feed.complete === true);
  check(Array.isArray(config.members) && config.members.length > 0 && config.members.length <= 25);
  check(Array.isArray(feed.accounts));
  const owners = new Map(), scores = new Map(), campaigns = new Set();
  for (const {alias, campaign, accounts} of config.members) {
    check(aliases.includes(alias) && !scores.has(alias) && id(campaign) && !campaigns.has(campaign));
    check(Array.isArray(accounts) && accounts.length > 0);
    campaigns.add(campaign);
    const row = {alias, campaign, likes: 0, views: 0};
    scores.set(alias, row);
    for (const account of accounts) {
      check(id(account) && !owners.has(account));
      owners.set(account, row);
    }
  }
  const seen = new Set();
  for (const {account, posts, complete} of feed.accounts) {
    check(owners.has(account) && complete === true && Array.isArray(posts));
    const row = owners.get(account);
    owners.delete(account);
    for (const post of posts) {
      const published = instant(post.publishedAt);
      check(id(post.key) && typeof post.eligible === 'boolean');
      if (!post.eligible || published < start || published >= cutoff) continue;
      // Keys include the network, so the same post cannot be claimed twice.
      check(post.campaign === row.campaign && !seen.has(post.key));
      seen.add(post.key);
      check(count(post.likes) && count(post.views));
      row.likes += post.likes;
      row.views += post.views;
      check(count(row.likes) && count(row.views));
    }
  }
  check(owners.size === 0);
  return {p_start: config.start, p_cutoff: feed.asOf, p_rows: [...scores.values()]};
}

// Rebuild the public shape, even if a database change were to add fields.
export function publicBoard(data) {
  if (data == null) return {asOf: null, rows: []};
  instant(data.asOf);
  check(Array.isArray(data.rows) && data.rows.length > 0 && data.rows.length <= 25);
  const used = new Set();
  const rows = data.rows.map(({alias, signups, likes, views}) => {
    check(aliases.includes(alias) && !used.has(alias));
    check(count(signups) && count(likes) && count(views));
    used.add(alias);
    return {alias, signups, likes, views};
  });
  return {asOf: data.asOf, rows};
}

async function readFeed(env, request) {
  const url = new URL(env('GROWTH_FEED_URL'));
  check(url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash);
  const key = env('GROWTH_FEED_KEY');
  check(!!key);
  const res = await request(url, {
    headers:{Authorization:'Bearer ' + key, Accept:'application/json'},
    cache:'no-store', redirect:'error', signal:AbortSignal.timeout(30000)
  });
  check(res.ok);
  return res.json();
}

// Cron should run just after the top of the hour. The provider supplies its
// actual UTC data cutoff. Never substitute the current time for a stale feed.
export async function sync(env, request, rpc, clock = Date.now) {
  const config = JSON.parse(env('GROWTH_CHALLENGE'));
  const start = instant(config.start), end = instant(config.end);
  check(start < end);
  if (clock() < start || clock() > end + 15 * 60 * 1000) return 'outside-window';
  const feed = await readFeed(env, request);
  const payload = compile(config, feed, clock());
  return await rpc('growth_replace', payload) ? 'updated' : 'unchanged';
}
