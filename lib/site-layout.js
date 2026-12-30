// Ploy supplies static HTML and hydrates the same navigation and cards with React.
// Keep the two representations together until the changes live in the upstream templates.
export const REVISION = "20261229b";
export const EDITED = "2026-12-29";
const MODULE_DIR = "/_ploy_static/_astro/";
const VERSIONED_DIR = "/_ploy_static/" + REVISION + "/_astro/";
// Pages still open during a rollout may request lazy imports under the old prefix.
const PREVIOUS_DIR = "/_ploy_static/20261229a/_astro/";

export function originalModule(path) {
  const prefix = path.startsWith(VERSIONED_DIR) ? VERSIONED_DIR : PREVIOUS_DIR;
  if (!path.startsWith(prefix)) return null;
  const file = path.slice(prefix.length);
  return /^[\w.-]+\.js$/.test(file) ? MODULE_DIR + file : null;
}

const TEAM = ["ai-agent-governance", "claude-code-managed-settings", "mcp-security", "ai-coding-agent-spending-limits"];
const JOIN = ["gemini-cli-yolo-mode", "copilot-yolo-mode", "cursor-yolo-mode", "agent-permission-rules"];

function guideLine(path, updated) {
  if (!/^\/guides\/[\w-]+$/.test(path)) return "";
  const slug = path.split("/").pop();
  const cta = JOIN.includes(slug) ? '<a href="/yolo/#join">Join the YOLO waitlist</a>'
    : slug === "ai-coding-agent-spending-limits" ? '<a href="/enterprise">See Enterprise</a>' : "";
  return '<div class="mr-guide-line"><span>By Millennium Research <time datetime="' + updated +
    '">Updated ' + updated + '</time></span>' + cta + '</div>';
}

function dated(text) {
  // Keep a newer upstream edit when Ploy republishes a page.
  return text.replace(/("dateModified"\s*:\s*"|^updated:\s*)(\d{4}-\d\d-\d\d)(?:T[\d:.+Z-]+)?/gm,
    (all, key, date) => date < EDITED ? key + EDITED : all);
}

export function layoutDocument(text, path) {
  if (path === "/auth.md" || path === "/agents.md" || path === "/llms.txt") return text;
  text = dated(text);
  if (/^\/guides\/[\w-]+\.md$/.test(path) && !text.includes("By Millennium Research · Updated ")) {
    const date = text.match(/^updated:\s*(\d{4}-\d\d-\d\d)/m)?.[1] || EDITED;
    text = text.replace(/^# .+$/m, title => title + "\n\nBy Millennium Research · Updated " + date);
  }
  return text;
}

export function layoutPage(html, path) {
  html = dated(html);
  const date = html.match(/"dateModified"\s*:\s*"(\d{4}-\d\d-\d\d)/)?.[1] || EDITED;
  // Version the entire relative module graph, including the renderer, as a unit.
  html = html.replace(/((?:component-url|renderer-url|src|href)=")\/_ploy_static\/_astro\/([\w.-]+\.js)"/g,
    (_, attr, file) => attr + VERSIONED_DIR + file + '"');
  html = html.replace(/(<nav aria-label="Main">)([\s\S]*?)(<\/nav><\/header>)/, (_, start, links, end) => {
    if (!links.includes('href="/guides"')) links = links.replace(/<a [^>]*>Careers<\/a>/,
      '<a href="/guides">Guides</a><a href="/#research">Research</a>$&');
    return start + links + end.replace("</header>", guideLine(path, date) + "</header>");
  });
  html = html.replace(/(<nav class="mr-footer__legal"[^>]*>)([\s\S]*?)(<\/nav>)/, (_, start, links, end) => {
    if (!links.includes('href="/security"')) links += '<a href="/security">Security</a>';
    if (!links.includes("/privacy/#cookies")) links += '<a href="/privacy/#cookies">Cookie choice</a>';
    return start + links + end;
  });
  if (path === "/guides") {
    html = html.replace(/<article\b[^>]*>[\s\S]*?<\/article>/g, card => {
      if (!TEAM.some(slug => card.includes('href="/guides/' + slug + '"'))) return card;
      return card.replace(/href="(?:https:\/\/www\.millenniumresearch\.ai)?\/yolo\/"([^>]*)>See (?:<!-- -->)?YOLO</g,
        'href="/enterprise"$1>See <!-- -->Enterprise<');
    });
  }
  if (path === "/enterprise" || path === "/contact") {
    html = html.replace(/<body\b[^>]*>/, '$&<a class="mr-skip" href="#main-content">Skip to content</a>');
  }
  return html.replace("</head>", '<link rel="stylesheet" href="/site/guide-layout.css?v=' + REVISION + '"></head>');
}

// Layout islands get the same server-rendered byline and links. Use the original
// module's JSX runtime so these updates never load another copy of React.
export function layoutModule(js, path) {
  const jsx = js.match(/import\{j as (\w+)[,}]/)?.[1];
  if (!jsx) return js;
  if (path.includes("/site-masthead.") && js.includes("mr-masthead__name")) {
    js = js.replace('{label:"Careers",href:', '{label:"Guides",href:"/guides"},{label:"Research",href:"/#research"},{label:"Careers",href:')
      .replace(/(\w+\.jsx\("a",\{href:[^}]*\}\/terms\/\x60,children:"Terms"\}\))/,
        '$1,' + jsx + '.jsx("a",{href:"/security",children:"Security"}),' +
        jsx + '.jsx("a",{href:"/privacy/#cookies",children:"Cookie choice"})');
    // The byline is static within a guide. Ploy does not supply it as a prop.
    const tail = 'const mrLine=document.querySelector(".mr-guide-line");' +
      'function mrGuideLine(){if(!mrLine)return null;const t=mrLine.querySelector("time"),a=mrLine.querySelector("a"),h=' + jsx + ';' +
      'return h.jsxs("div",{className:"mr-guide-line",children:[h.jsxs("span",{children:["By Millennium Research ",h.jsx("time",{dateTime:t.dateTime,children:t.textContent})]}),' +
      'a&&h.jsx("a",{href:a.getAttribute("href"),children:a.textContent})]})}';
    js = js.replace(/("aria-label":"Main",children:.*?\}\))\]\}\)\}/,
      '$1,' + jsx + '.jsx(mrGuideLine,{})]})}');
    return js + "\n" + tail;
  }
  if (js.includes('children:["See ",') && js.includes('aria-label":"Move between guides')) {
    // Resolve each card against its own group. The selected card's group is
    // different for hidden cards and during keyboard navigation.
    js = js.replace(/(\w+)\.flatMap\((\w+)=>\2\.guides\),\[/,
      '$1.flatMap($2=>$2.guides),mrGroup=guide=>$1.find(group=>group.guides.includes(guide)),[');
    if (js.includes('mrGroup=guide')) {
      const guide = js.match(/href:(\w+)\.href,tabIndex:[^}]+?children:"Read this guide"/)?.[1];
      if (guide) js = js.replace(/href:\w+\.productHref,tabIndex:/, 'href:mrGroup(' + guide + ').productHref,tabIndex:')
        .replace(/children:\["See ",\w+\.product\]/, 'children:["See ",mrGroup(' + guide + ').product]');
    }
  }
  if (js.includes('We use your submission to respond to you.')) {
    js = js.replace('"We use your submission to respond to you."',
      jsx + '.jsxs(' + jsx + '.Fragment,{children:["We use your submission to respond to you. ",' +
      jsx + '.jsx("a",{href:"/privacy/",className:"underline underline-offset-4",children:"Privacy policy."})]})');
  }
  return js;
}
