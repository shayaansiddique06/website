"""Builds the YOLO waitlist page and its remove-me page from the parts in this folder.

    python3 yolo-src/build.py                      writes yolo/index.html, yolo/leave/index.html, yolo/favicon.png
    python3 yolo-src/build.py /tmp/preview/yolo    writes a copy somewhere else (serve its parent folder to look at it)
    python3 yolo-src/build.py --og=http://localhost:8765/yolo/
                                                   also redraws yolo/og.png from a served copy (needs node and playwright)

The words are in copy.py, the look in page.css, and the markup in body.html and head.html.
The production build also updates the shared waitlist form on /software/yolo/.
Each standalone page names its script by hash in its Content-Security-Policy tag.
"""
import json, re, sys, os, base64, hashlib, shutil, importlib.util, html, subprocess
from textwrap import indent
W=os.path.dirname(os.path.abspath(__file__))+'/'
SITE=os.path.abspath(W+'../yolo')   # the served folder; the fonts live there and are not rebuilt
ENDPOINT='https://dhwpmfcxmvignksdsssk.supabase.co/functions/v1/waitlist'
ORIGIN='https://dhwpmfcxmvignksdsssk.supabase.co'
R=lambda n: open(W+n,encoding='utf-8').read()
# the mark: two angle brackets, each its own path so it can move on its own
MARK='<svg class="mk" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path class="mk__l" d="M9.5 5.5 3 12l6.5 6.5"/><path class="mk__r" d="M14.5 5.5 21 12l-6.5 6.5"/></svg>'
# one bracket at a time, on a box cut close to it: for the places where the mark opens around something
MARK_L='<svg class="mk" viewBox="1.5 4 9.5 16" aria-hidden="true" focusable="false"><path class="mk__l" d="M9.5 5.5 3 12l6.5 6.5"/></svg>'
MARK_R='<svg class="mk" viewBox="13 4 9.5 16" aria-hidden="true" focusable="false"><path class="mk__r" d="M14.5 5.5 21 12l-6.5 6.5"/></svg>'
spec=importlib.util.spec_from_file_location('copy_',W+'copy.py'); c=importlib.util.module_from_spec(spec); spec.loader.exec_module(c)

def tidy_svg(t):
    def tidy(m):
        s=m.group(0)
        s=re.sub(r'(\d\.\d*?[1-9])0+(?=[^\d])',r'\1',s)
        s=re.sub(r'(\d)\.0+(?=[^\d])',r'\1',s)
        return s
    return re.sub(r'<svg.*?</svg>',tidy,t,flags=re.S)

# ---- keyframes for each moment in the demo
# Each moment is written as --at:<how>-<percent of the loop>. How it arrives:
#   at  fades up a few pixels (rows and labels)
#   on  cuts in at once and stays (YOLO's answer takes the place of the question; the row under it carries the fade)
#   ty  is printed from the left in steps, like a terminal line
#   bb  a chat bubble, growing from its own corner
#   sl  shuts in from the right (the block)
EASE='animation-timing-function: cubic-bezier(.2, .7, .2, 1);'
HOW={
  'at': lambda a: '0%%, %g%% { opacity: 0; transform: translateY(5px); %s } %g%%, 95%% { opacity: 1; transform: none; } 98%%, 100%% { opacity: 0; transform: none; }'%(a,EASE,a+1.75),
  'on': lambda a: '0%%, %g%% { opacity: 0; } %g%%, 100%% { opacity: 1; }'%(a-.01,a),
  'ty': lambda a: '0%%, %g%% { opacity: 0; clip-path: inset(-2px 100%% -2px 0); } %g%% { opacity: 1; clip-path: inset(-2px 100%% -2px 0); animation-timing-function: steps(18, end); } %g%%, 95%% { opacity: 1; clip-path: inset(-2px -12px -2px 0); } 98%%, 100%% { opacity: 0; clip-path: inset(-2px -12px -2px 0); }'%(a-.01,a,a+1.6),
  'bb': lambda a: '0%%, %g%% { opacity: 0; transform: translateY(6px) scale(.96); %s } %g%%, 95%% { opacity: 1; transform: none; } 98%%, 100%% { opacity: 0; transform: none; }'%(a,EASE,a+1.75),
  'sl': lambda a: '0%%, %g%% { opacity: 0; transform: translateX(12px); animation-timing-function: cubic-bezier(.3, 1, .3, 1); } %g%%, 95%% { opacity: 1; transform: none; } 98%%, 100%% { opacity: 0; transform: none; }'%(a,a+1.1),
}
# What the mark's two brackets do around a word, written as --cl:<what>-<percent of the loop>.
# One set of keyframes serves both brackets: --d is -1 on the left one and 1 on the right one.
#   clamp they come up on either side of the word, wait, and close on it (a blocked file)
#   free  they come up on either side of the word, then let go of it (a decision left to you)
IN='animation-timing-function: cubic-bezier(.2, .7, .2, 1);'
SNAP='animation-timing-function: cubic-bezier(.6, 0, .9, .4);'
CL={
  'clamp': lambda a: ('0%%, %g%% { opacity: 0; transform: translateX(calc(var(--d) * 6px)); %s } '
                     '%g%%, %g%% { opacity: 1; transform: none; %s } '
                     '%g%% { opacity: 1; transform: translateX(calc(var(--d) * -4px)); } '
                     '%g%%, 100%% { opacity: 0; transform: translateX(calc(var(--d) * -4px)); }')%(a-3.4,IN,a-1.8,a-.6,SNAP,a,a+1.8),
  'free': lambda a: ('0%%, %g%% { opacity: 0; transform: translateX(calc(var(--d) * 6px)); %s } '
                     '%g%%, %g%% { opacity: 1; transform: none; %s } '
                     '%g%%, 100%% { opacity: 0; transform: translateX(calc(var(--d) * 9px)); }')%(a-2.6,IN,a-1,a,IN,a+2.2),
}
def keyframes(css, body):
    ats=sorted(set((h,int(x)) for h,x in re.findall(r'--at:([a-z]+)-(\d+)',body)), key=lambda p:(p[1],p[0]))
    out=['@keyframes %s-%02d { %s }'%(h,a,HOW[h](a)) for h,a in ats]
    cls=sorted(set((h,int(x)) for h,x in re.findall(r'--cl:([a-z]+)-(\d+)',body)), key=lambda p:(p[1],p[0]))
    out+=['@keyframes %s-%02d { %s }'%(h,a,CL[h](a)) for h,a in cls]
    return css.replace('{{KEYFRAMES}}','\n'.join(out))

