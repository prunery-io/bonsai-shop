/*
  Section anchors for the prunery docs format. Runs on every page that loads it.
  For each section heading (h2.section, h2.head, h3.sub2) it makes sure there's a stable
  id and drops in a little 🔗 next to the heading. The link by itself just jumps to the
  section and sets the url hash, so it works with no js. This script adds the nice part:
  clicking it copies the full link to the clipboard and flashes "link copied".

  Ids come from the heading text. If a heading already has a hand-set id we leave it alone,
  so anything you want to pin to a permanent link can keep one.
*/
(function () {
  // the standard section headings, plus any bare h2/h3 sitting directly in the content
  // column (the interactions page is built that way). nested card titles like .rules .rule
  // h3 aren't direct children of .wrap, so they're left alone on purpose.
  var HEADINGS = ".wrap > h2, .wrap > h3, h2.section, h2.head, h3.sub2";

  function slug(text) {
    return text
      .toLowerCase()
      .replace(/[‘’']/g, "")        // drop apostrophes so "won't" -> "wont"
      .replace(/[^a-z0-9]+/g, "-")             // everything else -> hyphen (eats emoji too)
      .replace(/^-+|-+$/g, "")                 // trim leading/trailing hyphens
      .slice(0, 60) || "section";
  }

  function copy(text, anchor) {
    function flash() {
      anchor.classList.add("copied");
      setTimeout(function () { anchor.classList.remove("copied"); }, 1200);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(flash, flash);
    } else {
      flash(); // url hash is already set; user can copy from the address bar
    }
  }

  function ready(fn) {
    if (document.readyState !== "loading") fn();
    else document.addEventListener("DOMContentLoaded", fn);
  }

  ready(function () {
    var used = {};
    document.querySelectorAll("[id]").forEach(function (el) { used[el.id] = true; });

    document.querySelectorAll(HEADINGS).forEach(function (h) {
      var id = h.id;
      if (!id) {
        var base = slug(h.textContent), candidate = base, n = 2;
        while (used[candidate]) candidate = base + "-" + n++;
        id = candidate;
        h.id = id;
      }
      used[id] = true;

      var a = document.createElement("a");
      a.className = "anchor";
      a.href = "#" + id;
      a.setAttribute("aria-label", "Copy a link to this section");
      a.addEventListener("click", function (e) {
        e.preventDefault();
        if (history.replaceState) history.replaceState(null, "", "#" + id);
        else location.hash = id;
        var url = location.href.split("#")[0] + "#" + id;
        copy(url, a);
      });
      h.appendChild(a);
    });
  });
})();
