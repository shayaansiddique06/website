(() => {
  // The features on /software/yolo/ as a slideshow that moves on by itself: one feature at a time,
  // with a bar for each that fills while it shows. Hovering or focusing the slideshow pauses it, as
  // does leaving the page or scrolling it out of view; a click on a bar shows that feature. With
  // reduced motion it does not move on by itself, and without scripts the list stays a list.
  const list = document.querySelector('[data-slides]');
  if (!list || list.children.length < 2) return;
  const slides = [...list.children];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const hold = 4200; // milliseconds each feature shows
  let current = 0;
  let elapsed = 0;
  let last = 0;
  let frame = 0;
  let paused = false;
  let inView = true;

  const wrap = document.createElement('div');
  wrap.className = 'slides';
  wrap.setAttribute('role', 'region');
  wrap.setAttribute('aria-roledescription', 'slideshow');
  wrap.setAttribute('aria-label', 'What YOLO does');
  list.parentNode.insertBefore(wrap, list);
  wrap.appendChild(list);
  list.classList.add('slides__track');

  const total = String(slides.length).padStart(2, '0');
  slides.forEach((slide, i) => {
    slide.classList.add('slides__slide');
    slide.setAttribute('role', 'group');
    slide.setAttribute('aria-roledescription', 'slide');
    slide.setAttribute('aria-label', `${i + 1} of ${slides.length}`);
    const count = document.createElement('span');
    count.className = 'slides__n';
    count.setAttribute('aria-hidden', 'true');
    count.textContent = `${String(i + 1).padStart(2, '0')} / ${total}`;
    slide.prepend(count);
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
    return !reduced.matches && !paused && inView && !document.hidden;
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

  function pause(on) {
    paused = on;
    if (on) { cancelAnimationFrame(frame); frame = 0; last = 0; } else wake();
  }

  // Keyboard focus pauses it; a click does not, so a chosen feature still moves on once the
  // pointer leaves.
  const keyboardFocus = () => wrap.contains(document.activeElement) && document.activeElement.matches(':focus-visible');
  wrap.addEventListener('mouseenter', () => pause(true));
  wrap.addEventListener('mouseleave', () => pause(keyboardFocus()));
  wrap.addEventListener('focusin', event => { if (event.target.matches(':focus-visible')) pause(true); });
  wrap.addEventListener('focusout', event => { if (!wrap.contains(event.relatedTarget)) pause(wrap.matches(':hover')); });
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