# words in their own windows, so a line can rise into place word by word
def words(s):
    return ' '.join('<span class="w" aria-hidden="true" style="--i:%d"><span>%s</span></span>'%(i,w) for i,w in enumerate(s.split(' ')))

def steps():
    out=[]
    for i,(label,line,sentence,aria) in enumerate(c.STEPS,1):
        out.append('''            <div class="dstep dstep--%d" style="--i:%d">
              <input class="demo__r" type="radio" name="demo" id="demo-%d" aria-label="%s">
              <label class="dstep__body" for="demo-%d"><i>%s</i><b>%s</b><span>%s</span></label>
              <label class="dstep__off" for="demo-auto"></label>
            </div>'''%(i,i-1,i,aria,i,label,line,sentence))
    return '\n'.join(out)

def agent_defs():
    # The logo symbols of part-agents.html, with their licence, for the closing "Works with" screen:
    # one copy of the logos for both pages that show them.
    s=R('part-agents.html')
    a=s.index('<!-- Icons from LobeHub'); b=s.index('</svg>', s.index('<defs>'))+len('</svg>')
    return s[a:b]

def signup(*, endpoint=ENDPOINT, preview=False, software=False):
    again = '/software/yolo/' if software else '/yolo/'
    values = {
        '{{ENDPOINT}}': endpoint,
        '{{RETURN_FIELD}}': '\n    <input type="hidden" name="return_page" value="software-yolo">' if software else '',
        '{{MARK}}': MARK,
        '{{SUCCESS_HEADING}}': c.SUCCESS_HEADING,
        '{{SUCCESS_BODY}}': c.SUCCESS_BODY,
        '{{SUCCESS_MORE}}': c.SUCCESS_MORE.format(again=again),
        '{{ASK_QUESTION}}': c.ASK_QUESTION,
        '{{ASK_NOTE}}': c.ASK_NOTE,
        '{{ASK_CHOICES}}': '\n'.join('      <button class="agentq__choice" type="button" data-answer="%s">%s</button>' % pair for pair in c.ASK_CHOICES),
        '{{ASK_FAILED}}': c.ASK_FAILED,
        '{{ASK_SKIP}}': c.ASK_SKIP,
        '{{ASK_THANKS}}': c.ASK_THANKS,
        # on /yolo/ only
        '{{JOINED_TEAM_NOTE}}': '' if software else '\n  <p class="teamnote teamnote--joined">%s</p>' % c.JOINED_TEAM_NOTE,
        '{{ERROR_INVALID}}': c.ERROR_INVALID,
        '{{ERROR_RATE}}': c.ERROR_RATE,
        '{{ERROR_FAILED}}': c.ERROR_FAILED,
        '{{FORM_NOTE}}': '<p class="facts">By joining you agree to be emailed about YOLO. <a class="ulink" href="/privacy/">Privacy</a></p>',
    }
    if preview:
        values.update({
            '{{SUCCESS_HEADING}}': 'Test signup complete.',
            '{{SUCCESS_BODY}}': 'The preview accepted the form. To join the waitlist today, use the live site.',
            '{{SUCCESS_MORE}}': '<a class="ulink" href="https://www.millenniumresearch.ai/yolo/">Join on the live site</a>',
            '{{FORM_NOTE}}': '<p class="facts">Preview only · Test signups stay on this Mac.</p>',
        })
    markup = R('part-signup.html').rstrip()
    for token, value in values.items():
        assert token in markup, token
        markup = markup.replace(token, value)
    return markup

