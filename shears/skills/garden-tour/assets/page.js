{
  const all = (selector, within = document) => [...within.querySelectorAll(selector)];
  const root = document.documentElement;
  const prefersDark = matchMedia('(prefers-color-scheme: dark)');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const inFeed = parent !== self;

  const FADE_MS = 400;
  const LOOK_MS = 2000;
  const LOOK_AFTER_RECORDING_MS = 1000;
  const HIGHLIGHT_OUT_MS = 500;
  const DISSOLVE_MS = 900;
  const HOLD_MS = 2200;
  const HOLD_PER_WORD_MS = 280;
  const TAP_MS = 700;
  const POINTER_SECONDS = 0.7;
  const MAX_ZOOM = 3;
  const TYPE_MS = 60;
  const ROW_MS = 1000;
  const ROW_PER_WORD_MS = 220;
  const DRAG_STARTS_PX = 6;
  const SWIPE_PX = 40;
  const PAST_THE_END = 0.25;
  const SPEED_LABELS = { 1: '1×', 0.5: '½×', 2: '2×' };
  const SPEED_ORDER = [1, 0.5, 2];
  const SPEED_KEY = 'garden-tour-speed';

  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  const countWords = (text) => text.trim().split(/\s+/).length;
  const wrap = (at, length) => (at + length) % length;

  const onArrows = (element, keys, move) => element.addEventListener('keydown', (event) => {
    if (!(event.key in keys)) return;
    event.preventDefault();
    move(keys[event.key]);
  });
  const SIDEWAYS = { ArrowRight: 1, ArrowLeft: -1 };
  const UP_DOWN = { ArrowDown: 1, ArrowUp: -1 };
  const ANY_WAY = { ...SIDEWAYS, ...UP_DOWN };
  const MENU_GAP = 8;

  const whenSeen = (element, threshold) => new Promise((done) => {
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      done();
    }, { threshold });
    observer.observe(element);
  });

  const pickTab = (tabs, at, focus) => {
    tabs.forEach((tab, i) => {
      tab.setAttribute('aria-selected', i === at);
      tab.tabIndex = i === at ? 0 : -1;
    });
    if (focus) tabs[at].focus();
  };

  // A change to the whole page fades across.
  const fadePage = (change) => {
    const apply = () => {
      change();
      applyTheme();
    };
    if (document.startViewTransition && document.visibilityState === 'visible') document.startViewTransition(apply);
    else apply();
  };

  // Theme. PICTURES holds each picture once, by theme and mode, and every img takes the one that
  // fits. color-scheme says light or dark, because some themes only come in one.
  const applyTheme = () => {
    const mode = getComputedStyle(root).colorScheme === 'dark' ? 'dark' : 'light';
    for (const img of all('img[data-picture]')) {
      const themes = PICTURES[img.dataset.picture];
      const modes = themes[img.dataset.onlyTheme || root.dataset.themeName] || themes[img.dataset.fallback];
      const src = modes[mode] || Object.values(modes)[0];
      if (img.src !== src) img.src = src;
    }
    if (inFeed) tellFeed(mode);
    else themeMenu?.show({ themes: THEMES, current: root.dataset.themeName, currentMode: mode });
  };

  // The reader's theme beats the one each tour picked, on every product, until they clear it.
  let chosenTheme = null;
  const isOffered = (theme) => THEMES.some(({ id }) => id === theme);
  const themeFor = (product) => (isOffered(chosenTheme) ? chosenTheme : product.dataset.themeName);
  const applyChoice = ({ theme, mode }) => {
    const changed = theme !== chosenTheme;
    chosenTheme = theme;
    if (mode) root.dataset.theme = mode;
    else delete root.dataset.theme;
    if (changed) root.dataset.themeName = themeFor(document.querySelector('.product:not([hidden])'));
  };
  const themeMenu = inFeed ? null : createThemeMenu(document.querySelector('.theme-button'), (choice) => fadePage(() => applyChoice(choice)));
  for (const href of THEME_FILES) {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.onload = () => applyTheme();
    document.head.append(link);
  }

  // The feed's bar sits above this page and takes its colors.
  const tellFeed = (mode) => {
    const style = getComputedStyle(root);
    const colors = Object.fromEntries(['bg', 'ink', 'mute', 'primary', 'surface'].map((name) => [name, style.getPropertyValue(`--gt-${name}`)]));
    parent.postMessage({ gardenTour: { colors, mode, theme: root.dataset.themeName, themes: THEMES } }, '*');
  };

  if (inFeed) {
    document.querySelector('.bar').remove();
    addEventListener('message', (event) => {
      if (event.source !== parent || !event.data?.gardenTour) return;
      const { choice, fades } = event.data.gardenTour;
      if (fades) fadePage(() => applyChoice(choice));
      else applyChoice(choice);
    });
  }
  for (const element of all('[data-media]')) element.src = MEDIA[element.dataset.media];
  if (themeMenu) applyChoice(themeMenu.choice);
  applyTheme();
  root.dataset.ready = '';
  prefersDark.addEventListener('change', applyTheme);
  new MutationObserver(applyTheme).observe(root, { attributeFilter: ['data-theme', 'data-theme-name'] });

  // Loops play while they're on screen, and always have a button that stops them.
  for (const button of all('.pause')) {
    const video = button.parentElement.querySelector('video');
    let stopped = reducedMotion.matches;
    let visible = false;
    const update = () => {
      if (visible && !stopped) video.play().catch(() => {});
      else video.pause();
      button.classList.toggle('stopped', stopped);
      button.setAttribute('aria-label', stopped ? 'Play' : 'Pause');
    };
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      update();
    }, { threshold: 0.4 }).observe(video);
    button.onclick = () => {
      stopped = !stopped;
      update();
    };
    update();
  }

  // Carousels. "deck" is a slideshow, one at a time. Without it, every picture sits in a row
  // that scrolls. The choice covers the whole page.
  const carousels = all('.carousel').map((element) => {
    const row = element.querySelector('.row');
    const items = [...row.children];
    const [previous, next, mode] = all('.controls button', element);
    const isDeck = () => element.classList.contains('deck');
    const itemWidth = () => items[0].offsetWidth + parseFloat(getComputedStyle(row).columnGap || 0);
    let at = 0;

    const updateEnds = () => {
      previous.disabled = isDeck() ? at === 0 : row.scrollLeft < 8;
      next.disabled = isDeck() ? at === items.length - 1 : row.scrollLeft > row.scrollWidth - row.clientWidth - 8;
    };
    const go = (to) => {
      at = Math.max(0, Math.min(items.length - 1, to));
      row.style.setProperty('--at', at);
      items.forEach((item, i) => { item.inert = isDeck() && i !== at; });
      element.querySelector('.now').textContent = items[at].querySelector('.zoom').dataset.name;
      element.querySelector('.sub').textContent = items[at].querySelector('small')?.textContent || '';
      element.querySelector('.count').textContent = `${at + 1} of ${items.length}`;
      updateEnds();
    };
    const step = (by) => {
      if (isDeck()) go(at + by);
      else row.scrollBy({ left: by * itemWidth() });
    };
    const setDeck = (deck) => {
      const scrolls = row.scrollWidth > row.clientWidth;
      const current = isDeck() || !scrolls ? at : Math.round(row.scrollLeft / itemWidth());
      element.classList.toggle('deck', deck);
      element.classList.toggle('player', deck);
      mode.textContent = deck ? 'See all' : 'One at a time';
      go(current);
      if (!deck) items[at].scrollIntoView({ block: 'nearest', inline: 'start', behavior: 'instant' });
      updateEnds();
    };

    previous.onclick = () => step(-1);
    next.onclick = () => step(1);
    mode.onclick = () => {
      const deck = !isDeck();
      carousels.forEach((carousel) => carousel.setDeck(deck));
    };
    row.addEventListener('scroll', updateEnds, { passive: true });
    addEventListener('resize', updateEnds);
    onArrows(row, SIDEWAYS, step);

    // In a slideshow the card follows the pull, and letting go settles on one. In a row the mouse
    // drags it, and the browser already handles touch, trackpads and the scrollbar.
    let drag = null;
    let wasDragged = false;
    const endDrag = () => {
      drag = null;
      row.classList.remove('dragging');
      row.style.removeProperty('--pull');
    };
    row.addEventListener('click', (event) => {
      if (wasDragged) event.stopPropagation();
    }, true);
    row.addEventListener('pointerdown', (event) => {
      if (event.button === 0 && (isDeck() || event.pointerType === 'mouse')) drag = { x: event.clientX, scrollLeft: row.scrollLeft, by: 0 };
    });
    addEventListener('pointermove', (event) => {
      if (!drag) return;
      drag.by = event.clientX - drag.x;
      if (Math.abs(drag.by) <= DRAG_STARTS_PX) return;
      row.classList.add('dragging');
      const isPastEnd = (at === 0 && drag.by > 0) || (at === items.length - 1 && drag.by < 0);
      if (isDeck()) row.style.setProperty('--pull', `${isPastEnd ? drag.by * PAST_THE_END : drag.by}px`);
      else row.scrollLeft = drag.scrollLeft - drag.by;
    });
    addEventListener('pointerup', () => {
      if (!drag) return;
      const { by } = drag;
      endDrag();
      if (Math.abs(by) > DRAG_STARTS_PX) {
        wasDragged = true;
        setTimeout(() => { wasDragged = false; });
      }
      if (isDeck() && Math.abs(by) > SWIPE_PX) step(by < 0 ? 1 : -1);
    });
    addEventListener('pointercancel', endDrag);

    // One sideways trackpad flick sends many wheel events. Only the first one counts.
    let lastWheel = 0;
    row.addEventListener('wheel', (event) => {
      if (!isDeck() || Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
      event.preventDefault();
      if (event.timeStamp - lastWheel > 180 && Math.abs(event.deltaX) > 8) step(event.deltaX > 0 ? 1 : -1);
      lastWheel = event.timeStamp;
    }, { passive: false });

    return { element, go, isDeck, setDeck };
  });
  carousels.forEach((carousel) => carousel.setDeck(true));

  // Pickers. A theme picker changes the whole page, and the other theme pickers follow it.
  const pickers = all('.picker').map((element) => {
    const tabs = all('[role=tab]', element);
    const panes = all('.pane', element);
    const go = (to, focus) => {
      const at = wrap(to, tabs.length);
      pickTab(tabs, at, focus);
      panes.forEach((pane, i) => {
        pane.classList.toggle('picked', i === at);
        pane.inert = i !== at;
      });
      const theme = tabs[at].dataset.setsTheme;
      if (theme) root.dataset.themeName = theme;
    };
    const pick = (to, focus) => {
      if (tabs[0].dataset.setsTheme) fadePage(() => go(to, focus));
      else go(to, focus);
    };
    const follow = (theme) => {
      const at = tabs.findIndex((tab) => tab.dataset.setsTheme === theme);
      if (at >= 0 && element.checkVisibility() && tabs[at].getAttribute('aria-selected') !== 'true') go(at);
    };
    tabs.forEach((tab, i) => {
      tab.onclick = () => pick(i);
      onArrows(tab, ANY_WAY, (by) => pick(i + by, true));
    });
    return { element, go, follow };
  });

  new MutationObserver(() => pickers.forEach((picker) => picker.follow(root.dataset.themeName))).observe(root, { attributeFilter: ['data-theme-name'] });

  // Speed. One choice for every walkthrough, kept in this browser.
  let chosenSpeed = null;
  try {
    chosenSpeed = Number(localStorage.getItem(SPEED_KEY));
  } catch {
    chosenSpeed = null;
  }
  if (!(chosenSpeed in SPEED_LABELS)) chosenSpeed = null;
  const speedOf = (walkthrough) => chosenSpeed || Number(walkthrough.dataset.speed);
  const applySpeed = () => all('.walkthrough').forEach((element) => {
    const speed = speedOf(element);
    const button = element.querySelector('.speed');
    const video = element.querySelector('video');
    button.textContent = SPEED_LABELS[speed];
    button.setAttribute('aria-label', `Speed ${speed}`);
    element.style.setProperty('--pointer-time', `${POINTER_SECONDS / speed}s`);
    if (video) {
      video.defaultPlaybackRate = speed;
      video.playbackRate = speed;
    }
  });
  for (const button of all('.speed')) {
    button.onclick = () => {
      const current = SPEED_ORDER.indexOf(speedOf(button.closest('.walkthrough')));
      chosenSpeed = SPEED_ORDER[wrap(current + 1, SPEED_ORDER.length)];
      try {
        localStorage.setItem(SPEED_KEY, chosenSpeed);
      } catch {
        // Storage is off, so the choice lasts until the page closes.
      }
      applySpeed();
    };
  }
  applySpeed();

  // Walkthroughs. A step is a screen, or a moment in a recording, with an optional box to
  // highlight. Clicking the highlight is the same as Next, and Play does the clicking.
  const startWalkthrough = (element) => {
    const steps = JSON.parse(element.querySelector('script').textContent);
    const screen = element.querySelector('.screen');
    const layer = element.querySelector('.layer');
    const spot = element.querySelector('.spot');
    const pointer = element.querySelector('.pointer');
    const caption = element.querySelector('.caption > div');
    const video = layer.querySelector('video');
    const shots = all('img', layer);
    const [previous, next, play] = all('.controls button:not(.watch)', element);
    let at = 0;
    let turn = 0;
    let playing = false;
    let started = false;
    let shown = 0;
    let zoomed = '';

    const paced = (ms) => wait(ms / speedOf(element));
    const isLast = () => at === steps.length - 1;

    const describe = (step) => {
      previous.disabled = at === 0;
      next.disabled = isLast();
      const now = element.querySelector('.now');
      if (now.textContent !== step.name) caption.animate({ opacity: [0, 1] }, FADE_MS);
      now.textContent = step.name;
      element.querySelector('.count').textContent = `${at + 1} of ${steps.length}`;
      element.querySelector('.sub').textContent = step.text;
      spot.setAttribute('aria-label', isLast() ? step.name : `${step.name}. Next`);
    };

    const showScreen = (step) => {
      if (video) {
        video.pause();
        video.currentTime = step.at;
        return;
      }
      shown = step.shot;
      shots.forEach((img, i) => img.classList.toggle('shown', i === shown));
    };

    const copyOfScreen = () => {
      if (!video) return shots[shown].cloneNode();
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      canvas.getContext('2d').drawImage(video, 0, 0);
      return canvas;
    };

    // A copy of what's up now stays on top and fades off whatever comes next. The two screens
    // overlap the whole time, so the desk behind them never shows through.
    const dissolve = () => {
      if (video && video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
      const leaving = document.createElement('div');
      leaving.className = 'layer leaving';
      leaving.style.transform = zoomed;
      leaving.append(copyOfScreen());
      screen.append(leaving);
      leaving.animate({ opacity: [1, 0] }, { duration: DISSOLVE_MS, easing: 'ease-in-out', fill: 'forwards' }).finished.then(() => leaving.remove());
    };

    const zoomTo = ({ box = [0, 0, 1, 1], zoom = false }, animated = false) => {
      const [x, y, width, height] = box;
      const scale = zoom ? Math.max(1, Math.min(MAX_ZOOM, 0.9 / width, 0.7 / height)) : 1;
      const offset = (center) => (Math.min(0, Math.max(1 - scale, 0.5 - scale * center)) * 100).toFixed(3);
      const transform = `translate(${offset(x + width / 2)}%, ${offset(y + height / 2)}%) scale(${scale})`;
      if (transform === zoomed) return;
      const moves = animated && !reducedMotion.matches;
      if (animated && !moves) dissolve();
      layer.style.transition = moves ? '' : 'none';
      layer.style.setProperty('--zoom', scale);
      layer.style.transform = transform;
      zoomed = transform;
    };

    const highlight = ({ box }) => {
      const slides = !spot.hidden;
      spot.style.transition = slides ? '' : 'none';
      if (box) {
        const [x, y, width, height] = box.map((share) => share * 100);
        Object.assign(spot.style, { left: `${x}%`, top: `${y}%`, width: `${width}%`, height: `${height}%` });
        Object.assign(pointer.style, { left: `${x + width / 2}%`, top: `${y + height / 2}%` });
      }
      spot.getBoundingClientRect(); // applies the position before the fade starts
      spot.style.transition = '';
      spot.hidden = !box;
    };

    const clearHighlight = async () => {
      if (spot.hidden) return;
      spot.hidden = true;
      await wait(HIGHLIGHT_OUT_MS);
    };

    // Runs the recording up to a moment. If something else pauses it, it skips to the moment.
    const playUntil = async (time, isCurrent) => {
      try {
        await video.play();
      } catch {
        video.currentTime = time;
      }
      while (isCurrent() && !video.paused && !video.ended && video.currentTime < time) await new Promise(requestAnimationFrame);
      if (!isCurrent()) return;
      if (video.paused) video.currentTime = time;
      video.pause();
    };

    // Each entry is one stage of a step. A newer step cancels the ones that are left.
    const stagesFor = (step, from) => {
      const point = () => {
        zoomTo(step, true);
        highlight(step);
      };
      if (!started) {
        return [() => { spot.hidden = true; showScreen(step); return whenSeen(screen, 0.5); }, () => { started = true; return paced(LOOK_MS); }, point];
      }
      if (!video && step.shot === shown) return [() => reducedMotion.matches && clearHighlight(), point];
      const plays = video && at === from + 1 && (playing || !reducedMotion.matches);
      if (plays) {
        return [() => { spot.hidden = true; zoomTo({}, true); }, (isCurrent) => playUntil(step.at, isCurrent), () => paced(LOOK_AFTER_RECORDING_MS), point];
      }
      return [
        clearHighlight,
        () => { dissolve(); zoomTo({}); showScreen(step); return wait(DISSOLVE_MS); },
        () => paced(LOOK_MS),
        point,
      ];
    };

    const go = async (to) => {
      turn += 1;
      const mine = turn;
      const isCurrent = () => mine === turn;
      const from = at;
      at = to;
      describe(steps[at]);
      for (const stage of stagesFor(steps[at], from)) {
        await stage(isCurrent);
        if (!isCurrent()) return false;
      }
      return true;
    };

    const stop = () => {
      playing = false;
      element.classList.remove('playing');
      play.textContent = 'Play';
    };
    const stepBy = (by) => {
      stop();
      if (steps[at + by]) go(at + by);
    };
    const holdTime = ({ name, text }) => HOLD_MS + HOLD_PER_WORD_MS * countWords(`${name} ${text}`);
    const tap = async () => {
      element.classList.add('tapping');
      await wait(TAP_MS);
      element.classList.remove('tapping');
    };
    const playAll = async () => {
      playing = true;
      play.textContent = 'Stop';
      element.classList.add('playing');
      const settled = !spot.hidden || !steps[at].box;
      let arrived = isLast() ? await go(0) : settled || await go(at);
      while (arrived && playing) {
        await paced(holdTime(steps[at]));
        if (!playing || isLast()) break;
        if (steps[at].box && steps[at].tap) await tap();
        if (!playing) break;
        arrived = await go(at + 1);
      }
      if (arrived && playing) stop();
    };

    previous.onclick = () => stepBy(-1);
    next.onclick = () => stepBy(1);
    spot.onclick = () => stepBy(1);
    play.onclick = () => {
      if (!playing) {
        playAll();
        return;
      }
      stop();
      turn += 1;
      video?.pause();
    };
    video?.addEventListener('timeupdate', () => layer.style.setProperty('--progress', video.currentTime / video.duration));
    go(0);
  };
  all('.walkthrough').forEach(startWalkthrough);

  // Products. Each tab keeps the theme it was left in, and leaving one stops what's playing.
  const productTabs = all('.products [role=tab]');
  const productBar = document.querySelector('.products');
  const moreProducts = document.querySelector('.more-products');
  // Names first, then icons only, then as many icons as fit with the open product always among them.
  const fitProducts = () => {
    if (!productBar) return;
    const row = productTabs[0].parentElement;
    const isFull = () => row.scrollWidth > row.clientWidth + 1;
    productBar.classList.remove('compact');
    moreProducts.hidden = true;
    productTabs.forEach((tab) => { tab.hidden = false; });
    if (!isFull()) return;
    productBar.classList.add('compact');
    if (!isFull()) return;
    moreProducts.hidden = false;
    const spare = productTabs.filter((tab) => tab.getAttribute('aria-selected') !== 'true');
    while (spare.length && isFull()) spare.pop().hidden = true;
  };
  const productOf = (tab) => document.getElementById(tab.getAttribute('aria-controls'));
  const openProduct = (to, focus) => {
    const at = wrap(to, productTabs.length);
    const leaving = productTabs.map(productOf).find((product) => !product.hidden);
    if (!isOffered(chosenTheme)) leaving.dataset.themeName = root.dataset.themeName;
    all('video, audio', leaving).forEach((media) => media.pause());
    pickTab(productTabs, at);
    productTabs.forEach((tab, i) => { productOf(tab).hidden = i !== at; });
    root.dataset.themeName = themeFor(productOf(productTabs[at]));
    fitProducts();
    if (focus) productTabs[at].focus();
    scrollTo({ top: 0, behavior: 'instant' });
  };
  // The address is a product, a tour or one block in it.
  const openFromHash = () => {
    const target = document.getElementById(location.hash.slice(1));
    const product = target?.closest('.product');
    if (!product) return;
    if (productTabs.length) openProduct(productTabs.findIndex((tab) => productOf(tab) === product));
    if (target === product) return;
    const heading = target.querySelector('h1, h2') || target;
    heading.tabIndex = -1;
    // The browser goes to the address itself once the page loads, which drops the focus.
    const reveal = () => {
      target.scrollIntoView({ behavior: 'instant' });
      heading.focus({ preventScroll: true, focusVisible: false });
    };
    reveal();
    if (document.readyState !== 'complete') addEventListener('load', reveal, { once: true });
  };
  productTabs.forEach((tab, i) => {
    tab.onclick = () => fadePage(() => openProduct(i));
    onArrows(tab, SIDEWAYS, (by) => fadePage(() => openProduct(i + by, true)));
  });
  if (productBar) {
    const list = document.createElement('div');
    list.className = 'all-products';
    list.id = 'all-products';
    list.popover = 'auto';
    list.setAttribute('role', 'group');
    list.setAttribute('aria-label', 'Every product');
    const rows = productTabs.map((tab, i) => {
      const row = document.createElement('button');
      row.type = 'button';
      row.append(...[...tab.childNodes].map((node) => node.cloneNode(true)));
      row.onclick = () => {
        list.hidePopover();
        fadePage(() => openProduct(i));
      };
      list.append(row);
      return row;
    });
    onArrows(list, UP_DOWN, (by) => rows[wrap(rows.indexOf(document.activeElement) + by, rows.length)].focus());
    list.addEventListener('beforetoggle', () => {
      const { right, bottom } = moreProducts.getBoundingClientRect();
      list.style.setProperty('--under', `${bottom + MENU_GAP}px`);
      list.style.top = `${bottom + MENU_GAP}px`;
      list.style.right = `${Math.max(MENU_GAP, innerWidth - right)}px`;
      rows.forEach((row, i) => row.setAttribute('aria-current', productTabs[i].getAttribute('aria-selected')));
    });
    list.addEventListener('toggle', (event) => {
      const isOpen = event.newState === 'open';
      moreProducts.setAttribute('aria-expanded', isOpen);
      if (isOpen) list.querySelector('[aria-current=true]').focus();
    });
    addEventListener('blur', () => list.hidePopover());
    moreProducts.after(list);
    moreProducts.setAttribute('popovertarget', list.id);
    new ResizeObserver(fitProducts).observe(productBar);
    document.fonts.ready.then(fitProducts);
  }
  openFromHash();
  addEventListener('hashchange', openFromHash);

  // Terminal sessions type themselves out once they're seen. The words are always in the page
  // and the box keeps its full height, so nothing below it moves.
  for (const element of all('.session')) {
    const terminal = element.querySelector('.terminal');
    const rows = [...terminal.children].map((row) => ({ row, words: row.textContent, typed: row.matches('.you, .run') }));
    let run = 0;
    const type = async (row, words, isCurrent) => {
      for (let length = 1; length <= words.length && isCurrent(); length += 1) {
        row.textContent = words.slice(0, length);
        await wait(TYPE_MS);
      }
      row.textContent = words;
    };
    const replay = async () => {
      run += 1;
      const mine = run;
      const isCurrent = () => mine === run;
      terminal.style.height = `${terminal.offsetHeight}px`;
      rows.forEach(({ row }) => { row.style.visibility = 'hidden'; });
      for (const { row, words, typed } of rows) {
        row.style.visibility = '';
        if (typed) await type(row, words, isCurrent);
        terminal.scrollTop = row.offsetTop - terminal.clientHeight / 2;
        await wait(typed ? ROW_MS : ROW_MS + ROW_PER_WORD_MS * countWords(words));
        if (!isCurrent()) return;
      }
      terminal.style.height = '';
    };
    element.querySelector('button').onclick = replay;
    if (!reducedMotion.matches) whenSeen(terminal, 0.35).then(replay);
  }

  for (const button of all('.jump')) {
    button.onclick = () => {
      const changes = button.closest('.tour').querySelector('[data-changes]');
      changes.tabIndex = -1;
      changes.focus({ preventScroll: true });
      changes.scrollIntoView({ behavior: reducedMotion.matches ? 'auto' : 'smooth' });
    };
  }

  for (const element of all('.comparison')) {
    const range = element.querySelector('input');
    const update = () => element.style.setProperty('--split', `${range.value}%`);
    range.addEventListener('input', update);
    update();
  }

  // The text version. TEXTS has each tour's, for everywhere and for each of its platforms.
  const textDialog = document.querySelector('.text-version');
  const textArea = textDialog.querySelector('textarea');
  const platformChoice = textDialog.querySelector('select');
  const formatButtons = all('[data-format]', textDialog);
  const copyButton = textDialog.querySelector('.copy');
  const claudeButton = textDialog.querySelector('.copy-for-claude');
  let texts = [];
  let claudeText = '';
  let format = 'plain';
  const showText = () => {
    textArea.value = texts.find(({ id }) => id === platformChoice.value)[format];
    textArea.scrollTop = 0;
    copyButton.textContent = 'Copy';
    claudeButton.textContent = 'Copy for Claude';
    formatButtons.forEach((button) => button.setAttribute('aria-pressed', button.dataset.format === format));
  };
  for (const button of all('.text-button')) {
    button.onclick = () => {
      ({ choices: texts, claude: claudeText } = TEXTS[button.dataset.tour]);
      platformChoice.replaceChildren(...texts.map(({ id, label }) => new Option(label, id)));
      platformChoice.hidden = texts.length < 2;
      showText();
      textDialog.showModal();
    };
  }
  platformChoice.onchange = showText;
  formatButtons.forEach((button) => {
    button.onclick = () => {
      format = button.dataset.format;
      showText();
    };
  });
  copyButton.onclick = async () => {
    const copied = await copyText(textArea.value);
    copyButton.textContent = copied ? 'Copied' : 'Could not copy';
  };
  claudeButton.onclick = async () => {
    const copied = await copyText(claudeText);
    claudeButton.textContent = copied ? 'Copied for Claude' : 'Could not copy';
  };
  textDialog.querySelector('.done').onclick = () => textDialog.close();
  textDialog.addEventListener('click', (event) => {
    if (event.target === textDialog) textDialog.close();
  });

  // The viewer. A picture opens full size, and anything with data-video plays there.
  const viewer = document.querySelector('.viewer');
  const stage = viewer.querySelector('.stage');
  let opened = [];
  let openedAt = 0;
  const fullSize = (opener) => {
    const img = opener.querySelector('img');
    if (!opener.dataset.video) {
      const picture = new Image();
      picture.src = img.src;
      picture.alt = img.alt;
      return picture;
    }
    const video = document.createElement('video');
    Object.assign(video, { src: MEDIA[opener.dataset.video], controls: true, autoplay: true, playsInline: true });
    if (img) video.poster = img.src;
    video.setAttribute('aria-label', opener.dataset.alt);
    return video;
  };
  const view = (to) => {
    openedAt = wrap(to, opened.length);
    const opener = opened[openedAt];
    all('.walkthrough video').forEach((video) => video.pause());
    stage.replaceChildren(fullSize(opener));
    viewer.querySelector('p').textContent = opener.dataset.name;
    // Closing leaves the page on the picture that was open.
    const carousel = carousels.find(({ element }) => element.contains(opener));
    if (carousel?.isDeck()) carousel.go(openedAt);
    pickers.find(({ element }) => element.contains(opener))?.go(openedAt);
  };
  const closeViewer = () => {
    viewer.close();
    stage.replaceChildren();
  };
  for (const group of all('.row, .feature, .picker, .walkthrough')) {
    const openers = all('.zoom, .watch', group);
    openers.forEach((opener, i) => opener.addEventListener('click', () => {
      opened = openers;
      view(i);
      viewer.classList.toggle('single', openers.length < 2);
      viewer.showModal();
    }));
  }
  viewer.querySelector('.back').onclick = () => view(openedAt - 1);
  viewer.querySelector('.forward').onclick = () => view(openedAt + 1);
  viewer.querySelector('.shut').onclick = closeViewer;
  viewer.addEventListener('click', (event) => {
    if (event.target === viewer || event.target === stage || event.target.matches('img')) closeViewer();
  });
  // Escape closes the dialog itself. The event arrives late, when another picture may be open.
  viewer.addEventListener('close', () => {
    if (!viewer.open) stage.replaceChildren();
  });
  // The arrows seek when the video has focus.
  onArrows(viewer, SIDEWAYS, (by) => {
    if (opened.length > 1 && !document.activeElement.matches('video')) view(openedAt + by);
  });
}
