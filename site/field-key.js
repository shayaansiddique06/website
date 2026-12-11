(() => {
  // An experiment for the hero, shown at /?graph=key: a key drawn as a graph. Its bow is two
  // circles, x² + y² = R² and x² + y² = r², around a point on the axis; its blade is the two
  // lines y = ±w; and its cut edge is the graph of a bitting function b(x) whose six cuts are as
  // deep as the first six digits of π, 3 1 4 1 5 9, a V at each, joined by flats. It is drawn from
  // left to right on labelled axes, and the headline comes in once it has crossed the page. Move
  // the pointer along the cuts and the tangent to b follows it with its slope; over the bow, the
  // radius to the pointer's angle is drawn.
  const field = document.querySelector('.hero-field');
  const hero = field?.closest('.hero');
  const copy = hero?.querySelector('.hero__copy');
  const headline = copy?.querySelector('h1');
  const canvas = field?.querySelector('canvas');
  const pen = canvas?.getContext('2d');
  if (!pen || !copy) return;

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const drawTime = 2800;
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
  const DIGITS = [3, 1, 4, 1, 5, 9];

  function resize() {
    const bounds = field.getBoundingClientRect();
    const { width, height } = bounds;
    if (!width || !height) return;
    const density = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(width * density) || canvas.height !== Math.round(height * density)) {
      canvas.width = Math.round(width * density);
      canvas.height = Math.round(height * density);
    }
    pen.setTransform(density, 0, 0, density, 0, 0);
    pen.lineCap = 'round';
    pen.lineJoin = 'round';

    const narrow = width < 600;
    const middle = height * .5;
    // The key's parts in pixels: the bow's centre and radii, the blade's half-width, the teeth's
    // depth, where the cuts begin and end, and the tip.
    const R = Math.min(height * .2, width * (narrow ? .17 : .12));
    const key = {
      cx: width * (narrow ? .2 : .16),
      R,
      r: R * .42,
      w: R * .22,
      teeth: R * .62,
      cutsFrom: width * (narrow ? .5 : .52),
      cutsTo: width * (narrow ? .86 : .86),
      tip: width * (narrow ? .93 : .92),
    };
    let clear = null;
    if (headline) {
      const r = headline.getBoundingClientRect();
      if (r.width) clear = { x: r.left - bounds.left + r.width / 2, y: r.top - bounds.top + r.height / 2, rx: r.width * .58, ry: r.height * 1.1 };
    }
    layout = { width, height, middle, key, clear, narrow, left: bounds.left + window.scrollX, top: bounds.top + window.scrollY };
    draw();
  }

  // The bitting function: how far the cut edge sits below the blade's lower line at x, in pixels.
  // Each of the six cuts is a V reaching up from the teeth's full depth by digit/9 of it.
  function bitting(x) {
    const { cutsFrom, cutsTo, teeth } = layout.key;
    if (x <= cutsFrom || x >= cutsTo) return teeth;
    const span = (cutsTo - cutsFrom) / DIGITS.length;
    const i = Math.min(DIGITS.length - 1, Math.floor((x - cutsFrom) / span));
    const local = (x - cutsFrom - i * span) / span; // 0 to 1 across this cut's stretch
    const v = 1 - Math.abs(local - .5) / .5; // 1 at the cut's centre, 0 at the peaks either side
    return teeth * (1 - (.15 + .8 * DIGITS[i] / 9) * v);
  }
  // Its slope, from the same formula by a symmetric difference (b is piecewise linear).
  const bittingSlope = x => (bitting(x + .5) - bitting(x - .5));

  const label = (text, x, y, align = 'left') => {
    pen.font = 'italic 400 16px "Cormorant Garamond", Georgia, serif';
    pen.textAlign = align;
    pen.textBaseline = 'middle';
    pen.fillText(text, x, y);
  };

  function keyPath() {
    const { middle, key } = layout;
    const { cx, R, w, cutsFrom, cutsTo, tip } = key;
    const yTop = middle - w;
    const yLow = middle + w;
    // Where the blade leaves the bow: the bow's circle at height ±w.
    const join = cx + Math.sqrt(R * R - w * w);
    const path = new Path2D();
    const a = Math.asin(w / R);
    path.arc(cx, middle, R, -Math.PI + a + Math.PI, Math.PI - a + Math.PI, false); // around the bow
    path.moveTo(join, yTop);
    path.lineTo(tip - w * 1.2, yTop);
    path.lineTo(tip, middle); // the tip's slope
    // The underside, back from the tip: the teeth's edge is the graph of the bitting function.
    path.lineTo(tip - w * 1.2, yLow + key.teeth * .2);
    path.lineTo(cutsTo + (tip - cutsTo) * .2, yLow + key.teeth);
    for (let x = cutsTo; x >= cutsFrom; x -= 1) path.lineTo(x, yLow + bitting(x));
    path.lineTo(cutsFrom - key.teeth * .5, yLow);
    path.lineTo(join, yLow);
    return path;
  }

  function draw() {
    if (!layout) return;
    const { width, height, middle, key, clear, narrow } = layout;
    pen.clearRect(0, 0, width, height);
    const reach = ease(progress) * width;
    pen.strokeStyle = '#000';
    pen.fillStyle = '#000';

    // The axes: x through the key's middle, y through the bow's centre.
    pen.beginPath();
    pen.moveTo(0, middle);
    pen.lineTo(reach, middle);
    for (let k = 1; k < 12; k++) {
      const x = k / 12 * width;
      if (x > reach) break;
      pen.moveTo(x, middle - (k % 3 ? 3.5 : 6));
      pen.lineTo(x, middle + (k % 3 ? 3.5 : 6));
    }
    if (reach > key.cx) {
      pen.moveTo(key.cx, middle - key.R * 1.35);
      pen.lineTo(key.cx, middle + key.R * 1.35);
    }
    pen.globalAlpha = .28;
    pen.lineWidth = .85;
    pen.stroke();

    // The key, drawn as far as the pen has got.
    pen.save();
    pen.beginPath();
    pen.rect(0, 0, reach, height);
    pen.clip();
    pen.globalAlpha = .95;
    pen.lineWidth = 1.8;
    pen.stroke(keyPath());
    pen.beginPath();
    pen.arc(key.cx, middle, key.r, 0, TAU); // the bow's hole
    pen.lineWidth = 1.4;
    pen.stroke();
    pen.restore();

    // What each part is.
    pen.globalAlpha = .55;
    if (reach > key.cx + key.R) label('x² + y² = R²', key.cx + key.R * .78, middle - key.R * 1.02);
    // The cut edge's labels step aside while the tangent is on the cuts.
    const onCuts = pointer.strength > .01 && pointer.x * width > key.cutsFrom && pointer.x * width < key.cutsTo;
    if (reach > key.cutsTo && !narrow && !onCuts) {
      label('y = b(x)', (key.cutsFrom + key.cutsTo) / 2, middle + key.w + key.teeth + 26, 'center');
      label('cuts 3 1 4 1 5 9', (key.cutsFrom + key.cutsTo) / 2, middle + key.w + key.teeth + 46, 'center');
    }

    // Following the pointer: on the cuts, the tangent to b; over the bow, the radius.
    if (pointer.strength > .01 && progress === 1) {
      const px = pointer.x * width;
      const py = pointer.y * height;
      pen.globalAlpha = .85 * pointer.strength;
      pen.lineWidth = 1.1;
      if (px > key.cutsFrom && px < key.cutsTo) {
        const y = middle + key.w + bitting(px);
        const m = bittingSlope(px);
        const half = 70 / Math.sqrt(1 + m * m);
        pen.beginPath();
        pen.moveTo(px - half, y - m * half);
        pen.lineTo(px + half, y + m * half);
        pen.stroke();
        pen.beginPath();
        pen.arc(px, y, 3.6, 0, TAU);
        pen.fill();
        pen.globalAlpha = .7 * pointer.strength;
        label(`b′ = ${(-m).toFixed(2).replace('-', '−')}`, px + 10, y + 20);
      } else if (Math.abs(px - key.cx) < key.R * 1.6) {
        const angle = Math.atan2(py - middle, px - key.cx);
        const ex = key.cx + key.R * Math.cos(angle);
        const ey = middle + key.R * Math.sin(angle);
        pen.setLineDash([3, 4]);
        pen.beginPath();
        pen.moveTo(key.cx, middle);
        pen.lineTo(ex, ey);
        pen.stroke();
        pen.setLineDash([]);
        pen.beginPath();
        pen.arc(ex, ey, 3.6, 0, TAU);
        pen.fill();
        pen.globalAlpha = .7 * pointer.strength;
        label('R', (key.cx + ex) / 2 + 8, (middle + ey) / 2 - 10);
      }
    }

    // Everything thins out behind the headline, so the words stay clear.
    if (clear) {
      pen.save();
      pen.globalCompositeOperation = 'destination-out';
      pen.translate(clear.x, clear.y);
      pen.scale(clear.rx, clear.ry);
      const fade = pen.createRadialGradient(0, 0, 0, 0, 0, 1);
      fade.addColorStop(0, 'rgba(0,0,0,.72)');
      fade.addColorStop(.6, 'rgba(0,0,0,.42)');
      fade.addColorStop(1, 'rgba(0,0,0,0)');
      pen.fillStyle = fade;
      pen.globalAlpha = 1;
      pen.beginPath();
      pen.arc(0, 0, 1, 0, TAU);
      pen.fill();
      pen.restore();
      pen.fillStyle = '#000';
    }
    pen.globalAlpha = 1;
  }

  function reveal() {
    hero.classList.remove('is-drawing');
    document.documentElement.classList.remove('is-drawing');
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
    const follow = 1 - Math.exp(-elapsed / 60);
    let moving = false;
    for (const c of ['x', 'y', 'strength']) {
      const d = target[c] - pointer[c];
      if (Math.abs(d) < .0005) pointer[c] = target[c];
      else { pointer[c] += d * follow; moving = true; }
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
    if (!target.strength && !pointer.strength) { pointer.x = x; pointer.y = y; }
    target.x = x;
    target.y = y;
    target.strength = 1;
    requestDraw();
  }, { passive: true });
  hero.addEventListener('pointerleave', () => { target.strength = 0; requestDraw(); });

  if (!reduced.matches) {
    hero.classList.add('is-drawing');
    document.documentElement.classList.add('is-drawing');
    setTimeout(reveal, drawTime + 1500);
  }
  resize();
  document.fonts?.ready.then(resize);
  if (typeof ResizeObserver === 'function') new ResizeObserver(resize).observe(field);
  else window.addEventListener('resize', resize);
  if (!reduced.matches) requestDraw();
})();
