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
  var KEY = "mr-consent", COOKIE = "mr-privacy";
  var trigger, activeChoice;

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

  function applyChoice(value) {
    var ads = value === "all";
    var analytics = value === "all" || value === "granted";
    if (ployPage) {
      var p = (window.ploy = window.ploy || []);
      var choice = analytics ? { analytics: true, ads: ads } : "denied";
      if (typeof p.consent === "function") p.consent(choice);
      else if (typeof p.push === "function") p.push(["consent", choice]);
    }
    // The GA4 destination is linked to Ads. Both must stay off when advertising
    // is declined, including GPC. In opt-in regions use basic Consent Mode v2.
    window["ga-disable-" + GA_ID] = !ads;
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
    if (googleOn) return;
    googleOn = true;
    window.gtag("consent", "update", googleConsent(true));
    window.gtag("js", new Date());
    window.gtag("config", GA_ID);
    window.gtag("config", ADS_ID);
    var tag = document.createElement("script");
    tag.async = true;
    tag.src = "https://www.googletagmanager.com/gtag/js?id=" + GA_ID;
    document.head.appendChild(tag);
  }

  if (ployPage) document.addEventListener("mr:lead-accepted", function (event) {
    if (!googleOn || activeChoice !== "all" || !event.detail || !event.detail.formName) return;
    var params = { send_to: GA_ID, form_name: event.detail.formName };
    if (new URLSearchParams(location.search).get("mr_debug") === "1") params.debug_mode = true;
    window.gtag("event", "generate_lead", params);
  });

  /* First visit: the tagged link's source, medium and campaign, the linking site's host name, the
     first page seen here and when. Kept in this browser under "mr-first" and never replaced, so a
     later visit does not overwrite it; it leaves the browser only with a YOLO waitlist signup
     (site/waitlist.js sends it). It is kept for 90 days, only where analytics may run. */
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
        r: host.slice(0, 120), l: cut(page, 200), t: Date.now()
      };
    }
    firstPut("localStorage", o);
    firstDrop("sessionStorage");
  }

  function update(v) {
    activeChoice = effective(v);
    remember(v);
    firstVisit(activeChoice);
    applyChoice(activeChoice);
  }
  function closePanel() {
    document.getElementById("mr-consent")?.remove();
    if (trigger) { trigger.focus(); trigger = undefined; }
  }
  function choose(v) {
    save(v);
    update(v);
    document.getElementById("mr-privacy-notice")?.remove();
    closePanel();
  }
  function styles() {
    if (document.getElementById("mr-consent-style")) return;
    var st = document.createElement("style");
    st.id = "mr-consent-style";
    st.textContent =
      "#mr-privacy-notice{box-sizing:border-box;padding:5px 16px;font:13px/1.45 system-ui,sans-serif;text-align:center;background:Canvas;color:CanvasText;border-bottom:1px solid rgba(128,128,128,.35)}" +
      "#mr-consent{box-sizing:border-box;position:fixed;left:16px;bottom:16px;z-index:2147483000;max-width:min(25rem,calc(100vw - 32px));max-height:calc(100dvh - 32px);overflow:auto;" +
      "display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:12px 14px;background:Canvas;color:CanvasText;border:1px solid currentColor;" +
      "font:14px/1.45 system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.12)}" +
      "#mr-consent p{margin:0;flex:1 1 100%}#mr-consent a,#mr-privacy-notice a{color:inherit;text-decoration:underline;text-underline-offset:2px}" +
      "#mr-consent button{min-height:40px;font:inherit;padding:4px 9px;background:transparent;color:inherit;border:1px solid currentColor;cursor:pointer}" +
      "#mr-consent button:hover,#mr-consent button:focus-visible{background:CanvasText;color:Canvas}" +
      "@media (max-width:480px){#mr-consent{left:12px;right:12px;bottom:12px;max-width:none}}";
    document.head.appendChild(st);
  }
  function showNotice() {
    styles();
    var b = document.createElement("div");
    b.id = "mr-privacy-notice";
    b.setAttribute("role", "region");
    b.setAttribute("aria-label", "Privacy notice");
    b.innerHTML = (globalPrivacy ? "Your browser opted out of advertising." : "Google Analytics and Google Ads are on.") +
      ' <a href="/privacy/#cookies" data-cookie-choice>Your privacy choices</a>';
    var main = document.querySelector("main");
    if (main && main.parentNode === document.body) main.before(b);
    else document.body.prepend(b);
  }
  function showPanel() {
    if (document.getElementById("mr-consent")) return;
    styles();
    var b = document.createElement("div");
    b.id = "mr-consent";
    b.setAttribute("role", "region");
    b.setAttribute("aria-label", "Your privacy choices");
    var status = activeChoice === "all" ? "Analytics and advertising are on."
      : activeChoice === "granted" ? "Advertising is off. Site analytics are on where available."
      : "Optional analytics and advertising are off.";
    b.innerHTML = globalPrivacy
      ? '<p>Your browser has opted out of advertising. We keep the linked Google tags off and do not use Ploy to identify your visit. <a href="/privacy/#cookies">Privacy policy</a></p><button type="button" data-close>Close</button>'
      : '<p>' + (optIn && !read() ? 'May we use site analytics and Google tracking for analytics and advertising?' : status) +
        ' <a href="/privacy/#cookies">Privacy policy</a></p>' +
        '<button type="button" data-v="all">Accept all</button>' +
        '<button type="button" data-v="granted">' + (optIn ? "Site analytics only" : "Opt out of ads") + '</button>' +
        '<button type="button" data-v="denied">' + (optIn && !read() ? "Decline" : "Turn off both") + '</button>' +
        (trigger ? '<button type="button" data-close>Close</button>' : '');
    b.addEventListener("click", function (e) {
      var v = e.target.getAttribute("data-v");
      if (v) choose(v);
      else if (e.target.hasAttribute("data-close")) closePanel();
    });
    b.addEventListener("keydown", function (e) { if (e.key === "Escape" && trigger) closePanel(); });
    document.body.appendChild(b);
  }
  function privacyControls() {
    document.querySelectorAll("[data-cookie-choice]").forEach(function (link) {
      link.textContent = "Your privacy choices";
    });
    if (globalPrivacy || (!optIn && !read())) showNotice();
    else if (optIn && !read()) showPanel();
    if (location.pathname === "/privacy/" && location.hash === "#choices") showPanel();
  }
  document.addEventListener("click", function (event) {
    var link = event.target.closest?.("[data-cookie-choice]");
    if (!link || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    trigger = link;
    showPanel();
    document.querySelector("#mr-consent button")?.focus();
  });
  window.addEventListener("pageshow", function (event) {
    if (event.persisted && effective(read()) !== activeChoice) location.reload();
  });
  window.addEventListener("storage", function (event) {
    if (event.key === KEY && effective(read()) !== activeChoice) location.reload();
  });
  update(read());
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", privacyControls);
  else privacyControls();
})();
