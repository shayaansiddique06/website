(() => {
  'use strict';
  const aliases = ["Apex","Arc","Axiom","Axis","Chord","Comet","Delta","Echo","Flux","Halo","Helix","Ion","Kite","Lumen","Nova","Orbit","Phase","Prism","Pulse","Quasar","Ray","Solace","Spiral","Vector","Zenith"];
  // Website previews stay empty until the publisher explicitly enables the feed.
  const online = document.currentScript?.dataset.source === 'hourly';
  const endpoint = online
    ? 'https://dhwpmfcxmvignksdsssk.supabase.co/functions/v1/growth-challenge'
    : '/yolo/leaderboard/standings.json';
  const el = query => document.querySelector(query);
  const svg = (name, props, parent) => {
    const node = document.createElementNS('http://www.w3.org/2000/svg', name);
    for (const [key, val] of Object.entries(props)) node.setAttribute(key, val);
    parent.append(node);
    return node;
  };
  const add = (parent, tag, value, cls) => {
    const node = document.createElement(tag);
    if (value !== undefined) node.textContent = value;
    if (cls) node.className = cls;
    parent.append(node);
    return node;
  };

  // An engraved ridge in the same monochrome palette as the home page.
  function ridge() {
    const scene = svg('svg', {viewBox:'0 0 690 300', fill:'none', 'aria-hidden':'true'}, el('.landscape'));
    const defs = svg('defs', {}, scene);
    const fade = svg('linearGradient', {id:'fade'}, defs);
    for (const [offset, opacity] of [[0,0],[.14,.8],[.29,1],[.83,1],[1,0]]) {
      svg('stop',{offset,'stop-color':'currentColor','stop-opacity':opacity},fade);
    }
    const mask = svg('mask', {id:'edges', 'mask-type':'alpha'},defs);
    svg('rect',{x:0, y:0, width:690, height:300, fill:'url(#fade)'}, mask);
    const traces = svg('g', {stroke:'currentColor',mask:'url(#edges)', 'stroke-width':.74},scene);
    for (let i=0; i<46; i++) {
      const t=i/45, s=Math.sin(Math.PI*t);
      const d=['M',0,207+26*t,
        'C',104,212+69*t, 129+65*t,123+117*t, 204+59*t,159+74*t,
        'S',306+39*t,76+196*t, 398+40*t-91*s,76+167*t,
        'S',516+23*t-46*s,236-92*s+39*t, 690,194+39*t];
      svg('path',{d:d.map(n=>typeof n==='number'?n.toFixed(2):n).join(' ')},traces);
    }
    svg('path',{d:'M398 76 V24',stroke:'currentColor','stroke-width':1.6},scene);
    svg('path',{d:'M398 24 Q407 19 418 24 T440 22 L440 42 Q428 48 417 43 T398 44Z',fill:'currentColor'},scene);
    svg('circle',{cx:398,cy:76,r:4.5,fill:'currentColor',stroke:'white','stroke-width':1.5},scene);
  }
  function symbol(parent, alias) {
    const i = aliases.indexOf(alias);
    const mark = svg('svg',{viewBox:'-21 -21 42 42', fill:'none', stroke:'currentColor','stroke-width':1.15,'aria-hidden':'true'},parent);
    const petals=4+i%6;
    for (let j=0; j<petals; j++) {
      const angle=180*j/petals + i*13;
      const shape=i%5;
      const attrs={transform:'rotate('+angle+')'};
      if (shape===0) svg('ellipse',{...attrs,rx:6,ry:19},mark);
      if (shape===1) svg('rect',{...attrs,x:-13,y:-13,width:26,height:26,rx:1},mark);
      if (shape===2) svg('ellipse',{...attrs,rx:13,ry:19},mark);
      if (shape===3) svg('path',{...attrs,d:'M0 -20 L9 0 L0 20 L-9 0 Z'},mark);
      if (shape===4) svg('ellipse',{transform:'rotate('+(angle*2)+')',cx:0,cy:7,rx:8,ry:12},mark);
    }
  }

  const count = x => Number.isSafeInteger(x) && x>=0 && x<=999999999;
  const exact = (o, keys) => !!o && typeof o==='object' && Object.keys(o).sort().join(' ')===(keys);
  function validate(data) {
    if (!exact(data,'asOf rows') || !Array.isArray(data.rows) || data.rows.length>25) throw Error();
    if (data.asOf===null && data.rows.length) throw Error();
    if (data.asOf!==null && (typeof data.asOf!=='string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(data.asOf)
        || new Date(data.asOf).toISOString()!==data.asOf.replace('Z','.000Z'))) throw Error();
    const seen = new Set();
    for (const row of data.rows) {
      if (!exact(row,'alias likes signups views') || !aliases.includes(row.alias) || seen.has(row.alias)
          || ![row.signups,row.likes,row.views].every(count)) throw Error();
      seen.add(row.alias);
    }
    return data;
  }

  // Rank in hundredths of a point so a single view can resolve a tie exactly.
  const units = r => r.signups*10000 + r.likes*100 + r.views;
  const points = n => (n/100).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
  const print = n => n.toLocaleString('en-US');
  const time = iso => new Intl.DateTimeFormat('en-US', {
    timeZone:'America/New_York',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'
  }).format(new Date(iso));
  const small = window.matchMedia('(max-width: 650px)');
  function fit() {
    for (const span of document.querySelectorAll('[data-total]')) {
      const n=Number(span.dataset.total);
      const short=n>=(small.matches?10000:1000000);
      span.textContent=short ? n.toLocaleString('en-US',{notation:'compact',maximumSignificantDigits:3}) : print(n);
      if (short) {
        span.title=print(n);
        span.dataset.exact=print(n);
        span.tabIndex=0;
        span.setAttribute('aria-label',print(n));
      } else {
        span.removeAttribute('title');
        delete span.dataset.exact;
        span.removeAttribute('tabindex');
        span.removeAttribute('aria-label');
      }
    }
  }
  small.addEventListener('change',fit);
  function render(snapshot) {
    const rows=snapshot ? [...snapshot.rows].sort((a,b)=>units(b)-units(a) || a.alias.localeCompare(b.alias)) : [];
    const msg=el('#message'), body=el('tbody');
    body.replaceChildren();
    msg.replaceChildren();
    el('table').hidden=!rows.length;
    msg.hidden=!!rows.length;
    el('#stamp').textContent=rows.length ? 'As of '+time(snapshot.asOf) : '';
    if (!rows.length) {
      const title=snapshot?'Awaiting results':'Standings unavailable';
      add(msg,'h2',title);
      add(msg,'p',snapshot?'The first verified scores will appear here.':'The latest results could not be loaded.');
      if (!snapshot) {
        const retry=add(msg,'button','Try again');
        retry.id='retry';
        retry.onclick=refresh;
      }
      el('#notice').textContent=title+'.';
      return;
    }
    const best=units(rows[0]);
    let rank=0;
    rows.forEach((row,i)=>{
      const value=units(row);
      if (!i || units(rows[i-1])!==value) rank=i+1;
      const tr=add(body,'tr',undefined,rank===1?'best':'');
      tr.setAttribute('role','row');
      const cell=()=>{
        const td=add(tr,'td');
        td.setAttribute('role','cell');
        return td;
      };
      add(cell(),'span',rank,'badge');
      const th=add(tr,'th');
      th.scope='row';
      th.setAttribute('role','rowheader');
      const alias=add(th,'div',undefined,'alias');
      symbol(alias,row.alias);
      add(alias,'span',row.alias);
      const metric=add(cell(),'div',undefined,'metric');
      const meter=add(metric,'div',undefined,'meter');
      meter.setAttribute('aria-hidden','true');
      add(meter,'i').style.width=100*value/(best||1)+'%';
      const score=add(metric,'span',points(value));
      if(value>=10000000000) score.className='large';
      for (const key of ['signups','likes','views']) {
        const td=cell();
        add(td,'span',print(row[key])).dataset.total=row[key];
        const word=row[key]===1 ? key.slice(0,-1) : key;
        add(td,'span',' '+word,'kind').setAttribute('aria-hidden','true');
      }
    });
    fit();
    el('#notice').textContent='Standings updated. '+el('#stamp').textContent+'.';
  }

  let busy=false, last='', nextCheck=0;
  const hour=60*60*1000;
  el('#how').onclick=()=>{
    el('#rules').hidden=!el('#rules').hidden;
    el('#how').setAttribute('aria-expanded',String(!el('#rules').hidden));
  };
  async function read() {
    const res=await fetch(endpoint,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:AbortSignal.timeout(12000)});
    if (!res.ok) throw Error();
    return res.json();
  }
  async function refresh() {
    if (busy) return;
    busy=true;
    const now=Date.now();
    // Collect at :05 UTC and refresh open live boards at :07 UTC.
    const offset=7*60000;
    nextCheck=online ? (Math.floor((now-offset)/hour)+1)*hour+offset : now+hour;
    try {
      const next=validate(await read());
      const key=JSON.stringify(next);
      if (key!==last) render(next);
      last=key;
    } catch {
      last='';
      render(null);
    } finally {
      busy=false;
      schedule();
    }
  }
  let timer;
  function schedule() {
    clearTimeout(timer);
    if (!document.hidden) timer=setTimeout(refresh,Math.max(0,nextCheck-Date.now()));
  }
  ridge();
  el('#message').textContent='Loading standings…';
  refresh();
  document.addEventListener('visibilitychange',schedule);
})();
