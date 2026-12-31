// Offline. No calls to real social accounts, signup endpoints or databases.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {aliases, compile, publicBoard, sync} from '../functions/growth-challenge/sync.mjs';
import {makeHandler} from '../functions/growth-challenge/handler.mjs';
import {tiktokAccount} from '../growth/tiktok.mjs';

const config = {
  start:'2030-01-01T00:00:00Z',end:'2030-02-01T00:00:00Z',
  members:[
    {alias:'Arc',campaign:'demo-A',accounts:['one:a','two:a']},
    {alias:'Halo',campaign:'demo-B',accounts:['one:b']}
  ]
};
const asOf='2030-01-03T00:00:00Z', now=Date.parse(asOf)+300000;
const post={key:'one:7',publishedAt:config.start,campaign:'demo-A',eligible:true,likes:10,views:15};
const feed={asOf,complete:true,accounts:[
  {account:'one:a',complete:true,posts:[post,{...post,key:'one:8',eligible:false}]},
  {account:'two:a',complete:true,posts:[{...post,key:'two:7',views:21}]},
  {account:'one:b',complete:true,posts:[]}
]};
const fakeEnv={
  GROWTH_CHALLENGE:JSON.stringify(config),GROWTH_CRON_SECRET:'test-only-'.repeat(4),
  GROWTH_FEED_KEY:'fixture', GROWTH_FEED_URL:'https://metrics.invalid/growth',
  SUPABASE_URL:'https://database.invalid',SUPABASE_SERVICE_ROLE_KEY:'test-only'
};
const env = name=>fakeEnv[name];

test('same allowlist as the website, no demo data in release',()=>{
  const page=readFileSync(new URL('../../yolo/leaderboard/board.js',import.meta.url),'utf8');
  assert.deepEqual(JSON.parse(page.match(/const aliases = (.*?);/)[1]),aliases);
  assert.deepEqual(JSON.parse(readFileSync(new URL('../../yolo/leaderboard/standings.json',import.meta.url))),publicBoard(null));
});

test('complete accounts, zero activity, organic exclusions, no hourly double counting',()=>{
  const input=structuredClone(feed);
  input.accounts[1].posts.push({...post,key:'two:8',publishedAt:asOf},{...post,key:'two:9',publishedAt:'2029-12-31T23:59:59Z'});
  const expected=[{alias:'Arc',campaign:'demo-A',likes:20,views:36},{alias:'Halo',campaign:'demo-B',likes:0,views:0}];
  assert.deepEqual(compile(config,input,now).p_rows,expected);
  assert.deepEqual(compile(config,input,now).p_rows,expected);
});

test('reject partial, mismatched, stale, duplicated, future or bogus observations',()=>{
  for (const change of [
    x=>x.complete=false,x=>x.accounts.pop(),x=>x.accounts[0].complete=false,
    x=>x.accounts.push(x.accounts[0]),x=>x.accounts[0].posts.push(post),
    x=>x.accounts[0].posts[0].campaign='demo-B',x=>x.accounts[0].posts[0].views=-1,
    x=>delete x.accounts[0].posts[0].likes,x=>x.accounts[0].posts[0].likes=1.2,
    x=>x.asOf='2030-01-02T23:00:00Z',x=>x.asOf='2030-01-03T00:10:00Z'
  ]) {
    const input=structuredClone(feed);change(input);
    assert.throws(()=>compile(config,input,now));
  }
  for (const field of ['alias','campaign','accounts']) {
    const bad=structuredClone(config);
    bad.members[1][field]=bad.members[0][field];
    assert.throws(()=>compile(bad,feed,now));
  }
});

test('private by default, only an authenticated POST can fetch the configured feed', async()=>{
  const calls=[];
  const route=makeHandler(env,async (url,options)=>{
    calls.push(String(url));
    if (calls.length===1) {
      assert.equal(String(url),fakeEnv.GROWTH_FEED_URL);
      assert.equal(options.headers.Authorization,'Bearer fixture');
      return Response.json(feed);
    }
    assert.equal(options.headers.get('apikey'),'test-only');
    assert.deepEqual(JSON.parse(options.body),compile(config,feed,now));
    return Response.json(true);
  },()=>now);
  const url='https://board.invalid/';
  assert.deepEqual(await (await route(new Request(url))).json(),publicBoard(null));
  assert.equal((await route(new Request(url,{method:'POST'}))).status,403);
  assert.equal(calls.length,0);
  const req=new Request(url,{method:'POST',headers:{'x-growth-cron':env('GROWTH_CRON_SECRET')},body:'{"alias":"invalid"}'});
  assert.deepEqual(await (await route(req)).json(),{result:'updated'});
  assert.equal(calls.length,2);
  assert.ok(calls[1].endsWith('/rpc/growth_replace'));
});

test('no database write on provider failure or outside the collection window', async()=>{
  let writes=0;
  await assert.rejects(sync(env,async()=>new Response('',{status:429}),async()=>writes++,()=>now));
  await assert.rejects(sync(env,async()=>Response.json({...feed,complete:false}),async()=>writes++,()=>now));
  assert.equal(await sync(env,()=>assert.fail(),()=>writes++,()=>Date.parse(config.end)+3600000),'outside-window');
  assert.equal(writes,0);
});

test('public read only returns timestamp, aliases and counts',async()=>{
  const safe={alias:'Arc',likes:1,views:2,signups:3};
  const get=makeHandler(k=>k==='GROWTH_PUBLIC'?'true':env(k),async url=>{
    assert.ok(url.endsWith('/rpc/growth_read'));
    return Response.json({asOf,rows:[{...safe,campaign:'never-show',extra:'private'}]});
  });
  assert.deepEqual(await (await get(new Request('https://board.invalid/'))).json(),{asOf,rows:[safe]});
  assert.throws(()=>publicBoard({asOf,rows:[{...safe,alias:'Unknown'}]}));
});

test('optional TikTok adapter paginates, checks token ownership and only counts eligible videos',async()=>{
  let page=0;
  const fixture={account:'tiktok:abc',start:config.start,asOf,
    authorize:async()=>({openId:'abc',accessToken:'fixture'}),
    eligible:async(_,id)=>id==='11'?'demo-A':null,
    request:async(url,options)=>{
      assert.ok(url.startsWith('https://open.tiktokapis.com/v2/video/list/'));
      assert.equal(JSON.parse(options.body).cursor,page===0?undefined:1000);
      const video={id:page++===0?'11':'12',create_time:Date.parse(config.start)/1000,like_count:15,view_count:50};
      return Response.json({data:{videos:[video],cursor:1000,has_more:page===1},error:{code:'ok'}});
    }
  };
  const result=await tiktokAccount(fixture);
  assert.equal(page,2);assert.equal(result.posts.length,1);assert.equal(result.posts[0].views,50);
  await assert.rejects(tiktokAccount({...fixture,account:'tiktok:wrong'}));
  await assert.rejects(tiktokAccount({...fixture,request:async()=>new Response('',{status:429})}));
});
