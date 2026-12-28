/*
  Puts the reader's theme on the page before it paints, then hands the button by the logo to Garden
  Tour's theme menu. The choice stays in this browser. A theme with one mode ignores light or dark.
*/
(function () {
  var root = document.documentElement;
  var night = matchMedia("(prefers-color-scheme: dark)");
  var themes = window.SHOP_THEMES;
  var kept = {};
  try {
    kept = JSON.parse(localStorage.getItem("garden-tour-theme")) || {};
    // What somebody picked before the menu changed
    var old = JSON.parse(localStorage.getItem("shop-theme"));
    if (old) {
      if (!kept.theme && !kept.mode) kept = { theme: old.look, mode: old.mode === "system" ? null : old.mode };
      localStorage.setItem("garden-tour-theme", JSON.stringify(kept));
      localStorage.removeItem("shop-theme");
    }
  } catch (e) {}

  function paint(choice) {
    var theme = themes.filter(function (t) { return t.id === choice.theme; })[0] || themes[0];
    var want = choice.mode || (night.matches ? "dark" : "light");
    var mode = theme.modes.indexOf(want) < 0 ? theme.modes[0] : want;
    root.dataset.theme = mode;
    root.dataset.look = theme.id;
    return { themes: themes, current: theme.id, currentMode: mode };
  }

  paint(kept);
  document.addEventListener("DOMContentLoaded", function () {
    var button = document.querySelector(".theme-button");
    var menu = createThemeMenu(button, function (choice) { menu.show(paint(choice)); });
    menu.show(paint(menu.choice));
    night.addEventListener("change", function () { menu.show(paint(menu.choice)); });
  });
})();
