(() => {
  // One graph across the hero: a twisted ribbon, the projection of a helicoid onto the page.
  // Each of its lines is the graph of
  //   y_s(x) = c(x) + s · r(x) · cos θ(x),   s from −1 to 1,
  // a centre curve c, a radius r and a turning angle θ. It is drawn from left to right, and the
  // headline comes in once it has crossed the page. The pointer bends the lines near it.
  const field = document.querySelector('.hero-field');
  const hero = field?.closest('.hero');
  const copy = hero?.querySelector('.hero__copy');
  const canvas = field?.querySelector('canvas');
  const pen = canvas?.getContext('2d');
  if (!pen || !copy) return;

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const lanes = 31;
  const drawTime = 2600;
  const pointerDeadZone = 2.5;
  const pointer = { x: .5, y: .5, strength: 0 };
  const target = { x: .5, y: .5, strength: 0 };
  let layout;
  let frame = 0;
  let previous = 0;
  let progress = reduced.matches ? 1 : 0;
  let start;

  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  const ease = t => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
  const TAU = Math.PI * 2;

  // The ribbon's three functions of t in [0, 1], in units of the band's half-height.
  const centre = t => .2 * Math.sin(TAU * .85 * t + .5) - .06 * Math.sin(TAU * 2.1 * t);
  const radius = t => .62 + .22 * Math.sin(TAU * .55 * t + 1.2);
  const angle = (t, turns) => TAU * turns * t + .7;

  function resize() {
    const bounds = field.getBoundingClientRect();
    const { width, height } = bounds;
    if (!width || !height) return;

    const density = Math.min(window.devicePixelRatio || 1, 2);
    const pixelWidth = Math.round(width * density);
    const pixelHeight = Math.round(height * density);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    pen.setTransform(density, 0, 0, density, 0, 0);
    pen.lineCap = 'round';
    pen.lineJoin = 'round';

    const narrow = width < 600;
    const samples = clamp(Math.ceil(width / 4), 120, 420);
    const axis = height * .5;
    const amplitude = Math.min(height * (narrow ? .2 : .25), 200);
    const columns = Array.from({ length: samples + 1 }, (_, i) => {
      const t = i / samples;
      const theta = angle(t, narrow ? 1.4 : 2.25);
      return { t, px: t * width, c: centre(t), r: radius(t), cos: Math.cos(theta), sin: Math.sin(theta) };
    });
    // The axis's ticks: twelve equal steps across the page.
    const ticks = Array.from({ length: 11 }, (_, i) => ({ t: (i + 1) / 12, major: (i + 1) % 3 === 0 }));
    layout = {
      width, height, axis, amplitude, columns, ticks,
      left: bounds.left + window.scrollX, top: bounds.top + window.scrollY,
    };
    draw();
  }

  function bend(t) {
    // How far the pointer pulls this column: a soft bump around the pointer's x.
    if (!pointer.strength) return 0;
    const d = (t - pointer.x) / .12;
    return pointer.strength * Math.exp(-d * d);
  }

  function draw() {
    if (!layout) return;
    const { width, height, axis, amplitude, columns, ticks } = layout;
    pen.clearRect(0, 0, width, height);
    const reach = ease(progress) * width;
    const lift = (pointer.y * height - axis) * .5;

    // The axis and its ticks, drawn as far as the ribbon has got.
    pen.beginPath();
    pen.moveTo(0, axis);
    pen.lineTo(reach, axis);
    for (const tick of ticks) {
      const x = tick.t * width;
      if (x > reach) break;
      const size = tick.major ? 6 : 3.5;
      pen.moveTo(x, axis - size);
      pen.lineTo(x, axis + size);
    }
    pen.strokeStyle = '#000';
    pen.globalAlpha = .18;
    pen.lineWidth = .8;
    pen.stroke();

    // The ribbon's lines: two light passes, then every seventh line darker.
    for (let pass = 0; pass < 2; pass++) {
      pen.beginPath();
      for (let i = 0; i < lanes; i++) {
        if ((i % 7 === 3 ? 1 : 0) !== pass) continue;
        const s = i * 2 / (lanes - 1) - 1;
        let first = true;
        for (const column of columns) {
          if (column.px > reach + .5) break;
          const pull = bend(column.t);
          // The ribbon's depth leans the lines a little, so the twist reads as three-dimensional.
          const x = column.px + s * column.r * column.sin * amplitude * .07;
          const y = axis - amplitude * (column.c + s * column.r * column.cos) + pull * lift * (.75 + .25 * s);
          if (first) { pen.moveTo(x, y); first = false; } else pen.lineTo(x, y);
        }
      }
      pen.globalAlpha = pass ? .78 : .3;
      pen.lineWidth = pass ? 1.05 : .6;
      pen.stroke();
    }

    // The pen's tip while the ribbon is being drawn.
    if (progress < 1 && reach > 0) {
      const index = Math.min(columns.length - 1, Math.round(reach / width * (columns.length - 1)));
      const column = columns[index];
      pen.beginPath();
      pen.arc(column.px, axis - amplitude * column.c, 2.6, 0, TAU);
      pen.fillStyle = '#000';
      pen.globalAlpha = 1;
      pen.fill();
    }
    pen.globalAlpha = 1;
  }

  function reveal() {
    hero.classList.remove('is-drawing');
  }

  function animate(now) {
    frame = 0;
    start ??= now;
    if (progress < 1) {
      progress = Math.min((now - start) / drawTime, 1);
      if (progress === 1) reveal();
    }

    const elapsed = Math.min(now - (previous || now - 16), 36);
    const follow = 1 - Math.exp(-elapsed / 40);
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
    if (progress < 1 || moving) requestDraw();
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
      // Ignore slight pointer jitter while held over the graph.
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
    progress = 1;
    target.strength = 0;
    pointer.strength = 0;
    reveal();
    draw();
  });

  if (!reduced.matches) {
    hero.classList.add('is-drawing');
    // The words never wait longer than this, even if a frame is lost.
    setTimeout(reveal, drawTime + 1500);
  }
  resize();
  if (typeof ResizeObserver === 'function') new ResizeObserver(resize).observe(field);
  else window.addEventListener('resize', resize);
  if (!reduced.matches) requestDraw();
})();
