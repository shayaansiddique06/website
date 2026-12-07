(function () {
  if (!window.fetch || !window.URLSearchParams) return;
  var d = document, root = d.documentElement;
  var ENDPOINT = "{{ENDPOINT}}";

  // The code in the link is the only thing that identifies the address. Take it out of the
  // address bar and the back/forward entry straight away, so it is not copied along with the
  // address or sent on as a referrer. It is kept with this history entry instead, so the page
  // still knows it after a reload or a trip away and back.
  var kept = history.state || {};
  var token = new URLSearchParams(location.search).get("t") || kept.t || "";
  var valid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(token);
  var removed = valid && kept.done === true && kept.t === token;
  function keep(state) { if (history.replaceState) history.replaceState(state, "", location.pathname); }
  keep(valid ? { t: token, done: removed } : null);
  root.setAttribute("data-state", !valid ? "missing" : removed ? "done" : "ready");

  d.addEventListener("DOMContentLoaded", function () {
    var button = d.querySelector("[data-remove]");
    var err = d.querySelector("[data-error]");
    var busy = false;
    if (!button) return;
    button.addEventListener("click", function () {
      if (busy) return;
      busy = true;
      err.hidden = true;
      button.setAttribute("aria-busy", "true");
      var ctl = window.AbortController ? new AbortController() : null;
      var timer = setTimeout(function () { if (ctl) ctl.abort(); }, 15000);
      fetch(ENDPOINT, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "leave", token: token }),
        credentials: "omit",
        signal: ctl ? ctl.signal : undefined
      }).then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          // Only the function's own answer counts, not any page that happens to say 200.
          if (!res.ok || !data || data.ok !== true) throw new Error("refused");
          keep({ t: token, done: true });
          root.setAttribute("data-state", "done");
          var box = d.querySelector('[data-when="done"]');
          if (box) box.focus();
        });
      }).catch(function () {
        err.hidden = false;
        // "You only had to ask once" is no longer true after a press that failed.
        var once = d.querySelector("[data-once]");
        if (once) once.parentNode.removeChild(once);
      }).then(function () {
        clearTimeout(timer);
        busy = false;
        button.removeAttribute("aria-busy");
      });
    });
  });
})();
