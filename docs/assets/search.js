/*
  The search box in the sidebar. It loads assets/search.json the first time somebody uses it, then
  looks through every heading and paragraph in the docs. A result opens its page at that section.
  Cmd+K or Ctrl+K moves to the box from anywhere on the page.
*/
(function () {
  var MOST = 8;
  var AROUND = 60; // letters of a paragraph to show before the word that matched
  var LONGEST = 150;
  var GAP = 6;
  var base = document.currentScript.dataset.base;
  var pages = null;
  var active = -1;

  function init() {
    var box = document.querySelector(".search");
    var input = box.querySelector("input");
    var panel = box.querySelector(".results");
    var list = panel.querySelector("[role=listbox]");
    var status = panel.querySelector("[role=status]");
    box.hidden = false;

    function load() {
      pages = pages || fetch(base + "assets/search.json").then(function (res) {
        if (!res.ok) throw new Error(res.status);
        return res.json();
      });
      return pages;
    }
    function wordsOf(text) { return text.trim().toLowerCase().split(/\s+/).filter(Boolean); }
    function hasEvery(words, text) { return words.every(function (word) { return text.indexOf(word) >= 0; }); }
    // The more of the words a heading has, the higher it goes.
    function find(sections, words) {
      function inHeading(section) {
        var heading = section.heading.toLowerCase();
        return words.filter(function (word) { return heading.indexOf(word) >= 0; }).length;
      }
      return sections.filter(function (section) {
        return hasEvery(words, [section.heading, section.page, section.plugin, section.text].join(" ").toLowerCase());
      }).sort(function (a, b) { return inHeading(b) - inHeading(a); }).slice(0, MOST);
    }
    function snippet(text, words) {
      var at = Math.max(0, Math.min.apply(null, words.map(function (word) {
        var found = text.toLowerCase().indexOf(word);
        return found < 0 ? text.length : found;
      })));
      if (at === text.length) at = 0;
      var from = at > AROUND ? text.lastIndexOf(" ", at - AROUND) + 1 : 0;
      return (from ? "\u2026" : "") + text.slice(from, from + LONGEST) + (text.length > from + LONGEST ? "\u2026" : "");
    }
    function marked(tag, text, words) {
      var element = document.createElement(tag);
      var pattern = new RegExp("(" + words.map(function (word) { return word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }).join("|") + ")", "gi");
      text.split(pattern).forEach(function (part, i) {
        if (i % 2) element.appendChild(document.createElement("mark")).textContent = part;
        else element.append(part);
      });
      return element;
    }
    function setActive(to) {
      var options = list.querySelectorAll("a");
      active = options.length ? (to + options.length) % options.length : -1;
      options.forEach(function (option, i) { option.setAttribute("aria-selected", i === active); });
      if (active < 0) { input.removeAttribute("aria-activedescendant"); return; }
      input.setAttribute("aria-activedescendant", options[active].id);
      options[active].scrollIntoView({ block: "nearest" });
    }
    function open() {
      panel.style.setProperty("--under", input.getBoundingClientRect().bottom + GAP + "px");
      panel.hidden = false;
      input.setAttribute("aria-expanded", true);
    }
    function close() {
      panel.hidden = true;
      input.setAttribute("aria-expanded", false);
      input.removeAttribute("aria-activedescendant");
    }
    function say(text, onlyHeard) {
      status.textContent = text;
      status.classList.toggle("only-heard", onlyHeard);
    }
    function show() {
      var words = wordsOf(input.value);
      if (!words.length) { close(); return; }
      load().then(function (sections) {
        if (wordsOf(input.value).join(" ") !== words.join(" ") || document.activeElement !== input) return;
        var found = find(sections, words);
        list.replaceChildren.apply(list, found.map(function (section, i) {
          var link = document.createElement("a");
          link.id = "result-" + i;
          link.setAttribute("role", "option");
          link.tabIndex = -1;
          link.href = base + section.url;
          var where = document.createElement("small");
          where.textContent = section.plugin === section.page || !section.plugin ? section.page : section.plugin + ", " + section.page;
          link.append(marked("b", section.heading, words), where, marked("span", snippet(section.text, words), words));
          link.addEventListener("click", close);
          return link;
        }));
        say(found.length ? found.length + (found.length === 1 ? " result" : " results") : "Nothing matches.", found.length > 0);
        open();
        setActive(found.length ? 0 : -1);
      }).catch(function () {
        pages = null; // The next key tries again.
        list.replaceChildren();
        say("Search didn't load. Try again.", false);
        open();
      });
    }

    input.addEventListener("focus", function () { load().catch(function () { pages = null; }); show(); });
    input.addEventListener("input", show);
    input.addEventListener("blur", close);
    panel.addEventListener("pointerdown", function (event) { event.preventDefault(); });
    input.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && !panel.hidden) { event.preventDefault(); close(); return; }
      if (panel.hidden || active < 0) return;
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        setActive(active + (event.key === "ArrowDown" ? 1 : -1));
      }
      if (event.key === "Enter") { event.preventDefault(); list.querySelectorAll("a")[active].click(); }
    });
    document.addEventListener("keydown", function (event) {
      if (event.key.toLowerCase() !== "k" || !(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
      event.preventDefault();
      input.focus();
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
