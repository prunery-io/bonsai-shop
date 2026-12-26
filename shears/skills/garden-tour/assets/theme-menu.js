// Builds the theme button and its menu. onChange gets the reader's choice: a theme, or null for
// the one each tour picked, and a mode, or null to follow the device. Both last in this browser.
const createThemeMenu = (button, onChange) => {
  const CHOICE_KEY = 'garden-tour-theme';
  const MODES = [[null, 'Auto'], ['light', 'Light'], ['dark', 'Dark']];
  const readChoice = () => {
    try {
      return JSON.parse(localStorage.getItem(CHOICE_KEY)) || {};
    } catch {
      return {};
    }
  };
  const { theme = null, mode = null } = readChoice();
  const choice = { theme, mode };
  let shown = null;

  const element = (tag, className, text = '') => {
    const made = document.createElement(tag);
    if (tag === 'button') made.type = 'button';
    if (className) made.className = className;
    made.textContent = text;
    return made;
  };
  const dotsOf = ({ swatch }) => {
    const dots = element('span', 'theme-dots');
    for (const color of swatch) {
      const dot = element('i');
      dot.style.background = color;
      dots.append(dot);
    }
    return dots;
  };

  const menu = element('div', 'theme-menu');
  menu.id = 'theme-menu';
  menu.popover = 'auto';
  menu.setAttribute('aria-label', 'Theme');
  button.after(menu);
  button.setAttribute('popovertarget', menu.id);
  button.setAttribute('aria-expanded', 'false');
  menu.addEventListener('toggle', (event) => button.setAttribute('aria-expanded', event.newState === 'open'));
  // A click inside a frame never reaches this page, so losing focus closes the menu too.
  addEventListener('blur', () => menu.hidePopover());

  const choose = (change) => {
    Object.assign(choice, change);
    try {
      localStorage.setItem(CHOICE_KEY, JSON.stringify(choice));
    } catch {
      // Storage is off, so the choice lasts until the page closes.
    }
    onChange({ ...choice });
    if (shown) show(shown);
  };

  // themes is every theme on offer. current is the one the page wears right now, in currentMode.
  const show = ({ themes, current, currentMode }) => {
    shown = { themes, current, currentMode };
    const wearing = themes.find(({ id }) => id === current) || themes[0];
    const hasChoice = themes.length > 1 || wearing?.modes.length > 1;
    button.hidden = !hasChoice;
    if (!hasChoice) return;
    button.replaceChildren(dotsOf(wearing));
    button.setAttribute('aria-label', `Theme: ${wearing.label}`);

    const focused = [...menu.querySelectorAll('button')].indexOf(document.activeElement);
    const name = element('p', '', themes.length > 1 ? wearing.label : 'Theme');
    const parts = [name];
    if (themes.length > 1) {
      const tiles = element('div', 'theme-tiles');
      for (const theme of themes) {
        const tile = element('button');
        tile.append(dotsOf(theme));
        tile.style.background = theme.ground[currentMode] || Object.values(theme.ground)[0];
        tile.title = theme.label;
        tile.setAttribute('aria-label', theme.label);
        tile.setAttribute('aria-pressed', theme === wearing);
        tile.onclick = () => choose({ theme: theme.id });
        const preview = () => { name.textContent = theme.label; };
        const restore = () => { name.textContent = wearing.label; };
        tile.addEventListener('pointerenter', preview);
        tile.addEventListener('pointerleave', restore);
        tile.addEventListener('focus', preview);
        tile.addEventListener('blur', restore);
        tiles.append(tile);
      }
      parts.push(tiles);
      if (choice.theme) {
        const original = element('button', 'theme-original', 'Back to the original');
        original.onclick = () => choose({ theme: null });
        parts.push(original);
      }
    }
    const modes = element('div', 'theme-modes');
    for (const [mode, label] of MODES) {
      const option = element('button', '', label);
      option.disabled = Boolean(mode) && !wearing.modes.includes(mode);
      option.setAttribute('aria-pressed', choice.mode === mode);
      option.onclick = () => choose({ mode });
      modes.append(option);
    }
    menu.replaceChildren(...parts, modes);
    if (focused >= 0) menu.querySelectorAll('button')[Math.min(focused, menu.querySelectorAll('button').length - 1)].focus();
  };

  return { choice, show };
};
