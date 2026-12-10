(() => {
  const field = document.querySelector('.hero-field');
  const hero = field?.closest('.hero');
  const copy = hero?.querySelector('.hero__copy');
  const canvas = field?.querySelector('canvas');
  const pen = canvas?.getContext('2d');
  if (!pen || !copy) return;

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const lines = 33;
  const duration = 3500;
  const pointerDeadZone = 2.5;
  const sections = [.12, .155, .19, .23, .73, .775, .82, .86];
  const markers = [.16, .51, .78, .91];
  const pointer = { x: .5, y: .5, strength: 0 };
  const target = { x: .5, y: .5, strength: 0 };
  let layout;
  let frame = 0;
  let previous = 0;
  let intro = reduced.matches ? 1 : 0;
  let start;

  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  const peak = (at, center, span) => Math.exp(-(((at - center) / span) ** 2));
  const blend = (from, to, amount) => from + (to - from) * amount;

  function softenEdge(value) {
    if (value < .15) return .025 + .125 * Math.exp((value - .15) / .125);
    if (value > .85) return .975 - .125 * Math.exp((.85 - value) / .125);
    return value;
  }

  function shape(t, upper, opening) {
    const crestA = peak(t, (upper ? .20 : .13) + .09 * opening, .23);
    const crestB = peak(t, (upper ? .72 : .82) - .08 * opening, .19);
    const angle = (t * 2.38 + (upper ? .12 : .62) + .44 * opening) * Math.PI;
    const tilt = Math.sin(angle);
    const lean = Math.cos(angle);
    const spine = upper ? .52 + .23 * crestA - .27 * crestB : .46 - .21 * crestA + .26 * crestB;
    const radius = .16 + .12 * crestA + .11 * crestB;
    return {
      tilt, drift: .032 * lean, spine: spine + opening * (upper ? -.075 : .075),
      fold: tilt * radius, curl: .057 * lean,
    };
  }

  function makeBand(top, span, upper, samples) {
    const column = t => ({ t, first: shape(t, upper, 1), last: shape(t, upper, 0) });
    return {
      top, span,
      trace: Array.from({ length: samples + 1 }, (_, i) => column(-.08 + 1.16 * i / samples)),
      sections: sections.map(column),
      markers: markers.map(column),
    };
  }

  function resize() {
    const bounds = field.getBoundingClientRect();
    const content = copy.getBoundingClientRect();
    const { width, height } = bounds;
    if (!width || !height) return;

    const density = Math.min(window.devicePixelRatio || 1, 1.5);
    const pixelWidth = Math.round(width * density);
    const pixelHeight = Math.round(height * density);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    pen.setTransform(density, 0, 0, density, 0, 0);
    pen.lineCap = 'round';
    pen.lineJoin = 'round';

    const ink = pen.createLinearGradient(0, 0, width, 0);
    ink.addColorStop(0, '#839dea');
    ink.addColorStop(.18, '#415fd2');
    ink.addColorStop(.49, '#a4b3ec');
    ink.addColorStop(.77, '#2a49bf');
    ink.addColorStop(1, '#748eec');

    const distance = width < 600 ? 20 : 28;
    const lower = clamp(content.bottom - bounds.top + distance, 0, height);
    const samples = clamp(Math.ceil(width / 12), 62, 145);
    layout = {
      width, height, ink, left: bounds.left + window.scrollX, top: bounds.top + window.scrollY,
      bands: [
        makeBand(0, Math.max(0, content.top - bounds.top - distance), true, samples),
        makeBand(lower, Math.max(0, height - lower - 47), false, samples),
      ],
    };
    pen.clearRect(0, 0, width, height);
    draw();
  }

  // Each lane in a column shares the same base shape and pointer displacement.
  // Evaluate the expensive functions once per column before tracing any lanes.
  function prepare(columns, influence) {
    const { width } = layout;
    for (const column of columns) {
      const { t, first, last } = column;
      const distance = t - pointer.x;
      const pull = influence ? influence * peak(t, pointer.x, .133) : 0;
      const tilt = blend(first.tilt, last.tilt, intro);
      column.x = (t + (pull ? .018 * pull * Math.sin(distance * 15 - .46) : 0)) * width;
      column.xLane = blend(first.drift, last.drift, intro) * width;
      column.y = blend(first.spine, last.spine, intro) + pull * .154 * tilt;
      column.yLane = blend(first.fold, last.fold, intro) + .036 * pull;
      column.curl = blend(first.curl, last.curl, intro);
    }
  }

  function plot(column, lane, band, first) {
    const x = column.x + column.xLane * lane;
    const y = band.top + band.span * softenEdge(column.y + column.yLane * lane + column.curl * (lane * lane - .25));
    if (first) pen.moveTo(x, y);
    else pen.lineTo(x, y);
  }

  function draw() {
    if (!layout) return;
    const { width, height, ink, bands } = layout;
    const opacity = .49 + .51 * intro;

    for (const band of bands) {
      if (band.span < 10) continue;
      const influence = pointer.strength ? pointer.strength * peak((band.top + band.span * .48) / height, pointer.y, .33) : 0;
      prepare(band.trace, influence);
      prepare(band.sections, influence);
      prepare(band.markers, influence);
      pen.clearRect(0, band.top, width, band.span);
      pen.strokeStyle = ink;

      // Batch lanes with the same ink. Two interleaved light passes keep crossings visible.
      for (let pass = 0; pass < 3; pass++) {
        pen.beginPath();
        for (let i = 0; i < lines; i++) {
          if ((i % 7 === 0 ? 2 : i % 2) !== pass) continue;
          const lane = i * 2 / (lines - 1) - 1;
          for (let sample = 0; sample < band.trace.length; sample++) {
            plot(band.trace[sample], lane, band, sample === 0);
          }
        }
        pen.globalAlpha = (pass === 2 ? .84 : .49) * opacity;
        pen.lineWidth = pass === 2 ? 1.06 : .7;
        pen.stroke();
      }

      pen.beginPath();
      for (const column of band.sections) {
        for (let i = 0; i <= 16; i++) plot(column, i / 8 - 1, band, i === 0);
      }
      pen.globalAlpha = .3 * intro;
      pen.lineWidth = .67;
      pen.stroke();

      pen.beginPath();
      for (const column of band.markers) {
        const y = band.top + band.span * softenEdge(column.y - .25 * column.curl);
        pen.moveTo(column.x + 1.95, y);
        pen.arc(column.x, y, 1.95, 0, Math.PI * 2);
      }
      pen.fillStyle = '#2346bb';
      pen.globalAlpha = .8 * intro;
      pen.fill();
    }
    pen.globalAlpha = 1;
    if (!field.classList.contains('is-rendered')) field.classList.add('is-rendered');
  }

  function animate(now) {
    frame = 0;
    start ??= now;
    const progress = Math.min((now - start) / duration, 1);
    if (intro < 1) intro = progress * progress * (3 - 2 * progress);

    const elapsed = Math.min(now - (previous || now - 16), 36);
    const follow = 1 - Math.exp(-elapsed / 32);
    previous = now;
    let moving = false;
    for (const coordinate of ['x', 'y', 'strength']) {
      const distance = target[coordinate] - pointer[coordinate];
      if (Math.abs(distance) < .002) pointer[coordinate] = target[coordinate];
      else {
        pointer[coordinate] += distance * follow;
        moving = true;
      }
    }
    draw();
    if (intro < 1 || moving) requestDraw();
    else previous = 0;
  }

  function requestDraw() {
    if (!frame) frame = requestAnimationFrame(animate);
  }

  hero.addEventListener('pointermove', event => {
    if (!layout || reduced.matches || event.pointerType === 'touch') return;
    const x = clamp((event.pageX - layout.left) / layout.width, 0, 1);
    const y = clamp((event.pageY - layout.top) / layout.height, 0, 1);
    if (target.strength) {
      const dx = (x - target.x) * layout.width;
      const dy = (y - target.y) * layout.height;
      // Ignore slight pointer jitter while held over the artwork.
      if (dx * dx + dy * dy < pointerDeadZone ** 2) return;
    } else if (!pointer.strength) {
      pointer.x = x;
      pointer.y = y;
    }
    target.x = x;
    target.y = y;
    target.strength = 1;
    requestDraw();
  }, { passive: true });

  hero.addEventListener('pointerleave', () => {
    if (!target.strength) return;
    target.strength = 0;
    requestDraw();
  });

  reduced.addEventListener('change', () => {
    if (!reduced.matches) return;
    cancelAnimationFrame(frame);
    frame = 0;
    previous = 0;
    intro = 1;
    target.strength = 0;
    pointer.strength = 0;
    draw();
  });

  resize();
  if (typeof ResizeObserver === 'function') {
    const observer = new ResizeObserver(resize);
    observer.observe(field);
    observer.observe(copy);
  } else window.addEventListener('resize', resize);
  if (!reduced.matches) requestDraw();
})();
