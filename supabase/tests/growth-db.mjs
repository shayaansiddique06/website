// Run only against an ephemeral in-memory PostgreSQL instance. No remote connection.
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const sql = name=>readFileSync(new URL('../growth/'+name+'.sql',import.meta.url),'utf8');
const db=new PGlite();
try {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema waitlist;
    create table waitlist.signups (
      id bigint primary key, email_key text unique, created_at timestamptz, utm_campaign text,
      source text default 'yolo', utm_source text default 'gtm_trial',
      utm_medium text default 'organic_social', confirm_status text default 'pending'
    );
    insert into waitlist.signups(id,email_key,created_at,utm_campaign) values
      (1,'a','2025-04-01','demo-A'), (2,'b','2025-04-02','demo-A'),
      (3,'c','2025-04-02','demo-A'), (4,'d','2025-04-02','demo-A'),
      (5,'e','2025-04-02','demo-A'), (6,'f','2025-04-02','unassigned'),
      (7,'g','2025-04-03','demo-B'), (8,'h','2025-03-01','demo-B');
    insert into waitlist.signups(id,email_key,created_at,utm_campaign) values
      (9,'a','2025-04-02','demo-B') on conflict(email_key) do nothing;
    update waitlist.signups set confirm_status='dead' where id=3;
    update waitlist.signups set utm_source='release-qa' where id=4;
  `);
  await db.exec(sql('install'));
  await db.exec(sql('install'));
  await db.exec('insert into waitlist.growth_exclusions values (5)');
  const rows=[{alias:'Arc',campaign:'demo-A',likes:1,views:200},{alias:'Halo',campaign:'demo-B',likes:0,views:0}];
  const update=async(at,input=rows)=>(await db.query(
    "select public.growth_replace('2025-04-01T00:00:00Z',$1,$2::jsonb) as changed",[at,JSON.stringify(input)]
  )).rows[0].changed;
  const read=async()=>(await db.query("select public.growth_read() as data")).rows[0].data;
  for(const role of ['anon','authenticated']){
    await db.exec('set role '+role);
    await assert.rejects(read(),/permission denied/);
    await assert.rejects(update('2025-04-03'),/permission denied/);
    await db.exec('reset role');
  }
  await db.exec('set role service_role');
  assert.equal(await read(),null);
  assert.equal(await update('2025-04-03'),true);
  const first=await read();
  assert.deepEqual(first,{asOf:'2025-04-03T00:00:00Z',rows:[
    {alias:'Arc',likes:1,views:200,signups:2},{alias:'Halo',likes:0,views:0,signups:0}
  ]});
  assert.equal(await update('2025-04-03'),false);
  assert.equal(await update('2025-04-02'),false);
  await assert.rejects(update('2025-04-04',[rows[0],rows[0]]));
  await assert.rejects(update('2025-04-04',[{...rows[0],likes:-1}]));
  assert.deepEqual(await read(),first);
  assert.equal(await update('2025-04-04'),true);
  assert.deepEqual((await read()).rows.map(r=>r.signups),[2,1]);
  await db.exec('reset role');
  console.log('PASS permissions, campaign counts, test exclusions, duplicates, time boundaries, atomic updates and replays');
  // Capture cron SQL with in-memory stand-ins. No scheduler or real HTTP request.
  await db.exec(`
    create schema vault; create schema cron; create schema net;
    create table vault.decrypted_secrets(name text,decrypted_secret text);
    insert into vault.decrypted_secrets values('growth_cron_secret',repeat('x',32));
    create function waitlist.cfg_text(text,text) returns text language sql as
      $$ select 'https://example.supabase.co/functions/v1/waitlist'::text $$;
    create table cron.tasks(job text,spec text,command text);
    create function cron.schedule(text,text,text) returns void language sql as
      $$ insert into cron.tasks values ($1,$2,$3) $$;
    create function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds int)
      returns text language sql as $$ select $1 $$;
  `);
  await db.exec(sql('schedule'));
  const scheduled=(await db.query('select * from cron.tasks')).rows[0];
  assert.equal(scheduled.spec,'5 * * * *');
  assert.equal((await db.query(scheduled.command)).rows[0].http_post,'https://example.supabase.co/functions/v1/growth-challenge');
  console.log('PASS hourly schedule and endpoint with simulated cron and network extensions');
} finally { await db.close(); }
