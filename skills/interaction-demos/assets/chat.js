/*
  Fake Teams/Slack chat demo for branded docs. Vanilla, no deps, no build step.
  Sibling of terminal.js — same buildout, same walkthrough/step-strip idea,
  just a chat pane instead of a terminal. Load once per page, next to the page stylesheet:

    <script src="chat.js" defer></script>

  Markup per demo (see SKILL.md "Chat demo" for the full snippet):
    <div class="fc" data-fc data-fc-wpm="130" data-fc-claude-wpm="420">
      <div class="fc-pills" role="group" aria-label="pick a flow"> …pills… </div>
      <div class="fc-app">
        <div class="fc-head">
          <img class="fc-ava" src="../assets/avatar.png" alt="">
          <span class="fc-title">the assistant</span>
          <span class="fc-tabs"><b>Chat</b><span>Shared</span></span>
        </div>
        <div class="fc-steps" data-fc-steps></div>          <!-- optional walkthrough pills -->
        <div class="fc-thread" data-fc-screen></div>
        <div class="fc-note" data-fc-note></div>            <!-- optional walkthrough note -->
        <div class="fc-compose">
          <div class="fc-input fc-empty" data-fc-input data-ph="Type a message">
            <span data-fc-input-tx></span><span class="fc-caret" data-fc-caret></span>
          </div>
          <div class="fc-send" data-fc-send aria-hidden="true">&#10148;</div>
        </div>
      </div>
      <div class="fc-ctl"><button class="fc-replay" data-fc-replay>&#8635; replay</button></div>
      <script type="application/json" data-fc-scenarios>[ … scenarios … ]</script>
    </div>

  A scenario is { "label": "...", "seq": [ step, ... ], "chapters": [ {label, at}, ... ] }.
  Step types:
    {"t":"user","s":"message","at":"6/30 11:40 AM"}   user types it into the box, then sends
                                                       add "prefill":true when the prompt is already in
                                                       the box (a deep link filled it): it shows filled,
                                                       not typed, then sends on enter
    {"t":"typing","ms":1800}                           the assistant "…" typing bubble
    {"t":"reply","s":"…","conf":"confident","at":"6/30 11:40 AM"}
                                                       the assistant bubble, streamed, with a confidence
                                                       chip + the action row (👍 👎 👊 Bonk ⋯).
                                                       s supports **bold** and \n\n paragraphs.
                                                       conf: confident | hedge | guess (omit = none)
                                                       tr: an optional translation. when present, a
                                                       second language is "set", so the card also gets
                                                       a 🌐 button (see the globe act below).
    {"t":"source","lead":"Here's what that's based on:","items":[ item, … ]}
                                                       the "where's this from?" card. items are:
                                                         {"taught":"alex","s":"…"}
                                                         {"src":"the docs","url":"pruniversity.prunery.io/…","s":"…",
                                                          "internal":"Internal doc","public":"Public doc"}
                                                         {"s":"…"}  a plain note (e.g. core knowledge)
    {"t":"act","btn":"bonk","correction":"…"}          someone clicks an action on the last assistant
                                                       message; btn: up | down | bonk | more.
                                                       btn "bonk" + correction opens the correction
                                                       form, types the correction, and sends.
                                                       data-fc-correct-q on the root rewords the ask.
                                                       btn "more" opens the ⋯ overflow menu; pick
                                                       ("source" | "challenge") highlights that option,
                                                       the way a doc reaches the "where's this from?" card.
                                                       btn "globe" reveals the last assistant message's tr
                                                       inline on the same card; trLabel names the language.
                                                       note (optional) drops a small system line instead.
    {"t":"gap","ms":600}                               a beat
    {"t":"idle"}                                       leave the compose caret blinking

  report handoff — the /report roll-up and its "Full write-up" deep link:
    {"t":"report","at":"…","title":"…","lead":"…",
     "stats":[{"v":"6","l":"incidents"}, …],           the top-line stat tiles
     "days":"........X..X…",                           one glyph/day for the month-at-a-glance
                                                        dot map (. quiet · X incident · m maint · ? amb)
     "incidents":[{"date":"06-09","sev":"High","incident":"…","status":"…"}, …],  trimmed table
     "more":3,                                          "+3 more in the card" note under the table
     "shoutouts":[{"who":"…","what":"…"}, …],
     "writeup":"Full write-up"}                         a compact stand-in for the Teams report card
                                                        footprint variant (any of these instead of the incident fields):
     "domains":[{"domain":"Ecosystem","facts":214,"queued":2,"documented":180}, …],
     "howLearned":[{"label":"taught","count":121}, …],
     "contributors":[{"who":"alex","count":9}, …],
     "landing":[{"q":"…","helpful":4}, …], "misses":3
    {"t":"writeup","lead":"…","desktop":"Open in Claude Desktop","cli":"Open in Terminal (CLI)",
     "note":"No Claude app? Paste this in a terminal:","cliCommand":"claude \"…\""}
                                                        reveals the deep-link handoff under the last
                                                        report card (mirrors the card's ShowCard)
    {"t":"claude","s":"…","from":"Claude","at":"…"}     a plain Claude turn (the Desktop handoff):
                                                        streamed like the assistant but NO confidence chip
                                                        and NO feedback row — that's the assistant's, not Claude's
    {"t":"artifact","title":"…","url":"claude.ai/…","kind":"Claude artifact"}
                                                        a published-artifact link chip

  channel layout — set data-fc-layout="channel" on the root (+ data-fc-avatar for the assistant's
  mark, data-fc-name for its label). a thread instead of a dm: a root post, flat authored
  replies, "Reply in thread". extra step types:
    {"t":"post","from":"Busy Brett","title":"…","s":"…","image":"caption","at":"…"}  the root question
    {"t":"msg","from":"Lively Levi","s":"…","image":"caption","at":"…"}                a teammate reply
    {"t":"expander","label":"Open 4 replies from …"}                            the replies divider
    {"t":"reply", …}                                  the assistant chimes into the thread (streams, chip,
                                                        actions, source — same as dm, rendered flat)
    {"t":"learn","s":"…"}                              the quiet "it watched and learned" note

  chapters (optional): same walkthrough mechanic as the terminal. each {label, at, note, more}
  is a step-pill above the thread; `at` is the seq index the chapter starts at. click a pill and
  it prefills the earlier lines instantly, animates just that chapter's segment, and stops.
  `note` (html ok) shows in a strip under the thread; `more` (url) adds a "learn more →" link,
  `moreLabel` overrides its text. external urls open in a new tab; "#" is a placeholder.
  Two or more scenarios auto-render a situation switcher. Speeds are words-per-minute.
*/
(function () {
  'use strict';
  var esc = function (s) { return s.replace(/[&<>]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; }); };
  var CONF = {
    confident: { cls: 'fc-c-ok', label: 'Confident' },
    hedge: { cls: 'fc-c-guess', label: 'a guess' },
    guess: { cls: 'fc-c-guess', label: 'a guess' }
  };

  /* split a reply into paragraphs, each a list of {b:bold, t:text} runs */
  function parseRich(s) {
    return String(s).split('\n\n').map(function (p) {
      var runs = [], re = /\*\*(.+?)\*\*/g, last = 0, m;
      while ((m = re.exec(p))) {
        if (m.index > last) runs.push({ b: false, t: p.slice(last, m.index) });
        runs.push({ b: true, t: m[1] });
        last = re.lastIndex;
      }
      if (last < p.length) runs.push({ b: false, t: p.slice(last) });
      return runs;
    });
  }
  function fillRich(bodyEl, s) {
    parseRich(s).forEach(function (runs) {
      var p = document.createElement('p');
      runs.forEach(function (r) {
        var el = document.createElement(r.b ? 'b' : 'span');
        el.textContent = r.t; p.appendChild(el);
      });
      bodyEl.appendChild(p);
    });
  }

  function createChat(root) {
    var thread = root.querySelector('[data-fc-screen]');
    var raw = root.querySelector('[data-fc-scenarios]');
    if (!thread || !raw) return;
    var scenarios;
    try { scenarios = JSON.parse(raw.textContent || '[]'); } catch (e) { scenarios = []; }
    if (!scenarios.length) return;

    /* typing speeds in real words-per-minute. ms/char = 12000/wpm (word = 5 chars) */
    var charMs = 12000 / (Number(root.getAttribute('data-fc-wpm')) || 130);
    var streamMs = 12000 / (Number(root.getAttribute('data-fc-claude-wpm')) || 420);

    var stepsMount = root.querySelector('[data-fc-steps]');
    var noteMount = root.querySelector('[data-fc-note]');
    var input = root.querySelector('[data-fc-input]');
    var inputTx = root.querySelector('[data-fc-input-tx]');
    var caret = root.querySelector('[data-fc-caret]');
    var isChannel = root.getAttribute('data-fc-layout') === 'channel';
    var isCode = root.getAttribute('data-fc-skin') === 'cc';
    var ccStage = null, ccPanel = null, ccKind = null, ccVer = 0;
    var avaSrc = (root.querySelector('.fc-head .fc-ava') || {}).src || root.getAttribute('data-fc-avatar') || '';
    var asstName = root.getAttribute('data-fc-name') || 'Claude';

    var timer = null, runId = 0, activeIdx = 0;
    var sleep = function (ms) { return new Promise(function (r) { timer = setTimeout(r, ms); }); };
    var rnd = function (a, b) { return a + Math.random() * (b - a); };
    var bottom = function () { thread.scrollTop = thread.scrollHeight; };
    var row = function (cls) { var d = document.createElement('div'); if (cls) d.className = cls; thread.appendChild(d); return d; };
    var chapters = function () { return scenarios[activeIdx].chapters || []; };

    /* ── compose box ─────────────────────────────────────────────── */
    function setCompose(txt) { if (inputTx) inputTx.textContent = txt; if (input) input.classList.toggle('fc-empty', !txt); }
    function showCaret(on) { if (caret) caret.style.display = on ? '' : 'none'; if (caret) caret.classList.toggle('fc-blink', on); }
    async function typeCompose(text, id) {
      showCaret(true); setCompose('');
      var buf = '';
      for (var i = 0; i < text.length; i++) {
        var ch = text[i]; if (id !== runId) return; buf += ch; setCompose(buf);
        await sleep(rnd(charMs * 0.8, charMs * 1.2) + (/[.,?"]/.test(ch) ? charMs * 0.9 : 0));
      }
    }

    /* ── message builders ────────────────────────────────────────── */
    function metaLine(right, name, at) {
      var m = document.createElement('div'); m.className = 'fc-meta' + (right ? ' fc-meta-r' : '');
      if (name) { var b = document.createElement('b'); b.textContent = name; m.appendChild(b); m.appendChild(document.createTextNode(' ')); }
      if (at) { var s = document.createElement('span'); s.textContent = at; m.appendChild(s); }
      return m;
    }
    function addUser(step) {
      var line = row('fc-line fc-right fc-pop');
      if (step.at) line.appendChild(metaLine(true, '', step.at));
      var b = document.createElement('div'); b.className = 'fc-bubble fc-you'; b.textContent = step.s;
      line.appendChild(b);
      requestAnimationFrame(function () { line.classList.add('in'); });
      return b;
    }
    /* the assistant's own avatar (the mark), or a round monogram for a channel teammate */
    function authorAva(from, isAsst) {
      if (isAsst) { var im = document.createElement('img'); im.className = 'fc-ava'; im.src = avaSrc; im.alt = ''; return im; }
      var s = document.createElement('span'); s.className = 'fc-ava fc-ava-rnd';
      var h = 0; for (var i = 0; i < from.length; i++) h = (h * 31 + from.charCodeAt(i)) % 360;
      s.style.background = 'hsl(' + h + ',44%,50%)'; s.textContent = (from.trim().charAt(0) || '?').toUpperCase();
      return s;
    }
    function replyShell(step) {
      var from = step.from || asstName;
      if (isChannel) {
        /* channel: the assistant chimes into the thread as a flat authored reply, not a bubble */
        var cl = row('fc-msg fc-asst fc-pop');
        cl.appendChild(authorAva(from, true));
        var ccol = document.createElement('div'); ccol.className = 'fc-col'; cl.appendChild(ccol);
        ccol.appendChild(metaLine(false, from, step.at || ''));
        var cbody = document.createElement('div'); cbody.className = 'fc-body'; ccol.appendChild(cbody);
        requestAnimationFrame(function () { cl.classList.add('in'); });
        return { line: cl, col: ccol, bubble: ccol, body: cbody };
      }
      var line = row('fc-line fc-left fc-pop');
      var ava = document.createElement('img'); ava.className = 'fc-ava'; ava.src = avaSrc; ava.alt = ''; line.appendChild(ava);
      var col = document.createElement('div'); col.className = 'fc-col'; line.appendChild(col);
      col.appendChild(metaLine(false, from, step.at || ''));
      var bubble = document.createElement('div'); bubble.className = 'fc-bubble fc-asst'; col.appendChild(bubble);
      var body = document.createElement('div'); body.className = 'fc-body'; bubble.appendChild(body);
      requestAnimationFrame(function () { line.classList.add('in'); });
      return { line: line, col: col, bubble: bubble, body: body };
    }
    function addConf(bubble, conf) {
      var c = CONF[conf]; if (!c) return;
      var el = document.createElement('div'); el.className = 'fc-conf ' + c.cls;
      el.innerHTML = '<span class="fc-cdot"></span>' + c.label; bubble.appendChild(el);
    }
    function addActions(col, step, host) {
      var a = document.createElement('div'); a.className = 'fc-actions';
      var html =
        '<button type="button" class="fc-act" data-act="up" aria-label="helpful">👍</button>' +
        '<button type="button" class="fc-act" data-act="down" aria-label="not helpful">👎</button>' +
        '<button type="button" class="fc-act fc-bonk" data-act="bonk">👊 Bonk</button>';
      /* the 🌐 only rides the card when a second language is set (the message carries a translation) */
      if (step && step.tr) html += '<button type="button" class="fc-act" data-act="globe" aria-label="translate">🌐</button>';
      html += '<button type="button" class="fc-act" data-act="more" aria-label="more">⋯</button>';
      a.innerHTML = html;
      if (step && step.tr) { a._tr = step.tr; a._host = host || col; }
      col.appendChild(a); return a;
    }
    async function streamReply(sh, step, id) {
      var paras = parseRich(step.s);
      if (!isChannel) {
        /* dm: lock the bubble to its finished width so it doesn't grow sideways as it types */
        fillRich(sh.body, step.s);
        sh.bubble.style.width = sh.bubble.offsetWidth + 'px';
        sh.body.innerHTML = '';
      }
      sh.body.appendChild(caretDot(sh));
      for (var pi = 0; pi < paras.length; pi++) {
        var p = document.createElement('p'); sh.body.insertBefore(p, sh.body.lastChild);
        var runs = paras[pi];
        for (var ri = 0; ri < runs.length; ri++) {
          var el = document.createElement(runs[ri].b ? 'b' : 'span'); p.appendChild(el);
          var t = runs[ri].t;
          for (var ci = 0; ci < t.length; ci++) {
            var ch = t[ci]; if (id !== runId) return; el.textContent += ch; bottom();
            await sleep(rnd(streamMs * 0.7, streamMs * 1.3) + (ch === ' ' ? streamMs * 0.2 : 0) + (/[.,]/.test(ch) ? streamMs * 1.6 : 0));
          }
        }
      }
      var dc = sh.body.querySelector('.fc-typedot'); if (dc) dc.remove();
      addConf(sh.bubble, step.conf);
      addActions(sh.col, step, sh.bubble); bottom();
    }
    function caretDot() { var s = document.createElement('span'); s.className = 'fc-typedot'; return s; }

    function typingRow() {
      if (isChannel) {
        var cl = row('fc-msg fc-pop');
        cl.appendChild(authorAva(asstName, true));
        var ccol = document.createElement('div'); ccol.className = 'fc-col'; cl.appendChild(ccol);
        ccol.appendChild(metaLine(false, asstName, ''));
        var cb = document.createElement('div'); cb.className = 'fc-typing'; cb.innerHTML = '<span></span><span></span><span></span>';
        ccol.appendChild(cb);
        requestAnimationFrame(function () { cl.classList.add('in'); });
        return cl;
      }
      var line = row('fc-line fc-left fc-pop');
      var ava = document.createElement('img'); ava.className = 'fc-ava'; ava.src = avaSrc; ava.alt = ''; line.appendChild(ava);
      var b = document.createElement('div'); b.className = 'fc-bubble fc-asst fc-typing';
      b.innerHTML = '<span></span><span></span><span></span>';
      line.appendChild(b);
      requestAnimationFrame(function () { line.classList.add('in'); });
      return line;
    }

    /* ── channel-thread pieces: root post, teammate reply, divider, learn note ── */
    function imgEl(cap) {
      var d = document.createElement('div'); d.className = 'fc-att';
      d.innerHTML = '<span class="fc-att-ic">🖼</span><span>' + esc(cap) + '</span>';
      return d;
    }
    function addPost(step) {
      var line = row('fc-post fc-pop');
      line.appendChild(authorAva(step.from, false));
      var col = document.createElement('div'); col.className = 'fc-col'; line.appendChild(col);
      col.appendChild(metaLine(false, step.from, step.at || ''));
      var title = document.createElement('div'); title.className = 'fc-post-title'; title.textContent = step.title; col.appendChild(title);
      var body = document.createElement('div'); body.className = 'fc-body'; fillRich(body, step.s); col.appendChild(body);
      if (step.image) col.appendChild(imgEl(step.image));
      requestAnimationFrame(function () { line.classList.add('in'); });
      return line;
    }
    function addMsg(step) {
      var line = row('fc-msg fc-pop');
      line.appendChild(authorAva(step.from, false));
      var col = document.createElement('div'); col.className = 'fc-col'; line.appendChild(col);
      col.appendChild(metaLine(false, step.from, step.at || ''));
      var body = document.createElement('div'); body.className = 'fc-body'; fillRich(body, step.s); col.appendChild(body);
      if (step.image) col.appendChild(imgEl(step.image));
      requestAnimationFrame(function () { line.classList.add('in'); });
      return line;
    }
    function addExpander(step) {
      var d = row('fc-expander fc-pop'); d.textContent = step.label;
      requestAnimationFrame(function () { d.classList.add('in'); });
      return d;
    }
    function addLearn(step) {
      var d = row('fc-learn fc-pop'); d.innerHTML = '👀 ' + esc(step.s);
      requestAnimationFrame(function () { d.classList.add('in'); });
      return d;
    }

    function srcItemHtml(it) {
      if (it.taught) return '<b>Taught by ' + esc(it.taught) + ':</b> ' + esc(it.s);
      if (it.src) {
        var links = '';
        if (it.internal) links += '<a class="fc-lk fc-lk-int" href="#">🔒 ' + esc(it.internal) + '</a>';
        if (it.public) links += '<a class="fc-lk fc-lk-pub" href="#">🌐 ' + esc(it.public) + '</a>';
        return '<b>' + esc(it.src) + '</b> <span class="fc-url">' + esc(it.url || '') + '</span>: ' + esc(it.s) +
          (links ? '<span class="fc-lks">' + links + '</span>' : '');
      }
      return esc(it.s || '');
    }
    function addSource(step) {
      var card = row('fc-source fc-pop');
      var lead = document.createElement('div'); lead.className = 'fc-src-lead';
      lead.innerHTML = '🔍 ' + esc(step.lead || "Here's what that's based on:");
      card.appendChild(lead);
      var ul = document.createElement('ul'); card.appendChild(ul);
      (step.items || []).forEach(function (it) { var li = document.createElement('li'); li.innerHTML = srcItemHtml(it); ul.appendChild(li); });
      requestAnimationFrame(function () { card.classList.add('in'); });
      return card;
    }

    /* ── summary report card + the "Full write-up" deep-link handoff ──
       a compact stand-in for the Teams Adaptive Card (Cards/ReportCards.cs):
       title, lead, stat tiles, the month-at-a-glance dot map, a trimmed
       incident table, shout-outs, and a button that reveals the handoff. */
    function sevMeta(sev) {
      var k = String(sev || '').toLowerCase();
      var key = k.indexOf('major') >= 0 ? 'major' : k.indexOf('high') >= 0 ? 'high'
        : k.indexOf('medium') >= 0 ? 'medium' : 'low';
      return { key: key, label: sev || key.charAt(0).toUpperCase() + key.slice(1) };
    }
    function dotMapHtml(days) {
      var cls = { '.': 'q', 'X': 'x', 'm': 'm', '?': 'a' }, per = 7;
      var out = '<div class="fc-rep-dh">The month at a glance</div><div class="fc-rep-map">';
      for (var i = 0; i < days.length; i += per) {
        var nums = '', gl = '';
        for (var j = i; j < i + per && j < days.length; j++) {
          var g = days[j];
          nums += '<span class="fc-rep-cell">' + (j + 1 < 10 ? '0' : '') + (j + 1) + '</span>';
          gl += '<span class="fc-rep-cell fc-g-' + (cls[g] || 'q') + '">' + (g === '.' ? '·' : g) + '</span>';
        }
        out += '<div class="fc-rep-row fc-rep-nums">' + nums + '</div><div class="fc-rep-row">' + gl + '</div>';
      }
      return out + '</div><div class="fc-rep-legend"><span><b class="fc-g-x">X</b> incident</span>' +
        '<span><b class="fc-g-m">m</b> maintenance</span><span><b class="fc-g-a">?</b> ambiguous</span></div>';
    }
    function addReport(step) {
      var line = row('fc-line fc-left fc-pop');
      var ava = document.createElement('img'); ava.className = 'fc-ava'; ava.src = avaSrc; ava.alt = ''; line.appendChild(ava);
      var col = document.createElement('div'); col.className = 'fc-col fc-col-wide'; line.appendChild(col);
      col.appendChild(metaLine(false, step.from || asstName, step.at || ''));
      var card = document.createElement('div'); card.className = 'fc-report';
      var h = '<div class="fc-rep-title">' + esc(step.title || 'Incident report') + '</div>';
      if (step.lead) h += '<div class="fc-rep-lead">' + esc(step.lead) + '</div>';
      if (step.stats && step.stats.length) {
        h += '<div class="fc-rep-tiles">';
        step.stats.forEach(function (t) { h += '<div class="fc-rep-tile"><div class="v">' + esc(t.v) + '</div><div class="l">' + esc(t.l) + '</div></div>'; });
        h += '</div>';
      }
      if (step.days) h += dotMapHtml(String(step.days));
      if (step.incidents && step.incidents.length) {
        h += '<table class="fc-rep-tbl"><thead><tr><th>Date</th><th>Sev</th><th>Incident</th><th>Status</th></tr></thead><tbody>';
        step.incidents.forEach(function (i) {
          var s = sevMeta(i.sev);
          h += '<tr><td>' + esc(i.date) + '</td><td><span class="fc-sev fc-sev-' + s.key + '"></span>' + esc(s.label) +
            '</td><td>' + esc(i.incident) + '</td><td>' + esc(i.status) + '</td></tr>';
        });
        h += '</tbody></table>';
        if (step.more) h += '<div class="fc-rep-more">+ ' + esc(String(step.more)) + ' more in the card</div>';
      }
      if (step.shoutouts && step.shoutouts.length) {
        h += '<div class="fc-rep-dh">Shoutouts</div>';
        step.shoutouts.forEach(function (s) { h += '<div class="fc-rep-shout"><b>' + esc(s.who) + '</b> — ' + esc(s.what) + '</div>'; });
      }
      if (step.domains && step.domains.length) {
        h += '<div class="fc-rep-dh">Knowledge by domain</div>';
        h += '<table class="fc-rep-tbl"><thead><tr><th>Domain</th><th>Facts</th><th>Queued</th><th>Documented</th></tr></thead><tbody>';
        step.domains.forEach(function (d) {
          h += '<tr><td>' + esc(d.domain) + '</td><td>' + esc(String(d.facts)) + '</td><td>' + esc(String(d.queued == null ? 0 : d.queued)) + '</td><td>' + esc(String(d.documented)) + '/' + esc(String(d.facts)) + '</td></tr>';
        });
        h += '</tbody></table>';
      }
      if (step.howLearned && step.howLearned.length) {
        h += '<div class="fc-rep-dh">How it was learned</div>';
        step.howLearned.forEach(function (x) { h += '<div class="fc-rep-line"><b>' + esc(String(x.count)) + '</b> ' + esc(x.label) + '</div>'; });
      }
      if (step.contributors && step.contributors.length) {
        h += '<div class="fc-rep-dh">Top contributors this window</div>';
        step.contributors.forEach(function (x) { h += '<div class="fc-rep-shout"><b>' + esc(x.who) + '</b> — ' + esc(String(x.count)) + ' fact' + (x.count === 1 ? '' : 's') + '</div>'; });
      }
      if ((step.landing && step.landing.length) || step.misses) {
        h += '<div class="fc-rep-dh">What\'s landing</div>';
        (step.landing || []).forEach(function (x) { h += '<div class="fc-rep-line">👍 <b>' + esc(String(x.helpful)) + '</b> · ' + esc(x.q) + '</div>'; });
        if (step.misses) h += '<div class="fc-rep-line">👎 ' + esc(String(step.misses)) + ' miss' + (step.misses === 1 ? '' : 'es') + ' still unfixed</div>';
      }
      h += '<div class="fc-rep-foot"><button type="button" class="fc-rep-btn" data-fc-writeup>' +
        esc(step.writeup || 'Full write-up') + ' <span class="fc-rep-caret">▾</span></button></div>';
      card.innerHTML = h; col.appendChild(card);
      requestAnimationFrame(function () { line.classList.add('in'); });
      return line;
    }
    function lastReport() { var all = thread.querySelectorAll('.fc-report'); return all[all.length - 1] || null; }
    function revealWriteup(step) {
      var card = lastReport(); if (!card || card.querySelector('.fc-rep-hand')) return;
      var btn = card.querySelector('[data-fc-writeup]'); if (btn) btn.classList.add('on');
      var pane = document.createElement('div'); pane.className = 'fc-rep-hand fc-pop';
      var h = '<div class="fc-rep-hand-lead">' + esc(step.lead || 'Open the deep-dive in Claude — it builds the enriched write-up from this report.') + '</div>' +
        '<div class="fc-rep-links"><button type="button" class="fc-rep-link">' + esc(step.desktop || 'Open in Claude Desktop') + '</button>' +
        '<button type="button" class="fc-rep-link">' + esc(step.cli || 'Open in Terminal (CLI)') + '</button></div>';
      if (step.copyPrompt) {
        h += '<div class="fc-rep-hand-note">' + esc(step.note || 'Already in a Claude session? Paste this prompt:') + '</div>' +
          '<div class="fc-rep-cli">' + esc(step.copyPrompt) + '</div>';
      }
      pane.innerHTML = h; card.appendChild(pane);
      requestAnimationFrame(function () { pane.classList.add('in'); });
    }
    /* a plain Claude assistant turn (the Desktop / Code handoff): streamed the same way,
       but no confidence chip and no feedback row — those belong to the chat assistant. */
    function claudeShell(step) {
      var line = row('fc-line fc-left fc-pop');
      var ava = document.createElement('span'); ava.className = 'fc-ava fc-ava-claude'; ava.textContent = '✳'; line.appendChild(ava);
      var col = document.createElement('div'); col.className = 'fc-col'; line.appendChild(col);
      col.appendChild(metaLine(false, step.from || 'Claude', step.at || ''));
      var bubble = document.createElement('div'); bubble.className = 'fc-bubble fc-claude';
      var body = document.createElement('div'); body.className = 'fc-body'; bubble.appendChild(body);
      col.appendChild(bubble);
      requestAnimationFrame(function () { line.classList.add('in'); });
      return { line: line, col: col, bubble: bubble, body: body };
    }
    async function streamPlain(sh, step, id) {
      var paras = parseRich(step.s);
      fillRich(sh.body, step.s);
      sh.bubble.style.width = sh.bubble.offsetWidth + 'px';
      sh.body.innerHTML = '';
      sh.body.appendChild(caretDot());
      for (var pi = 0; pi < paras.length; pi++) {
        var p = document.createElement('p'); sh.body.insertBefore(p, sh.body.lastChild);
        var runs = paras[pi];
        for (var ri = 0; ri < runs.length; ri++) {
          var el = document.createElement(runs[ri].b ? 'b' : 'span'); p.appendChild(el);
          var t = runs[ri].t;
          for (var ci = 0; ci < t.length; ci++) {
            var ch = t[ci]; if (id !== runId) return; el.textContent += ch; bottom();
            await sleep(rnd(streamMs * 0.7, streamMs * 1.3) + (ch === ' ' ? streamMs * 0.2 : 0) + (/[.,]/.test(ch) ? streamMs * 1.6 : 0));
          }
        }
      }
      var dc = sh.body.querySelector('.fc-typedot'); if (dc) dc.remove();
      bottom();
    }
    function addArtifact(step) {
      if (isCode) {
        var f = row('cc-art fc-pop');
        var card = document.createElement('a'); card.className = 'cc-artcard'; card.href = '#';
        card.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3v5h5"/><path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z"/><path d="M9 13h6M9 17h4"/></svg><span class="cc-art-nm">' + esc(step.title || 'Artifact') + '</span><span class="cc-art-ch" aria-hidden="true">&#8250;</span>';
        f.appendChild(card);
        requestAnimationFrame(function () { f.classList.add('in'); });
        return f;
      }
      var wrap = row('fc-line fc-left fc-pop');
      var sp = document.createElement('span'); sp.className = 'fc-ava fc-ava-claude'; sp.style.visibility = 'hidden'; sp.textContent = '✳'; wrap.appendChild(sp);
      var col = document.createElement('div'); col.className = 'fc-col'; wrap.appendChild(col);
      var chip = document.createElement('a'); chip.className = 'fc-artifact'; chip.href = '#';
      chip.innerHTML = '<span class="fc-art-ic">📄</span><span class="fc-art-body"><b>' + esc(step.title || 'Artifact') +
        '</b><span class="fc-art-sub">' + esc(step.kind || 'Claude artifact') + ' · ' + esc(step.url || '') + '</span></span>' +
        '<span class="fc-art-open">Open ↗</span>';
      col.appendChild(chip);
      requestAnimationFrame(function () { wrap.classList.add('in'); });
      return wrap;
    }

    /* ── Claude Code desktop skin (data-fc-skin="cc") ──────────────
       flowing assistant prose + muted tool-step chevron lines, the way the
       real Claude Code app renders. rich runs: **bold**, `code`, [text](url). */
    function parseCCruns(p) {
      var runs = [], re = /\*\*(.+?)\*\*|`([^`]+)`|\[([^\]]+)\]\(([^)]+)\)/g, last = 0, m;
      while ((m = re.exec(p))) {
        if (m.index > last) runs.push({ k: 't', t: p.slice(last, m.index) });
        if (m[1] != null) runs.push({ k: 'b', t: m[1] });
        else if (m[2] != null) runs.push({ k: 'c', t: m[2] });
        else runs.push({ k: 'a', t: m[3] });
        last = re.lastIndex;
      }
      if (last < p.length) runs.push({ k: 't', t: p.slice(last) });
      return runs;
    }
    function ccRunEl(r) {
      if (r.k === 'b') return document.createElement('b');
      if (r.k === 'c') { var c = document.createElement('code'); c.className = 'cc-code'; return c; }
      if (r.k === 'a') { var a = document.createElement('a'); a.className = 'cc-link'; a.href = '#'; return a; }
      return document.createElement('span');
    }
    function ccBullets(host, arr) {
      var ul = document.createElement('ul'); ul.className = 'cc-ul';
      arr.forEach(function (bt) {
        var li = document.createElement('li');
        parseCCruns(bt).forEach(function (r) { var e = ccRunEl(r); e.textContent = r.t; li.appendChild(e); });
        ul.appendChild(li);
      });
      host.appendChild(ul);
    }
    function ccMsg() { var d = row('cc-msg fc-pop'); requestAnimationFrame(function () { d.classList.add('in'); }); return d; }
    function fillCC(host, step) {
      String(step.s).split('\n\n').forEach(function (para) {
        var p = document.createElement('p'); p.className = 'cc-p';
        parseCCruns(para).forEach(function (r) { var e = ccRunEl(r); e.textContent = r.t; p.appendChild(e); });
        host.appendChild(p);
      });
      if (step.bullets && step.bullets.length) ccBullets(host, step.bullets);
    }
    async function streamCC(host, step, id) {
      var paras = String(step.s).split('\n\n');
      for (var pi = 0; pi < paras.length; pi++) {
        var p = document.createElement('p'); p.className = 'cc-p'; host.appendChild(p);
        var runs = parseCCruns(paras[pi]);
        for (var ri = 0; ri < runs.length; ri++) {
          var el = ccRunEl(runs[ri]); p.appendChild(el);
          var t = runs[ri].t;
          for (var ci = 0; ci < t.length; ci++) {
            if (id !== runId) return; el.textContent += t[ci]; bottom();
            await sleep(rnd(streamMs * 0.7, streamMs * 1.3) + (t[ci] === ' ' ? streamMs * 0.2 : 0) + (/[.,]/.test(t[ci]) ? streamMs * 1.6 : 0));
          }
        }
      }
      if (step.bullets && step.bullets.length) { ccBullets(host, step.bullets); bottom(); }
    }
    function addTool(step) {
      var d = row('cc-tool fc-pop');
      var lb = document.createElement('span'); lb.className = 'cc-tool-lb'; lb.textContent = step.label; d.appendChild(lb);
      if (step.add != null || step.del != null) {
        var diff = document.createElement('span'); diff.className = 'cc-diff';
        if (step.add != null) { var a = document.createElement('span'); a.className = 'cc-add'; a.textContent = '+' + step.add; diff.appendChild(a); }
        if (step.del != null) { var r = document.createElement('span'); r.className = 'cc-del'; r.textContent = '-' + step.del; diff.appendChild(r); }
        d.appendChild(diff);
      }
      var ch = document.createElement('span'); ch.className = 'cc-chev'; ch.textContent = '›'; d.appendChild(ch);
      requestAnimationFrame(function () { d.classList.add('in'); });
      return d;
    }
    function ccIdle() {
      if (thread.querySelector('.cc-idle')) return;
      var d = row('cc-idle'); d.innerHTML = '<span class="cc-idle-star">✳</span>';
      requestAnimationFrame(function () { d.classList.add('in'); });
      return d;
    }

    /* ── popout / split-view (cc skin) ─────────────────────────────
       a top-bar trigger opens a side panel that shrinks the chat to skeleton
       "activity" bubbles and gives a preview the majority of the content area.
       the bottom command bar stays put as the one input you iterate in.
       two presets: browser (globe) and dev-server (play). */
    var CC_GLOBE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3c2.5 2.5 3.8 5.7 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.7-3.8-9s1.3-6.5 3.8-9z"/></svg>';
    var CC_PLAY = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M7 5l11 7-11 7z"/></svg>';
    function ccTriggers() { return root.querySelectorAll('[data-cc-pop]'); }
    function setTrigger(kind) {
      var ts = ccTriggers();
      for (var i = 0; i < ts.length; i++) ts[i].classList.toggle('on', !!kind && ts[i].getAttribute('data-cc-pop') === kind);
    }
    function ensureStage() {
      if (ccStage) return;
      ccStage = document.createElement('div'); ccStage.className = 'cc-stage';
      thread.parentNode.insertBefore(ccStage, thread);
      ccStage.appendChild(thread);
      ccPanel = document.createElement('div'); ccPanel.className = 'cc-panel'; ccPanel.setAttribute('data-cc-panel', '');
      ccStage.appendChild(ccPanel);
    }
    function ccSkel(right, w) {
      var l = document.createElement('div'); l.className = 'cc-skel-line' + (right ? ' r' : '');
      var b = document.createElement('div'); b.className = 'cc-skel'; b.style.width = w + 'px';
      l.appendChild(b); thread.appendChild(l);
      requestAnimationFrame(function () { l.classList.add('in'); });
      return l;
    }
    function skelHistory() {
      thread.innerHTML = '';
      [[false, 132], [true, 96], [false, 174], [true, 118], [false, 148], [true, 82]].forEach(function (s) { ccSkel(s[0], s[1]); });
    }
    function blk(host, cls, css) { var d = document.createElement('div'); d.className = 'cc-blk ' + (cls || ''); if (css) d.setAttribute('style', css); host.appendChild(d); return d; }
    function renderPanelBody(body, kind, ver) {
      body.innerHTML = '';
      if (kind === 'browser') {
        blk(body, 'cc-blk-title', 'width:52%');
        blk(body, '', 'width:88%');
        blk(body, '', 'width:72%');
        blk(body, 'cc-blk-card', 'height:' + (ver % 2 ? 118 : 92) + 'px');
        blk(body, '', 'width:80%');
        blk(body, '', 'width:' + (ver % 2 ? 62 : 46) + '%');
      } else {
        blk(body, 'cc-blk-bar', '');
        var r = document.createElement('div'); r.className = 'cc-blk-row'; body.appendChild(r);
        var n = ver % 2 ? 3 : 2;
        for (var i = 0; i < n; i++) { var t = document.createElement('div'); t.className = 'cc-blk-tile'; r.appendChild(t); }
        blk(body, '', 'width:82%');
        blk(body, '', 'width:' + (ver % 2 ? 68 : 54) + '%');
        blk(body, 'cc-blk-btn', 'width:120px;height:26px');
      }
    }
    function buildPanel(kind, url) {
      ccKind = kind; ccVer = 0;
      ccPanel.innerHTML = '';
      var chrome = document.createElement('div'); chrome.className = 'cc-panel-chrome';
      chrome.innerHTML = '<span class="cc-pc-ic">' + (kind === 'browser' ? CC_GLOBE : CC_PLAY) + '</span>' +
        '<span class="cc-pc-url">' + esc(url || 'localhost:3000') + '</span>';
      ccPanel.appendChild(chrome);
      var body = document.createElement('div'); body.className = 'cc-panel-body'; ccPanel.appendChild(body);
      renderPanelBody(body, kind, 0);
    }
    async function doPopout(step, id) {
      ensureStage(); skelHistory();
      buildPanel(step.kind || 'preview', step.url); setTrigger(step.kind || 'preview');
      root.querySelector('.fc-app').classList.add('cc-popped');
      ccPanel.classList.add('cc-working'); bottom(); await sleep(step.ms || 1100);
      if (id !== runId) return; ccPanel.classList.remove('cc-working');
    }
    function closePopout() {
      var app = root.querySelector('.fc-app'); if (app) app.classList.remove('cc-popped');
      setTrigger(null);
    }
    async function doIterate(step, id) {
      if (step.s) { await typeCompose(step.s, id); if (id !== runId) return; await sleep(280); showCaret(false); setCompose(''); }
      ccSkel(true, Math.min(210, 74 + (step.s ? step.s.length * 3 : 90))); bottom(); await sleep(300);
      if (ccPanel) {
        ccPanel.classList.add('cc-working'); await sleep(step.ms || 950);
        if (id !== runId) return; ccPanel.classList.remove('cc-working');
        var body = ccPanel.querySelector('.cc-panel-body'); if (body) renderPanelBody(body, ccKind, ++ccVer);
      }
    }

    function lastActions() { var all = thread.querySelectorAll('.fc-actions'); return all[all.length - 1] || null; }
    var MENU = [
      { key: 'source', label: "🔍 Where's this from?" },
      { key: 'challenge', label: '🤔 Challenge this' }
    ];
    function openMenu(acts, moreBtn, pick) {
      var old = acts.querySelector('.fc-menu'); if (old) old.remove();
      acts.style.position = 'relative';
      var menu = document.createElement('div'); menu.className = 'fc-menu';
      MENU.forEach(function (o) {
        var b = document.createElement('button'); b.type = 'button';
        b.className = 'fc-mi' + (o.key === pick ? ' on' : '');
        b.textContent = o.label; menu.appendChild(b);
      });
      acts.appendChild(menu);
      /* fly out to the right of the ⋯, centered vertically on it — not a dropdown over the text below */
      if (moreBtn) {
        menu.style.left = (moreBtn.offsetLeft + moreBtn.offsetWidth + 6) + 'px';
        menu.style.top = (moreBtn.offsetTop + moreBtn.offsetHeight / 2 - menu.offsetHeight / 2) + 'px';
      }
    }
    /* the bonk correction form: the ask, a box, and Send correction. data-fc-correct-q overrides the ask. */
    function buildCorrectForm() {
      var form = row('fc-correct fc-pop');
      form.innerHTML =
        '<div class="fc-correct-q">' + esc(root.getAttribute('data-fc-correct-q') || 'What should it have said?') + '</div>' +
        '<div class="fc-correct-box fc-empty" data-ph="The answer it should have given">' +
        '<span class="fc-correct-tx"></span><span class="fc-fix-caret"></span></div>' +
        '<button type="button" class="fc-send-fix">Send correction</button>';
      requestAnimationFrame(function () { form.classList.add('in'); });
      return { form: form, box: form.querySelector('.fc-correct-box'), tx: form.querySelector('.fc-correct-tx'),
        caret: form.querySelector('.fc-fix-caret'), send: form.querySelector('.fc-send-fix') };
    }
    async function typeInto(f, text, id) {
      f.caret.style.display = ''; var buf = '';
      for (var i = 0; i < text.length; i++) {
        var ch = text[i]; if (id !== runId) return; buf += ch; f.tx.textContent = buf; f.box.classList.remove('fc-empty'); bottom();
        await sleep(rnd(charMs * 0.8, charMs * 1.2) + (/[.,?"]/.test(ch) ? charMs * 0.9 : 0));
      }
    }
    function pressAct(step) {
      var acts = lastActions(); if (!acts) return;
      var btn = acts.querySelector('[data-act="' + step.btn + '"]');
      if (btn) btn.classList.add('on');
      if (step.btn === 'more') openMenu(acts, btn, step.pick);
      /* 🌐 translate: reveal the translation inline on the same card, no new message */
      if (step.btn === 'globe' && acts._tr && acts._host && !acts._host.querySelector('.fc-tr')) {
        var block = document.createElement('div'); block.className = 'fc-tr fc-pop';
        var lead = document.createElement('div'); lead.className = 'fc-tr-lead';
        lead.textContent = '🌐 ' + (step.trLabel || 'Translated');
        block.appendChild(lead);
        var body = document.createElement('div'); body.className = 'fc-body'; fillRich(body, acts._tr);
        block.appendChild(body);
        acts._host.insertBefore(block, acts._host.querySelector('.fc-conf') || null);
        requestAnimationFrame(function () { block.classList.add('in'); });
        bottom();
      }
      if (step.note) {
        var sys = row('fc-sys');
        sys.innerHTML = '<b>' + esc(step.by || 'you') + '</b> ' + esc(step.note);
        requestAnimationFrame(function () { sys.classList.add('in'); });
      }
    }

    /* ── walkthrough strip (ported from the terminal) ────────────── */
    function renderSteps() {
      if (!stepsMount) return;
      var chs = chapters(); stepsMount.innerHTML = '';
      stepsMount.style.display = chs.length ? '' : 'none';
      chs.forEach(function (c) {
        var b = document.createElement('button'); b.type = 'button'; b.className = 'fc-step';
        b.textContent = c.label; b.addEventListener('click', function () { jump(c.at); });
        stepsMount.appendChild(b);
      });
    }
    function renderNote(ch) {
      if (!noteMount) return;
      if (!ch || (!ch.note && !ch.more)) { noteMount.innerHTML = ''; noteMount.style.display = 'none'; return; }
      var html = ch.note || '';
      if (ch.more) {
        var ext = /^https?:/.test(ch.more);
        html += ' <a class="fc-more" href="' + ch.more + '"' + (ext ? ' target="_blank" rel="noopener"' : '') +
          '>' + (ch.moreLabel || 'learn more') + ' <span aria-hidden="true">→</span></a>';
      }
      noteMount.innerHTML = html; noteMount.style.display = '';
    }
    function highlightStep(stepIdx) {
      var chs = chapters(), on = -1;
      chs.forEach(function (c, i) { if (c.at <= stepIdx) on = i; });
      if (stepsMount) {
        var pills = stepsMount.querySelectorAll('.fc-step');
        for (var i = 0; i < pills.length; i++) pills[i].classList.toggle('on', i === on);
      }
      renderNote(on >= 0 ? chs[on] : null);
    }

    /* drop a step's finished state in with no animation, for jump-to */
    function renderInstant(step) {
      if (step.t === 'user') { var b = addUser(step); b.parentNode.classList.add('in'); }
      else if (step.t === 'reply') {
        var sh = replyShell(step); sh.line.classList.add('in');
        fillRich(sh.body, step.s); addConf(sh.bubble, step.conf); addActions(sh.col, step, sh.bubble);
      }
      else if (step.t === 'source') { addSource(step).classList.add('in'); }
      else if (step.t === 'report') { addReport(step).classList.add('in'); }
      else if (step.t === 'writeup') { revealWriteup(step); }
      else if (step.t === 'tool') { addTool(step).classList.add('in'); }
      else if (step.t === 'popout') { if (step.close) { closePopout(); } else { ensureStage(); skelHistory(); buildPanel(step.kind || 'preview', step.url); setTrigger(step.kind || 'preview'); root.querySelector('.fc-app').classList.add('cc-popped'); } }
      else if (step.t === 'iterate') { ccSkel(true, 150); if (ccPanel) { var _b = ccPanel.querySelector('.cc-panel-body'); if (_b) renderPanelBody(_b, ccKind, ++ccVer); } }
      else if (step.t === 'claude') {
        if (isCode) { var cm = ccMsg(); cm.classList.add('in'); fillCC(cm, step); }
        else { var sc = claudeShell(step); sc.line.classList.add('in'); fillRich(sc.body, step.s); }
      }
      else if (step.t === 'artifact') { addArtifact(step).classList.add('in'); }
      else if (step.t === 'act') { pressAct(step); var s = thread.querySelector('.fc-sys:last-child'); if (s) s.classList.add('in'); }
      else if (step.t === 'post') { addPost(step).classList.add('in'); }
      else if (step.t === 'msg') { addMsg(step).classList.add('in'); }
      else if (step.t === 'expander') { addExpander(step).classList.add('in'); }
      else if (step.t === 'learn') { addLearn(step).classList.add('in'); }
      else if (step.t === 'idle') { showCaret(true); if (isCode) ccIdle(); }
      /* typing + gap are transient, nothing to leave behind */
    }

    async function play(from, to) {
      var seq = scenarios[activeIdx].seq;
      if (from == null) from = 0;
      if (to == null) to = seq.length;
      var id = ++runId; if (timer) clearTimeout(timer);
      thread.innerHTML = ''; setCompose(''); showCaret(false);
      if (isCode) { closePopout(); if (ccPanel) ccPanel.innerHTML = ''; }
      for (var j = 0; j < from && j < seq.length; j++) renderInstant(seq[j]);
      bottom();
      for (var i = from; i < to && i < seq.length; i++) {
        if (id !== runId) return; var step = seq[i];
        highlightStep(i);
        if (step.t === 'user') {
          if (step.prefill) { setCompose(step.s); showCaret(true); await sleep(750); }
          else { await typeCompose(step.s, id); await sleep(320); }
          showCaret(false); setCompose(''); addUser(step); bottom(); await sleep(560);
        }
        else if (step.t === 'typing') { var tr = typingRow(); bottom(); await sleep(step.ms || 1600); if (id === runId) tr.remove(); }
        else if (step.t === 'reply') { var sh = replyShell(step); await streamReply(sh, step, id); await sleep(560); }
        else if (step.t === 'source') { addSource(step); bottom(); await sleep(700); }
        else if (step.t === 'report') { addReport(step); bottom(); await sleep(1100); }
        else if (step.t === 'writeup') { revealWriteup(step); bottom(); await sleep(1000); }
        else if (step.t === 'tool') { addTool(step); bottom(); await sleep(step.ms || 700); }
        else if (step.t === 'popout') { if (step.close) { closePopout(); await sleep(500); } else { await doPopout(step, id); } }
        else if (step.t === 'iterate') { await doIterate(step, id); }
        else if (step.t === 'claude') {
          if (isCode) { var cm = ccMsg(); await streamCC(cm, step, id); await sleep(520); }
          else { var sc = claudeShell(step); await streamPlain(sc, step, id); await sleep(560); }
        }
        else if (step.t === 'artifact') { addArtifact(step); bottom(); await sleep(800); }
        else if (step.t === 'act') {
          pressAct(step); bottom();
          if (step.btn === 'bonk' && step.correction) {
            var f = buildCorrectForm(); bottom(); await sleep(450);
            await typeInto(f, step.correction, id); if (id !== runId) return;
            await sleep(500); f.send.classList.add('on'); bottom(); await sleep(750);
            if (id !== runId) return; f.form.remove();
          } else { await sleep(900); }
        }
        else if (step.t === 'post') { addPost(step); bottom(); await sleep(750); }
        else if (step.t === 'expander') { addExpander(step); bottom(); await sleep(500); }
        else if (step.t === 'msg') { addMsg(step); bottom(); await sleep(step.image ? 1100 : 800); }
        else if (step.t === 'learn') { addLearn(step); bottom(); await sleep(700); }
        else if (step.t === 'gap') { await sleep(step.ms || 600); }
        else if (step.t === 'idle') { showCaret(true); if (isCode) ccIdle(); }
        bottom();
      }
    }

    function jump(at) {
      var chs = chapters(), next;
      chs.forEach(function (c) { if (c.at > at && (next == null || c.at < next)) next = c.at; });
      play(at, next == null ? scenarios[activeIdx].seq.length : next);
    }
    var select = function (idx) { if (idx === activeIdx) return; activeIdx = idx; renderSteps(); play(); };

    var pills = [].slice.call(root.querySelectorAll('[data-fc-pill]'));
    pills.forEach(function (pill) {
      pill.addEventListener('click', function () {
        var idx = Number(pill.getAttribute('data-fc-pill'));
        pills.forEach(function (p, i) { p.setAttribute('aria-pressed', String(i === idx)); });
        select(idx);
      });
    });
    var rp = root.querySelector('[data-fc-replay]');
    if (rp) rp.addEventListener('click', function () { play(); });

    /* live: clicking a popout trigger toggles the split, outside a scripted step */
    var trigs = ccTriggers();
    for (var ti = 0; ti < trigs.length; ti++) {
      trigs[ti].addEventListener('click', function () {
        var kind = this.getAttribute('data-cc-pop');
        var app = root.querySelector('.fc-app');
        if (this.classList.contains('on')) { closePopout(); }
        else { ensureStage(); if (!thread.querySelector('.cc-skel-line')) skelHistory(); buildPanel(kind); setTrigger(kind); app.classList.add('cc-popped'); }
      });
    }

    /* let clicking the live action buttons feel real even outside a scripted act */
    thread.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('.fc-act') : null;
      if (!btn || btn.getAttribute('data-act') === 'more') return;
      var acts = btn.parentNode;
      if (btn.getAttribute('data-act') === 'bonk') btn.classList.toggle('on');
      else { acts.querySelectorAll('[data-act="up"],[data-act="down"]').forEach(function (b) { if (b !== btn) b.classList.remove('on'); }); btn.classList.toggle('on'); }
    });

    renderSteps();
    var started = false;
    new IntersectionObserver(function (es, obs) {
      es.forEach(function (e) { if (e.isIntersecting && !started) { started = true; play(); obs.disconnect(); } });
    }, { threshold: 0.25 }).observe(root);
  }

  function initAll() {
    var els = document.querySelectorAll('[data-fc]');
    for (var i = 0; i < els.length; i++) createChat(els[i]);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initAll);
  else initAll();
})();
