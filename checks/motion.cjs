const {load}=require('./site-check.cjs');
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch({channel:'chrome'});try{
 const p=await b.newPage({viewport:{width:320,height:844},reducedMotion:'no-preference'});await load(p);
 const jsErrors=[];
 p.on('pageerror',err=>jsErrors.push(err.message));
 await p.goto('http://127.0.0.1:49019/yolo/');await p.evaluate(()=>document.fonts.ready);
 const intro=p.locator('.intro__line--held .intro__path');
 await intro.waitFor({state:'visible',timeout:14000});
 let reading=await intro.evaluate(e=>({text:e.textContent,overflow:e.scrollWidth-e.clientWidth}));
 console.log('Phone intro',reading);assert.ok(reading.text.includes('Standard'));assert.ok(reading.overflow<=1);
 await p.setViewportSize({width:1280,height:720});
 const report=await p.evaluate(()=>({snap:getComputedStyle(document.documentElement).scrollSnapType,width:document.querySelector('.stage').getBoundingClientRect().width,zoom:getComputedStyle(document.querySelector('.stage')).zoom,warn:getComputedStyle(document.querySelector('.spend__label--warn')).color}));
 console.log('1280x720',report);assert.equal(report.snap,'none');assert.equal(+report.zoom,1);assert.ok(parseInt(report.warn.match(/\d+/)[0])>=118);
 await p.keyboard.press('Escape');
 for(const n of [1,2,3,4]){
  await p.locator('label[for="demo-'+n+'"]').click({timeout:4000});
  assert.ok(await p.locator('#demo-'+n).isChecked());
 }
 assert.equal(jsErrors.length,0); console.log('Motion, caption and demo controls passed');
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
