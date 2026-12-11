(() => {
  // One graph across the middle of the hero: a family of waves that settle, inside a bound that
  // holds. Each wave is the graph of
  //   y_k(x) = E(x) · sin(2πf·x − φ + θ_k),
  // where E(x) = a·e^(−λx) + c is a decaying envelope and θ_k spreads the waves over half a turn, so
  // together they braid like a twisted cord. Since |sin| ≤ 1, no wave ever leaves ±E, the dashed
  // curves: every disturbance dies away inside a bound that was known in advance, which is what a
  // stable, safe system does. The waves travel slowly. The pointer disturbs them: where it rests,
  // the envelope swells and the dashed bound swells with it, and the waves still stay inside. The
  // graph is drawn from left to right, and the headline comes in once it has crossed the page.
  const field = document.querySelector('.hero-field');
  const hero = field?.closest('.hero');
  const copy = hero?.querySelector('.hero__copy');
  const headline = copy?.querySelector('h1');
  const canvas = field?.querySelector('canvas');
  const pen = canvas?.getContext('2d');
  if (!pen || !copy) return;

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const drawTime = 2600;
  const travel = .00045; // radians of phase per millisecond: the waves move slowly to the right
  const pointerDeadZone = 2.5;
  const pointer = { x: .5, y: .5, strength: 0 };
  const target = { x: .5, y: .5, strength: 0 };
  let layout;
  let frame = 0;
  let previous = 0;
  let progress = reduced.matches ? 1 : 0;
  let start;
  let phase = 0;
  let inView = true;

  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  const ease = t => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
  const TAU = Math.PI * 2;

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
    const samples = clamp(Math.ceil(width / 3), 160, 560);
    const count = narrow ? 7 : 9;
    // The envelope in pixels: about a quarter of the hero's height each side at the left, settling
    // to a thin band at the right.
    const a = height * (narrow ? .2 : .24);
    const c = height * .025;
    const columns = Array.from({ length: samples + 1 }, (_, i) => {
      const t = i / samples;
      return { t, px: t * width, envelope: a * Math.exp(-2.3 * t) + c };
    });
    let clear = null;
    if (headline) {
      const r = headline.getBoundingClientRect();
      if (r.width) {
        clear = {
          x: r.left - bounds.left + r.width / 2,
          y: r.top - bounds.top + r.height / 2,
          rx: r.width * .6,
          ry: r.height * 1.1,
        };
      }
    }
    layout = {
      width, height, columns, clear,
      axis: height * .5,
      frequency: narrow ? 2.4 : 3.4,
      waves: Array.from({ length: count }, (_, k) => ({ turn: k * Math.PI / count, accent: k === Math.floor(count / 2) })),
      swell: height * .085,
      left: bounds.left + window.scrollX, top: bounds.top + window.scrollY,
    };
    draw();
  }

  // The pointer's disturbance: a smooth swell of the envelope around the pointer's x, larger the
  // nearer the pointer is to the axis.
  function swellAt(t) {
    if (!pointer.strength || !layout) return 0;
    const d = (t - pointer.x) / .075;
    const near = 1 - clamp(Math.abs(pointer.y * layout.height - layout.axis) / (layout.height * .45), 0, 1) * .6;
    return layout.swell * pointer.strength * near * Math.exp(-d * d);
  }

  function draw() {
    if (!layout) return;
    const { width, height, axis, columns, waves, frequency, clear } = layout;
    pen.clearRect(0, 0, width, height);
    const reach = ease(progress) * width;
    pen.strokeStyle = '#000';
    pen.fillStyle = '#000';
    const bound = columns.map(column => column.envelope + swellAt(column.t));

    // The axis and its ticks, faint.
    pen.beginPath();
    pen.moveTo(0, axis);
    pen.lineTo(reach, axis);
    for (let k = 1; k < 12; k++) {
      const x = k / 12 * width;
      if (x > reach) break;
      const size = k % 3 === 0 ? 5 : 3;
      pen.moveTo(x, axis - size);
      pen.lineTo(x, axis + size);
    }
    pen.globalAlpha = .13;
    pen.lineWidth = .8;
    pen.stroke();

    // The waves: a light pass, then the middle one darker.
    let tip = null;
    for (const accent of [false, true]) {
      pen.beginPath();
      for (const wave of waves) {
        if (wave.accent !== accent) continue;
        let first = true;
        for (let i = 0; i < columns.length; i++) {
          const column = columns[i];
          if (column.px > reach + .5) break;
          const y = axis + bound[i] * Math.sin(TAU * frequency * column.t - phase + wave.turn);
          if (first) { pen.moveTo(column.px, y); first = false; } else pen.lineTo(column.px, y);
          if (accent) tip = [column.px, y];
        }
      }
      pen.globalAlpha = accent ? .85 : .32;
      pen.lineWidth = accent ? 1.35 : .85;
      pen.stroke();
    }

    // The waves thin out behind the headline, so the words stay clear.
    if (clear) {
      pen.save();
      pen.globalCompositeOperation = 'destination-out';
      pen.translate(clear.x, clear.y);
      pen.scale(clear.rx, clear.ry);
      const fade = pen.createRadialGradient(0, 0, 0, 0, 0, 1);
      fade.addColorStop(0, 'rgba(0,0,0,.7)');
      fade.addColorStop(.6, 'rgba(0,0,0,.4)');
      fade.addColorStop(1, 'rgba(0,0,0,0)');
      pen.fillStyle = fade;
      pen.globalAlpha = 1;
      pen.beginPath();
      pen.arc(0, 0, 1, 0, TAU);
      pen.fill();
      pen.restore();
      pen.fillStyle = '#000';
    }

    // The bound, dashed, above and below.
    pen.setLineDash([3, 5]);
    pen.beginPath();
    for (const sign of [-1, 1]) {
      let first = true;
      for (let i = 0; i < columns.length; i++) {
        if (columns[i].px > reach + .5) break;
        const y = axis + sign * bound[i];
        if (first) { pen.moveTo(columns[i].px, y); first = false; } else pen.lineTo(columns[i].px, y);
      }
    }
    pen.globalAlpha = .55;
    pen.lineWidth = .9;
    pen.stroke();
    pen.setLineDash([]);

    // The pen's tip while the graph is being drawn.
    if (progress < 1 && tip) {
      pen.beginPath();
      pen.arc(tip[0], tip[1], 2.6, 0, TAU);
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
    const elapsed = Math.min(now - (previous || now - 16), 50);
    previous = now;
    if (progress < 1) {
      progress = Math.min((now - start) / drawTime, 1);
      if (progress === 1) reveal();
    }
    if (!reduced.matches) phase += elapsed * travel;

    const follow = 1 - Math.exp(-elapsed / 110);
    for (const coordinate of ['x', 'y', 'strength']) {
      const distance = target[coordinate] - pointer[coordinate];
      pointer[coordinate] = Math.abs(distance) < .0005 ? target[coordinate] : pointer[coordinate] + distance * follow;
    }
    draw();
    // The waves keep travelling while the hero is in view; they rest when it is not.
    if (!reduced.matches && inView) requestDraw();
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
    target.strength = 0;
    requestDraw();
  });

  reduced.addEventListener('change', () => {
    if (!reduced.matches) { requestDraw(); return; }
    cancelAnimationFrame(frame);
    frame = 0;
    previous = 0;
    progress = 1;
    target.strength = 0;
    pointer.strength = 0;
    reveal();
    draw();
  });

  if ('IntersectionObserver' in window) {
    new IntersectionObserver(entries => {
      inView = entries[entries.length - 1].isIntersecting;
      if (inView) requestDraw();
    }).observe(hero);
  }

  if (!reduced.matches) {
    hero.classList.add('is-drawing');
    // The words never wait longer than this, even if a frame is lost.
    setTimeout(reveal, drawTime + 1500);
  }
  resize();
  // The headline's place moves once its typeface arrives; measure again then.
  document.fonts?.ready.then(resize);
  if (typeof ResizeObserver === 'function') new ResizeObserver(resize).observe(field);
  else window.addEventListener('resize', resize);
  if (!reduced.matches) requestDraw();
})();
