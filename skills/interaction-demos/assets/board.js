/* board.js — the animated "work a review-queue card" demo (fb-).
 *
 * Sibling to terminal.js (ft-) and chat.js (fc-). Same buildout: markup plus an embedded JSON
 * scenario array drive a vanilla engine, plays on scroll, replays on click. The difference is what
 * it drives: not a terminal or a chat pane but a review-queue card. The card markup you author in
 * the page carries the queue's own data- hooks (data-keep, data-addax, data-verb, data-sens,
 * data-scope, data-terms), and the styles are the queue's own (board.css, scoped under @scope). So
 * the demo isn't a lookalike, it's the card on strings: a fake cursor moves to a real hook and the
 * engine flips the same state class a live board would.
 *
 * Author a demo as:
 *   <div class="fb" data-fb>
 *     <div class="fb-steps" data-fb-steps></div>        (optional walkthrough pills)
 *     <div class="fb-stage" data-fb-stage> …card markup + an optional .fb-bar… </div>
 *     <div class="fb-note" data-fb-note></div>          (optional walkthrough note)
 *     <div class="fb-ctl"><button class="fb-replay" data-fb-replay>↻ replay</button></div>
 *     <script type="application/json" data-fb-scenarios>[ … ]</script>
 *   </div>
 * Whatever sits in the stage at load is the reset state; the engine restores it on every play and
 * adds the cursor and toast itself.
 *
 * A "fresh" axis (added mid-demo via the +Axis modal) lands unknown and Matters, so it carries a
 * small "will ask" note until a value is set. That string is configurable per instance via
 * data-fb-ask on the .fb root; it defaults to "the reviewer will ask" if the attribute is absent.
 *
 * A scenario is { "label": "…", "seq": [ step, … ], "chapters": [ {label, at, note, more, moreLabel} ] }.
 * Steps, all optional fields in brackets:
 *   {"t":"look","to":"<css>"[,"note":"…"]}                 move the cursor to an element and hold
 *   {"t":"matters","axis":"target"}                        tap an axis's Matters/N-A toggle, flip it
 *   {"t":"setscope","axis":"version","value":"2.0"}        tap an axis select, set it, clear its warn
 *   {"t":"addaxis","name":"region","values":"us, eu"}      tap +Axis, run the two-step modal, add the axis
 *   {"t":"merge","sib":0[,"blend":"…"][,"warn":"version"]} tap a sibling's Merge in; fold + flash + optional scope warn
 *   {"t":"terms","teach":{"concept":"…","system":"…","phrase":"…"}[,"rows":[[c,s,p],…]]}  the Terms glossary
 *   {"t":"keep"} / {"t":"drop"}                             tap Keep/Drop, set the card state, arm Commit
 *   {"t":"toast","s":"…"[,"err":true]}                      a board toast
 *   {"t":"note","s":"…"}                                    set the note strip (autoplay narration)
 *   {"t":"gap","ms":700} / {"t":"idle"}                     a pause / settle at the end
 * Two or more scenarios render a pill switcher; one shows none.
 */
