// Optional adapter for Ploy's PRIVATE feed. Use only for enrolled accounts
// with approved TikTok video.list access. This is not part of the public page.
// The token manager supplies a fresh token bound to the requested open ID.
// eligible() checks Ploy's campaign assignment and organic publication records.
export async function tiktokAccount({account, start, asOf, authorize, eligible, request=fetch}) {
  const auth = await authorize(account);
  if (!auth?.openId || account !== 'tiktok:' + auth.openId || !auth.accessToken)
    throw new Error('TikTok account authorization required');
  const lower = Date.parse(start), upper = Date.parse(asOf);
  if (!(lower < upper)) throw new Error('Invalid collection window');
  const endpoint = 'https://open.tiktokapis.com/v2/video/list/?fields=id,create_time,video_description,like_count,view_count';
  const posts = [];
  const seen = new Set();
  let cursor;
  for (let page = 0; page < 50; page++) {
    const response = await request(endpoint, {
      method:'POST', redirect:'error', signal:AbortSignal.timeout(10000),
      headers:{Authorization:'Bearer ' + auth.accessToken,'Content-Type':'application/json'},
      body:JSON.stringify({max_count:20,cursor})
    });
    if (!response.ok) throw new Error('TikTok metrics unavailable');
    const {data,error} = await response.json();
    if (error?.code !== 'ok' || !Array.isArray(data?.videos) || typeof data.has_more !== 'boolean')
      throw new Error('Incomplete TikTok response');
    let older = false;
    for (const video of data.videos) {
      if (!Number.isSafeInteger(video.create_time) || typeof video.id !== 'string' || !video.id)
        throw new Error('Incomplete TikTok video');
      const published = video.create_time * 1000;
      if (published < lower) { older = true; continue; }
      if (published >= upper) continue;
      // Return null only for a known non-qualifying post. Throw for missing evidence.
      const campaign = await eligible(account,video.id,video.video_description);
      if (campaign === null) continue;
      if (!campaign || !Number.isSafeInteger(video.like_count) || !Number.isSafeInteger(video.view_count)
          || video.like_count < 0 || video.view_count < 0)
        throw new Error('Incomplete TikTok metrics');
      posts.push({key:'tiktok:' + video.id, publishedAt:new Date(published).toISOString().replace('.000Z','Z'),
        eligible:true, campaign, likes:video.like_count, views:video.view_count});
    }
    if (!data.has_more || older) return {account,complete:true,posts};
    if (!Number.isSafeInteger(data.cursor) || seen.has(data.cursor)) throw new Error('Invalid TikTok cursor');
    seen.add(data.cursor);
    cursor=data.cursor;
  }
  throw new Error('TikTok pagination limit reached');
}
