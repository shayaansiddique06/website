/* Cookie choice, Google measurement and first-visit attribution.
   The same mr-consent entry is used by the Ploy pages on this domain.
   "granted" is analytics-only, including choices from the old notice. */
(function () {
  var GA_ID = "G-88P2GVMZCQ";
  var ADS_ID = "AW-18648666610";
  var script = document.currentScript;
  var ployPage = !!script && script.hasAttribute("data-ploy-page");
  var region = window.mrPrivacyRegion;
  var optIn = ployPage ? script.dataset.optIn !== "0" : !region || region.optIn !== false;
  var globalPrivacy = navigator.globalPrivacyControl === true ||
    (ployPage ? script.dataset.gpc === "1" : region && region.gpc === true);
  var googleOn = false;
  // Automated browser checks are not visitors. Add ?mr_debug=1 to test Google measurement.
  var automated = navigator.webdriver === true && !/[?&]mr_debug=1(?:&|$)/.test(location.search);
  var formPage = ployPage && /^\/(enterprise|contact)\/?$/.test(location.pathname);
  var formQuery = formPage ? new URLSearchParams(location.search) : null;
  var formQA = formPage && (navigator.webdriver === true || formQuery.get("mr_debug") === "1" || formQuery.get("utm_medium") === "test" || ["release-qa", "ploy-audit"].includes(formQuery.get("utm_source")));
  var formPageParams = {};
  if (formPage) {
    const campaign = new URLSearchParams();
    for (const key of ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "gclid", "gbraid", "wbraid"]) {
      const value = formQuery.get(key);
      if (value && value.length <= 300 && !/@|%40|[\r\n]/i.test(value)) campaign.set(key, value);
    }
    const suffix = campaign.toString();
    formPageParams.page_location = location.origin + location.pathname.replace(/\/$/, "") + (suffix ? "?" + suffix : "");
    window.mrFormCampaignLocation = formPageParams.page_location;
    formPageParams.page_referrer = "";
    try { formPageParams.page_referrer = new URL(document.referrer).origin; } catch (e) {}
  }
  var KEY = "mr-consent", COOKIE = "mr-privacy";
  var activeChoice;

  function read() {
    try {
      var c = document.cookie.match(/(?:^|;\s*)mr-privacy=(all|granted|denied)(?:;|$)/);
      if (c) return c[1];
      var v = localStorage.getItem(KEY);
      return ["all", "granted", "denied"].includes(v) ? v : null;
    } catch (e) { return null; }
  }
  function save(v) { try { localStorage.setItem(KEY, v); } catch (e) {} }
  function effective(v) { return globalPrivacy ? "denied" : v || (optIn ? "denied" : "all"); }
  function remember(v) {
    // A preference cookie lets the proxy honor the choice before it sends headers.
    // "default" does not grant consent if the visitor later enters an opt-in region.
    try {
      if (globalPrivacy) document.cookie = "mr-gpc=1; Path=/; SameSite=Lax; Secure";
      else document.cookie = "mr-gpc=; Path=/; Max-Age=0; SameSite=Lax; Secure";
      if (v || (!optIn && !globalPrivacy)) {
        document.cookie = COOKIE + "=" + (v || "default") + "; Path=/; Max-Age=15552000; SameSite=Lax; Secure";
      }
    } catch (e) {}
  }
  function googleConsent(granted) {
    var state = granted ? "granted" : "denied";
    return { analytics_storage: state, ad_storage: state, ad_user_data: state, ad_personalization: state };
  }
  window.dataLayer = window.dataLayer || [];
  window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
  window.gtag("consent", "default", googleConsent(false));
  window.gtag("set", "ads_data_redaction", true);

  /* Reddit tag, on the YOLO pages only: a page visit here and "SignUp" from site/waitlist.js once
     someone joins. It follows the advertising choice and never gets the email address. */
  var REDDIT_ID = "a2_k87darykcln7", redditOn = false;
  function redditTag(ads) {
    if (!ads) {
      var host = location.hostname.replace(/^www\./, "");
      document.cookie.split(";").forEach(function (cookie) {
        var name = cookie.split("=")[0].trim();
        if (!/^_rdt_/.test(name)) return;
        ["", "; domain=" + location.hostname, "; domain=." + host].forEach(function (domain) {
          document.cookie = name + "=; Max-Age=0; path=/" + domain;
        });
      });
      try { localStorage.removeItem("mr-rdt-signup"); } catch (e) {}
      if (redditOn) location.reload();
      return;
    }
    if (redditOn || ployPage || navigator.webdriver === true && !/[?&]mr_debug=1(?:&|$)/.test(location.search)) return;
    if (!/^\/(?:software\/)?yolo\/?(?:index\.html)?$/.test(location.pathname)) return;
    redditOn = true;
    var rdt = window.rdt = window.rdt || function () {
      if (rdt.sendEvent) rdt.sendEvent.apply(rdt, arguments); else rdt.callQueue.push(arguments);
    };
    rdt.callQueue = rdt.callQueue || [];
    rdt("init", REDDIT_ID);
    rdt("track", "PageVisit");
    var tag = document.createElement("script");
    tag.async = true;
    tag.src = "https://www.redditstatic.com/ads/pixel.js?pixel_id=" + REDDIT_ID;
    document.head.appendChild(tag);
  }

  function applyChoice(value) {
    var ads = value === "all";
    var analytics = value === "all" || value === "granted";
    redditTag(ads);
    if (ployPage) {
      window.mrPloyAnalytics = analytics;
      var p = (window.ploy = window.ploy || []);
      var choice = analytics ? { analytics: true, ads: ads } : "denied";
      if (typeof p.consent === "function") p.consent(choice);
      else if (typeof p.push === "function") p.push(["consent", choice]);
    }
    // The GA4 destination is linked to Ads. Both must stay off when advertising
    // is declined, including GPC. In opt-in regions use basic Consent Mode v2.
    window["ga-disable-" + GA_ID] = !ads || formQA;
    if (!ads) {
      try { localStorage.removeItem("_gcl_ls"); } catch (e) {}
      var host = location.hostname.replace(/^www\./, "");
      document.cookie.split(";").forEach(function (cookie) {
        var name = cookie.split("=")[0].trim();
        if (!/^(?:_ga(?:_|$)|_gcl(?:_|$)|_gac(?:_|$))/.test(name)) return;
        ["", "; domain=" + location.hostname, "; domain=." + host].forEach(function (domain) {
          document.cookie = name + "=; Max-Age=0; path=/" + domain;
        });
      });
      // A loaded Google tag can send an Ads ping even with denied consent.
      // End that document instead of sending an advertising consent ping.
      if (googleOn) location.reload();
      return;
    }
    if (googleOn || automated || formQA) return;
    googleOn = true;
    window.gtag("consent", "update", googleConsent(true));
    window.gtag("js", new Date());
    if (formPage) {
      window.gtag("set", formPageParams);
      window.gtag("config", GA_ID, formPageParams);
      window.gtag("config", ADS_ID, formPageParams);
    } else {
      window.gtag("config", GA_ID);
      window.gtag("config", ADS_ID);
    }
    var tag = document.createElement("script");
    tag.async = true;
    tag.src = "https://www.googletagmanager.com/gtag/js?id=" + GA_ID;
    document.head.appendChild(tag);
  }

  if (ployPage) document.addEventListener("mr:lead-accepted", function (event) {
    // The audited forms emit one GA lead only after verified storage, never from this legacy bridge.
    if (formPage || !googleOn || activeChoice !== "all" || !event.detail || !event.detail.formName) return;
    var params = { send_to: GA_ID, form_name: event.detail.formName };
    if (new URLSearchParams(location.search).get("mr_debug") === "1") params.debug_mode = true;
    window.gtag("event", "generate_lead", params);
  });

  /* First visit: the tagged link's source, medium and campaign, the linking site's host name, the
     first page seen here and when. Kept in this browser under "mr-first" and never replaced, so a
     later visit does not overwrite it; it leaves the browser only with a YOLO waitlist signup
     (site/waitlist.js sends it) or an Enterprise request (mrVisit below). It is kept for 90 days,
     only where analytics may run. */
  var FIRST = "mr-first", FIRST_MS = 90 * 864e5;
  function box(name) { try { return window[name] || null; } catch (e) { return null; } }
  function firstRead(name) {
    try {
      var o = JSON.parse(box(name).getItem(FIRST)), age = Date.now() - (o && o.t);
      return o && typeof o.l === "string" && age >= -864e5 && age < FIRST_MS ? o : null;
    } catch (e) { return null; }
  }
  function firstPut(name, o) { try { box(name).setItem(FIRST, JSON.stringify(o)); } catch (e) {} }
  function firstDrop(name) { try { box(name).removeItem(FIRST); } catch (e) {} }
  // Tags from the link, cut to length: no control characters, and never half of a character pair.
  function cut(v, n) {
    return (v || "").replace(/[\u0000-\u001f\u007f]/g, "").slice(0, n).replace(/[\ud800-\udbff]$/, "");
  }
  function firstVisit(v) {
    if (v === "denied") { firstDrop("localStorage"); firstDrop("sessionStorage"); return; }
    var o = firstRead("localStorage") || firstRead("sessionStorage");
    if (!o) {
      var q = {}, host = "", page = location.pathname;
      try { q = new URLSearchParams(location.search); } catch (e) { q = { get: function () { return ""; } }; }
      try {
        var r = new URL(document.referrer), bare = function (h) { return h.replace(/^www\./, ""); };
        // Arriving from another page of this site with nothing noted yet means the visit began on
        // a page that does not note it (such as one Ploy serves here): that page counts as the first.
        if (bare(r.hostname) === bare(location.hostname)) page = r.pathname;
        else host = r.hostname;
      } catch (e) {}
      o = {
        s: cut(q.get("utm_source"), 80), m: cut(q.get("utm_medium"), 80), c: cut(q.get("utm_campaign"), 120),
        k: cut(q.get("utm_term"), 120), n: cut(q.get("utm_content"), 120),
        r: host.slice(0, 120), l: cut(page, 200), t: Date.now()
      };
    }
    firstPut("localStorage", o);
    firstDrop("sessionStorage");
  }

  /* This visit: the pages opened in order, the linking site, campaign tags and Google's ad click ID.
     Kept in this browser under "mr-visit", only where analytics may run (the click ID only where
     advertising may too). A visit ends after 30 minutes without a page; the click ID is kept for
     90 days. It leaves the browser only with an Enterprise request: the form reads mrVisit(). */
  var VISIT = "mr-visit", IDLE_MS = 18e5;
  function visitRead() {
    try {
      var o = JSON.parse(localStorage.getItem(VISIT));
      return o && Array.isArray(o.p) && typeof o.a === "number" ? o : null;
    } catch (e) { return null; }
  }
  function visitNote(v) {
    try {
      if (v === "denied") { localStorage.removeItem(VISIT); return; }
      var now = Date.now(), old = visitRead(), q = new URLSearchParams(location.search), o, g, host = "", from = "";
      try {
        var ref = new URL(document.referrer), bare = function (h) { return h.replace(/^www\./, ""); };
        if (bare(ref.hostname) === bare(location.hostname)) from = ref.pathname; else host = ref.hostname;
      } catch (e) {}
      ["gclid", "gbraid", "wbraid"].forEach(function (k) {
        if (!g && q.get(k)) g = { k: k, v: cut(q.get(k), 300), t: now };
      });
      var tagged = !!g || ["utm_source", "utm_medium", "utm_campaign"].some(function (k) { return q.get(k); });
      var fresh = !old || now - old.a > IDLE_MS || now < old.a - 6e4 ||
        (tagged && old.q !== location.search.slice(0, 300));
      o = fresh ? {
        t: now, p: from ? [cut(from, 120)] : [], q: tagged ? location.search.slice(0, 300) : "", r: host.slice(0, 120),
        s: cut(q.get("utm_source"), 80), m: cut(q.get("utm_medium"), 80), c: cut(q.get("utm_campaign"), 120),
        k: cut(q.get("utm_term"), 120), n: cut(q.get("utm_content"), 120)
      } : old;
      o.g = g || (old && old.g);
      if (v !== "all" || !o.g || now - o.g.t > FIRST_MS) delete o.g;
      if (v !== "all") o.q = "";
      var page = cut(location.pathname, 120);
      if (o.p[o.p.length - 1] !== page) o.p.push(page);
      if (o.p.length > 20) o.p.splice(1, o.p.length - 20);
      o.a = now;
      localStorage.setItem(VISIT, JSON.stringify(o));
    } catch (e) {}
  }
  function device() {
    var ua = navigator.userAgent;
    if (/iPad|Tablet|Android(?!.*Mobile)/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "tablet";
    return /Mobi|iPhone|Android/i.test(ua) ? "phone" : "computer";
  }
  // Null where analytics is off. "from" is the last page before Enterprise, or "" when there was none.
  window.mrVisit = function () {
    var o = activeChoice && activeChoice !== "denied" ? visitRead() : null;
    if (!o) return null;
    var first = firstRead("localStorage") || {}, secs = Math.max(0, Math.round((Date.now() - o.t) / 1000));
    var from = o.p.filter(function (p) { return !/^\/enterprise\/?$/.test(p); }).pop() || "";
    var all = {
      pages_viewed: o.p.join(" > "),
      link_site: o.r, utm_source: o.s, utm_medium: o.m, utm_campaign: o.c, utm_term: o.k, utm_content: o.n,
      ad_click_id: activeChoice === "all" && o.g ? o.g.k + ": " + o.g.v : "",
      device_type: device(),
      time_to_send: (secs >= 60 ? Math.floor(secs / 60) + " min " : "") + (secs % 60) + " s",
      first_page: first.l,
      first_visit_on: first.t ? new Date(first.t).toISOString().slice(0, 10) : "",
      first_link_site: first.r,
      first_campaign: [first.s, first.m, first.c, first.k, first.n].filter(Boolean).join(" / ")
    }, fields = {};
    for (var k in all) if (all[k]) fields[k] = String(all[k]);
    return { from: from, fields: fields };
  };

  /* Clicks through to Enterprise from the pages in this repo, sent to Google Analytics where it may
     run. Pages Ploy serves send the same event themselves (src/lib/lead-source.ts there). */
  var NAMES = { "/": "Homepage", "/yolo": "YOLO", "/careers": "Careers", "/fellowship": "Fellowship", "/privacy": "Privacy", "/terms": "Terms" };
  function enterpriseClick(event) {
    if (!googleOn || activeChoice !== "all" || (event.type === "auxclick" && event.button !== 1)) return;
    var link = event.target && event.target.closest && event.target.closest("a[href]");
    if (!link || link.hostname !== location.hostname || !/^\/enterprise\/?$/.test(link.pathname)) return;
    var path = location.pathname.replace(/\/+$/, "") || "/";
    window.gtag("event", "enterprise_form_click", {
      send_to: GA_ID,
      came_from: NAMES[path] || path.slice(0, 100),
      came_from_path: path,
      goes_to: /^#(contact|briefing)$/.test(link.hash) ? "form" : "page",
      link_place: link.closest("nav") || (link.closest("header") && !link.closest("main")) ? "menu" : link.closest("footer") ? "footer" : "page",
      link_text: (link.textContent || "").replace(/\s+/g, " ").trim().slice(0, 80)
    });
  }
  if (!ployPage) {
    document.addEventListener("click", enterpriseClick, true);
    document.addEventListener("auxclick", enterpriseClick, true);
  }

  function update(v) {
    activeChoice = effective(v);
    remember(v);
    firstVisit(activeChoice);
    visitNote(activeChoice);
    applyChoice(activeChoice);
  }
  /* No banner or pop-up on any page (the owner, 2026-12-21). Where the law asks for a yes first,
     tracking simply stays off. The one on/off control is on the privacy page. */
  function privacyControl() {
    var box = document.getElementById("mr-privacy-control");
    if (!box) return;
    var on = activeChoice === "all";
    var text = document.createElement("span");
    text.textContent = globalPrivacy
      ? "Your browser sends Global Privacy Control, so analytics and advertising are off."
      : on ? "Analytics and advertising are on in this browser."
      : activeChoice === "granted" ? "Advertising is off in this browser. Site analytics are on."
      : "Analytics and advertising are off in this browser.";
    box.replaceChildren(text);
    if (globalPrivacy) return;
    (on ? ["Turn off"] : activeChoice === "granted" ? ["Turn off analytics", "Turn on both"] : ["Turn on"]).forEach(function (label) {
      var button = document.createElement("button");
      button.type = "button";
      button.textContent = label;
      button.addEventListener("click", function () {
        var v = label.indexOf("Turn off") === 0 ? "denied" : "all";
        save(v);
        update(v);
        privacyControl();
        box.querySelector("button")?.focus();
      });
      box.append(" ", button);
    });
  }
  window.addEventListener("pageshow", function (event) {
    if (event.persisted && effective(read()) !== activeChoice) location.reload();
  });
  window.addEventListener("storage", function (event) {
    if (event.key === KEY && effective(read()) !== activeChoice) location.reload();
  });
  update(read());
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", privacyControl);
  else privacyControl();
})();
