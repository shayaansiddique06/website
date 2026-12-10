(() => {
  // One graph across the hero, about safety: a safe region and the paths that stay inside it.
  // The region's walls are the curves ±B(t), which narrow from left to right like a funnel, and
  // the space beyond them is hatched. Each path is the graph of
  //   y_k(t) = B(t) · tanh(g_k(t)),
  // where g_k is any wandering function. Since |tanh u| < 1 for every u, no path can reach a
  // wall, whatever g_k does: the bound is proved, not hoped for. The pointer pushes the paths
  // near it toward the wall on its side; they bend and crowd the wall but never cross it.
  // It is drawn from left to right, and the headline comes in once it has crossed the page.
  const field = document.querySelector('.hero-field');
  const hero = field?.closest('.hero');
  const copy = hero?.querySelector('.hero__copy');
  const canvas = field?.querySelector('canvas');
  const pen = canvas?.getContext('2d');
  if (!pen || !copy) return;

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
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

  // The wall's half-width at t in [0, 1], in units of the graph's amplitude: wide where the
  // paths start, narrowing toward the right.
  const wall = t => .3 + .7 * Math.exp(-2.6 * t);

  // The paths. Each wanders by two slow waves of its own; the numbers are fixed, so every visit
  // draws the same graph. Their starting points spread across the whole opening.
  function makePaths(count) {
    return Array.from({ length: count }, (_, k) => {
      const s = count === 1 ? 0 : k * 2 / (count - 1) - 1;
      return {
        start: 1.9 * s,
        a: .55 + .3 * Math.sin(k * 1.7 + .4),
        f: 1.1 + .45 * ((k * .618) % 1),
        p: k * 2.1,
        b: .28,
        g: 2.9 + .8 * ((k * .382) % 1),
        q: k * 1.3 + 1,
        dark: k % 4 === 2,
      };
    });
  }
  const drift = (path, t) =>
    path.start * (1 - .35 * t) + path.a * Math.sin(TAU * path.f * t + path.p) + path.b * Math.sin(TAU * path.g * t + path.q);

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
    const amplitude = Math.min(height * (narrow ? .3 : .36), 320);
    const columns = Array.from({ length: samples + 1 }, (_, i) => {
      const t = i / samples;
      return { t, px: t * width, wall: wall(t) };
    });
    // The hatching beyond each wall, one stroke every 11 pixels.
    const hatches = Array.from({ length: Math.floor(width / 11) + 1 }, (_, i) => {
      const px = i * 11;
      return { px, wall: wall(px / width) };
    });
    // The axis's ticks: twelve equal steps across the page.
    const ticks = Array.from({ length: 11 }, (_, i) => ({ t: (i + 1) / 12, major: (i + 1) % 3 === 0 }));
    layout = {
      width, height, axis, amplitude, columns, hatches, ticks,
      paths: makePaths(narrow ? 11 : 17),
      left: bounds.left + window.scrollX, top: bounds.top + window.scrollY,
    };
    draw();
  }

  function push(t) {
    // How hard the pointer pushes the paths in this column: a soft bump around the pointer's x,
    // toward the wall on the pointer's side.
    if (!pointer.strength || !layout) return 0;
    const d = (t - pointer.x) / .09;
    const side = clamp((layout.axis - pointer.y * layout.height) / (layout.amplitude * .5), -1, 1);
    return 2.8 * side * pointer.strength * Math.exp(-d * d);
  }

  function draw() {
    if (!layout) return;
    const { width, height, axis, amplitude, columns, hatches, ticks, paths } = layout;
    pen.clearRect(0, 0, width, height);
    const reach = ease(progress) * width;

    // The axis and its ticks, drawn as far as the graph has got.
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
    pen.globalAlpha = .14;
    pen.lineWidth = .8;
    pen.stroke();

    // The unsafe side of each wall, hatched.
    pen.beginPath();
    for (const hatch of hatches) {
      if (hatch.px > reach) break;
      const edge = hatch.wall * amplitude;
      pen.moveTo(hatch.px, axis - edge - 1.5);
      pen.lineTo(hatch.px + 6, axis - edge - 9);
      pen.moveTo(hatch.px, axis + edge + 1.5);
      pen.lineTo(hatch.px + 6, axis + edge + 9);
    }
    pen.globalAlpha = .32;
    pen.lineWidth = .75;
    pen.stroke();

    // The walls.
    pen.beginPath();
    for (const sign of [-1, 1]) {
      let first = true;
      for (const column of columns) {
        if (column.px > reach + .5) break;
        const y = axis + sign * column.wall * amplitude;
        if (first) { pen.moveTo(column.px, y); first = false; } else pen.lineTo(column.px, y);
      }
    }
    pen.globalAlpha = .88;
    pen.lineWidth = 1.25;
    pen.stroke();

    // The paths: a light pass, then every fourth path darker.
    const heads = [];
    for (const dark of [false, true]) {
      pen.beginPath();
      for (const path of paths) {
        if (path.dark !== dark) continue;
        let first = true;
        let last;
        for (const column of columns) {
          if (column.px > reach + .5) break;
          const y = axis - amplitude * column.wall * Math.tanh(drift(path, column.t) + push(column.t));
          if (first) { pen.moveTo(column.px, y); first = false; } else pen.lineTo(column.px, y);
          last = [column.px, y];
        }
        if (last) heads.push(last);
      }
      pen.globalAlpha = dark ? .72 : .3;
      pen.lineWidth = dark ? 1.05 : .7;
      pen.stroke();
    }

    // The pen's tips while the graph is being drawn.
    if (progress < 1 && reach > 0) {
      pen.beginPath();
      for (const [x, y] of heads) {
        pen.moveTo(x + 2, y);
        pen.arc(x, y, 2, 0, TAU);
      }
      pen.fillStyle = '#000';
      pen.globalAlpha = .9;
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
