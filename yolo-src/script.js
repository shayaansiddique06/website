(function () {
  if (!window.fetch || !window.URLSearchParams || !document.documentElement.classList) return;
  var d = document, root = d.documentElement;
  root.classList.add("js");
  // The page opens when the headline's typeface is in, or after a second without it. Until then
  // every animation waits at its start: see html.js:not(.lit) in the page's CSS.
  var openedAt = 0;
  function lit() { if (!openedAt) { openedAt = Date.now(); root.classList.add("lit"); } }
  setTimeout(lit, 1000);
  // Parts further down the page arrive as they come into view. Marked here, before anything is
  // drawn, and only where the browser can tell us what is in view; taken back if that ever fails.
  var io = "IntersectionObserver" in window;
  if (io) root.classList.add("rv");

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
    if (d.fonts && d.fonts.load) d.fonts.load('400 1em "IBM Plex Sans"').then(lit, lit); else lit();
    // These anchors are how a plain form post reports back when scripts are off. With scripts on
    // they mean nothing, so a copied link shows the page as usual.
    if (STATES[location.hash.slice(1)] && history.replaceState) {
      try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {}
    }
    function text(id) { var el = d.getElementById(id); return el ? el.textContent : ""; }
    var MSG = { invalid: text("check-email"), rate: text("slow-down"), failed: text("try-again") };

    function done(form, email) {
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

    // Choosing a caption with the mouse must not move the page. Left alone, the click would put
    // focus on the caption's hidden control, and a browser scrolls to whatever takes focus.
    [].forEach.call(d.querySelectorAll(".demo label[for]"), function (label) {
      label.addEventListener("click", function (e) {
        var radio = d.getElementById(label.htmlFor);
        if (radio) { e.preventDefault(); radio.checked = true; }
      });
    });
    // When the keyboard lands on one of those controls, bring what shows its focus ring into view:
    // the selected caption, or the picture for the whole session.
    [].forEach.call(d.querySelectorAll(".demo input[name=demo]"), function (radio) {
      radio.addEventListener("focus", function () {
        var stage = d.querySelector(".stage");
        var shown = radio.id === "demo-auto" ? stage : radio.parentNode;
        if (!shown || !shown.scrollIntoView) return;
        // The browser has just centred the caption's hidden control. If that pushed the top of the
        // picture off screen, rest the caption on the bottom edge so the picture stays with it.
        var caption = radio.classList.contains("demo__r");
        shown.scrollIntoView({ block: caption && stage && stage.getBoundingClientRect().top < 0 ? "end" : "nearest" });
      });
    });
    var heard = false;
    try {
      if (io) {
        var mark = d.getElementById("wordmark");
        var morph = mark.querySelector("animate");
        var motion = window.matchMedia("(prefers-reduced-motion: no-preference)");
        if (morph && morph.beginElement && motion.matches) {
          morph.setAttribute("from", d.getElementById("footer-round-o").getAttribute("d"));
          var outline = morph.parentNode;
          morph.setAttribute("to", outline.getAttribute("d"));
          mark.classList.add("can-morph");
          function finishMark() {
            if (!morph.parentNode) return;
            outline.setAttribute("d", morph.getAttribute("to"));
            outline.removeChild(morph);
            mark.classList.remove("can-morph");
          }
          morph.addEventListener("endEvent", finishMark);
          motion.addEventListener("change", function () {
            if (!motion.matches) finishMark();
          });
        }
        // A part that is already in view as the page loads (a tall screen) waits for the opening
        // to pass, so the captions never arrive before the picture above them. Only at the top of
        // the page: after a link to a section, or a reload further down, there is no opening in view.
        var arrive = function (el) {
          var wait = openedAt ? 1050 - (Date.now() - openedAt) : 1050;
          if (wait > 0 && !(window.pageYOffset > 0)) setTimeout(function () { arrive(el); }, wait);
          else {
            el.classList.add("in");
            if (el === mark && mark.classList.contains("can-morph")) {
              // Start on the same curve even before the first SVG animation sample.
              outline.setAttribute("d", morph.getAttribute("from"));
              morph.beginElement();
            }
          }
        };
        var seen = new IntersectionObserver(function (entries) {
          heard = true;
          entries.forEach(function (entry) {
            if (entry.isIntersecting) { arrive(entry.target); seen.unobserve(entry.target); }
          });
        }, { rootMargin: "0px 0px -8% 0px" });
        // The name at the foot of the page waits until nearly half of it is showing.
        var late = new IntersectionObserver(function (entries) {
          heard = true;
          entries.forEach(function (entry) {
            if (entry.intersectionRatio >= .45) { arrive(entry.target); late.unobserve(entry.target); }
          });
        }, { threshold: .45 });
        [].forEach.call(d.querySelectorAll("[data-rv]"), function (el) {
          (el.getAttribute("data-rv") === "late" ? late : seen).observe(el);
        });
      }
    } catch (e) { root.classList.remove("rv"); }
    // An observer reports once as soon as it starts watching. If a second after the first frame
    // neither has, nothing would ever arrive, so show everything.
    if (io && window.requestAnimationFrame) requestAnimationFrame(function () {
      setTimeout(function () { if (!heard) root.classList.remove("rv"); }, 1000);
    });
    // Rest the loop while the illustration is off screen.
    var demo = d.querySelector(".demo");
    if (demo && io) {
      try {
        new IntersectionObserver(function (entries) {
          demo.classList.toggle("is-away", !entries[entries.length - 1].isIntersecting);
        }).observe(demo);
      } catch (e) {}
    }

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

      form.addEventListener("submit", function (e) {
        e.preventDefault();
        if (busy) return;
        clear();
        // Addresses pasted from chat apps can carry characters nobody can see.
        var email = input.value.replace(/^[\s\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]+|[\s\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]+$/g, "");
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

        fetch(form.action, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
          credentials: "omit",
          signal: ctl ? ctl.signal : undefined
        }).then(function (res) {
          return res.json().catch(function () { return {}; }).then(function (data) {
            if (res.ok && data.ok) return done(form, email);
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
