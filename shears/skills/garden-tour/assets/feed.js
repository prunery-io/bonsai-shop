{
  const ARCHIVE = 'all';
  const MAX_ICONS = 4;
  const FEWEST_CHOICES = 2; // "All" and one other is no choice
  const PICKER_WIDTH = 300;
  const PICKER_MARGIN = 16;
  const PICKER_GAP = 6;
  const PIN = '<svg class="pin" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 2h8v2l-1 1v6l4 4v2h-6v5l-1 2-1-2v-5H5v-2l4-4V5L8 4z"/></svg>';
  const SEEN_KEY = 'garden-tour-seen';
  const root = document.documentElement;
  const menu = document.querySelector('.days');
  const dayButton = document.querySelector('.day');
  const frame = document.querySelector('iframe');
  const logo = document.querySelector('header h1 img');

  let wearing = null;

  const readSeen = () => {
    try {
      return JSON.parse(localStorage.getItem(SEEN_KEY)) || {};
    } catch {
      return {};
    }
  };
  const seen = readSeen();
  const isUnseen = (day) => seen[day.id] !== day.version;
  const markSeen = (day) => {
    seen[day.id] = day.version;
    try {
      localStorage.setItem(SEEN_KEY, JSON.stringify(seen));
    } catch {
      // Storage is off, so every day looks new next time.
    }
  };

  const nameOf = (day) => {
    const date = new Date(`${day.id}T12:00`);
    const isThisYear = date.getFullYear() === new Date().getFullYear();
    return date.toLocaleDateString(undefined, isThisYear ? { weekday: 'short', month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' });
  };
  const element = (tag, className = '', words = '') => {
    const made = document.createElement(tag);
    if (tag === 'button') made.type = 'button';
    if (className) made.className = className;
    made.textContent = words;
    return made;
  };
  const imageFor = (icon) => {
    const img = new Image();
    img.alt = '';
    img.dataset.icon = icon;
    return img;
  };
  const allTours = DAYS.flatMap(({ tours }) => tours);
  const onePerProduct = (tours) => [...new Map(tours.map((tour) => [tour.product, tour])).values()];
  const allProducts = onePerProduct(allTours);
  // With one product every row would have the same icon, so its versions say more.
  const detailsFor = (day) => {
    const details = element('span', 'details');
    const [first] = day.tours;
    if (allProducts.length === 1 && first.version) {
      details.append(first.version);
      return details;
    }
    const icons = [...new Set(day.tours.flatMap((tour) => tour.icons))];
    details.append(...icons.slice(0, MAX_ICONS).map(imageFor));
    if (icons.length > MAX_ICONS) details.append(`+${icons.length - MAX_ICONS}`);
    return details;
  };
  const describeRow = (row, day, isOpen) => {
    const facts = [nameOf(day), day.pinned && 'pinned', isUnseen(day) && 'new', ...onePerProduct(day.tours).map(({ product, version }) => `${product} ${version}`.trim())];
    row.setAttribute('aria-label', facts.filter(Boolean).join(', '));
    row.setAttribute('aria-current', isOpen);
    row.classList.toggle('unseen', isUnseen(day));
  };
  const goTo = (hash) => {
    menu.hidePopover();
    if (location.hash === `#${hash}`) route();
    else location.hash = hash;
  };
  const newest = DAYS.filter(({ pinned }) => !pinned).slice(0, DAYS_IN_MENU);
  const menuDays = DAYS.filter((day) => day.pinned || newest.includes(day));
  const rows = menuDays.map((day) => {
    const row = element('button');
    row.append(element('span', 'date', nameOf(day)), detailsFor(day));
    if (day.pinned) row.insertAdjacentHTML('beforeend', PIN);
    row.onclick = () => goTo(day.id);
    menu.append(row);
    return row;
  });
  if (menuDays.length < DAYS.length) {
    const more = element('button', 'more');
    more.append(element('span', 'date', 'More'), element('span', 'details', DAYS.length));
    more.setAttribute('aria-label', `More, all ${DAYS.length}`);
    more.onclick = () => goTo(ARCHIVE);
    menu.append(more);
    rows.push(more);
  }

  // Every tour on the link, by month, with a filter for each product and a search.
  const archive = document.querySelector('.archive');
  const list = archive.querySelector('.list');
  const search = archive.querySelector('input');
  let product = null;
  let platform = null;
  const entryFor = (day, tour) => {
    const entry = element('a', 'entry');
    entry.href = `#${day.id}-${tour.tab}`;
    const about = element('span', 'about');
    about.append(element('b', '', tour.title), element('span', '', tour.lead));
    const icons = element('span', tour.icons.length > 1 ? 'icon-group' : 'icon-single');
    icons.append(...tour.icons.slice(0, MAX_ICONS).map(imageFor));
    entry.append(icons, element('span', 'release', `${tour.product} ${tour.version}`.trim()), about, element('time', '', nameOf(day)));
    return entry;
  };
  let found = [];
  const claudeButton = archive.querySelector('.copy-for-claude');
  const showArchive = () => {
    found = [];
    claudeButton.textContent = 'Copy for Claude';
    const words = search.value.trim().toLowerCase().split(/\s+/);
    const matches = (tour) => (!product || tour.product === product || tour.apps.includes(appOf.get(product)))
      && (!platform || tour.platforms.includes(platform))
      && words.every((word) => `${tour.product} ${tour.version} ${tour.title} ${tour.lead} ${tour.platforms.join(' ')}`.toLowerCase().includes(word));
    const parts = [];
    let month = '';
    for (const day of DAYS) {
      const matching = day.tours.filter(matches);
      if (!matching.length) continue;
      found.push(...matching.filter(({ claude }) => claude).map((tour) => ({ day, tour })));
      const dayMonth = new Date(`${day.id}T12:00`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
      if (dayMonth !== month) parts.push(element('h2', '', dayMonth));
      month = dayMonth;
      parts.push(...matching.map((tour) => entryFor(day, tour)));
    }
    claudeButton.hidden = !found.length;
    list.replaceChildren(...(parts.length ? parts : [element('p', 'none', 'Nothing matches.')]));
    if (wearing) showPictures(wearing.mode, wearing.theme);
  };
  const arrowThrough = (panel) => panel.addEventListener('keydown', (event) => {
    const by = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!by) return;
    event.preventDefault();
    const items = [...panel.querySelectorAll('button')];
    items[(items.indexOf(document.activeElement) + by + items.length) % items.length].focus();
  });
  // A button that opens a list to pick one from. choices are { value, label, icon, count }.
  const createPicker = (button, choices, onPick) => {
    const hasChoice = choices.length > FEWEST_CHOICES;
    button.hidden = !hasChoice;
    if (!hasChoice) return;
    const panel = element('div', 'picker-list');
    panel.id = `${button.id}-list`;
    panel.popover = 'auto';
    button.after(panel);
    button.setAttribute('popovertarget', panel.id);
    button.setAttribute('aria-expanded', false);
    const fill = (target, { label, icon }) => target.replaceChildren(...(icon ? [imageFor(icon)] : []), element('span', '', label));
    const options = choices.map((choice) => {
      const option = element('button', '');
      fill(option, choice);
      option.append(element('small', '', choice.count));
      option.onclick = () => {
        panel.hidePopover();
        pick(choice);
      };
      panel.append(option);
      return option;
    });
    const pick = (choice) => {
      fill(button, choice);
      options.forEach((option, i) => option.setAttribute('aria-pressed', choices[i] === choice));
      onPick(choice.value);
    };
    panel.addEventListener('beforetoggle', () => {
      const { left, bottom } = button.getBoundingClientRect();
      const farthest = innerWidth - PICKER_WIDTH - PICKER_MARGIN;
      panel.style.top = `${bottom + PICKER_GAP}px`;
      panel.style.left = `${Math.max(PICKER_MARGIN, Math.min(left, farthest))}px`;
    });
    panel.addEventListener('toggle', (event) => {
      const isOpen = event.newState === 'open';
      button.setAttribute('aria-expanded', isOpen);
      if (isOpen) panel.querySelector('[aria-pressed=true]').focus();
    });
    arrowThrough(panel);
    archive.addEventListener('scroll', () => panel.hidePopover(), { passive: true });
    pick(choices[0]);
  };
  const appOf = new Map(allTours.filter(({ apps }) => apps.length === 1).map((tour) => [tour.product, tour.apps[0]]));
  const countOf = (matches) => allTours.filter(matches).length;
  const byName = (a, b) => a.label.localeCompare(b.label);
  const productChoices = allProducts.map(({ product: name, icons }) => ({
    value: name,
    label: name,
    icon: icons.length === 1 && icons[0],
    count: countOf((tour) => tour.product === name || tour.apps.includes(appOf.get(name))),
  })).sort(byName);
  const platformChoices = [...new Set(allTours.flatMap((tour) => tour.platforms))]
    .map((name) => ({ value: name, label: name, count: countOf((tour) => tour.platforms.includes(name)) })).sort(byName);
  const hasVersions = DAYS.some(({ tours }) => tours.some(({ version }) => version));
  archive.querySelector('h1').textContent = hasVersions ? 'All releases' : 'Everything so far';
  claudeButton.onclick = async () => {
    const texts = found.map(({ day, tour }) => tour.claude.replace('\n\n', `\n\nReleased ${day.id}\n\n`));
    claudeButton.textContent = await copyText(texts.join('\n---\n\n')) ? `Copied ${found.length} for Claude` : 'Could not copy';
  };
  search.addEventListener('input', showArchive);
  createPicker(document.querySelector('#product-picker'), [{ value: null, label: 'All products', count: allTours.length }, ...productChoices], (value) => {
    product = value;
    showArchive();
  });
  createPicker(document.querySelector('#platform-picker'), [{ value: null, label: 'All platforms', count: allTours.length }, ...platformChoices], (value) => {
    platform = value;
    showArchive();
  });

  let opened = null;
  let loaded = '';
  const openDay = (day, tab = '') => {
    opened = day;
    markSeen(day);
    const src = `${day.file}?v=${day.version}${tab && `#${tab}`}`;
    // Replacing keeps the frame out of the history, so Back moves through this page's addresses.
    if (src !== loaded) frame.contentWindow.location.replace(new URL(src, location.href));
    loaded = src;
    frame.title = nameOf(day);
  };
  // The address is a day, a day and a product like #2026-12-26-needle, or the whole list.
  const route = () => {
    const hash = location.hash.slice(1);
    const day = DAYS.find(({ id }) => hash.startsWith(id));
    const isArchive = hash === ARCHIVE;
    if (day || !opened) openDay(day || DAYS[0], day && hash.slice(day.id.length + 1));
    archive.hidden = !isArchive;
    frame.hidden = isArchive;
    if (isArchive) showArchive();
    rows.forEach((row, i) => {
      if (menuDays[i]) describeRow(row, menuDays[i], !isArchive && menuDays[i] === opened);
      else row.setAttribute('aria-current', isArchive);
    });
    const label = isArchive ? 'All' : nameOf(opened);
    dayButton.textContent = label;
    dayButton.setAttribute('aria-label', `${label}${menuDays.some(isUnseen) ? ', other days are new' : ''}`);
    dayButton.classList.toggle('unseen', menuDays.some(isUnseen));
  };
  dayButton.disabled = DAYS.length === 1;

  menu.addEventListener('toggle', (event) => {
    const isOpen = event.newState === 'open';
    dayButton.setAttribute('aria-expanded', isOpen);
    if (isOpen) (menu.querySelector('[aria-current=true]') || rows[0]).focus();
  });
  arrowThrough(menu);
  // A click on the tour lands inside the frame, so this page only sees that it lost focus.
  addEventListener('blur', () => menu.hidePopover());

  const pictureFor = (themes, mode, theme) => {
    const modes = themes[theme] || Object.values(themes)[0];
    return modes[mode] || Object.values(modes)[0];
  };
  const showPictures = (mode, theme) => {
    if (logo) logo.src = pictureFor(LOGOS, mode, theme);
    for (const img of document.querySelectorAll('[data-icon]')) img.src = pictureFor(ICONS[img.dataset.icon], mode, theme);
  };
  // The host page can set data-theme here. It counts until the reader picks a mode.
  const tellPage = (fades = false) => {
    const { theme, mode } = themeMenu.choice;
    frame.contentWindow.postMessage({ gardenTour: { choice: { theme, mode: mode || root.dataset.theme || null }, fades } }, '*');
  };
  const themeMenu = createThemeMenu(document.querySelector('.theme-button'), () => tellPage(true));
  frame.addEventListener('load', () => tellPage());
  new MutationObserver(() => tellPage()).observe(root, { attributeFilter: ['data-theme'] });
  addEventListener('message', (event) => {
    if (event.source !== frame.contentWindow || !event.data?.gardenTour?.colors) return;
    const { colors, mode, theme, themes } = event.data.gardenTour;
    for (const [name, color] of Object.entries(colors)) root.style.setProperty(`--gt-${name}`, color);
    root.style.colorScheme = mode;
    wearing = { mode, theme };
    showPictures(mode, theme);
    themeMenu.show({ themes, current: theme, currentMode: mode });
  });

  route();
  addEventListener('hashchange', route);
}
