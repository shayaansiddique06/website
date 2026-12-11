(() => {
  // One graph across the hero, the picture safety verification draws: a system's path from left
  // to right, the set of every state it can reach drawn as a chain of boxes around that path,
  // and unsafe zones, hatched, that no box may touch. The boxes are the proof: each one encloses
  // every path the system could take over its stretch of time, so if no box meets an unsafe
  // zone, no path can. The pointer is a hazard too. It carries its own hatched zone and a dashed
  // ring of required clearance, and the path bends away from it so that every box stays outside
  // the ring. It is drawn from left to right, and the headline comes in once it has crossed.
  const field = document.querySelector('.hero-field');
  const hero = field?.closest('.hero');
  const copy = hero?.querySelector('.hero__copy');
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

  // The path's centre and the reachable set's half-width at t in [0, 1], in units of the
  // graph's amplitude (up is positive). The set starts wide, where the starting state is least
  // certain, and tightens as the system settles.
  const centre = t => .42 * Math.sin(TAU * .95 * t + .25) + .1 * Math.sin(TAU * 2.3 * t + 1.1);
  const spread = t => .15 + .11 * Math.exp(-4 * t) + .025 * Math.sin(TAU * 1.7 * t);

  // Three unsafe zones, each a fixed gap past the reachable set's edge over its stretch, on the
  // side away from the middle of the hero so that none sits behind the headline.
  const zoneSpans = [[.08, .24], [.43, .57], [.76, .92]];
  function makeZones() {
    return zoneSpans.map(([from, to]) => {
      let low = Infinity, high = -Infinity, sum = 0, n = 0;
      for (let t = from; t <= to; t += .005) {
        const c = centre(t), w = spread(t);
        low = Math.min(low, c - w);
        high = Math.max(high, c + w);
        sum += c;
        n++;
      }
      const below = sum / n < 0;
      // In units of amplitude: the zone's edge nearest the path, and its far edge.
      const near = below ? low - .09 : high + .09;
      const far = below ? near - .5 : near + .5;
      return { from, to, top: Math.max(near, far), bottom: Math.min(near, far) };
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
    const samples = clamp(Math.ceil(width / 3), 160, 560);
    const columns = Array.from({ length: samples + 1 }, (_, i) => {
      const t = i / samples;
      return { t, px: t * width, c: centre(t), w: spread(t) };
    });
    layout = {
      width, height, columns,
      axis: height * .5,
      amplitude: Math.min(height * (narrow ? .27 : .31), 270),
      boxes: narrow ? 22 : 40,
      radius: clamp(Math.min(width, height) * .055, 28, 50),
      clearance: 14,
      zones: makeZones(),
      left: bounds.left + window.scrollX, top: bounds.top + window.scrollY,
    };
    draw();
  }

  // How far, in pixels and with up as positive, the path moves at each column to keep every
  // box outside the hazard's ring. Each column that would enter the ring asks for just enough
  // room; the answer is spread to its neighbours by a smooth bump, taking at every column the
  // largest of these asks, so no column ever gets less than it needs.
  function deflection() {
    const { columns, axis, amplitude, radius, clearance } = layout;
    const shift = new Float32Array(columns.length);
    if (!pointer.strength) return shift;
    const mx = pointer.x * layout.width;
    const my = pointer.y * layout.height;
    const reach = radius + clearance;
    const spreadPx = reach * 1.9;
    const step = columns[1].px - columns[0].px;
    const pathAt = axis - amplitude * centre(pointer.x);
    const above = my < pathAt;
    for (let i = 0; i < columns.length; i++) {
      const dx = columns[i].px - mx;
      if (Math.abs(dx) >= reach) continue;
      const chord = Math.sqrt(reach * reach - dx * dx);
      const { c, w } = columns[i];
      const topEdge = axis - amplitude * (c + w);
      const bottomEdge = axis - amplitude * (c - w);
      const need = above ? Math.max(0, my + chord - topEdge) : Math.max(0, bottomEdge - (my - chord));
      if (!need) continue;
      const ask = need * pointer.strength * (above ? -1 : 1);
      const span = Math.ceil(spreadPx * 2.2 / step);
      for (let j = Math.max(0, i - span); j <= Math.min(columns.length - 1, i + span); j++) {
        const d = (columns[j].px - columns[i].px) / spreadPx;
        const value = ask * Math.exp(-d * d);
        if (Math.abs(value) > Math.abs(shift[j])) shift[j] = value;
      }
    }
    return shift;
  }

  function hatch(x0, y0, x1, y1, gap) {
    // Diagonal strokes filling the rectangle (x0, y0)-(x1, y1), clipped to it.
    pen.save();
    pen.beginPath();
    pen.rect(x0, y0, x1 - x0, y1 - y0);
    pen.clip();
    pen.beginPath();
    for (let s = x0 - (y1 - y0); s < x1; s += gap) {
      pen.moveTo(s, y1);
      pen.lineTo(s + (y1 - y0), y0);
    }
    pen.stroke();
    pen.restore();
  }

  function draw() {
    if (!layout) return;
    const { width, height, axis, amplitude, columns, boxes, zones, radius, clearance } = layout;
    pen.clearRect(0, 0, width, height);
    const reach = ease(progress) * width;
    const shift = deflection();
    const yAt = (i, s) => axis - amplitude * (columns[i].c + s * columns[i].w) - shift[i];

    // A faint time axis under the graph.
    const base = Math.min(height - 24, axis + amplitude * 1.32);
    pen.beginPath();
    pen.moveTo(0, base);
    pen.lineTo(reach, base);
    for (let k = 1; k < 12; k++) {
      const x = k / 12 * width;
      if (x > reach) break;
      const size = k % 3 === 0 ? 6 : 3.5;
      pen.moveTo(x, base - size);
      pen.lineTo(x, base + size);
    }
    pen.strokeStyle = '#000';
    pen.globalAlpha = .16;
    pen.lineWidth = .8;
    pen.stroke();

    // The unsafe zones, as far as the drawing has got.
    for (const zone of zones) {
      const x0 = zone.from * width;
      if (x0 > reach) continue;
      const x1 = Math.min(zone.to * width, reach);
      const y0 = axis - amplitude * zone.top;
      const y1 = axis - amplitude * zone.bottom;
      pen.globalAlpha = .3;
      pen.lineWidth = .7;
      hatch(x0, y0, x1, y1, 8);
      pen.globalAlpha = .85;
      pen.lineWidth = 1.1;
      pen.strokeRect(x0, y0, x1 - x0, y1 - y0);
    }

    // The reachable set: one box per stretch, from the lowest to the highest point any path
    // can take over that stretch.
    const per = (columns.length - 1) / boxes;
    pen.beginPath();
    for (let b = 0; b < boxes; b++) {
      const i0 = Math.round(b * per);
      const i1 = Math.round((b + 1) * per);
      const x0 = columns[i0].px;
      const x1 = columns[i1].px;
      if ((x0 + x1) / 2 > reach) break;
      let top = Infinity, bottom = -Infinity;
      for (let i = i0; i <= i1; i++) {
        top = Math.min(top, yAt(i, 1));
        bottom = Math.max(bottom, yAt(i, -1));
      }
      pen.rect(x0, top, x1 - x0, bottom - top);
    }
    pen.fillStyle = '#000';
    pen.globalAlpha = .025;
    pen.fill();
    pen.globalAlpha = .34;
    pen.lineWidth = .7;
    pen.stroke();

    // Paths inside the set: four light ones and the nominal path, darker.
    const lanes = [-.8, -.4, .4, .8];
    pen.beginPath();
    lanes.forEach((lane, k) => {
      let first = true;
      for (let i = 0; i < columns.length; i++) {
        if (columns[i].px > reach + .5) break;
        const wobble = .82 + .12 * Math.sin(TAU * (1.4 + .3 * k) * columns[i].t + k * 1.7);
        const y = yAt(i, lane * wobble);
        if (first) { pen.moveTo(columns[i].px, y); first = false; } else pen.lineTo(columns[i].px, y);
      }
    });
    pen.globalAlpha = .38;
    pen.lineWidth = .75;
    pen.stroke();

    pen.beginPath();
    let head;
    for (let i = 0; i < columns.length; i++) {
      if (columns[i].px > reach + .5) break;
      const y = yAt(i, 0);
      if (i === 0) pen.moveTo(columns[i].px, y); else pen.lineTo(columns[i].px, y);
      head = [columns[i].px, y];
    }
    pen.globalAlpha = .9;
    pen.lineWidth = 1.5;
    pen.stroke();

    // The pen's tip while the graph is being drawn.
    if (progress < 1 && head) {
      pen.beginPath();
      pen.arc(head[0], head[1], 3, 0, TAU);
      pen.globalAlpha = 1;
      pen.fill();
    }

    // The pointer's hazard: its zone, hatched, and the ring of clearance the boxes keep.
    if (pointer.strength > .01) {
      const mx = pointer.x * width;
      const my = pointer.y * height;
      pen.save();
      pen.beginPath();
      pen.arc(mx, my, radius, 0, TAU);
      pen.clip();
      pen.globalAlpha = .4 * pointer.strength;
      pen.lineWidth = .7;
      hatch(mx - radius, my - radius, mx + radius, my + radius, 6);
      pen.restore();
      pen.beginPath();
      pen.arc(mx, my, radius, 0, TAU);
      pen.globalAlpha = .9 * pointer.strength;
      pen.lineWidth = 1.2;
      pen.stroke();
      pen.beginPath();
      pen.setLineDash([3, 4]);
      pen.arc(mx, my, radius + clearance, 0, TAU);
      pen.globalAlpha = .45 * pointer.strength;
      pen.lineWidth = .8;
      pen.stroke();
      pen.setLineDash([]);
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
    const follow = 1 - Math.exp(-elapsed / 60);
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
  if (typeof ResizeObserver === 'function') new ResizeObserver(resize).observe(field);
  else window.addEventListener('resize', resize);
  if (!reduced.matches) requestDraw();
})();