(function () {
  "use strict";
  const CURSOR = '<svg viewBox="0 0 24 24"><path d="M4 2 L4 20 L9 15 L12.5 22 L15 21 L11.5 14 L18 14 Z" fill="#fff" stroke="#1a2030" stroke-width="1.3" stroke-linejoin="round"/></svg><span class="fb-ring"></span>';
  const esc = (s) => (s || "").replace(/[&<>"]/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[m]));
  const slug = (s) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-");
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  document.querySelectorAll("[data-fb]").forEach(setup);

  function setup(root) {
    const stage = root.querySelector("[data-fb-stage]");
    const raw = root.querySelector("[data-fb-scenarios]");
    if (!stage || !raw) return;
    let scenarios;
    try { scenarios = JSON.parse(raw.textContent); } catch (e) { return; }
    if (!Array.isArray(scenarios) || !scenarios.length) return;

    const pristine = stage.innerHTML;
    const stepsMount = root.querySelector("[data-fb-steps]");
    const noteMount = root.querySelector("[data-fb-note]");
    const replay = root.querySelector("[data-fb-replay]");

    let cursor, toast, token = 0, cur = 0;
    // pacing: slow by default so a reader can actually follow the moves. data-fb-speed scales it
    // (1 = this default, 0.7 = quicker, 1.4 = slower). every wait in the engine runs through T().
    const speed = Math.max(0.4, parseFloat(root.dataset.fbSpeed) || 1);
    const T = (ms) => Math.round(ms * 1.5 * speed);

    // a switcher when there's more than one scenario, same as the terminal/chat demos
    let pillsMount;
    if (scenarios.length > 1) {
      pillsMount = document.createElement("div");
      pillsMount.className = "fb-pills";
      scenarios.forEach((sc, i) => {
        const b = document.createElement("button");
        b.className = "fb-pill" + (i === 0 ? " on" : "");
        b.textContent = sc.label || "scenario " + (i + 1);
        b.addEventListener("click", () => { cur = i; syncPills(); play(); });
        pillsMount.appendChild(b);
      });
      root.insertBefore(pillsMount, root.firstChild);
    }
    const syncPills = () => pillsMount && [...pillsMount.children].forEach((b, i) => b.classList.toggle("on", i === cur));

    function reset() {
      stage.innerHTML = pristine;
      cursor = document.createElement("div"); cursor.className = "fb-cursor"; cursor.innerHTML = CURSOR;
      cursor.style.transition = `transform ${T(560) / 1000}s cubic-bezier(.22,.61,.36,1), opacity .3s`;
      toast = document.createElement("div"); toast.className = "fb-toast";
      stage.append(cursor, toast);
    }

    // ---- cursor + primitives ----
    async function cursorTo(el, fast, my) {
      if (!el) return true;
      const sr = stage.getBoundingClientRect(), er = el.getBoundingClientRect();
      const x = er.left - sr.left + Math.min(er.width / 2, 26) - 4;
      const y = er.top - sr.top + Math.min(er.height / 2, 16) - 2;
      cursor.classList.add("show");
      cursor.style.transform = `translate(${x}px, ${y}px)`;
      if (fast) return true;
      await wait(T(560)); return my === token;
    }
    async function tap(el, fast, my) {
      if (!(await cursorTo(el, fast, my))) return false;
      if (fast) return true;
      cursor.classList.add("press"); await wait(T(160)); cursor.classList.remove("press");
      return my === token;
    }
    async function beat(ms, fast, my) { if (fast) return true; await wait(T(ms)); return my === token; }
    const q = (sel) => stage.querySelector(sel);
    function showToast(s, err) {
      toast.className = "fb-toast" + (err ? " err" : "");
      toast.textContent = s; void toast.offsetWidth; toast.classList.add("show");
      const my = token; setTimeout(() => { if (my === token) toast.classList.remove("show"); }, T(2000));
    }
    async function type(inp, text, fast, my) {
      inp.classList.add("focus");
      if (fast) { inp.value = text; return true; }
      for (const ch of text) { inp.value += ch; await wait(T(42)); if (my !== token) return false; }
      return true;
    }

    // a native <select> can't be animated open, so the demo pops a faux menu, walks the cursor down to
    // the value, and commits it — the dropdown interaction a plain click would otherwise hide.
    async function openPick(sel, value, fast, my) {
      if (!sel) return true;
      if (![...sel.options].some((o) => o.value === value)) sel.add(new Option(value, value));
      const settle = () => {
        sel.value = value; sel.classList.remove("unk");
        const ax = sel.closest(".axis"); if (ax) { ax.classList.remove("block"); const w = ax.querySelector(".willask"); if (w) w.remove(); }
      };
      if (fast) { settle(); return true; }
      if (!(await tap(sel, fast, my))) return false;
      sel.classList.add("flash");
      const menu = document.createElement("div"); menu.className = "fb-menu";
      const opts = [...sel.options].filter((o) => o.value && o.value !== "__add");
      menu.innerHTML = opts.map((o) => `<div class="fb-menu-opt" data-v="${esc(o.value)}">${esc(o.text)}</div>`).join("");
      const sr = stage.getBoundingClientRect(), er = sel.getBoundingClientRect();
      menu.style.left = (er.left - sr.left) + "px"; menu.style.top = (er.bottom - sr.top + 4) + "px"; menu.style.minWidth = er.width + "px";
      stage.appendChild(menu);
      const kill = () => { menu.remove(); sel.classList.remove("flash"); };
      if (!(await beat(140, fast, my))) { kill(); return false; }
      const hot = [...menu.children].find((el) => el.dataset.v === value);
      if (hot) { if (!(await cursorTo(hot, false, my))) { kill(); return false; } hot.classList.add("hot"); }
      if (!(await beat(320, fast, my))) { kill(); return false; }
      cursor.classList.add("press"); await wait(T(160)); cursor.classList.remove("press");
      settle(); kill();
      return my === token;
    }

    function setNote(ch) {
      if (!noteMount || !ch) return;
      const more = ch.more ? ` <a href="${esc(ch.more)}">${esc(ch.moreLabel || "learn more")} →</a>` : "";
      noteMount.innerHTML = (ch.note || "") + more;
    }
    function markStep(i) { if (stepsMount) [...stepsMount.children].forEach((p, j) => p.classList.toggle("on", j === i)); }

    // ---- step handlers, each a puppet move over the real board markup ----
    async function runStep(s, fast, my) {
      switch (s.t) {
        case "look": {
          if (s.note && noteMount) noteMount.innerHTML = s.note;
          if (!(await cursorTo(q(s.to), fast, my))) return false;
          return beat(s.ms || 600, fast, my);
        }
        case "note": { if (noteMount) noteMount.innerHTML = s.s || ""; return true; }
        case "gap": return beat(s.ms || 600, fast, my);
        case "toast": { if (!fast) showToast(s.s, s.err); return beat(700, fast, my); }

        case "matters": {
          const btn = q(`[data-sens$="|${s.axis}"]`); if (!btn) return true;
          if (!(await tap(btn, fast, my))) return false;
          const on = !btn.classList.contains("on");
          btn.classList.toggle("on", on); btn.textContent = on ? "Matters" : "N/A";
          const axis = btn.closest(".axis"); const sel = axis && axis.querySelector("select.pick");
          if (axis && sel) { const unk = !sel.value; axis.classList.toggle("block", on && unk); sel.classList.toggle("unk", on && unk); }
          return beat(500, fast, my);
        }
        case "setscope": {
          if (!(await openPick(q(`[data-scope$="|${s.axis}"]`), s.value, fast, my))) return false;
          const warn = q(".scopewarn"); if (warn) warn.remove();   // the chosen value settles the merge clash
          return beat(500, fast, my);
        }
        case "pick": {
          if (!(await openPick(q(s.sel), s.value, fast, my))) return false;
          return beat(400, fast, my);
        }
        case "addaxis": {
          const add = q("[data-addax]"); if (!add) return true;
          if (!(await tap(add, fast, my))) return false;
          const a = slug(s.name);
          if (!(await modalInput(`New axis for this family`, s.name, fast, my))) return false;
          if (!(await modalInput(`Allowed values for "${a}"`, s.values, fast, my))) return false;
          const vals = s.values.split(",").map((x) => x.trim()).filter(Boolean);
          const opts = `<option value="" selected>?? Unknown</option>` + vals.map((v) => `<option value="${esc(v)}">${esc(v)}</option>`).join("") + `<option value="__add">+ Add value…</option>`;
          const node = document.createElement("span");
          const askText = root.dataset.fbAsk || "the reviewer will ask";
          node.className = "axis block fresh";   // a fresh axis lands unknown + Matters, so the reviewer will ask until it's set
          node.innerHTML = `<span class="an">${esc(a)}</span><select class="pick unk">${opts}</select><button class="sens on">Matters</button><span class="willask">${esc(askText)}</span>`;
          add.parentNode.insertBefore(node, add);
          if (!fast) showToast(`Axis "${a}" added to ${famLabel()}`);
          return beat(700, fast, my);
        }
        case "merge": {
          const sib = stage.querySelectorAll(".sib")[s.sib || 0]; if (!sib) return true;
          const btn = sib.querySelector('[data-verb$="|merge"]'); if (!(await tap(btn, fast, my))) return false;
          sib.classList.add("acted-merged");
          const verbs = sib.querySelector(".verbs");
          if (verbs) verbs.innerHTML = `<span class="verb-done">Merged</span><span class="verb-note">removed on commit</span>`;
          const fact = q(".fact");
          if (fact) { if (s.blend) fact.value = s.blend; if (!fast) { fact.classList.add("flash"); setTimeout(() => fact.classList.remove("flash"), 2000); } }
          if (s.warn && !q(".scopewarn")) {
            const warn = document.createElement("div"); warn.className = "scopewarn";
            warn.textContent = `⚠ A merged sibling scopes ${s.warn} differently. Set the merged value in Scope above before this lands.`;
            const anchor = q(".scope:not(.cov-block)") || q(".scope"); anchor.after(warn);
          }
          if (!fast) showToast("Merged");
          return beat(800, fast, my);
        }
        case "terms": {
          const btn = q("[data-terms]"); if (!btn) return true;
          if (!(await tap(btn, fast, my))) return false;
          return termsModal(s, fast, my);
        }
        case "link": {
          const btn = q("[data-linkdoc]"); if (!(await tap(btn, fast, my))) return false;
          const arena = s.arena === "internal" ? "internal" : "external";
          if (!(await askLinkModal(arena, s.url, fast, my))) return false;
          const cov = q(".cov-block");
          if (cov) {
            const chips = cov.querySelectorAll(".cov"), idx = arena === "external" ? 0 : 1;
            if (chips[idx]) { chips[idx].className = "cov full"; chips[idx].textContent = idx === 0 ? "Surfaced" : "Backed"; }
            const short = s.url.replace(/^https?:\/\//, "").replace(/\/$/, "");
            const chip = document.createElement("span"); chip.className = "linkchip";
            chip.innerHTML = `<span class="lk-i">${arena === "external" ? "🌎" : "🔒"}</span><a class="lk-u" href="#" title="${esc(s.url)}">${esc(short.length > 46 ? short.slice(0, 45) + "…" : short)}</a><button class="lk-x" title="Remove this link">✕</button>`;
            cov.insertBefore(chip, cov.querySelector(".linkdoc"));
          }
          if (!fast) showToast("Linked");
          return beat(700, fast, my);
        }
        case "unlink": {
          const chip = stage.querySelectorAll(".cov-block .linkchip")[s.index || 0]; if (!chip) return true;
          if (!(await tap(chip.querySelector(".lk-x"), fast, my))) return false;
          const isExt = (chip.querySelector(".lk-i").textContent || "") === "🌎";
          chip.remove();
          const covs = q(".cov-block").querySelectorAll(".cov"), idx = isExt ? 0 : 1;
          if (covs[idx]) covs[idx].className = "cov " + (s.to || "none");
          if (!fast) showToast("Link removed");
          return beat(600, fast, my);
        }
        case "keep": case "drop": {
          const btn = q(`[data-${s.t}]`); if (!(await tap(btn, fast, my))) return false;
          const card = q(".card");
          card.classList.remove("st-approve", "st-reject");
          card.classList.add(s.t === "keep" ? "st-approve" : "st-reject");
          q(".act.keep") && q(".act.keep").classList.toggle("on", s.t === "keep");
          q(".act.drop") && q(".act.drop").classList.toggle("on", s.t === "drop");
          const commit = q(".fb-commit"); if (commit) { commit.classList.add("live"); commit.textContent = "Commit 1 decision"; }
          if (!fast) showToast(s.msg || (s.t === "keep" ? "Kept, live on commit" : "Dropped"));
          return beat(700, fast, my);
        }
        case "idle": return true;
        default: return true;
      }
    }

    function famLabel() { const t = q(".tag"); return t ? t.textContent.replace(/\s*✎\s*$/, "").trim() : "this family"; }

    // a modal with one text input (the board's askText chrome): open, type, click OK, close
    async function modalInput(title, value, fast, my) {
      const ov = document.createElement("div"); ov.className = "modal-overlay";
      ov.innerHTML = `<div class="modal"><div class="modal-head"><h3>${esc(title)}</h3><button class="mclose">✕</button></div>`
        + `<input class="ask-input" type="text"><div class="modal-actions"><button class="btn ghost">Cancel</button><button class="btn primary" data-ok>OK</button></div></div>`;
      stage.appendChild(ov);
      const inp = ov.querySelector(".ask-input"), ok = ov.querySelector("[data-ok]");
      if (!(await cursorTo(inp, fast, my))) { ov.remove(); return false; }
      if (!(await type(inp, value, fast, my))) { ov.remove(); return false; }
      await beat(250, fast, my);
      if (!(await tap(ok, fast, my))) { ov.remove(); return false; }
      ov.remove(); return my === token;
    }

    // the Link-a-doc modal (the board's askLink): pick an arena, type the url, Link. adds the chip and
    // flips that arena to full on the card that owns the coverage block.
    async function askLinkModal(arena, url, fast, my) {
      const ov = document.createElement("div"); ov.className = "modal-overlay";
      ov.innerHTML = `<div class="modal"><div class="modal-head"><h3>Link a doc</h3><button class="mclose">✕</button></div>`
        + `<div class="seg"><button class="seg-opt on" data-kind="external">🌎 Surfaced<span class="seg-sub">public footprint (a public docs site, a blog post)</span></button>`
        + `<button class="seg-opt" data-kind="internal">🔒 Backed<span class="seg-sub">internal support (an internal wiki, a runbook)</span></button></div>`
        + `<input class="ask-input" type="text" placeholder="https://…"><div class="modal-actions"><button class="btn ghost">Cancel</button><button class="btn primary" data-ok>Link</button></div></div>`;
      stage.appendChild(ov);
      const segs = [...ov.querySelectorAll(".seg-opt")], inp = ov.querySelector(".ask-input"), ok = ov.querySelector("[data-ok]");
      const target = segs.find((b) => b.dataset.kind === arena);
      if (!(await tap(target, fast, my))) { ov.remove(); return false; }
      segs.forEach((b) => b.classList.toggle("on", b === target));
      if (!(await cursorTo(inp, fast, my))) { ov.remove(); return false; }
      if (!(await type(inp, url, fast, my))) { ov.remove(); return false; }
      if (!(await beat(200, fast, my))) { ov.remove(); return false; }
      if (!(await tap(ok, fast, my))) { ov.remove(); return false; }
      ov.remove(); return my === token;
    }

    // the Terms glossary (the board's glossaryModal): show any seeded rows, teach one term, close
    async function termsModal(s, fast, my) {
      const rows = (s.rows || []).map(([c, sy, p]) => `<div class="gloss-row"><span class="gloss-c">${esc(c)}</span><span class="gloss-t">${esc(sy)}</span><span class="gloss-p">${esc(p)}</span></div>`).join("")
        || `<div class="nosibs" style="font-size:12px;color:var(--dim)">No terms yet.</div>`;
      const ov = document.createElement("div"); ov.className = "modal-overlay";
      ov.innerHTML = `<div class="modal"><div class="modal-head"><h3>Terms · ${esc(famLabel())}</h3><button class="mclose">✕</button></div>`
        + `<div class="gloss-list" data-rows>${rows}</div>`
        + `<div class="gloss-add"><input class="ask-input" data-g="concept" placeholder="concept"><select class="ask-input" data-g="system"><option>system…</option></select><input class="ask-input" data-g="phrase" placeholder="phrase"></div>`
        + `<div class="modal-actions"><button class="btn ghost">Done</button><button class="btn primary" data-teach>Teach term</button></div></div>`;
      stage.appendChild(ov);
      const t = s.teach;
      if (t) {
        const list = ov.querySelector("[data-rows]"), sysSel = ov.querySelector('[data-g="system"]');
        sysSel.add(new Option(t.system, t.system)); sysSel.value = t.system;
        if (!(await type(ov.querySelector('[data-g="concept"]'), t.concept, fast, my))) { ov.remove(); return false; }
        if (!(await cursorTo(sysSel, fast, my))) { ov.remove(); return false; }
        if (!(await type(ov.querySelector('[data-g="phrase"]'), t.phrase, fast, my))) { ov.remove(); return false; }
        if (!(await tap(ov.querySelector("[data-teach]"), fast, my))) { ov.remove(); return false; }
        if (list.querySelector(".nosibs")) list.innerHTML = "";
        list.insertAdjacentHTML("beforeend", `<div class="gloss-row"><span class="gloss-c">${esc(t.concept)}</span><span class="gloss-t">${esc(t.system)}</span><span class="gloss-p">${esc(t.phrase)}</span></div>`);
        if (!fast) showToast(`Taught "${t.concept}" for ${t.system}`);
        await beat(700, fast, my);
      }
      if (!(await tap(ov.querySelector(".btn.ghost"), fast, my))) { ov.remove(); return false; }
      ov.remove(); return my === token;
    }

    // ---- the runner ----
    async function play(opts) {
      opts = opts || {};
      const my = ++token;
      reset();
      const sc = scenarios[cur], seq = sc.seq || [], chs = sc.chapters || [];
      let end = seq.length, fastUntil = 0;
      if (opts.chapter != null) {
        fastUntil = chs[opts.chapter].at;
        end = (chs[opts.chapter + 1] && chs[opts.chapter + 1].at) || seq.length;
        setNote(chs[opts.chapter]); markStep(opts.chapter);
      }
      for (let i = 0; i < end; i++) {
        if (my !== token) return;
        if (opts.chapter == null) { const ci = chs.findIndex((c) => c.at === i); if (ci >= 0) { setNote(chs[ci]); markStep(ci); } }
        const ok = await runStep(seq[i], i < fastUntil, my);
        if (!ok || my !== token) return;
      }
    }

    // chapter pills, same walkthrough mechanic as the other two demos
    if (stepsMount && (scenarios[0].chapters || []).length) {
      scenarios[0].chapters.forEach((ch, i) => {
        const b = document.createElement("button");
        b.className = "fb-step"; b.textContent = ch.label;
        b.addEventListener("click", () => play({ chapter: i }));
        stepsMount.appendChild(b);
      });
    }
    if (replay) replay.addEventListener("click", () => play());

    reset();
    let started = false;
    const io = new IntersectionObserver((es) => {
      es.forEach((e) => { if (e.isIntersecting && !started) { started = true; play(); } });
    }, { threshold: 0.4 });
    io.observe(root);
  }
})();
