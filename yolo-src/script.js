(function () {
  if (!window.fetch || !window.URLSearchParams || !document.documentElement.classList) return;
  var d = document, root = d.documentElement;
  root.classList.add("js");
  // The background log plays once per browser. The headline and waitlist never wait for it.
  var INTRO_KEY = "yolo-intro-seen";
  var seenIntro = false;
  try { seenIntro = localStorage.getItem(INTRO_KEY) === "1"; } catch (e) {}
  var fromAd = /[?&](gclid|gbraid|wbraid|fbclid|msclkid|li_fat_id|ttclid|twclid|rdt_cid)=|[?&]utm_medium=(cpc|ppc|paid|paid[_-]?social|paidsocial|display|ads?)(&|$)/i.test(location.search);
  var introOn = !location.hash && !seenIntro && !fromAd && window.matchMedia && window.matchMedia("(prefers-reduced-motion: no-preference)").matches;
  if (introOn) { try { localStorage.setItem(INTRO_KEY, "1"); } catch (e) {} }
  function endIntro(skip) {
    if (!root.classList.contains("intro-on")) return;
    if (skip) root.classList.add("intro-skip");
    root.classList.remove("intro-on");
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

  d.addEventListener("DOMContentLoaded", function () {
    var introLog = d.querySelector(".intro__log");
    if (introLog && root.classList.contains("intro-on")) runIntro(introLog); else endIntro(true);
    // Screen two holds the session scene and its four steps on one screen: the scene is scaled (CSS
    // zoom, which shrinks its box too) to the height the window leaves it, never below 85%: smaller, its
    // smallest words drop under reading size (a tablet held sideways would reach 64%). Where 85% still runs
    // past one screen, the page stops snapping (class stage-tall), so the taller section scrolls freely.
    var stageEl = d.querySelector(".stage"), stepsEl = d.querySelector(".demo__steps"), sessionEl = d.querySelector(".session");
    if (stageEl && stepsEl && sessionEl && "zoom" in stageEl.style) {
      var fitStage = function () {
        stageEl.style.zoom = "";
        root.classList.remove("stage-tall");
        // On a phone the scene is drawn tall and narrow; scaled to one screen its words would be too small
        // to read, so there the section is allowed to run past one screen. The same wherever the scene is
        // stacked (below 860 wide, tablets held upright) and on a phone held sideways (a short window):
        // scaling to the height would shrink the words below reading size.
        if (window.innerWidth < 860 || window.innerHeight < 500) return;
        var pad = window.getComputedStyle(sessionEl), wrap = sessionEl.firstElementChild;
        // Everything on the screen but the scene: the padding, the steps and the space between them.
        var rest = parseFloat(pad.paddingTop) + parseFloat(pad.paddingBottom) + wrap.offsetHeight - stageEl.offsetHeight;
        var fit = Math.min(1, (window.innerHeight - rest - 2) / stageEl.offsetHeight);
        if (fit < .85) { fit = .85; root.classList.add("stage-tall"); }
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
      holdTimer = setTimeout(function () {
        if (!morph.isConnected) return;
        mark.classList.add("in");
        morph.beginElement();
      }, 480);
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
  });
})();


(function () {
  function initMenu() {
    var nav = document.querySelector('.nav');
    if (!nav) return;
    var toggle = nav.querySelector('.nav__toggle');
    var links = nav.querySelector('.nav__links');
    if (!toggle || !links) return;
    function setOpen(open, restoreFocus) {
      nav.toggleAttribute('data-menu-open', open);
      toggle.setAttribute('aria-expanded', String(open));
      if (restoreFocus) toggle.focus();
    }
    nav.setAttribute('data-menu-ready', '');
    toggle.addEventListener('click', function () { setOpen(toggle.getAttribute('aria-expanded') !== 'true'); });
    nav.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && nav.hasAttribute('data-menu-open')) {
        event.preventDefault();
        setOpen(false, true);
      } else if (event.key === 'ArrowDown' && event.target === toggle) {
        event.preventDefault();
        setOpen(true);
        links.querySelector('a').focus();
      }
    });
    document.addEventListener('click', function (event) {
      if (nav.hasAttribute('data-menu-open') && (!nav.contains(event.target) || links.contains(event.target))) setOpen(false);
    });
    window.addEventListener('resize', function () {
      if (nav.hasAttribute('data-menu-open') && !toggle.getClientRects().length) setOpen(false);
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initMenu);
  else initMenu();
})();
