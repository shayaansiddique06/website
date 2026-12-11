(() => {
  // One graph across the hero: a calm flow of lines held between two walls. Every line is the
  // graph of
  //   y_k(x) = m(x) + h(x) · tanh(s_k · S(x) + W(x)),
  // where m and h are the middle and half-width of the safe region, s_k spaces the lines evenly,
  // S (always positive) lets the bundle widen and narrow, and W carries the whole bundle from one
  // wall toward the other. Because every line uses the same S and W and tanh only increases, no
  // two lines ever cross; because |tanh u| < 1 for every u, no line ever reaches a wall. Beyond
  // each wall the side that may not be entered is marked with short hatching. The flow drifts
  // slowly. The pointer opens a soft gap in it; the lines it moves crowd toward a wall, and the
  // wall darkens where it holds them, but none crosses. The graph is drawn from left to right,
  // and the headline comes in once it has crossed the page.
  const field = document.querySelector('.hero-field');
  const hero = field?.closest('.hero');
  const copy = hero?.querySelector('.hero__copy');
  const headline = copy?.querySelector('h1');
  const canvas = field?.querySelector('canvas');
  const pen = canvas?.getContext('2d');
  if (!pen || !copy) return;

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const drawTime = 2800;
  const drift = .00009; // radians of phase per millisecond: one slow cycle a minute or so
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

  // The safe region at t in [0, 1], as fractions of the hero's height: its middle, from the top,
  // and its half-width. It fills most of the hero and sways a little.
  const middle = (t, p) => .5 + .025 * Math.sin(TAU * .6 * t + .6 + p * .5);
  const halfWidth = (t, p, narrow) => (narrow ? .385 : .4) + .025 * Math.cos(TAU * 1.05 * t + 2.1 - p * .4);
  // The bundle's spread and its sideways carry, shared by every line.
  const spread = (t, p) => 1.55 + .3 * Math.sin(TAU * .75 * t + 2.2 + p * .7);
  const carry = (t, p) => .62 * Math.sin(TAU * .52 * t + .4 + p) + .2 * Math.sin(TAU * 1.25 * t + 1.7 - p * .6);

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
    const samples = clamp(Math.ceil(width / 5), 140, 380);
    const count = narrow ? 21 : 35;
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
      width, height, narrow, samples, clear,
      lines: Array.from({ length: count }, (_, k) => ({ s: k * 2 / (count - 1) - 1, accent: k % 7 === 3 })),
      left: bounds.left + window.scrollX, top: bounds.top + window.scrollY,
    };
    draw();
  }

  function columnsAt(p) {
    const { width, height, narrow, samples } = layout;
    return Array.from({ length: samples + 1 }, (_, i) => {
      const t = i / samples;
      return {
        t, px: t * width,
        mid: middle(t, p) * height,
        half: halfWidth(t, p, narrow) * height,
        spread: spread(t, p),
        carry: carry(t, p),
      };
    });
  }

  // The pointer's soft gap, in the tanh's own coordinate: each line is moved away from the
  // pointer by sqrt(d² + gap²) − |d|, which is the full gap for a line level with the pointer,
  // little for a line far from it, and never more than its distance to the line beside it, so
  // the lines keep their order. Each line keeps to the side of the pointer it is on there.
  function gapFor(columns) {
    if (!pointer.strength) return null;
    const { height } = layout;
    const index = Math.round(pointer.x * (columns.length - 1));
    const c = columns[index];
    const at = Math.atanh(clamp((pointer.y * height - c.mid) / c.half, -.95, .95));
    return {
      at,
      split: (at - c.carry) / c.spread,
      size: .42 * pointer.strength,
      reach: clamp(.07 * layout.height / layout.width * 1.6, .03, .09),
    };
  }

  function lineY(line, column, gap) {
    let g = line.s * column.spread + column.carry;
    if (gap) {
      const size = gap.size * Math.exp(-(((column.t - pointer.x) / gap.reach) ** 2));
      if (size > 1e-4) {
        const d = g - gap.at;
        g += (line.s < gap.split ? -1 : 1) * (Math.sqrt(d * d + size * size) - Math.abs(d));
      }
    }
    return column.mid + column.half * Math.tanh(g);
  }

  function strokeWall(columns, sign, reach, from = 0, to = 1) {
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
    const { width, height, lines, clear } = layout;
    const columns = columnsAt(phase);
    const gap = gapFor(columns);
    pen.clearRect(0, 0, width, height);
    const reach = ease(progress) * width;
    pen.strokeStyle = '#000';
    pen.fillStyle = '#000';

    // The flow: every line light, every seventh a little darker.
    const tips = [];
    for (const accent of [false, true]) {
      pen.beginPath();
      for (const line of lines) {
        if (line.accent !== accent) continue;
        let first = true;
        let last;
        for (const column of columns) {
          if (column.px > reach + .5) break;
          const y = lineY(line, column, gap);
          if (first) { pen.moveTo(column.px, y); first = false; } else pen.lineTo(column.px, y);
          last = [column.px, y];
        }
        if (accent && last) tips.push(last);
      }
      pen.globalAlpha = accent ? .55 : .26;
      pen.lineWidth = accent ? .95 : .7;
      pen.stroke();
    }

    // The lines thin out behind the headline, so the words stay clear.
    if (clear) {
      pen.save();
      pen.globalCompositeOperation = 'destination-out';
      pen.translate(clear.x, clear.y);
      pen.scale(clear.rx, clear.ry);
      const fade = pen.createRadialGradient(0, 0, 0, 0, 0, 1);
      fade.addColorStop(0, 'rgba(0,0,0,.78)');
      fade.addColorStop(.6, 'rgba(0,0,0,.45)');
      fade.addColorStop(1, 'rgba(0,0,0,0)');
      pen.fillStyle = fade;
      pen.globalAlpha = 1;
      pen.beginPath();
      pen.arc(0, 0, 1, 0, TAU);
      pen.fill();
      pen.restore();
      pen.fillStyle = '#000';
    }

    // The side of each wall that may not be entered: a short stroke every 12 pixels, outward.
    const step = Math.max(1, Math.round(12 / (columns[1].px - columns[0].px)));
    pen.beginPath();
    for (let i = 0; i < columns.length; i += step) {
      const column = columns[i];
      if (column.px > reach) break;
      const top = column.mid - column.half;
      const bottom = column.mid + column.half;
      pen.moveTo(column.px, top - 2);
      pen.lineTo(column.px + 6, top - 10);
      pen.moveTo(column.px, bottom + 2);
      pen.lineTo(column.px + 6, bottom + 10);
    }
    pen.globalAlpha = .3;
    pen.lineWidth = .7;
    pen.stroke();

    // The walls.
    pen.globalAlpha = .8;
    pen.lineWidth = 1.15;
    strokeWall(columns, -1, reach);
    strokeWall(columns, 1, reach);

    // Where the pointer presses the flow toward a wall, that wall is drawn heavier.
    if (gap && progress === 1) {
      const side = gap.at < 0 ? -1 : 1;
      const span = gap.reach * 2.2;
      pen.globalAlpha = .9 * pointer.strength;
      pen.lineWidth = 2;
      strokeWall(columns, side, reach, pointer.x - span, pointer.x + span);
    }

    // The pen's tips while the graph is being drawn.
    if (progress < 1 && tips.length) {
      pen.beginPath();
      for (const [x, y] of tips) {
        pen.moveTo(x + 2.2, y);
        pen.arc(x, y, 2.2, 0, TAU);
      }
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
    const elapsed = Math.min(now - (previous || now - 16), 50);
    previous = now;
    if (progress < 1) {
      progress = Math.min((now - start) / drawTime, 1);
      if (progress === 1) reveal();
    }
    if (!reduced.matches) phase += elapsed * drift;

    const follow = 1 - Math.exp(-elapsed / 90);
    for (const coordinate of ['x', 'y', 'strength']) {
      const distance = target[coordinate] - pointer[coordinate];
      pointer[coordinate] = Math.abs(distance) < .0005 ? target[coordinate] : pointer[coordinate] + distance * follow;
    }
    draw();
    // The flow keeps drifting while the hero is in view; it rests when it is not.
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
