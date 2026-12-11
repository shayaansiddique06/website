(() => {
  // The features on /software/yolo/ as a slideshow that moves on by itself: one feature at a time,
  // each with a small drawing of what it does, and a bar for each that fills while it shows. It
  // keeps running under the pointer and rests only while it is out of view or the page is hidden
  // (the owner chose no pause button, 2026-12-11). A click on a bar shows that feature. With reduced motion it does not move on by itself, and without scripts
  // the list stays a list.
  const list = document.querySelector('[data-slides]');
  if (!list || list.children.length < 2) return;
  const slides = [...list.children];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const hold = 4200; // milliseconds each feature shows
  let current = 0;
  let elapsed = 0;
  let last = 0;
  let frame = 0;
  let inView = true;

  const wrap = document.createElement('div');
  wrap.className = 'slides';
  wrap.setAttribute('role', 'region');
  wrap.setAttribute('aria-roledescription', 'slideshow');
  wrap.setAttribute('aria-label', 'What YOLO does');
  list.parentNode.insertBefore(wrap, list);
  wrap.appendChild(list);
  list.classList.add('slides__track');

  slides.forEach((slide, i) => {
    slide.classList.add('slides__slide');
    slide.setAttribute('role', 'group');
    slide.setAttribute('aria-roledescription', 'slide');
    slide.setAttribute('aria-label', `${i + 1} of ${slides.length}`);
  });

  const bars = document.createElement('div');
  bars.className = 'slides__bars';
  const buttons = slides.map((slide, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'slides__bar';
    button.setAttribute('aria-label', `Show ${slide.querySelector('h3')?.textContent ?? `feature ${i + 1}`}`);
    button.addEventListener('click', () => show(i));
    bars.appendChild(button);
    return button;
  });
  wrap.appendChild(bars);
  wrap.classList.add('is-on');

  function show(i) {
    current = (i + slides.length) % slides.length;
    elapsed = 0;
    slides.forEach((slide, k) => {
      const on = k === current;
      slide.classList.toggle('is-current', on);
      slide.setAttribute('aria-hidden', on ? 'false' : 'true');
    });
    buttons.forEach((button, k) => {
      button.style.setProperty('--p', k < current ? 1 : 0);
      if (k === current) button.setAttribute('aria-current', 'true');
      else button.removeAttribute('aria-current');
    });
  }

  function running() {
    return !reduced.matches && inView && !document.hidden;
  }

  function tick(now) {
    frame = 0;
    if (!running()) { last = 0; return; }
    if (last) elapsed += Math.min(now - last, 100);
    last = now;
    if (elapsed >= hold) show(current + 1);
    buttons[current].style.setProperty('--p', Math.min(elapsed / hold, 1));
    frame = requestAnimationFrame(tick);
  }

  function wake() {
    if (!frame && running()) frame = requestAnimationFrame(tick);
  }

  document.addEventListener('visibilitychange', wake);
  reduced.addEventListener('change', wake);
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(entries => {
      inView = entries[entries.length - 1].isIntersecting;
      wake();
    }).observe(wrap);
  }

  show(0);
  wake();
})();