def update_software_signup():
    path = W + '../software/yolo/index.html'
    page_text = R('../software/yolo/index.html')
    start = '          <!-- Shared waitlist form: start -->'
    end = '          <!-- Shared waitlist form: end -->'
    assert page_text.count(start) == page_text.count(end) == 1
    before, rest = page_text.split(start, 1)
    _, after = rest.split(end, 1)
    updated = before + start + '\n' + indent(signup(software=True), ' ' * 10) + '\n' + end + after
    fingerprint = hashlib.sha256(R('../site/waitlist.js').encode('utf-8')).hexdigest()[:12]
    updated, count = re.subn(r'/site/waitlist\.js\?v=[0-9a-f]+', f'/site/waitlist.js?v={fingerprint}', updated)
    assert count == 1
    if updated != page_text:
        with open(path, 'w', encoding='utf-8') as output:
            output.write(updated)

def ld_json():
    """Structured data for search engines and AI agents, from the same words as the page's meta tags."""
    data={"@context":"https://schema.org","@type":"SoftwareApplication","name":"YOLO","alternateName":"YOLO for Mac",
          "url":"https://www.millenniumresearch.ai/yolo/","description":c.META_DESCRIPTION,
          "applicationCategory":"DeveloperApplication","operatingSystem":"macOS 14 or later","processorRequirements":"Apple silicon",
          "image":"https://www.millenniumresearch.ai/yolo/og.png",
          "offers":{"@type":"Offer","name":"YOLO for Mac, free version","price":"0","priceCurrency":"USD",
                    "description":c.PRICE_NOTE+". Join the waitlist."},
          "publisher":{"@type":"Organization","@id":"https://www.millenniumresearch.ai/#organization","name":"Millennium Research","url":"https://www.millenniumresearch.ai/"}}
    return json.dumps(data,ensure_ascii=False).replace('</','<\\/')

def page(*, preview=False):
    endpoint = '/yolo/preview-signup' if preview else ENDPOINT
    origin = "'self'" if preview else ORIGIN
    body=R('body.html')
    mb=''.join('    '+l+'\n' for l in open(W+'part-mb.html',encoding='utf-8').read().rstrip('\n').split('\n'))
    closing_line=('            <p class="get__line rv" style="--i:4">%s</p>\n'%c.CLOSING_LINE) if c.CLOSING_LINE else ''
    rep={
      '{{HOOK}}':html.escape(c.PRODUCT_NAME),
      '{{TAGLINE}}':html.escape(c.TAGLINE),'{{HERO_LINE}}':html.escape(c.HERO_LINE),'{{HERO_PROMISE}}':html.escape(c.HERO_PROMISE),'{{SESSION_LEAD}}':html.escape(c.SESSION_LEAD),'{{PRICE_NOTE}}':html.escape(c.PRICE_NOTE),'{{VALUE}}':html.escape(c.VALUE),'{{REQUIREMENTS}}':c.REQUIREMENTS,
      '{{SIGNUP}}':indent(signup(endpoint=endpoint, preview=preview), ' ' * 12),
      '{{STAGE_LABEL}}':html.escape(c.STAGE_LABEL,quote=True),'{{DEMO_OVERVIEW}}':c.DEMO_OVERVIEW,
      '{{MB}}':mb,'{{STEPS}}':steps(),'{{AGENTS}}':R('part-agents.html').strip(),
      '{{TEAM_NOTE}}':c.TEAM_NOTE,
      '{{SPENDING_TITLE}}':c.SPENDING_TITLE,
      '{{SCANNER_TITLE}}':c.SCANNER_TITLE,
      '{{UNDO_TITLE}}':c.UNDO_TITLE,
      '{{CLOSING_HEADING}}':words(c.CLOSING_HEADING),'{{CLOSING_PLAIN}}':html.escape(c.CLOSING_HEADING,quote=True),
      '{{CLOSING_LINE}}':closing_line,
      '{{MARK}}':MARK,'{{MARK_L}}':MARK_L,'{{MARK_R}}':MARK_R,
    }
    # The simple page (a proposal, 2026-12-11) drops the tagline, the value line, Works with and the
    # closing waitlist; their keys are left out on purpose, every other key must still be found, so a
    # typo in body.html is still caught.
    dropped={'{{TAGLINE}}','{{VALUE}}','{{AGENTS}}','{{CLOSING_HEADING}}','{{CLOSING_PLAIN}}','{{CLOSING_LINE}}'}
    for k,v in rep.items():
        if k in dropped:
            assert k not in body, k
            continue
        assert k in body, k
        body=body.replace(k,v)
    script=R('script.js').rstrip()+'\n\n'+R('../site/waitlist.js').strip()
    assert '</script' not in script
    digest="sha256-"+base64.b64encode(hashlib.sha256(script.encode('utf-8')).digest()).decode()
    head=R('head.html')
    for k,v in {'{{SCRIPT}}':script,'{{SCRIPT_HASH}}':digest,'{{ENDPOINT_ORIGIN}}':origin,
                '{{FORM_ORIGINS}}':"'self'" if preview else f"'self' {origin}",
                '{{META_TITLE}}':html.escape(c.META_TITLE,quote=True),'{{META_DESCRIPTION}}':html.escape(c.META_DESCRIPTION,quote=True),
                '{{OG_ALT}}':html.escape(c.OG_ALT,quote=True),'{{LD_JSON}}':ld_json()}.items():
        assert k in head, k
        head=head.replace(k,v)
    css=keyframes(R('page.css'),body)+R('agents.css')
    defs=open(W+'part-defs.html',encoding='utf-8').read()
    # keep only the symbols this page uses
    used=set(re.findall(r'href="#([a-z-]+)"',body))
    defs=re.sub(r'      <symbol id="([a-z-]+)".*?</symbol>\n', lambda m: m.group(0) if m.group(1) in used else '', defs, flags=re.S)
    out=head+css+'  </style>\n</head>\n<body>\n'+defs+'\n'+body
    out=tidy_svg(out)
    assert '{{' not in out, re.findall(r'\{\{[A-Z_]+\}\}',out)
    return out, digest

