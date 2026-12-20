/*
  Plays a Claude session inside a docs page: the person types, Claude runs tools and answers.
  build.py writes the markup; the steps come from the JSON in [data-cs-steps]:

    {"t":"user","s":"..."}                     typed into the input, then sent
    {"t":"tool","label":"Ran cart play","add":3,"del":1,"ms":900}
    {"t":"claude","s":"... **bold** `code` ..."}   streamed; paragraphs split on a blank line
    {"t":"idle"}                               Claude waits for the next message

  Chapters ({label, at, note}) become buttons that replay from step `at`. It starts when it
  scrolls into view. Under reduced motion docs.css drops the fades and blinking.
*/
(function () {
  function runs(text) {
    var out = [], re = /\*\*(.+?)\*\*|`([^`]+)`/g, last = 0, m;
    while ((m = re.exec(text))) {
      if (m.index > last) out.push(["span", text.slice(last, m.index)]);
      out.push(m[1] != null ? ["b", m[1]] : ["code", m[2]]);
      last = re.lastIndex;
    }
    if (last < text.length) out.push(["span", text.slice(last)]);
    return out;
  }

  function session(root) {
    var data = JSON.parse(root.querySelector("[data-cs-steps]").textContent);
    var seq = data.seq, chapters = data.chapters || [];
    var thread = root.querySelector(".cs-thread");
    var stepsBar = root.querySelector(".cs-steps");
    var note = root.querySelector(".cs-note");
    var input = root.querySelector(".cs-input");
    var typed = root.querySelector(".cs-typed");
    var caret = root.querySelector(".cs-caret");
    var typeMs = 12000 / (Number(root.dataset.wpm) || 110);
    var streamMs = 12000 / (Number(root.dataset.claudeWpm) || 420);
    var run = 0, timer = null;

    var sleep = function (ms) { return new Promise(function (r) { timer = setTimeout(r, ms); }); };
    var jitter = function (ms) { return ms * (0.75 + Math.random() * 0.5); };
    var bottom = function () { thread.scrollTop = thread.scrollHeight; };

    function setInput(text) { typed.textContent = text; input.classList.toggle("empty", !text); }
    function add(cls, tag) {
      var el = document.createElement(tag || "div");
      el.className = cls;
      thread.appendChild(el);
      requestAnimationFrame(function () { el.classList.add("in"); });
      return el;
    }

    function user(step) { var row = add("cs-user"); var b = document.createElement("div"); b.textContent = step.s; row.appendChild(b); }
    function tool(step) {
      var row = add("cs-tool");
      row.appendChild(document.createTextNode(step.label));
      if (step.add != null || step.del != null) {
        var diff = document.createElement("span"); diff.className = "cs-diff";
        if (step.add != null) { var a = document.createElement("span"); a.className = "cs-add"; a.textContent = "+" + step.add; diff.appendChild(a); }
        if (step.del != null) { var d = document.createElement("span"); d.className = "cs-del"; d.textContent = "-" + step.del; diff.appendChild(d); }
        row.appendChild(diff);
      }
    }
    function idle() { if (!thread.querySelector(".cs-idle")) add("cs-idle").textContent = "\u2733"; }

    async function claude(step, id, instant) {
      var msg = add("cs-msg");
      var paras = String(step.s).split("\n\n");
      for (var p = 0; p < paras.length; p++) {
        var para = document.createElement("p"); msg.appendChild(para);
        var parts = runs(paras[p]);
        for (var r = 0; r < parts.length; r++) {
          var el = document.createElement(parts[r][0]); para.appendChild(el);
          if (instant) { el.textContent = parts[r][1]; continue; }
          for (var c = 0; c < parts[r][1].length; c++) {
            if (id !== run) return;
            var ch = parts[r][1][c]; el.textContent += ch; bottom();
            await sleep(jitter(streamMs) + (/[.,]/.test(ch) ? streamMs * 1.6 : 0));
          }
        }
      }
    }

    function instant(step) {
      if (step.t === "user") user(step);
      else if (step.t === "tool") tool(step);
      else if (step.t === "claude") claude(step, run, true);
      else if (step.t === "idle") idle();
    }

    function mark(i) {
      var on = -1;
      chapters.forEach(function (c, n) { if (c.at <= i) on = n; });
      [].forEach.call(stepsBar.children, function (b, n) { b.classList.toggle("on", n === on); });
      note.innerHTML = on >= 0 ? chapters[on].note || "" : "";
    }

    async function play(from, to) {
      var id = ++run; clearTimeout(timer);
      thread.innerHTML = ""; setInput(""); caret.hidden = true;
      for (var j = 0; j < from; j++) instant(seq[j]);
      for (var i = from; i < to; i++) {
        if (id !== run) return;
        var step = seq[i]; mark(i);
        if (step.t === "user") {
          caret.hidden = false;
          for (var k = 1; k <= step.s.length; k++) {
            if (id !== run) return;
            setInput(step.s.slice(0, k)); await sleep(jitter(typeMs));
          }
          await sleep(320); caret.hidden = true; setInput(""); user(step); await sleep(560);
        } else if (step.t === "tool") { tool(step); await sleep(step.ms || 700); }
        else if (step.t === "claude") { await claude(step, id, false); await sleep(520); }
        else if (step.t === "idle") { idle(); caret.hidden = false; }
        bottom();
      }
    }

    chapters.forEach(function (c, n) {
      var b = document.createElement("button");
      b.type = "button"; b.className = "cs-step"; b.textContent = c.label;
      b.addEventListener("click", function () {
        var next = chapters[n + 1] ? chapters[n + 1].at : seq.length;
        play(c.at, next);
      });
      stepsBar.appendChild(b);
    });
    if (!chapters.length) stepsBar.hidden = true;
    root.querySelector(".cs-replay").addEventListener("click", function () { play(0, seq.length); });

    new IntersectionObserver(function (entries, obs) {
      if (entries[0].isIntersecting) { obs.disconnect(); play(0, seq.length); }
    }, { threshold: 0.25 }).observe(root);
  }

  function init() { document.querySelectorAll(".cs").forEach(session); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
