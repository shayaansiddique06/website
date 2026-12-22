(function () {
  if (!window.fetch || !window.URLSearchParams || !document.documentElement.classList) return;
  var d = document, root = d.documentElement;
  root.classList.add("js");

  var STATES = { "joined": 1, "check-email": 1, "slow-down": 1, "try-again": 1 };

  // Tags from the link, cut to length: no control characters, and never half of a character pair.
  function clip(v, n) {
    return (v || "").replace(/[\u0000-\u001f\u007f]/g, "").slice(0, n).replace(/[\ud800-\udbff]$/, "");
  }
  function refHost() {
    try {
      var h = new URL(d.referrer).hostname;
      return h && h !== location.hostname ? h.slice(0, 120) : "";
    } catch (e) { return ""; }
  }
  // Where this browser's first visit came from, as the cookie script noted it (site/consent.js,
  // "mr-first"). It notes nothing where analytics is off, and then nothing about it is sent.
  function firstVisit() {
    var o = null;
    ["localStorage", "sessionStorage"].some(function (name) {
      try { o = JSON.parse(window[name].getItem("mr-first")); } catch (e) { o = null; }
      return o && typeof o.l === "string";
    });
    if (!o || typeof o.l !== "string") o = {};
    var str = function (v, n) { return typeof v === "string" ? clip(v, n) : ""; };
    return {
      first_utm_source: str(o.s, 80),
      first_utm_medium: str(o.m, 80),
      first_utm_campaign: str(o.c, 120),
      first_ref_host: str(o.r, 120),
      first_landing_page: str(o.l, 200),
      first_seen_ms: typeof o.t === "number" && isFinite(o.t) ? Math.round(o.t) : null,
      signup_page: clip(location.pathname, 200)
    };
  }
  // A random key made for one signup, so that the optional answer given after it can be kept with it
  // and nobody else can write one. "" where the browser cannot make one: then nothing is asked.
  function newKey() {
    try {
      var b = window.crypto.getRandomValues(new Uint8Array(16));
      b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
      return [].map.call(b, function (n) { return (n < 16 ? "0" : "") + n.toString(16); }).join("")
        .replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-");
    } catch (e) { return ""; }
  }
  // Where the visitor came from, kept with the signup: the linking site's hostname and any utm tags.
  var q = new URLSearchParams(location.search);
  var meta = {
    source: "yolo",
    ref_host: refHost(),
    utm_source: clip(q.get("utm_source"), 80),
    utm_medium: clip(q.get("utm_medium"), 80),
    utm_campaign: clip(q.get("utm_campaign"), 120)
  };

  d.addEventListener("DOMContentLoaded", function () {
    // These anchors are how a plain form post reports back when scripts are off. With scripts on
    // they mean nothing, so a copied link shows the page as usual.
    if (STATES[location.hash.slice(1)] && history.replaceState) {
      try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {}
    }
    function text(id) { var el = d.getElementById(id); return el ? el.textContent : ""; }
    var MSG = { invalid: text("check-email"), rate: text("slow-down"), failed: text("try-again") };

    // One optional question, asked only once the address is saved. Nothing here can undo or hold up
    // the signup: an answer that does not go through says so and leaves the page as it was.
    function ask(form, key) {
      var box = form.parentNode.querySelector("[data-ask]");
      var thanks = form.parentNode.querySelector("[data-ask-thanks]");
      if (!box || !thanks || !key) return;
      var error = box.querySelector("[data-ask-error]");
      var sending = false;
      box.addEventListener("click", function (e) {
        var b = e.target.closest ? e.target.closest("button") : null;
        if (!b) return;
        // Skip works at any time, also while an answer is on its way.
        if (b.hasAttribute("data-ask-skip")) {
          box.hidden = true;
          var joined = form.parentNode.querySelector(".state--done");
          if (joined) joined.focus();
          return;
        }
        if (sending) return;
        sending = true;
        error.hidden = true;
        b.setAttribute("aria-busy", "true");
        var ctl = window.AbortController ? new AbortController() : null;
        var timer = setTimeout(function () { if (ctl) ctl.abort(); }, 10000);
        fetch(form.action, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ action: "answer", key: key, agent: b.getAttribute("data-answer") }),
          credentials: "omit",
          signal: ctl ? ctl.signal : undefined
        }).then(function (res) {
          if (!res.ok) throw new Error("not saved");
          if (box.hidden) return;
          box.hidden = true;
          thanks.hidden = false;
          thanks.focus();
        }).catch(function () {
          error.hidden = false;
        }).then(function () {
          clearTimeout(timer);
          sending = false;
          b.removeAttribute("aria-busy");
        });
      });
      box.hidden = false;
    }

    function done(form, email, key) {
      // Count the signup in Google Analytics, but only when it is running: the cookie notice
      // (site/consent.js) decides that. The address itself is never sent.
      if (typeof window.gtag === "function") {
        try { window.gtag("event", "sign_up", { method: "yolo_waitlist" }); } catch (e) {}
      }
      // The Reddit tag is only here when advertising is on. It is told that someone joined, not who.
      // The waitlist answers a bot or a repeat address the same way as a new one, so a filled hidden
      // field is left out and one browser counts once.
      if (typeof window.rdt === "function" && !form.elements.comment.value) {
        var told = false;
        try { told = localStorage.getItem("mr-rdt-signup") === "1"; localStorage.setItem("mr-rdt-signup", "1"); } catch (e) {}
        if (!told) try { window.rdt("track", "SignUp"); } catch (e) {}
      }
      [].forEach.call(d.querySelectorAll("[data-email]"), function (el) {
        var b = d.createElement("b");
        b.textContent = email;
        el.textContent = "";
        el.appendChild(b);
      });
      // Both forms turn into the same message. Only the one that was used should be announced.
      [].forEach.call(d.querySelectorAll(".state--done"), function (el) {
        if (el.parentNode !== form.parentNode) el.removeAttribute("role");
      });
      root.setAttribute("data-joined", "");
      var box = form.parentNode.querySelector(".state--done");
      if (box) box.focus();
      try { ask(form, key); } catch (e) {}
    }

    [].forEach.call(d.querySelectorAll("[data-copy]"), function (button) {
      button.addEventListener("click", function () {
        var url = button.getAttribute("data-copy");
        // No clipboard access: put the link on the page as text that one click selects.
        function show() {
          var link = d.createElement("span");
          link.className = "copyable";
          link.tabIndex = -1;
          link.textContent = url;
          button.parentNode.replaceChild(link, button);
          link.focus();
          // Selected as it arrives, so the copy keys work and the highlight shows where focus is.
          var sel = window.getSelection && window.getSelection();
          if (sel && sel.selectAllChildren) sel.selectAllChildren(link);
        }
        if (!navigator.clipboard) { show(); return; }
        navigator.clipboard.writeText(url).then(
          function () { button.textContent = button.getAttribute("data-copied"); },
          show
        );
      });
    });

    [].forEach.call(d.querySelectorAll("form.join"), function (form) {
      var input = form.elements.email;
      var button = form.querySelector("button");
      var err = form.querySelector(".join__err");
      var busy = false;
      form.noValidate = true;

      function fail(message, field) {
        err.textContent = message;
        err.hidden = false;
        if (field) { input.setAttribute("aria-invalid", "true"); input.focus(); }
      }
      function clear() {
        err.hidden = true;
        err.textContent = "";
        input.removeAttribute("aria-invalid");
      }
      input.addEventListener("input", function () { if (!err.hidden) clear(); });
      var another = form.parentNode.querySelector("[data-add-another]");
      if (another) another.addEventListener("click", function (e) {
        e.preventDefault();
        location.reload();
      });

      form.addEventListener("submit", function (e) {
        e.preventDefault();
        if (busy) return;
        clear();
        // Addresses pasted from chat apps can carry characters nobody can see.
        var email = input.value.replace(/^[\s\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]+|[\s\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]+$/g, "");
        if (!email) { fail("Enter your email address to join the waitlist.", true); return; }
        if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { fail(MSG.invalid, true); return; }
        var domain = email.slice(email.lastIndexOf("@") + 1);
        var suggestedDomain = domain.replace(/\.(?:con|cmo|ocm)$/i, ".com");
        if (suggestedDomain !== domain) {
          fail("Did you mean @" + suggestedDomain + "? Check your email address and try again.", true);
          return;
        }

        busy = true;
        button.setAttribute("aria-busy", "true");
        var label = button.textContent;
        button.style.minWidth = button.offsetWidth + "px";
        button.textContent = button.getAttribute("data-busy") || label;
        var ctl = window.AbortController ? new AbortController() : null;
        var timer = setTimeout(function () { if (ctl) ctl.abort(); }, 15000);
        var body = { email: email, comment: form.elements.comment.value };
        for (var k in meta) body[k] = meta[k];
        var first = firstVisit();
        for (var f in first) body[f] = first[f];
        var key = newKey();
        if (key) body.answer_key = key;

        fetch(form.action, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
          credentials: "omit",
          signal: ctl ? ctl.signal : undefined
        }).then(function (res) {
          return res.json().catch(function () { return {}; }).then(function (data) {
            if (res.ok && data.ok) return done(form, email, key);
            if (res.status === 422 && data.error === "invalid_email_domain") {
              return fail("We couldn’t find a mail server for " + domain + ". Check the spelling or use another email address.", true);
            }
            if (res.status === 422) return fail(MSG.invalid, true);
            if (res.status === 503 && data.error === "email_domain_unavailable") {
              return fail("We couldn’t check your email domain right now. Try again in a moment.");
            }
            if (res.status === 429) return fail(MSG.rate);
            fail(MSG.failed);
          });
        }).catch(function () {
          fail(MSG.failed);
        }).then(function () {
          clearTimeout(timer);
          busy = false;
          button.removeAttribute("aria-busy");
          button.textContent = label;
          button.style.minWidth = "";
        });
      });
    });
  });
})();