def leave_page():
    t=R('leave.html')
    script=R('leave.js').strip().replace('{{ENDPOINT}}',ENDPOINT)
    assert '</script' not in script
    digest="sha256-"+base64.b64encode(hashlib.sha256(script.encode('utf-8')).digest()).decode()
    rep={'{{SCRIPT}}':script,'{{SCRIPT_HASH}}':digest,'{{ENDPOINT_ORIGIN}}':ORIGIN,'{{MARK}}':MARK,
         '{{LEAVE_TITLE}}':c.LEAVE_TITLE,'{{LEAVE_HEADING}}':c.LEAVE_HEADING,'{{LEAVE_BODY}}':c.LEAVE_BODY,'{{LEAVE_BUTTON}}':c.LEAVE_BUTTON,
         '{{LEAVE_FAILED}}':c.LEAVE_FAILED,'{{LEAVE_DONE_HEADING}}':c.LEAVE_DONE_HEADING,'{{LEAVE_DONE}}':c.LEAVE_DONE,
         '{{LEAVE_MISSING_HEADING}}':c.LEAVE_MISSING_HEADING,'{{LEAVE_MISSING}}':c.LEAVE_MISSING,'{{LEAVE_PLAIN}}':c.LEAVE_PLAIN}
    for k,v in rep.items():
        assert k in t, k
        t=t.replace(k,v)
    t=tidy_svg(t)
    assert '{{' not in t, re.findall(r'\{\{[A-Z_]+\}\}',t)
    return t

if __name__ == "__main__":
    ARGS=[a for a in sys.argv[1:] if not a.startswith('--')]
    OUT=os.path.abspath(ARGS[0]) if ARGS else SITE
    # the share image is drawn from a served copy of the page: --og=http://localhost:PORT/yolo/
    OG=next((a.split('=',1)[1] for a in sys.argv[1:] if a.startswith('--og=')),'')
    os.makedirs(OUT+'/leave',exist_ok=True)
    out,digest=page()
    open(OUT+'/index.html','w',encoding='utf-8').write(out)
    # a copy built somewhere else gets the fonts too, so it can be looked at
    if OUT!=SITE: shutil.copytree(SITE+'/fonts', OUT+'/fonts', dirs_exist_ok=True)
    shutil.copyfile(W+'favicon.png', OUT+'/favicon.png')
    lv=leave_page()
    open(OUT+'/leave/index.html','w',encoding='utf-8').write(lv)
    if OUT==SITE:
        update_software_signup()
    # the share image is drawn from the page that was just written, so it needs that page to be served
    if OG:
        r=subprocess.run(['node', W+'og.js', OG, OUT+'/og.png'], capture_output=True, text=True)
        print((r.stdout or r.stderr).strip()[:300])
    print(OUT+'/index.html', len(out.encode()), 'bytes', digest)
    print(OUT+'/leave/index.html', len(lv.encode()), 'bytes')
    if OG and r.returncode: sys.exit('The share image was not drawn. Is the page being served at '+OG+' ?')
