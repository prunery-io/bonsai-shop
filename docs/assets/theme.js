/*
  Puts the reader's theme on the page before it paints, then runs the two pickers in the sidebar.
  The choice stays in this browser. A theme with one mode ignores the light or dark setting.
*/
(function () {
  var root = document.documentElement;
  var night = matchMedia("(prefers-color-scheme: dark)");
  var kept = { look: "prunery", modes: "light dark", mode: "dark" };
  try { Object.assign(kept, JSON.parse(localStorage.getItem("shop-theme"))); } catch (e) {}

  function paint() {
    var modes = kept.modes.split(" ");
    var want = kept.mode === "system" ? (night.matches ? "dark" : "light") : kept.mode;
    root.dataset.theme = modes.indexOf(want) < 0 ? modes[0] : want;
    root.dataset.look = kept.look;
  }
  function keep() {
    paint();
    try { localStorage.setItem("shop-theme", JSON.stringify(kept)); } catch (e) {}
  }

  paint();
  night.addEventListener("change", paint);

  document.addEventListener("DOMContentLoaded", function () {
    var box = document.querySelector(".looks");
    if (!box) return;
    var look = box.querySelector("[data-pick-look]");
    var mode = box.querySelector("[data-pick-mode]");
    function show() {
      var one = kept.modes.indexOf(" ") < 0;
      look.value = kept.look;
      mode.disabled = one;
      mode.value = one ? kept.modes : kept.mode;
    }
    look.value = kept.look;
    if (look.selectedIndex < 0) kept.look = "prunery";
    look.value = kept.look;
    kept.modes = look.selectedOptions[0].dataset.modes;
    paint();
    look.addEventListener("change", function () {
      kept.look = look.value;
      kept.modes = look.selectedOptions[0].dataset.modes;
      keep();
      show();
    });
    mode.addEventListener("change", function () { kept.mode = mode.value; keep(); });
    show();
    box.hidden = false;
  });
})();
