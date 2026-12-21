/* Cookie choice and Google Analytics for millenniumresearch.ai.

   Visitors whose browser is set to a European time zone (the EU, EEA, UK and Switzerland, plus a
   few neighbours, which errs on the side of asking) see a small notice, and Google Analytics loads
   only after they accept. Everyone else gets analytics with no notice, as no law there asks for one.
   Anyone can change their choice with a link marked data-cookie-choice (on /privacy/#cookies).

   The choice is kept in this browser under "mr-consent". The Enterprise and Contact pages, which
   Ploy serves on this same domain, read the same entry, so a visitor is only asked once.

   It also notes where this browser's first visit came from (see firstVisit below), so a YOLO
   waitlist signup can say so even when the visitor joins on a later page or a later day. */
(function () {
  var GA_ID = "G-88P2GVMZCQ";
  var KEY = "mr-consent";
  var EXTRA = ["Asia/Nicosia", "Asia/Famagusta", "Atlantic/Reykjavik", "Atlantic/Canary", "Atlantic/Madeira",
    "Atlantic/Azores", "Atlantic/Faroe", "Indian/Reunion", "Indian/Mayotte", "America/Guadeloupe",
    "America/Martinique", "America/Cayenne", "America/Marigot", "America/St_Barthelemy", "Arctic/Longyearbyen"];

  var tz = "";
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) {}
  var mustAsk = !tz || tz === "UTC" || /^(Europe|Etc)\//.test(tz) || EXTRA.indexOf(tz) !== -1;

  function read() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function save(v) { try { localStorage.setItem(KEY, v); } catch (e) {} }

  function loadAnalytics() {
    if (window.__mrAnalytics) return;
    window.__mrAnalytics = true;
    window["ga-disable-" + GA_ID] = false;
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag("js", new Date());
    window.gtag("config", GA_ID);
    var s = document.createElement("script");
    s.async = true;
    s.src = "https://www.googletagmanager.com/gtag/js?id=" + GA_ID;
    document.head.appendChild(s);
  }

  function stopAnalytics() {
    window["ga-disable-" + GA_ID] = true;
    var host = location.hostname.replace(/^www\./, "");
    document.cookie.split(";").forEach(function (c) {
      var name = c.split("=")[0].trim();
      if (!/^_ga/.test(name)) return;
      ["", "; domain=" + location.hostname, "; domain=." + host].forEach(function (d) {
        document.cookie = name + "=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/" + d;
      });
    });
  }

  /* First visit: the tagged link's source, medium and campaign, the linking site's host name, the
     first page seen here and when. Kept in this browser under "mr-first" and never replaced, so a
     later visit does not overwrite it; it leaves the browser only with a YOLO waitlist signup
     (site/waitlist.js sends it). It is kept for 90 days where analytics may run (the same rule as
     above); where we must ask first and the visitor has not accepted, only until the tab closes. */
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
  function firstVisit() {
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
    var v = read();
    if (v === "granted" || (!v && !mustAsk)) { firstPut("localStorage", o); firstDrop("sessionStorage"); }
    else { firstPut("sessionStorage", o); firstDrop("localStorage"); }
  }
  firstVisit();

  function choose(v) {
    save(v);
    firstVisit();
    if (v === "granted") loadAnalytics(); else stopAnalytics();
    var b = document.getElementById("mr-consent");
    if (b) b.parentNode.removeChild(b);
  }

  function showNotice() {
    if (document.getElementById("mr-consent")) return;
    if (!document.getElementById("mr-consent-style")) {
      var st = document.createElement("style");
      st.id = "mr-consent-style";
      st.textContent =
        "#mr-consent{position:fixed;left:16px;bottom:16px;z-index:2147483000;max-width:21rem;" +
        "display:flex;flex-wrap:wrap;align-items:center;gap:8px 10px;padding:12px 14px;" +
        "background:Canvas;color:CanvasText;border:1px solid rgba(128,128,128,.45);" +
        "font:inherit;font-size:14px;line-height:1.4;box-shadow:0 6px 24px rgba(0,0,0,.12)}" +
        "#mr-consent p{margin:0;flex:1 1 100%}" +
        "#mr-consent a{color:inherit;text-decoration:underline;text-underline-offset:2px}" +
        "#mr-consent button{font:inherit;font-size:14px;padding:5px 14px;background:transparent;" +
        "color:inherit;border:1px solid currentColor;border-radius:0;cursor:pointer}" +
        "#mr-consent button:hover,#mr-consent button:focus-visible{background:CanvasText;color:Canvas}" +
        "@media (max-width:480px){#mr-consent{left:12px;right:12px;bottom:12px;max-width:none}}";
      document.head.appendChild(st);
    }
    var b = document.createElement("div");
    b.id = "mr-consent";
    b.setAttribute("role", "region");
    b.setAttribute("aria-label", "Cookie choice");
    b.innerHTML =
      '<p>May we use Google Analytics cookies to count visits? <a href="/privacy/#cookies">Privacy</a></p>' +
      '<button type="button" data-v="granted">Accept</button>' +
      '<button type="button" data-v="denied">Decline</button>';
    b.addEventListener("click", function (e) {
      var v = e.target && e.target.getAttribute && e.target.getAttribute("data-v");
      if (v) choose(v);
    });
    document.body.appendChild(b);
  }

  function start() {
    var v = read();
    if (v === "granted" || (!v && !mustAsk)) loadAnalytics();
    else if (!v) showNotice();

    var links = document.querySelectorAll("[data-cookie-choice]");
    for (var i = 0; i < links.length; i++) {
      links[i].addEventListener("click", function (e) { e.preventDefault(); showNotice(); });
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
