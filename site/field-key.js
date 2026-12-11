(() => {
  // The hero's graph: a key, drawn as a mathematician would draw it, on faint axes. Its bow is
  // the circle x² + y² = R² around a point on the axis, with a small hole set toward its edge;
  // a collar joins it to the blade, whose edges are the lines y = ±w with two milled grooves
  // between them; and its cut edge is the graph of a bitting function b(x): six V-cuts between
  // peaks, each as deep as one of the first six digits of π, 3 1 4 1 5 9, printed under its cut.
  // It is drawn from left to right, and the headline comes in once it has crossed the page. Move
  // the pointer along the cuts and the tangent to b follows it with its slope, the cut's digit
  // darkening; over the bow, the radius to the pointer's angle is drawn.
  const field = document.querySelector('.hero-field');
  const hero = field?.closest('.hero');
  const copy = hero?.querySelector('.hero__copy');
  const headline = copy?.querySelector('h1');
  const canvas = field?.querySelector('canvas');
  const pen = canvas?.getContext('2d');
  if (!pen || !copy) return;

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const drawTime = 3000;
  const pointer = { x: .5, y: .5, strength: 0 };
  const target = { x: .5, y: .5, strength: 0 };
  const DIGITS = [3, 1, 4, 1, 5, 9];
  const TAU = Math.PI * 2;
  let layout;
  let frame = 0;
  let previous = 0;
  let progress = reduced.matches ? 1 : 0;
  let start;

  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  const ease = t => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;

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
    // The key sits below the headline's line, so the words read on clear ground; on a phone the
    // headline takes two lines, so the key sits lower still.
    const middle = height * (narrow ? .74 : .63);
    // The key in pixels. A real key's bow is about twice as tall as its blade with the teeth.
    const R = Math.min(height * .17, width * (narrow ? .16 : .11));
    const w = R * .26;
    const key = {
      cx: width * (narrow ? .2 : .155),
      R,
      hole: { x: -R * .5, r: R * .17 },
      w,
      collar: { h: w * 1.45, from: 0, to: 0 },
      teeth: R * .66,
      cutsFrom: width * .5,
      cutsTo: width * .85,
      tip: width * (narrow ? .93 : .915),
    };
    key.collar.from = key.cx + Math.sqrt(R * R - key.collar.h ** 2);
    key.collar.to = key.collar.from + R * .2;
    let clear = null;
    if (headline) {
      const r = headline.getBoundingClientRect();
      if (r.width) clear = { x: r.left - bounds.left + r.width / 2, y: r.top - bounds.top + r.height / 2, rx: r.width * .58, ry: r.height * 1.15 };
    }
    layout = { width, height, middle, key, clear, narrow, left: bounds.left + window.scrollX, top: bounds.top + window.scrollY };
    draw();
  }

  // The bitting function: how far below the blade's lower line the cut edge sits at x. Between
  // the cuts it is the teeth's full depth; each cut is a V that rises toward the blade in
  // proportion to its digit.
  function cutAt(x) {
    const { cutsFrom, cutsTo } = layout.key;
    const span = (cutsTo - cutsFrom) / DIGITS.length;
    return { span, i: Math.min(DIGITS.length - 1, Math.max(0, Math.floor((x - cutsFrom) / span))) };
  }
  function bitting(x) {
    const { cutsFrom, cutsTo, teeth } = layout.key;
    if (x <= cutsFrom || x >= cutsTo) return teeth;
    const { span, i } = cutAt(x);
    const local = (x - cutsFrom - i * span) / span;
    const v = 1 - Math.abs(local - .5) / .5;
    return teeth * (1 - (.12 + .8 * DIGITS[i] / 9) * v);
  }
  const bittingSlope = x => bitting(x + .5) - bitting(x - .5);

  const label = (text, x, y, align = 'left', size = 16) => {
    pen.font = `italic 400 ${size}px "Cormorant Garamond", Georgia, serif`;
    pen.textAlign = align;
    pen.textBaseline = 'middle';
    pen.fillText(text, x, y);
  };

  // The key's outline, once round: the bow from the collar's top edge the long way round to its
  // bottom edge, the collar, the blade's lower line, the cuts, the tip, and back along the top.
  function outline() {
    const { middle, key } = layout;
    const { cx, R, w, collar, teeth, cutsFrom, cutsTo, tip } = key;
    const p = new Path2D();
    const a = Math.asin(collar.h / R);
    p.arc(cx, middle, R, -a, a, true);
    p.lineTo(collar.to, middle + collar.h);
    p.lineTo(collar.to, middle + w);
    p.lineTo(cutsFrom - teeth * .55, middle + w);
    p.lineTo(cutsFrom, middle + w + teeth);
    for (let x = cutsFrom; x <= cutsTo; x += 1) p.lineTo(x, middle + w + bitting(x));
    p.lineTo(tip - w * .5, middle + w + teeth * .35);
    p.lineTo(tip, middle);
    p.lineTo(tip - w * 1.15, middle - w);
    p.lineTo(collar.to, middle - w);
    p.lineTo(collar.to, middle - collar.h);
    p.closePath();
    return p;
  }

  function draw() {
    if (!layout) return;
    const { width, height, middle, key, clear, narrow } = layout;
    pen.clearRect(0, 0, width, height);
    const reach = ease(progress) * width;
    pen.strokeStyle = '#000';
    pen.fillStyle = '#000';

    // Faint axes: x along the key, y through the bow's centre.
    pen.beginPath();
    pen.moveTo(0, middle);
    pen.lineTo(reach, middle);
    for (let k = 1; k < 12; k++) {
      const x = k / 12 * width;
      if (x > reach) break;
      pen.moveTo(x, middle - (k % 3 ? 3 : 5));
      pen.lineTo(x, middle + (k % 3 ? 3 : 5));
    }
    if (reach > key.cx) {
      pen.moveTo(key.cx, middle - key.R * 1.3);
      pen.lineTo(key.cx, middle + key.R * 1.3);
    }
    pen.globalAlpha = .18;
    pen.lineWidth = .8;
    pen.stroke();

    // The key, as far as the pen has got.
    pen.save();
    pen.beginPath();
    pen.rect(0, 0, reach, height);
    pen.clip();
    const shape = outline();
    pen.globalAlpha = .035;
    pen.fill(shape);
    pen.globalAlpha = .95;
    pen.lineWidth = 1.7;
    pen.stroke(shape);
    // The hole, toward the bow's edge, and the collar's seam.
    const seam = key.collar.from + (key.collar.to - key.collar.from) * .45;
    pen.beginPath();
    pen.arc(key.cx + key.hole.x, middle, key.hole.r, 0, TAU);
    pen.moveTo(seam, middle - key.collar.h * .96);
    pen.lineTo(seam, middle + key.collar.h * .96);
    pen.lineWidth = 1.3;
    pen.stroke();
    // The milled grooves along the blade.
    pen.beginPath();
    for (const s of [-.4, .35]) {
      pen.moveTo(key.collar.to + 10, middle + s * key.w);
      pen.lineTo(key.tip - key.w * 1.7, middle + s * key.w);
    }
    pen.globalAlpha = .45;
    pen.lineWidth = .9;
    pen.stroke();
    pen.restore();

    // What each part is: the bow's equation, and the digit of π that sets each cut.
    const onCuts = pointer.strength > .01 && pointer.x * width > key.cutsFrom && pointer.x * width < key.cutsTo;
    const active = onCuts ? cutAt(pointer.x * width).i : -1;
    pen.globalAlpha = .55;
    if (reach > key.cx + key.R) label('x² + y² = R²', key.cx, middle + key.R + 24, 'center', narrow ? 14 : 17);
    const span = (key.cutsTo - key.cutsFrom) / DIGITS.length;
    DIGITS.forEach((d, i) => {
      const x = key.cutsFrom + (i + .5) * span;
      if (x > reach) return;
      pen.globalAlpha = i === active ? .95 : .5;
      label(String(d), x, middle + key.w + key.teeth + 22, 'center', narrow ? 14 : 17);
    });
    if (reach > key.cutsTo && !narrow) {
      pen.globalAlpha = .5;
      label('b(x)', key.cutsTo + 14, middle + key.w + key.teeth + 22, 'left');
    }

    // Following the pointer: on the cuts, the tangent to b; over the bow, the radius.
    if (pointer.strength > .01 && progress === 1) {
      const px = pointer.x * width;
      const py = pointer.y * height;
      pen.globalAlpha = .85 * pointer.strength;
      pen.lineWidth = 1.1;
      if (onCuts) {
        const y = middle + key.w + bitting(px);
        const m = bittingSlope(px);
        const half = 64 / Math.sqrt(1 + m * m);
        pen.beginPath();
        pen.moveTo(px - half, y - m * half);
        pen.lineTo(px + half, y + m * half);
        pen.stroke();
        pen.beginPath();
        pen.arc(px, y, 3.6, 0, TAU);
        pen.fill();
        pen.globalAlpha = .75 * pointer.strength;
        label(`b′ = ${(-m).toFixed(2).replace('-', '−')}`, px + 10, y - 16);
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
        pen.globalAlpha = .75 * pointer.strength;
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
      fade.addColorStop(0, 'rgba(0,0,0,.75)');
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

  reduced.addEventListener('change', () => {
    if (!reduced.matches) return;
    cancelAnimationFrame(frame);
    frame = 0;
    progress = 1;
    target.strength = 0;
    pointer.strength = 0;
    reveal();
    draw();
  });

  if (!reduced.matches) {
    hero.classList.add('is-drawing');
    document.documentElement.classList.add('is-drawing');
    // The words never wait longer than this, even if a frame is lost.
    setTimeout(reveal, drawTime + 1500);
  }
  resize();
  document.fonts?.ready.then(resize);
  if (typeof ResizeObserver === 'function') new ResizeObserver(resize).observe(field);
  else window.addEventListener('resize', resize);
  if (!reduced.matches) requestDraw();
})();
