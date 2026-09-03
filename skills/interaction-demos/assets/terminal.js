/*
  Fake terminal demo for branded docs. Vanilla, no deps, no build step.
  Load once per page, next to the page stylesheet:

    <script src="terminal.js" defer></script>

  Markup per demo (see SKILL.md "Terminal demo" for the full snippet):
    <div class="ft" data-ft data-ft-wpm="90" data-ft-claude-wpm="240">
      <div class="ft-term">
        <div class="ft-bar">…dots… <span class="ft-t"><b>claude</b> · demo</span></div>
        <div class="ft-steps" data-ft-steps></div>   <!-- optional: walkthrough pills -->
        <div class="ft-body" data-ft-screen></div>
      </div>
      <div class="ft-ctl"><button class="ft-replay" data-ft-replay>↻ replay</button></div>
      <script type="application/json" data-ft-scenarios>[ … scenarios … ]</script>
    </div>

  A scenario is { "label": "...", "seq": [ step, ... ], "chapters": [ {label, at}, ... ] }.
  Step types:
    {"t":"type","s":"user command"}          user types it, char by char
                                             add "prefill":true when the command is already sitting in
                                             the terminal (a deep link filled it) — it appears instantly,
                                             not typed, and the user just runs it
    {"t":"enter"}                            beat after submit
    {"t":"spin","label":"thinking","ms":2500} spinner with a counting (Ns) timer
    {"t":"work","label":"builder writing X","mins":8,"ms":2600,"done":"X done"}  long heads-down
                                             window: minute counter ramps to `mins`, then settles
                                             to a dim done line so the work stacks up
    {"t":"celebrate","title":"QUEST COMPLETE","tier":"💎 quality: diamond","line":"🏆 ...","ms":2200}
                                             sparkle "fireworks" flicker around a centered banner
                                             (title + tier + achievement line), then settle
    {"t":"stream","s":"reply","mk":"⏺","cls":"ok"}  claude reply, streamed
    {"t":"block","h":"<span class='ft-path'>…</span>"}  tool line, fades in (use ft- classes)
    {"t":"choice","q":"Proceed?","options":["a","b","c"],"pick":2}  option menu: the cursor
                                             steps down the list, lands on `pick`, then the
                                             whole menu collapses to one confirmed line
    {"t":"gap","ms":600}                      blank-line pause
    {"t":"idle"}                             blinking prompt at the end

  chapters (optional): a walkthrough. each {label, at, note} is a step-pill in the window's top
  strip; `at` is the seq index the chapter starts at. click a pill and it prefills the earlier
  lines instantly, animates just that chapter's segment, and stops. they light up as it plays.
  `note` (optional, may be html) shows in a strip inside the window and follows the active step.
  `more` (optional url) adds a "learn more →" link in that strip; `moreLabel` overrides its text.
  external urls open in a new tab. use "#" for a placeholder that goes nowhere for now.
  Two or more scenarios auto-render a situation switcher. Speeds are words-per-minute.
*/
(function () {
  'use strict';
  var FRAMES = '⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏';
  var rnd = function (a, b) { return a + Math.random() * (b - a); };
  var esc = function (s) { return s.replace(/[&<>]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; }); };

  function createTerminal(root) {
    var scr = root.querySelector('[data-ft-screen]');
    var raw = root.querySelector('[data-ft-scenarios]');
    if (!scr || !raw) return;
    var scenarios;
    try { scenarios = JSON.parse(raw.textContent || '[]'); } catch (e) { scenarios = []; }
    if (!scenarios.length) return;

    /* typing speeds in real words-per-minute. ms/char = 12000/wpm (word = 5 chars) */
    var charMs = 12000 / (Number(root.getAttribute('data-ft-wpm')) || 90);
    var streamMs = 12000 / (Number(root.getAttribute('data-ft-claude-wpm')) || 240);

    var stepsMount = root.querySelector('[data-ft-steps]');
    var noteMount = root.querySelector('[data-ft-note]');
    var timer = null, runId = 0, activeIdx = 0;
    var sleep = function (ms) { return new Promise(function (r) { timer = setTimeout(r, ms); }); };
    var bottom = function () { scr.scrollTop = scr.scrollHeight; };
    var row = function (cls) { var d = document.createElement('div'); if (cls) d.className = cls; scr.appendChild(d); return d; };
    var chapters = function () { return scenarios[activeIdx].chapters || []; };

    /* walkthrough step pills, rendered into the window's top strip */
    function renderSteps() {
      if (!stepsMount) return;
      var chs = chapters();
      stepsMount.innerHTML = '';
      stepsMount.style.display = chs.length ? '' : 'none';
      chs.forEach(function (c) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'ft-step';
        b.setAttribute('data-ft-at', String(c.at));
        b.textContent = c.label;
        b.addEventListener('click', function () { jump(c.at); });
        stepsMount.appendChild(b);
      });
    }
    /* the content strip inside the window; follows the active chapter's note (may be html)
       plus an optional "learn more" link (chapter.more = url, chapter.moreLabel = text) */
    function renderNote(ch) {
      if (!noteMount) return;
      if (!ch || (!ch.note && !ch.more)) { noteMount.innerHTML = ''; noteMount.style.display = 'none'; return; }
      var html = ch.note || '';
      if (ch.more) {
        var ext = /^https?:/.test(ch.more);
        html += ' <a class="ft-more" href="' + ch.more + '"' + (ext ? ' target="_blank" rel="noopener"' : '') +
          '>' + (ch.moreLabel || 'learn more') + ' <span aria-hidden="true">→</span></a>';
      }
      noteMount.innerHTML = html;
      noteMount.style.display = '';
    }
    function highlightStep(stepIdx) {
      var chs = chapters(), on = -1;
      chs.forEach(function (c, i) { if (c.at <= stepIdx) on = i; });
      if (stepsMount) {
        var pills = stepsMount.querySelectorAll('.ft-step');
        for (var i = 0; i < pills.length; i++) pills[i].classList.toggle('on', i === on);
      }
      renderNote(on >= 0 ? chs[on] : null);
    }

    async function typeCmd(text, id) {
      var el = row();
      el.innerHTML = '<span class="ft-pr">$</span> <span class="ft-cmd"></span><span class="ft-cur"></span>';
      var cmd = el.querySelector('.ft-cmd'), cur = el.querySelector('.ft-cur');
      for (var i = 0; i < text.length; i++) {
        var ch = text[i]; if (id !== runId) return; cmd.textContent += ch; bottom();
        await sleep(rnd(charMs * 0.8, charMs * 1.2) + (/[.,?"]/.test(ch) ? charMs * 0.9 : 0));
      }
      cur.remove();
    }
    async function stream(step, id) {
      var el = row();
      el.innerHTML = (step.mk ? '<span class="ft-mk">' + step.mk + '</span> ' : '  ') +
        '<span class="ft-tx ' + (step.cls ? 'ft-' + step.cls : 'ft-out') + '"></span><span class="ft-cur"></span>';
      var tx = el.querySelector('.ft-tx'), cur = el.querySelector('.ft-cur');
      for (var i = 0; i < step.s.length; i++) {
        var ch = step.s[i]; if (id !== runId) return; tx.textContent += ch; bottom();
        await sleep(rnd(streamMs * 0.7, streamMs * 1.3) + (ch === ' ' ? streamMs * 0.2 : 0) + (/[.,]/.test(ch) ? streamMs * 1.6 : 0));
      }
      cur.remove();
    }
    async function block(step, id) {
      var el = row('ft-blk'); el.innerHTML = step.h; bottom();
      await new Promise(function (r) { requestAnimationFrame(function () { requestAnimationFrame(r); }); });
      if (id !== runId) return; el.classList.add('in'); await sleep(420);
    }
    async function spinner(step) {
      var el = row();
      el.innerHTML = '<span class="ft-sp"></span> <span class="ft-dim">' + step.label + '</span> <span class="ft-dim ft-et"></span>';
      var sp = el.querySelector('.ft-sp'), et = el.querySelector('.ft-et');
      var t0 = performance.now();
      var tick = function () { et.textContent = '(' + Math.floor((performance.now() - t0) / 1000) + 's)'; };
      var k = 0; tick();
      var iv = setInterval(function () { sp.textContent = FRAMES[k = (k + 1) % FRAMES.length]; tick(); }, 70);
      await sleep(step.ms || 1200); clearInterval(iv); el.remove();
    }
    /* a long "heads-down working" window: a spinner with a minute counter that ramps toward
       `mins` over `ms` of real time, so a few seconds on screen reads as ~20 minutes of build.
       unlike spin, it doesn't vanish — it settles into a dim done line so the work stacks up
       and you feel the quest grinding. `done` overrides the settled label. */
    async function work(step, id) {
      var mins = step.mins || 5, ms = step.ms || 2600;
      var el = row();
      el.innerHTML = '<span class="ft-sp"></span> <span class="ft-tx ft-out">' + esc(step.label) + '</span> <span class="ft-dim ft-et"></span>';
      var sp = el.querySelector('.ft-sp'), et = el.querySelector('.ft-et');
      var t0 = performance.now(), k = 0;
      var iv = setInterval(function () {
        sp.textContent = FRAMES[k = (k + 1) % FRAMES.length];
        var frac = Math.min(1, (performance.now() - t0) / ms);
        et.textContent = Math.max(1, Math.round(frac * mins)) + 'm';
      }, 70);
      await sleep(ms); clearInterval(iv);
      if (id !== runId) return;
      el.innerHTML = '<span class="ft-mk">⏺</span> <span class="ft-dim">' + esc(step.done || step.label) + '</span> <span class="ft-dim">&middot; ' + mins + 'm</span>';
    }
    /* a little completion celebration: two rows of sparkles flicker like fireworks around a
       centered banner (title, quality tier, the achievement earned), then settle on a last
       frame. mirrors what the celebrate skill throws up when a quest finishes clean. */
    function fxSparkles(n) {
      var g = ['✦', '✧', '⋆', '·', '*', '˚', '✷'], c = ['ft-mk', 'ft-amb', 'ft-ok'], s = '';
      for (var i = 0; i < n; i++) {
        s += Math.random() < 0.3
          ? '<span class="' + c[(Math.random() * c.length) | 0] + '">' + g[(Math.random() * g.length) | 0] + '</span>'
          : ' ';
      }
      return s;
    }
    function fxBanner(step, tsp, bsp) {
      return '<div class="ft-fx-row">' + tsp + '</div>' +
        '<div class="ft-fx-title">🎉 ' + esc(step.title || 'QUEST COMPLETE') + ' 🎉</div>' +
        (step.tier ? '<div class="ft-fx-tier">' + esc(step.tier) + '</div>' : '') +
        (step.line ? '<div class="ft-fx-line ft-dim">' + esc(step.line) + '</div>' : '') +
        '<div class="ft-fx-row">' + bsp + '</div>';
    }
    async function celebrate(step, id) {
      var el = row('ft-fx');
      el.innerHTML = fxBanner(step, fxSparkles(26), fxSparkles(26)); bottom();
      var iv = setInterval(function () {
        var t = el.querySelectorAll('.ft-fx-row');
        if (t[0]) t[0].innerHTML = fxSparkles(26);
        if (t[1]) t[1].innerHTML = fxSparkles(26);
      }, 110);
      await sleep(step.ms || 2200); clearInterval(iv);
      if (id !== runId) return;
      el.innerHTML = fxBanner(step, fxSparkles(26), fxSparkles(26));
    }
    /* a select-one menu. it walks a ❯ cursor down the numbered options like arrow-keys, lands
       on `pick`, then settles into a persisted answered state: the whole menu stays in the
       transcript with the picked option marked ● green (the rest ○ dim) and an "answered"
       receipt line, so it stays clear the user made the call and the quest captured it.
       cursor=-1 renders the pre-walk menu, cursor=i shows the cursor on row i, cursor=null
       is the final answered state. reuses ft- colors, no new palette. */
    function choiceHTML(q, opts, pick, cursor) {
      var h = '<div class="ft-q"><span class="ft-amb">?</span> <span class="ft-amb">' + esc(q) + '</span></div>';
      for (var i = 0; i < opts.length; i++) {
        var mark, mcls, tcls, sel = '';
        if (cursor !== null) {                       // still choosing: a cursor walks the rows
          var on = i === cursor;
          mark = on ? '❯' : ' '; mcls = 'ft-mk'; tcls = on ? 'ft-mk' : 'ft-dim';
        } else {                                      // answered: radios, picked filled + green
          var chosen = i === pick;
          mark = chosen ? '●' : '○'; mcls = chosen ? 'ft-ok' : 'ft-dim'; tcls = chosen ? 'ft-ok' : 'ft-dim';
          sel = chosen ? ' sel' : '';
        }
        h += '<div class="ft-opt' + sel + '"><span class="ft-mark ' + mcls + '">' + mark + '</span>' +
          '<span class="ft-optx ' + tcls + '">' + (i + 1) + ') ' + esc(opts[i]) + '</span></div>';
      }
      if (cursor === null) h += '<div class="ft-answered"><span class="ft-ok">✔</span> answered <span class="ft-dim">&middot; captured</span></div>';
      return h;
    }
    async function choice(step, id) {
      var opts = step.options || [], pick = step.pick == null ? 0 : step.pick;
      var el = row('ft-choice');
      el.innerHTML = choiceHTML(step.q || '', opts, pick, -1); bottom(); await sleep(720);
      for (var j = 0; j <= pick && j < opts.length; j++) {
        if (id !== runId) return;
        el.innerHTML = choiceHTML(step.q || '', opts, pick, j); bottom(); await sleep(440);
      }
      await sleep(520); if (id !== runId) return;
      el.innerHTML = choiceHTML(step.q || '', opts, pick, null); bottom(); await sleep(500);
    }

    /* drop a step's finished state in with no animation, for jump-to */
    function renderInstant(step) {
      if (step.t === 'type') row().innerHTML = '<span class="ft-pr">$</span> <span class="ft-cmd">' + esc(step.s) + '</span>';
      else if (step.t === 'stream') row().innerHTML = (step.mk ? '<span class="ft-mk">' + step.mk + '</span> ' : '  ') +
        '<span class="ft-tx ' + (step.cls ? 'ft-' + step.cls : 'ft-out') + '">' + esc(step.s) + '</span>';
      else if (step.t === 'block') row('ft-blk in').innerHTML = step.h;
      else if (step.t === 'work') row().innerHTML = '<span class="ft-mk">⏺</span> <span class="ft-dim">' + esc(step.done || step.label) + '</span> <span class="ft-dim">&middot; ' + (step.mins || 5) + 'm</span>';
      else if (step.t === 'celebrate') row('ft-fx').innerHTML = fxBanner(step, fxSparkles(26), fxSparkles(26));
      else if (step.t === 'choice') row('ft-choice').innerHTML = choiceHTML(step.q || '', step.options || [], step.pick == null ? 0 : step.pick, null);
      else if (step.t === 'gap') row().innerHTML = '&nbsp;';
      else if (step.t === 'idle') row().innerHTML = '<span class="ft-pr">$</span> <span class="ft-cur ft-blink"></span>';
    }

    async function play(from, to) {
      var seq = scenarios[activeIdx].seq;
      if (from == null) from = 0;
      if (to == null) to = seq.length;
      var id = ++runId; if (timer) clearTimeout(timer); scr.innerHTML = '';
      for (var j = 0; j < from && j < seq.length; j++) renderInstant(seq[j]);
      bottom();
      for (var i = from; i < to && i < seq.length; i++) {
        if (id !== runId) return; var step = seq[i];
        highlightStep(i);
        if (step.t === 'type') { if (step.prefill) { renderInstant(step); bottom(); await sleep(550); } else await typeCmd(step.s, id); }
        else if (step.t === 'enter') await sleep(850);
        else if (step.t === 'spin') await spinner(step);
        else if (step.t === 'work') await work(step, id);
        else if (step.t === 'celebrate') await celebrate(step, id);
        else if (step.t === 'stream') { await stream(step, id); await sleep(680); }
        else if (step.t === 'block') await block(step, id);
        else if (step.t === 'choice') await choice(step, id);
        else if (step.t === 'gap') { row().innerHTML = '&nbsp;'; await sleep(step.ms || 700); }
        else if (step.t === 'idle') { row().innerHTML = '<span class="ft-pr">$</span> <span class="ft-cur ft-blink"></span>'; }
        bottom();
      }
    }

    /* chapter click: prefill prior steps, animate only this chapter's segment, stop */
    function jump(at) {
      var chs = chapters();
      var next;
      chs.forEach(function (c) { if (c.at > at && (next == null || c.at < next)) next = c.at; });
      play(at, next == null ? scenarios[activeIdx].seq.length : next);
    }
    var select = function (idx) { if (idx === activeIdx) return; activeIdx = idx; renderSteps(); play(); };

    var pills = [].slice.call(root.querySelectorAll('[data-ft-pill]'));
    pills.forEach(function (pill) {
      pill.addEventListener('click', function () {
        var idx = Number(pill.getAttribute('data-ft-pill'));
        pills.forEach(function (p, i) { p.setAttribute('aria-pressed', String(i === idx)); });
        select(idx);
      });
    });
    var rp = root.querySelector('[data-ft-replay]');
    if (rp) rp.addEventListener('click', function () { play(); });

    renderSteps();

    /* play once when it scrolls into view */
    var started = false;
    new IntersectionObserver(function (es, obs) {
      es.forEach(function (e) { if (e.isIntersecting && !started) { started = true; play(); obs.disconnect(); } });
    }, { threshold: 0.3 }).observe(root);
  }

  function initAll() {
    var els = document.querySelectorAll('[data-ft]');
    for (var i = 0; i < els.length; i++) createTerminal(els[i]);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initAll);
  else initAll();
})();
