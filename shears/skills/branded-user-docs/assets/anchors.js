/*
  Adds a # link to every section heading. The link jumps to the section without script; with it,
  a click also copies the full link and flashes a confirmation. Also marks the section you're
  reading in the On This Page rail.
*/
(function () {
  function copied(a) {
    a.classList.add("copied");
    setTimeout(function () { a.classList.remove("copied"); }, 1200);
  }

  function init() {
    document.querySelectorAll("h2.head[id], h3.sub2[id]").forEach(function (h) {
      var a = document.createElement("a");
      a.className = "anchor";
      a.href = "#" + h.id;
      a.setAttribute("aria-label", "Link to " + h.textContent);
      a.addEventListener("click", function () {
        var url = location.href.split("#")[0] + "#" + h.id;
        if (navigator.clipboard) navigator.clipboard.writeText(url).then(function () { copied(a); }, function () {});
      });
      h.appendChild(a);
    });

    var links = document.querySelectorAll(".toc a");
    if (!links.length) return;
    var heads = [].map.call(links, function (l) { return document.getElementById(l.hash.slice(1)); });
    function mark() {
      var current = 0;
      heads.forEach(function (h, n) { if (h && h.getBoundingClientRect().top < 120) current = n; });
      links.forEach(function (l, n) { l.classList.toggle("on", n === current); });
    }
    addEventListener("scroll", mark, { passive: true });
    mark();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
