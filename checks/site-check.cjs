const {chromium}=require('playwright');
const fs=require('node:fs');
const pp=require('node:path');
const source=process.cwd();
const shots=process.argv[2];
if(shots)fs.mkdirSync(shots,{recursive:true});
const load=async(page)=>{
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url());
  if(u.host!=='127.0.0.1:49019')return route.abort();
  if(u.pathname==='/site/privacy-region.js')return route.fulfill({contentType:'application/javascript',body:''});
  const pathname=pp.resolve(source, '.'+u.pathname);
  if(pathname!==source && !pathname.startsWith(source+pp.sep)) return route.abort();
  if(fs.existsSync(pathname)){
   const path=fs.statSync(pathname).isDirectory()?pp.join(pathname,'index.html'):pathname;
   if(fs.existsSync(path))return route.fulfill({path});
  }
  return route.fulfill({status:404,body:'absent'});
 });
}
module.exports={load};
if(require.main===module)(async()=>{
 const b=await chromium.launch({channel:'chrome'});
 try{
 const p=await b.newPage({viewport:{width:1280,height:720}, reducedMotion:'reduce'});
 await load(p);
 const fail=[]; let count=0;
 p.on('pageerror',e=>fail.push(e.message));
 for(const path of ['/yolo/','/security','/','/privacy/','/yolo/leave/','/404.html','/agent-policy-checker/','/software/yolo/','/terms/','/careers/','/careers/formalization-engineer/','/careers/go-to-market/','/careers/ml-engineer/','/careers/sales/','/careers/software-engineer/','/fellowship/']){
  await p.goto('http://127.0.0.1:49019'+path);
  await p.evaluate(()=>document.fonts.ready);
  let results={};
  for(const width of (['/','/security','/yolo/'].includes(path)?[320,360,390,480,620,768,861,1024,1280]:[320,390,1280])){
   await p.setViewportSize({width,height:width<500?844:720});
   const measured=await p.evaluate(()=>{
    const nav=document.querySelector('header nav');
    const navLinks=[...nav.querySelectorAll('a')];
    const h1=document.querySelector('main h1');
    const rect=h1?.getBoundingClientRect();
    const button=document.querySelector('.join__row .btn')?.getBoundingClientRect();
    const demo=[...document.querySelectorAll('.stage *')].filter(z=>[...z.childNodes].some(t=>t.nodeType===Node.TEXT_NODE && t.nodeValue.trim().length)&&z.getBoundingClientRect().height && z.getBoundingClientRect().width).map(z=>(parseFloat(getComputedStyle(z).fontSize)*getComputedStyle(document.querySelector('.stage')).zoom));
    const clips=[...document.querySelectorAll('nav a,.stage code,.stage .tool .held__t,.stage .st,.stage .tool .hit')].filter(z=>z.clientWidth && z.scrollWidth>z.clientWidth+1).map(z=>z.textContent);
    return [document.documentElement.scrollWidth-window.innerWidth,navLinks.map(a=>a.href).filter(x=>/\/(guides|#research)$/.test(x)).length,!!document.querySelector('footer a[href="/privacy/#cookies"]'),Math.round(rect?.top - document.querySelector('header').getBoundingClientRect().bottom),Math.round(button?.bottom||0),Math.min(...demo), clips, getComputedStyle(document.querySelector('.spend__label--warn')||document.body).color,navLinks.reduce((a,e)=>{const y=Math.round(e.getBoundingClientRect().top);a[y]=(a[y]||0)+1;return a}, {})];
   });
   results[width]=measured;
   if(measured[0]>0 || measured[1]!==2 || !measured[2] || (measured[3]<-1&&path!=='/yolo/leave/') || measured[5]<12 || measured[6].length) fail.push({path,width,measured});
   count++;
   if(shots && ['/security','/','/yolo/'].includes(path) && [390,1280].includes(width)){
    const name=path==='/'?'home':path.replaceAll('/','');
    await p.screenshot({path:pp.join(shots,name+width+'.png')});
    if(path==='/yolo/'&&width===1280)await p.locator('.stage').screenshot({path:pp.join(shots,'stage1280.png')});
   }
  }
  if(['/security','/','/yolo/'].includes(path))console.log(path,JSON.stringify(results));
 }
 console.log(JSON.stringify({count,fail})); if(fail.length||count!==66)process.exitCode=1;
 }finally{await b.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
