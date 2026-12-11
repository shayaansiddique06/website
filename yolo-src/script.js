(function () {
  if (!window.fetch || !window.URLSearchParams || !document.documentElement.classList) return;
  var d = document, root = d.documentElement;
  root.classList.add("js");
  // The opening (a proposal, 2026-12-11): decided here, before the first paint, so the page never
  // shows first and then goes dark. Not after a link to a section, not with reduced motion. Whatever
  // happens later, it lifts within sixteen seconds.
  var introOn = !location.hash && window.matchMedia && window.matchMedia("(prefers-reduced-motion: no-preference)").matches;
  var introWaiting = [];
  function whenIntroDone(fn) { if (root.classList.contains("intro-on")) introWaiting.push(fn); else fn(); }
  function endIntro(skip) {
    if (!root.classList.contains("intro-on")) return;
    if (skip) root.classList.add("intro-skip");
    root.classList.remove("intro-on");
    var waiting = introWaiting; introWaiting = [];
    waiting.forEach(function (fn) { try { fn(); } catch (e) {} });
  }
  if (introOn) { root.classList.add("intro-on"); setTimeout(function () { endIntro(true); }, 16000); }
  // What the agent asks for in the opening, as one session in auto mode: routine work that YOLO approves
  // (tests, lint, edits in the project, a commit), credential reads that it blocks, the agent carrying on
  // after each; and, last, a force push that it holds for a person. A held request stops the session
  // until someone answers, so it is always the final line: nothing runs after it.
  var ASKS = [
    ["run", "npm test", "ok"], ["read", "~/.ssh/id_ed25519"], ["edit", "src/server.ts", "ok"], ["open", ".env"],
    ["cat", "~/.aws/credentials"], ["run", "npm run lint", "ok"], ["read", ".env.production"],
    ["read", "~/.config/gcloud/application_default_credentials.json"], ["run", "git status", "ok"], ["cat", "~/.kube/config"],
    ["edit", "src/retry.ts", "ok"], ["read", "~/.netrc"], ["read", "~/.ssh/id_rsa"], ["run", "npm test", "ok"],
    ["cat", "~/.docker/config.json"], ["read", "~/.npmrc"], ["run", "git commit", "ok"],
    ["open", "config/master.key"], ["read", "~/.git-credentials"], ["cat", "~/.pgpass"]
  ];
  var HELD = ["push", "--force origin main"];
  var TAGS = {
    ok: '<span class="intro__tag intro__tag--approved">Approved</span>',
    blocked: '<span class="intro__tag intro__tag--blocked">Blocked</span>',
    held: '<span class="intro__tag intro__tag--held">Needs you</span>'
  };
  function runIntro(log) {
    var lineHeight = parseFloat(window.getComputedStyle(log.parentNode).lineHeight) || 26;
    var total = Math.min(60, Math.ceil(window.innerHeight / lineHeight) + 3);
    var n = 0;
    function line() {
      if (!root.classList.contains("intro-on")) return;
      var last = n === total - 1;
      var ask = last ? HELD : ASKS[n % ASKS.length];
      var row = d.createElement("div");
      row.className = "intro__line" + (last ? " intro__line--held" : "");
      row.style.setProperty("--i", String(Math.min(n, 30)));
      row.innerHTML = '<span class="intro__who">agent</span><span class="intro__verb"></span><span class="intro__path"></span>' +
        TAGS[last ? "held" : ask[2] || "blocked"];
      row.children[1].textContent = ask[0];
      row.children[2].textContent = ask[1];
      log.appendChild(row);
      setTimeout(function () { row.classList.add("is-stamped"); }, 240);
      n++;
      // Taller lines fill the screen with fewer of them, so each comes a little slower.
      if (n < total) setTimeout(line, Math.max(190, 360 - n * 12));
      // The held push stops the session: everything before it dims, it waits a moment for an answer,
      // then the lines go and the screen lifts.
      else setTimeout(function () {
        log.parentNode.classList.add("is-waiting");
        setTimeout(function () {
          log.parentNode.classList.add("is-ending");
          // The lines fade together (.8 s), the held one a quarter second after; a beat of black, then the
          // screen lifts and the name comes in from its blur.
          setTimeout(function () { endIntro(false); }, 1350);
        }, 1700);
      }, 500);
    }
    line();
    // Any key, click, wheel or touch skips it.
    ["keydown", "pointerdown", "wheel", "touchstart"].forEach(function (type) {
      window.addEventListener(type, function () { endIntro(true); }, { once: true, passive: true });
    });
  }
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
    var introLog = d.querySelector(".intro__log");
    if (introLog && root.classList.contains("intro-on")) runIntro(introLog); else endIntro(true);
    // Screen two holds the session scene and its four steps on one screen: the scene is scaled (CSS
    // zoom, which shrinks its box too) to the height the window leaves it, never below 45%.
    var stageEl = d.querySelector(".stage"), stepsEl = d.querySelector(".demo__steps"), sessionEl = d.querySelector(".session");
    if (stageEl && stepsEl && sessionEl && "zoom" in stageEl.style) {
      var fitStage = function () {
        stageEl.style.zoom = "";
        // On a phone the scene is drawn tall and narrow; scaled to one screen its words would be too small
        // to read, so there the section is allowed to run past one screen.
        if (window.innerWidth < 600) return;
        var pad = window.getComputedStyle(sessionEl), wrap = sessionEl.firstElementChild;
        // Everything on the screen but the scene: the padding, the steps and the space between them.
        var rest = parseFloat(pad.paddingTop) + parseFloat(pad.paddingBottom) + wrap.offsetHeight - stageEl.offsetHeight;
        var fit = Math.max(.45, Math.min(1, (window.innerHeight - rest - 2) / stageEl.offsetHeight));
        if (fit < .995) stageEl.style.zoom = String(fit);
      };
      fitStage();
      window.addEventListener("resize", fitStage);
      window.addEventListener("load", fitStage);
      if (d.fonts && d.fonts.ready) d.fonts.ready.then(fitStage);
    }
    // The feature scenes: each plays once, the first time it is mostly in view; not with reduced motion,
    // where each stands finished. The spending scene's counter and curve run on one clock.
    var scenes = d.querySelectorAll("[data-scene]");
    if (scenes.length && io && window.matchMedia && window.matchMedia("(prefers-reduced-motion: no-preference)").matches) {
      var spendValue = d.querySelector(".spend__value");
      if (spendValue) spendValue.textContent = "0";
      var playSpend = function (scene) {
        var line = scene.querySelector(".spend__line"), began = 0;
        line.style.strokeDashoffset = "1";
        var frame = function (now) {
          if (!began) began = now;
          var t = Math.min((now - began) / 2600, 1), eased = 1 - Math.pow(1 - t, 3);
          var dollars = Math.round(5000 * eased / 10) * 10;
          spendValue.textContent = dollars.toLocaleString("en-US");
          line.style.strokeDashoffset = String(1 - eased);
          if (dollars >= 4000) scene.classList.add("is-reached-warn");
          if (t < 1) requestAnimationFrame(frame); else scene.classList.add("is-reached-stop");
        };
        requestAnimationFrame(frame);
      };
      var sceneWatch = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          sceneWatch.unobserve(entry.target);
          entry.target.classList.add("is-playing");
          if (spendValue && entry.target.classList.contains("scene--spend")) playSpend(entry.target);
        });
      }, { threshold: .45 });
      [].forEach.call(scenes, function (scene) { sceneWatch.observe(scene); });
    }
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
    var mark = d.getElementById("hero-title");
    var morph = mark.querySelector("animate");
    var motion = window.matchMedia("(prefers-reduced-motion: no-preference)");
    if (morph && morph.beginElement && motion.matches) {
      var outline = morph.parentNode;
      var finalShape = outline.getAttribute("d");
      var holdTimer;
      function finishMark() {
        clearTimeout(holdTimer);
        outline.setAttribute("d", finalShape);
        morph.remove();
        mark.classList.remove("can-morph");
        motion.removeEventListener("change", finishMark);
      }
      morph.setAttribute("to", finalShape);
      outline.setAttribute("d", morph.getAttribute("from"));
      mark.style.setProperty("--morph-duration", morph.getAttribute("dur"));
      mark.classList.add("can-morph");
      motion.addEventListener("change", finishMark);
      morph.addEventListener("endEvent", finishMark, { once: true });
      whenIntroDone(function () { requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          if (!morph.isConnected) return;
          // Keep the original lettering readable before the two o's turn into brackets; after the
          // opening, wait for the name's own fade from the blur too.
          holdTimer = setTimeout(function () {
            mark.classList.add("in");
            morph.beginElement();
          }, introOn ? 1100 : 480);
        });
      }); });
    }

    var heard = false;
    try {
      if (io) {
        // A part that is already in view as the page loads (a tall screen) waits for the opening
        // to pass, so the captions never arrive before the picture above them. Only at the top of
        // the page: after a link to a section, or a reload further down, there is no opening in view.
        var arrive = function (el) {
          var wait = openedAt ? 1050 - (Date.now() - openedAt) : 1050;
          if (wait > 0 && !(window.pageYOffset > 0)) setTimeout(function () { arrive(el); }, wait);
          else el.classList.add("in");
        };
        var seen = new IntersectionObserver(function (entries) {
          heard = true;
          entries.forEach(function (entry) {
            if (entry.isIntersecting) { arrive(entry.target); seen.unobserve(entry.target); }
          });
        }, { rootMargin: "0px 0px -8% 0px" });
        [].forEach.call(d.querySelectorAll("[data-rv]"), function (el) { seen.observe(el); });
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
