(() => {
  // One graph across the hero, drawn as a mathematician would: axes with their ticks, and the
  // curve of a polynomial of degree seven,
  //   f(x) = c · (x − r₁)(x − r₂) … (x − r₇),
  // whose seven roots are spaced unevenly, so its swings differ in height and it reads as one
  // particular function rather than a pattern. The roots are marked on the axis. The curve is
  // drawn from left to right, and the headline comes in once it has crossed the page. Move the
  // pointer across the graph and the tangent line follows it along the curve, with its slope,
  // f′(x), worked out exactly from the same roots.
  // The key (site/field-key.js) is the hero's graph; this polynomial is kept at
  // /?graph=polynomial, to compare.
  // The home page always opens at its top, where the graph is drawn: the browser does not put
  // back the place it was left at, and a #section left in the address by the arrow is dropped,
  // on a fresh visit, a reload, and a return with the back button alike.
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  const toTop = () => {
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    window.scrollTo(0, 0);
  };
  toTop();
  window.addEventListener('load', toTop);
  window.addEventListener('pageshow', event => { if (event.persisted) toTop(); });

  if (new URLSearchParams(location.search).get('graph') !== 'polynomial') {
    const script = document.createElement('script');
    // The same version tag as this file's, so a new key is never served from an old cache.
    script.src = '/site/field-key.js' + (document.currentScript ? new URL(document.currentScript.src).search : '');
    document.head.appendChild(script);
    return;
  }
  const field = document.querySelector('.hero-field');
  const hero = field?.closest('.hero');
  const copy = hero?.querySelector('.hero__copy');
  const headline = copy?.querySelector('h1');
  const canvas = field?.querySelector('canvas');
  const pen = canvas?.getContext('2d');
  if (!pen) return;

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  // Shown already drawn, without the opening: with reduced motion, and when the visitor came from
  // another page of this site (the head script marks the root), so a tab change does not replay it.
  const settled = () => reduced.matches || document.documentElement.getAttribute('data-arrived') === 'inside';
  const drawTime = 2800;
  const pointer = { x: .5, strength: 0 };
  const target = { x: .5, strength: 0 };
  let layout;
  let frame = 0;
  let previous = 0;
  let progress = settled() ? 1 : 0;
  let start;

  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  const ease = t => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
  const TAU = Math.PI * 2;
  const MINUS = '−';

  // The roots, on x from −1 to 1, and the constant that makes the tallest swing between the first
  // and last root exactly 1 (found once, by sampling, when these roots were chosen).
  const roots = [-.898, -.674, -.317, .031, .379, .64, .895];
  const scale = 1 / .014650301533722064;
  const f = x => scale * roots.reduce((product, r) => product * (x - r), 1);
  // The derivative by the product rule: the sum over each root of the product of the others.
  const slope = x => scale * roots.reduce((sum, _, i) =>
    sum + roots.reduce((product, r, j) => (j === i ? product : product * (x - r)), 1), 0);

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

    let clear = null;
    if (headline) {
      const r = headline.getBoundingClientRect();
      if (r.width) {
        clear = {
          x: r.left - bounds.left + r.width / 2,
          y: r.top - bounds.top + r.height / 2,
          rx: r.width * .58,
          ry: r.height * 1.1,
        };
      }
    }
    layout = {
      width, height, clear,
      narrow: width < 600,
      samples: clamp(Math.ceil(width / 2), 240, 900),
      middle: height * .5,
      // One unit of f is this many pixels: the tallest swing reaches four tenths of the way to
      // the top; the curve's two ends leave the frame, as a polynomial's do.
      unit: height * .4,
      left: bounds.left + window.scrollX,
    };
    draw();
  }

  const toX = x => (x + 1) / 2 * layout.width;
  const toY = y => layout.middle - y * layout.unit;

  function label(text, x, y, align) {
    pen.font = 'italic 400 15px "Cormorant Garamond", Georgia, serif';
    pen.textAlign = align;
    pen.textBaseline = 'middle';
    pen.fillText(text, x, y);
  }
  const number = v => (v < 0 ? MINUS : '') + Math.abs(v).toFixed(Number.isInteger(v) ? 0 : 1);

  function draw() {
    if (!layout) return;
    const { width, height, samples, middle, unit, clear, narrow } = layout;
    pen.clearRect(0, 0, width, height);
    const reach = ease(progress) * width;
    pen.strokeStyle = '#000';
    pen.fillStyle = '#000';

    // The x-axis, with a tick every quarter and a label every half.
    pen.beginPath();
    pen.moveTo(0, middle);
    pen.lineTo(reach, middle);
    for (let k = -3; k <= 3; k++) {
      const x = toX(k / 4);
      if (x > reach) continue;
      const size = k % 2 === 0 ? 6 : 3.5;
      pen.moveTo(x, middle - size);
      pen.lineTo(x, middle + size);
    }
    // The y-axis through the origin, with ticks at ±0.5 and ±1.
    const ox = toX(0);
    if (reach > ox) {
      pen.moveTo(ox, toY(1.12));
      pen.lineTo(ox, toY(-1.12));
      for (const v of [-1, -.5, .5, 1]) {
        pen.moveTo(ox - 4, toY(v));
        pen.lineTo(ox + 4, toY(v));
      }
    }
    pen.globalAlpha = .32;
    pen.lineWidth = .85;
    pen.stroke();

    pen.globalAlpha = .5;
    if (!narrow) {
      for (const v of [-.5, .5]) if (toX(v) < reach) label(number(v), toX(v), middle + 18, 'center');
    }
    if (reach > ox) for (const v of [-1, -.5, .5, 1]) label(number(v), ox - 10, toY(v), 'right');

    // The curve.
    pen.beginPath();
    let tip = null;
    for (let i = 0; i <= samples; i++) {
      const x = -1 + 2 * i / samples;
      const px = toX(x);
      if (px > reach + .5) break;
      const py = toY(f(x));
      if (i === 0) pen.moveTo(px, py); else pen.lineTo(px, py);
      tip = [px, py];
    }
    pen.globalAlpha = .95;
    pen.lineWidth = 1.8;
    pen.stroke();

    // The roots: small open circles where the curve meets the axis.
    for (const r of roots) {
      const x = toX(r);
      if (x > reach) continue;
      pen.beginPath();
      pen.arc(x, middle, 3.4, 0, TAU);
      pen.globalAlpha = 1;
      pen.fillStyle = '#fff';
      pen.fill();
      pen.globalAlpha = .8;
      pen.lineWidth = 1.1;
      pen.stroke();
      pen.fillStyle = '#000';
    }

    // The tangent at the pointer: the point on the curve, its drop to the axis, the tangent line
    // and its slope.
    if (pointer.strength > .01 && progress === 1) {
      const x = clamp(-1 + 2 * pointer.x, -.98, .98);
      const px = toX(x);
      const py = toY(f(x));
      const m = -slope(x) * unit * 2 / width; // the slope in screen pixels
      const half = 110 / Math.sqrt(1 + m * m);
      pen.globalAlpha = .45 * pointer.strength;
      pen.lineWidth = .8;
      pen.setLineDash([3, 4]);
      pen.beginPath();
      pen.moveTo(px, middle);
      pen.lineTo(px, py);
      pen.stroke();
      pen.setLineDash([]);
      pen.globalAlpha = .9 * pointer.strength;
      pen.lineWidth = 1.1;
      pen.beginPath();
      pen.moveTo(px - half, py - m * half);
      pen.lineTo(px + half, py + m * half);
      pen.stroke();
      pen.beginPath();
      pen.arc(px, py, 4, 0, TAU);
      pen.fill();
      pen.globalAlpha = .75 * pointer.strength;
      label(`f′(${number(Math.round(x * 100) / 100)}) = ${number(Math.round(slope(x) * 10) / 10)}`, px + 12, py - 18, 'left');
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

    // The pen's tip while the curve is being drawn.
    if (progress < 1 && tip) {
      pen.beginPath();
      pen.arc(tip[0], tip[1], 3.4, 0, TAU);
      pen.globalAlpha = 1;
      pen.fill();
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
    for (const coordinate of ['x', 'strength']) {
      const distance = target[coordinate] - pointer[coordinate];
      if (Math.abs(distance) < .0005) pointer[coordinate] = target[coordinate];
      else { pointer[coordinate] += distance * follow; moving = true; }
    }
    draw();
    // The graph stands still once drawn; it is drawn again only while something moves.
    if (progress < 1 || moving) requestDraw();
    else previous = 0;
  }

  function requestDraw() {
    if (!frame) frame = requestAnimationFrame(animate);
  }

  hero.addEventListener('pointermove', event => {
    if (!layout || reduced.matches || event.pointerType === 'touch') return;
    const x = clamp((event.pageX - layout.left) / layout.width, 0, 1);
    if (!target.strength && !pointer.strength) pointer.x = x;
    target.x = x;
    target.strength = 1;
    requestDraw();
  }, { passive: true });

  hero.addEventListener('pointerleave', () => {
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

  if (!settled()) {
    hero.classList.add('is-drawing');
    // The top bar (name and links) waits for the graph too, and comes in with the headline.
    document.documentElement.classList.add('is-drawing');
    // The words never wait longer than this, even if a frame is lost.
    setTimeout(reveal, drawTime + 1500);
  }
  resize();
  // The headline's place and the labels' typeface arrive with the fonts; measure and draw again.
  document.fonts?.ready.then(resize);
  if (typeof ResizeObserver === 'function') new ResizeObserver(resize).observe(field);
  else window.addEventListener('resize', resize);
  if (!settled()) requestDraw();
})();
