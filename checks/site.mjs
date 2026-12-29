// Exercise the production middleware offline, including its actual response headers.
import assert from "node:assert/strict";
import { readFileSync as read, existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { Script } from "node:vm";
import middleware, {config} from "../middleware.js";
import {REVISION, EDITED, originalModule} from "../lib/site-layout.js";
import {correctCopy, correctPageModule} from "../lib/site-copy.js";

const [input,output] = process.argv.slice(2);
assert(input && output, "Run node checks/site.mjs RAW_FIXTURES EMPTY_OUTPUT");
assert(!existsSync(output) || !readdirSync(output).length, "Use a new or empty output directory");
assert(!resolve(output).startsWith(resolve(input) + "/"));
const root = "https://www.millenniumresearch.ai";
const mime = {".js":"text/javascript",".css":"text/css",".html":"text/html",".txt":"text/plain",".md":"text/markdown"};
const visitor = {
  "user-agent":"Python-urllib/3.14", cookie:"mr-privacy=denied; dummy=fixture",
  authorization:"fixture", "x-vercel-forwarded-for":"192.0.2.10",
  "x-forwarded-for":"192.0.2.11", referer:root+"/about", "if-none-match":"old"
};
const ask = (path, method="GET", headers=visitor, body) =>
  middleware(new Request(root+path, {method,headers,body}));
const calls = [];
let fail = false;
globalThis.fetch = async (url, opts) => {
  const u = new URL(url);
  assert.equal(u.origin,"https://my-site-ad5ba772.ploy.build");
  calls.push({url:u, headers:new Headers(opts.headers), method:opts.method || "GET", body:opts.body});
  if(fail) return new Response("offline", {status:502});
  if(opts.method==="POST") return new Response("{}", {headers:{"Content-Type":"application/json"}});
  const path = join(input,u.pathname + (extname(u.pathname) ? "" : ".html"));
  if(!existsSync(path)) return new Response(null,{status:404});
  return new Response(opts.method==="HEAD" ? null : read(path), {headers:{
    "Content-Type":mime[extname(path)], "Set-Cookie":"upstream=fixture; Domain=ploy.build", etag:"old"
  }});
};

const counts = {};
for(const version of [REVISION, "20261229a"]) {
  assert.equal(originalModule("/_ploy_static/"+version+"/_astro/page.example.js"),"/_ploy_static/_astro/page.example.js");
}
assert.equal(originalModule("/_ploy_static/unknown/_astro/page.example.js"), null);
for(const file of readdirSync(input,{recursive:true}).sort()) {
  const ext = extname(file);
  if(!mime[ext]) continue;
  const path = "/" + file.replace(/\.html$/,"").replace(/^_ploy_static\/_astro\/(.*\.js)$/, "_ploy_static/"+REVISION+"/_astro/$1");
  const doc = ext===".md" || ext===".txt";
  const res = await ask(path + (doc ? "?test=discard" : ""));
  assert.equal(res?.status,200,path);
  assert.equal(res.headers.get("content-type").split(";")[0],mime[ext],path);
  assert(!res.headers.has("set-cookie"),path);
  const call = calls.at(-1);
  for(const key of ["cookie","authorization","x-vercel-forwarded-for","x-forwarded-for"]) assert(!call.headers.has(key),key+path);
  if(doc) {
    assert(config.matcher.includes(path) || config.matcher.includes("/"+path.split("/")[1]+"/:path*"),path);
    assert.deepEqual([...call.headers.keys()].sort(),["accept","user-agent"]);
    assert.equal(call.url.search,"");
    assert.equal((await ask(path,"HEAD")).headers.get("content-type"),res.headers.get("content-type"));
  }
  if(ext!==".css") {
    assert.match(call.headers.get("user-agent"),/^MillenniumResearch-Site\//);
    assert(!res.headers.has("etag"));
  }
  const text=await res.text();
  const again=ext===".js"?correctPageModule(text,path):correctCopy(text,path);
  assert(again===text,"Repeated copy edits should leave the response unchanged, "+path);
  if(ext===".html") {
    assert(text.includes('href="/privacy/#cookies"') && text.includes('href="/#research"'),path);
    assert(text.includes("if(window.mrPloyAnalytics===true)"),path);
    for(const match of text.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){
      if(match[1].includes("data-ploy-analytics")) new Script(match[2]);
      if(match[1].includes("application/ld+json")) JSON.parse(match[2]);
    }
  }
  const dest=join(output,file);
  mkdirSync(dirname(dest),{recursive:true});
  writeFileSync(dest,text);
  counts[ext]=(counts[ext]||0)+1;
}
assert.equal(counts[".html"],20);
assert.equal(counts[".md"]+counts[".txt"],32);
console.log("Transformed", counts);
const markdown = {...visitor,accept:"text/markdown"};
for(const path of ["/","/enterprise","/yolo/","/guides/copilot-yolo-mode"]) {
  const get=await ask(path,"GET",markdown);
  const head=await ask(path,"HEAD",markdown);
  assert.equal(get.status,200);
  assert.equal(head.headers.get("content-type"),"text/markdown; charset=utf-8");
  assert.equal(head.headers.get("vary"),"Accept");
  assert.equal(head.body,null);
  assert((await get.text()).length>0);
  assert.equal((await ask(path,"GET",{accept:"text/markdown;q=0.2, text/html;q=0.1"})).status,200);
}
for(const accept of ["text/markdown;q=0","text/html,text/markdown","text/markdown;q=.2,text/html;q=.8"]) {
  assert.equal(await ask("/","GET",{accept}),undefined);
  assert.equal((await ask("/enterprise","GET",{accept})).headers.get("content-type"),"text/html");
}
assert.equal((await ask("/careers.md")).status,404);
assert.equal((await ask("/index.md","POST")).status,405);
fail=true;
for(const path of ["/","/enterprise","/guides.md","/llms-full.txt"]) {
  const response=await ask(path,"GET",markdown);
  assert.equal(response.status,502);
  assert.equal(response.headers.get("cache-control"),"no-store");
}
fail=false;
const before=calls.length;
for(const headers of [visitor,{},{"sec-gpc":"1",cookie:"mr-privacy=all"},{cookie:"mr-gpc=1; mr-privacy=all"}]) {
  assert.equal((await ask("/_ploy/ingest","POST",headers,"{}")).status,204);
}
await ask("/_ploy/ingest?c=denied","POST",{cookie:"mr-privacy=all"},"{}");
assert.equal(calls.length,before);
assert.equal((await ask("/_ploy/ingest","POST",{cookie:"mr-privacy=granted"},"{}")).status,200);
assert.equal(calls.length,before+1);
const receipt=await ask("/api/mr-inbound","POST",{...visitor,origin:root,"content-type":"application/json"},"{}");
assert.equal(receipt.status,200);
assert.equal(calls.at(-1).url.pathname,"/api/mr-inbound");
assert.deepEqual([...calls.at(-1).headers.keys()].sort(),["content-type","x-mr-inbound-verified-origin"]);
assert.equal((await ask("/api/mr-inbound","POST",{},"{}")).status,403);
assert.equal(calls.length,before+2);

const edge=JSON.parse(read("vercel.json","utf8"));
assert(!edge.rewrites.some(r=>/\.(md|txt)$/.test(r.source)));
assert(edge.rewrites.some(r=>r.source==="/security"&&r.destination==="/security/index.html"));
assert.match(read(".well-known/security.txt","utf8"),/^Policy: https:\/\/www\.millenniumresearch\.ai\/security$/m);
const sitemap=read("sitemap.xml","utf8");
const locations=[...sitemap.matchAll(/<loc>(.*?)<\/loc><lastmod>(.*?)<\/lastmod>/g)];
assert(locations.some(([,url])=>url===root+"/security"));
assert.equal(locations.length,sitemap.match(/<url>/g).length);
for(const [,url,date] of locations) assert(date>=EDITED,url);
for(const file of ["yolo/index.html","software/yolo/index.html"]) {
  const html=read(file,"utf8");
  assert(!html.includes("pauses risky requests"));
  assert(html.includes("This example uses Standard Auto-Approve. In Full, a force push can run without asking."));
  assert(html.includes("Free does not include monthly spending limits."));
  assert(html.includes("through your agent’s hooks. It does not provide a sandbox."));
  assert(html.includes("YOLO can check skill files on your Mac, including ones you download"));
  assert(!html.includes("Before your agent uses a skill from GitHub"));
  assert(html.includes("editing tools. It skips changes made by shell commands."));
  assert(html.includes("By joining you agree to be emailed about YOLO. <a"));
}
console.log("PASS: request filtering, Markdown, analytics consent, mock receipt, routes, sitemap and YOLO examples");
