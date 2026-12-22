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
