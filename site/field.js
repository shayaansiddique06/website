(() => {
  // One graph across the hero: a flow of lines held between two walls. Each line is the graph of
  //   y_k(x) = m(x) + h(x) · tanh(g_k(x)),
  // where m and h are the middle and half-width of the safe region and g_k is any wandering
  // function. Since |tanh u| < 1 for every u, no line can reach a wall, whatever g_k does: the
  // bound is proved, not hoped for. Beyond each wall the side that may not be entered is marked
  // with short hatching, as on an engineering drawing. The pointer parts the flow around itself;
  // the lines are pushed toward the walls and crowd against them, and the wall darkens where it
  // holds, but no line crosses. The graph is drawn from left to right, and the headline comes in
  // once it has crossed the page.
  const field = document.querySelector('.hero-field');
  const hero = field?.closest('.hero');
  const copy = hero?.querySelector('.hero__copy');
  const headline = copy?.querySelector('h1');
  const canvas = field?.querySelector('canvas');
  const pen = canvas?.getContext('2d');
  if (!pen || !copy) return;

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const drawTime = 2800;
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

  // The safe region at t in [0, 1], as fractions of the hero's height: its middle, measured from
  // the top, and its half-width. It fills most of the hero and sways a little.
  const middle = t => .5 + .03 * Math.sin(TAU * .7 * t + .6);
  const halfWidth = (t, narrow) => (narrow ? .39 : .405) + .03 * Math.cos(TAU * 1.15 * t + 2.1);

  // The lines: one shared slow wave, so they flow together, and a small wave of each line's own.
  // The numbers are fixed, so every visit draws the same graph.
  const shared = t => .55 * Math.sin(TAU * .9 * t + .3) + .2 * Math.sin(TAU * 2.1 * t + 1.4);
  function makeLines(count) {
    return Array.from({ length: count }, (_, k) => {
      const s = k * 2 / (count - 1) - 1;
      return {
        spread: 1.9 * s,
        swell: .15 * Math.sin(k * .3),
        f: 1.6 + .25 * ((k * .618) % 1),
        p: k * 1.9,
        dark: k % 5 === 2,
      };
    });
  }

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
    const samples = clamp(Math.ceil(width / 4), 160, 480);
    const columns = Array.from({ length: samples + 1 }, (_, i) => {
      const t = i / samples;
      return { t, px: t * width, mid: middle(t) * height, half: halfWidth(t, narrow) * height, wave: shared(t) };
    });
    // Where the headline sits, so the lines can thin out behind it.
    let clear = null;
    if (headline) {
      const r = headline.getBoundingClientRect();
      if (r.width) {
        clear = {
          x: r.left - bounds.left + r.width / 2,
          y: r.top - bounds.top + r.height / 2,
          rx: r.width * .62,
          ry: r.height * 1.05,
        };
      }
    }
    layout = {
      width, height, narrow, columns, clear,
      lines: makeLines(narrow ? 17 : 29),
      left: bounds.left + window.scrollX, top: bounds.top + window.scrollY,
    };
    draw();
  }

  // A line's value before tanh at t, given the shared wave there.
  const raw = (line, t, wave) =>
    line.spread * (1 + line.swell * Math.sin(TAU * .5 * t)) + wave + .18 * Math.sin(TAU * line.f * t + line.p);

  // Where a line is at a column, from -1 (one wall) to 1 (the other), never reaching either.
  // The pointer parts the flow. Each line keeps to the side of the pointer it is on at the
  // pointer's own x, and near the pointer it is moved away by sqrt(d² + gap²) − |d|, where d is
  // its distance from the pointer: the full gap when it passes level with the pointer, almost
  // nothing when it is far, and nothing once the gap has faded. The move is continuous, so no
  // line jumps, and tanh maps the result back inside the walls.
  function position(line, column, part) {
    const g = raw(line, column.t, column.wave);
    if (!part) return Math.tanh(g);
    const gap = part.size * Math.exp(-(((column.t - pointer.x) / part.reach) ** 2));
    if (gap < 1e-4) return Math.tanh(g);
    const d = g - part.at;
    return Math.tanh(g + line.side * (Math.sqrt(d * d + gap * gap) - Math.abs(d)));
  }

  function partFor() {
    if (!pointer.strength || !layout) return null;
    const { width, height, narrow } = layout;
    const t = pointer.x;
    const mid = middle(t) * height;
    const half = halfWidth(t, narrow) * height;
    const at = Math.atanh(clamp((pointer.y * height - mid) / half, -.96, .96));
    const wave = shared(t);
    for (const line of layout.lines) line.side = raw(line, t, wave) < at ? -1 : 1;
    return {
      at,
      size: .5 * pointer.strength,
      // About the same reach across as up and down, so the opening is round, not a slot.
      reach: clamp(.075 * height / width * 1.6, .03, .1),
    };
  }

  function strokeWall(sign, reach, from = 0, to = 1) {
    const { columns } = layout;
    pen.beginPath();
    let first = true;
    for (const column of columns) {
      if (column.t < from) continue;
      if (column.t > to || column.px > reach + .5) break;
      const y = column.mid + sign * column.half;
      if (first) { pen.moveTo(column.px, y); first = false; } else pen.lineTo(column.px, y);
    }
    pen.stroke();
  }

  function draw() {
    if (!layout) return;
    const { width, height, columns, lines, clear } = layout;
    pen.clearRect(0, 0, width, height);
    const reach = ease(progress) * width;
    const part = partFor();
    pen.strokeStyle = '#000';
    pen.fillStyle = '#000';

    // A faint axis through the middle, with ticks, as far as the graph has got.
    const axis = height * .5;
    pen.beginPath();
    pen.moveTo(0, axis);
    pen.lineTo(reach, axis);
    for (let k = 1; k < 12; k++) {
      const x = k / 12 * width;
      if (x > reach) break;
      const size = k % 3 === 0 ? 6 : 3.5;
      pen.moveTo(x, axis - size);
      pen.lineTo(x, axis + size);
    }
    pen.globalAlpha = .12;
    pen.lineWidth = .8;
    pen.stroke();

    // The flow: a light pass, then every fifth line darker.
    const heads = [];
    for (const dark of [false, true]) {
      pen.beginPath();
      for (const line of lines) {
        if (line.dark !== dark) continue;
        let first = true;
        let last;
        for (const column of columns) {
          if (column.px > reach + .5) break;
          const y = column.mid + column.half * position(line, column, part);
          if (first) { pen.moveTo(column.px, y); first = false; } else pen.lineTo(column.px, y);
          last = [column.px, y];
        }
        if (dark && last) heads.push(last);
      }
      pen.globalAlpha = dark ? .7 : .26;
      pen.lineWidth = dark ? 1 : .65;
      pen.stroke();
    }

    // The lines thin out behind the headline, so the words stay clear.
    if (clear) {
      pen.save();
      pen.globalCompositeOperation = 'destination-out';
      pen.translate(clear.x, clear.y);
      pen.scale(clear.rx, clear.ry);
      const fade = pen.createRadialGradient(0, 0, 0, 0, 0, 1);
      fade.addColorStop(0, 'rgba(0,0,0,.8)');
      fade.addColorStop(.55, 'rgba(0,0,0,.55)');
      fade.addColorStop(1, 'rgba(0,0,0,0)');
      pen.fillStyle = fade;
      pen.globalAlpha = 1;
      pen.beginPath();
      pen.arc(0, 0, 1, 0, TAU);
      pen.fill();
      pen.restore();
      pen.fillStyle = '#000';
    }

    // The forbidden side of each wall, hatched: a short stroke every 10 pixels, outward.
    pen.beginPath();
    for (let i = 0; i < columns.length; i += Math.max(1, Math.round(10 / (columns[1].px - columns[0].px)))) {
      const column = columns[i];
      if (column.px > reach) break;
      const top = column.mid - column.half;
      const bottom = column.mid + column.half;
      pen.moveTo(column.px, top - 1.5);
      pen.lineTo(column.px + 7, top - 11.5);
      pen.moveTo(column.px, bottom + 1.5);
      pen.lineTo(column.px + 7, bottom + 11.5);
    }
    pen.globalAlpha = .42;
    pen.lineWidth = .75;
    pen.stroke();

    // The walls.
    pen.globalAlpha = .85;
    pen.lineWidth = 1.2;
    strokeWall(-1, reach);
    strokeWall(1, reach);

    // Where the pointer presses the flow against a wall, that wall is drawn heavier.
    if (part && progress === 1) {
      // The wall on the pointer's side takes the most lines; up is negative here.
      const side = part.at < 0 ? -1 : 1;
      const span = part.reach * 2.2;
      pen.globalAlpha = pointer.strength;
      pen.lineWidth = 2.2;
      strokeWall(side, reach, pointer.x - span, pointer.x + span);
    }

    // The pen's tips while the graph is being drawn.
    if (progress < 1 && heads.length) {
      pen.beginPath();
      for (const [x, y] of heads) {
        pen.moveTo(x + 2.4, y);
        pen.arc(x, y, 2.4, 0, TAU);
      }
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
    const follow = 1 - Math.exp(-elapsed / 70);
    previous = now;
    let moving = false;
    for (const coordinate of ['x', 'y', 'strength']) {
      const distance = target[coordinate] - pointer[coordinate];
      if (Math.abs(distance) < .001) pointer[coordinate] = target[coordinate];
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
  // The headline's place moves once its typeface arrives; measure again then.
  document.fonts?.ready.then(resize);
  if (typeof ResizeObserver === 'function') new ResizeObserver(resize).observe(field);
  else window.addEventListener('resize', resize);
  if (!reduced.matches) requestDraw();
})();
