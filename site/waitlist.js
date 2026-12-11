(function () {
  // The YOLO waitlist form on /software/yolo/. It joins the same list as /yolo/: the same endpoint,
  // the same JSON fields and the same messages as yolo-src/script.js and yolo-src/copy.py, which
  // stay the source of truth. Without scripts the form posts as a plain form and the endpoint sends
  // the browser to /yolo/ with the outcome.
  if (!window.fetch || !window.URLSearchParams) return;
  var d = document;
  var MSG = {
    invalid: "Check your email address for typos, including the part after @, and try again.",
    rate: "Too many attempts right now. Try again later.",
    failed: "Something went wrong. Try again in a moment."
  };
  function clip(v, n) {
    return (v || "").replace(/[\u0000-\u001f\u007f]/g, "").slice(0, n).replace(/[\ud800-\udbff]$/, "");
  }
  function refHost() {
    try {
      var h = new URL(d.referrer).hostname;
      return h && h !== location.hostname ? h.slice(0, 120) : "";
    } catch (e) { return ""; }
  }
  var q = new URLSearchParams(location.search);
  var meta = {
    source: "yolo",
    ref_host: refHost(),
    utm_source: clip(q.get("utm_source"), 80),
    utm_medium: clip(q.get("utm_medium"), 80),
    utm_campaign: clip(q.get("utm_campaign"), 120)
  };

  d.addEventListener("DOMContentLoaded", function () {
    var form = d.querySelector(".yolo-join form.join");
    if (!form) return;
    var box = form.parentNode.querySelector(".join__done");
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
    function done(email) {
      box.querySelector("[data-email]").textContent = email;
      form.hidden = true;
      box.hidden = false;
      box.focus();
    }
    input.addEventListener("input", function () { if (!err.hidden) clear(); });

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (busy) return;
      clear();
      // Addresses pasted from chat apps can carry characters nobody can see.
      var email = input.value.replace(/^[\s\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]+|[\s\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]+$/g, "");
      if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { fail(MSG.invalid, true); return; }
      var domain = email.slice(email.lastIndexOf("@") + 1);
      var suggested = domain.replace(/\.(?:con|cmo|ocm)$/i, ".com");
      if (suggested !== domain) {
        fail("Did you mean @" + suggested + "? Check your email address and try again.", true);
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

      fetch(form.action, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
        credentials: "omit",
        signal: ctl ? ctl.signal : undefined
      }).then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          if (res.ok && data.ok) return done(email);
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
})();
