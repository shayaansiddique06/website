(() => {
  // The opening screen's graph: a key built from sine and cosine.
  //
  // Its bow is the circle a point traces as it turns, x = cx + R·cos t, y = R·sin t. As the point
  // goes round, its height is carried along the blade as a sine wave. Then harmonics are added,
  //   s_N(x) = (2/π) · Σ_{n=1..N} (−1)^(n+1) · sin(n·k·x + n·φ) / n,
  // the Fourier series of a sawtooth, and the smooth wave sharpens into the key's teeth. The blade's
  // top is the line y = −w, and its tip closes the two. The graph is drawn from left to right, and
  // the headline comes in when it is done.
  //
  // Then it answers the pointer: left and right turn the point on the circle, and with it the
  // phase φ, so the teeth shift along the blade; up and down set how many harmonics are summed,
  // from one smooth sine near the top of the screen to sharp teeth near the bottom. On a touch
  // screen, drag across it.
  const field = document.querySelector('.hero-field');
  const hero = field?.closest('.hero');
  const copy = hero?.querySelector('.hero__copy');
  const headline = copy?.querySelector('h1');
  const canvas = field?.querySelector('canvas');
  const pen = canvas?.getContext('2d');
  if (!pen || !hero) return;

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const TAU = Math.PI * 2;
  const introTime = 4200;
  const MAX_TERMS = 9;
  let layout;
  let frame = 0;
  let previous = 0;
  let start;
  let intro = reduced.matches ? 1 : 0;
  const state = { phase: 0, terms: 7 }; // what is drawn
  const aim = { phase: 0, terms: 7 }; // where the pointer wants it
  let pointerOn = false;

  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  const ease = t => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
  const span = (t, a, b) => clamp((t - a) / (b - a), 0, 1);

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
    // The key sits below the headline, so the words read on clear ground.
    const mid = height * (narrow ? .73 : .66);
    const R = Math.min(height * (narrow ? .11 : .14), width * (narrow ? .14 : .095));
    const w = R * .3;
    const teeth = R * .7;
    const cx = width * (narrow ? .2 : .17);
    const bladeStart = cx + Math.sqrt(R * R - w * w);
    const tip = width * (narrow ? .93 : .87);
    const cutsFrom = bladeStart + (tip - bladeStart) * (narrow ? .25 : .3);
    const cutsTo = tip - w * 1.7;
    const cycles = narrow ? 4 : 6;
    let clear = null;
    if (headline) {
      const r = headline.getBoundingClientRect();
      if (r.width) clear = { x: r.left - bounds.left + r.width / 2, y: r.top - bounds.top + r.height / 2, rx: r.width * .58, ry: r.height * 1.15 };
    }
    layout = {
      width, height, narrow, mid, R, w, teeth, cx, bladeStart, tip, cutsFrom, cutsTo, clear,
      k: TAU * cycles / (cutsTo - cutsFrom),
      left: bounds.left + window.scrollX, top: bounds.top + window.scrollY,
    };
    draw();
  }

  // The Fourier sum, with a fractional number of terms: the last term fades in as N grows. Each
  // term is damped by Lanczos's σ-factor, sinc(n / (N + 1)), which removes the ringing (the Gibbs
  // overshoot) a cut-off Fourier series shows at the jumps, so the teeth come out clean.
  function saw(x, terms, phase) {
    const { k, cutsFrom } = layout;
    let s = 0;
    const whole = Math.floor(terms);
    for (let n = 1; n <= Math.min(MAX_TERMS, whole + 1); n++) {
      const weight = n <= whole ? 1 : terms - whole;
      if (weight <= 0) break;
      const z = Math.PI * n / (terms + 1);
      const sigma = Math.sin(z) / z;
      s += weight * sigma * (n % 2 ? 1 : -1) * Math.sin(n * (k * (x - cutsFrom) + phase)) / n;
    }
    return s * 2 / Math.PI;
  }
  // The blade's lower edge: the straight blade, then the teeth, which grow in over half a cycle.
  function edge(x, terms, phase) {
    const { mid, w, teeth, cutsFrom, cutsTo, k } = layout;
    if (x <= cutsFrom) return mid + w;
    const grow = clamp((x - cutsFrom) / (Math.PI / k), 0, 1);
    const end = clamp((cutsTo - x) / (Math.PI / k), 0, 1);
    return mid + w + teeth * Math.min(grow, end) * (.5 + .5 * saw(x, terms, phase));
  }

  const label = (text, x, y, align = 'left') => {
    pen.font = `italic 400 ${layout.narrow ? 14 : 17}px "Cormorant Garamond", Georgia, serif`;
    pen.textAlign = align;
    pen.textBaseline = 'middle';
    pen.fillText(text, x, y);
  };

  function draw() {
    if (!layout) return;
    const { width, height, mid, R, w, cx, bladeStart, tip, cutsFrom, cutsTo, clear, narrow, k } = layout;
    pen.clearRect(0, 0, width, height);
    pen.strokeStyle = '#000';
    pen.fillStyle = '#000';

    // The opening, in stages: the axes; the circle, traced by the turning point; the sine wave
    // carried along the blade; the harmonics added; and the rest of the key.
    const axes = span(intro, 0, .12);
    const circle = ease(span(intro, .05, .34));
    const wave = ease(span(intro, .32, .68));
    const harmonics = span(intro, .66, .9);
    const body = span(intro, .8, .98);
    const terms = intro < 1 ? 1 + (state.terms - 1) * ease(harmonics) : state.terms;
    const phase = state.phase;

    // Faint axes: x along the key, y through the circle's centre.
    if (axes) {
      pen.globalAlpha = .16 * axes;
      pen.lineWidth = .8;
      pen.beginPath();
      pen.moveTo(0, mid);
      pen.lineTo(width * axes, mid);
      pen.moveTo(cx, mid - R * 1.35);
      pen.lineTo(cx, mid - R * 1.35 + R * 2.7 * axes);
      for (let i = 1; i < 12; i++) {
        const x = i / 12 * width;
        if (x > width * axes) break;
        pen.moveTo(x, mid - (i % 3 ? 3 : 5));
        pen.lineTo(x, mid + (i % 3 ? 3 : 5));
      }
      pen.stroke();
    }

    // The bow: the circle (cos t, sin t), traced from t = 0.
    const angleNow = intro < 1 ? (circle < 1 ? circle * TAU : TAU + wave * k * (tip - bladeStart)) : phase;
    if (circle) {
      pen.globalAlpha = .95;
      pen.lineWidth = 1.8;
      pen.beginPath();
      pen.arc(cx, mid, R, 0, -circle * TAU, true);
      pen.stroke();
    }

    // The blade's lower edge: first the sine wave carried from the circle, then the harmonics.
    const reach = intro < 1 ? bladeStart + (tip - bladeStart) * wave : tip;
    if (wave) {
      pen.beginPath();
      pen.moveTo(bladeStart, mid + w);
      let x = bladeStart;
      for (; x <= Math.min(reach, cutsTo); x += 1) pen.lineTo(x, edge(x, terms, phase));
      pen.globalAlpha = .95;
      pen.lineWidth = 1.8;
      pen.stroke();
    }

    // The rest of the key: the blade's top line, the tip, the collar where it meets the bow, and
    // the hole in the bow.
    if (body) {
      pen.globalAlpha = .95 * body;
      pen.lineWidth = 1.8;
      pen.beginPath();
      pen.moveTo(bladeStart, mid - w);
      pen.lineTo(tip - w * 1.15, mid - w);
      pen.lineTo(tip, mid);
      pen.lineTo(cutsTo, edge(cutsTo, terms, phase));
      pen.stroke();
      pen.beginPath();
      pen.arc(cx - R * .48, mid, R * .17, 0, TAU);
      pen.lineWidth = 1.3;
      pen.stroke();
      // A light fill makes the key read as one object.
      const shape = new Path2D();
      const a = Math.asin(w / R);
      shape.arc(cx, mid, R, -a, a, true);
      for (let x = bladeStart; x <= cutsTo; x += 1.5) shape.lineTo(x, edge(x, terms, phase));
      shape.lineTo(tip, mid);
      shape.lineTo(tip - w * 1.15, mid - w);
      shape.closePath();
      pen.globalAlpha = .045 * body;
      pen.fill(shape);
    }

    // The turning point and what it carries: its radius, and a dashed line to where its height
    // lands on the blade. Shown while the wave is drawn, and while the pointer moves the key.
    const showPoint = intro < .7 ? span(intro, .05, .12) : pointerOn ? 1 : 0;
    if (showPoint) {
      const px = cx + R * Math.cos(-angleNow);
      const py = mid + R * Math.sin(-angleNow);
      pen.globalAlpha = .5 * showPoint;
      pen.lineWidth = .9;
      pen.setLineDash([3, 4]);
      pen.beginPath();
      pen.moveTo(cx, mid);
      pen.lineTo(px, py);
      const headX = intro < 1 ? Math.min(reach, cutsTo) : cutsFrom + ((phase / k) % ((cutsTo - cutsFrom) / 1) + (cutsTo - cutsFrom)) % (cutsTo - cutsFrom);
      if (intro >= .32) {
        pen.moveTo(px, py);
        pen.lineTo(headX, edge(headX, terms, phase));
      }
      pen.stroke();
      pen.setLineDash([]);
      pen.globalAlpha = showPoint;
      pen.beginPath();
      pen.arc(px, py, 3.8, 0, TAU);
      pen.fill();
    }

    // The two formulas, small: the circle's, and the sum that cuts the teeth.
    const words = span(intro, .9, 1);
    if (words) {
      pen.globalAlpha = .55 * words;
      label('(cos t, sin t)', cx, mid + R + 24, 'center');
      if (!narrow) label('Σ sin nx ⁄ n', (cutsFrom + cutsTo) / 2, mid + w + layout.teeth + 26, 'center');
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
    let moving = false;
    if (intro < 1) {
      intro = Math.min((now - start) / introTime, 1);
      if (intro === 1) reveal();
      moving = true;
    }
    const follow = 1 - Math.exp(-elapsed / 120);
    for (const key of ['phase', 'terms']) {
      const target = pointerOn ? aim[key] : key === 'terms' ? 7 : state.phase;
      const d = target - state[key];
      if (Math.abs(d) > .001) { state[key] += d * follow; moving = true; }
      else state[key] = target;
    }
    draw();
    if (moving) requestDraw();
    else previous = 0;
  }

  function requestDraw() {
    if (!frame) frame = requestAnimationFrame(animate);
  }

  function follow(point) {
    if (!layout || reduced.matches || intro < 1) return;
    const x = clamp((point.pageX - layout.left) / layout.width, 0, 1);
    const y = clamp((point.pageY - layout.top) / layout.height, 0, 1);
    aim.phase = x * TAU * 1.5;
    aim.terms = 1 + (MAX_TERMS - 1) * y;
    pointerOn = true;
    requestDraw();
  }
  hero.addEventListener('pointermove', event => { if (event.pointerType !== 'touch') follow(event); }, { passive: true });
  hero.addEventListener('touchmove', event => { if (event.touches[0]) follow(event.touches[0]); }, { passive: true });
  hero.addEventListener('pointerleave', () => { pointerOn = false; requestDraw(); });
  hero.addEventListener('touchend', () => { pointerOn = false; requestDraw(); });

  reduced.addEventListener('change', () => {
    if (!reduced.matches) return;
    cancelAnimationFrame(frame);
    frame = 0;
    intro = 1;
    pointerOn = false;
    reveal();
    draw();
  });

  if (!reduced.matches) {
    hero.classList.add('is-drawing');
    document.documentElement.classList.add('is-drawing');
    // The words never wait longer than this, even if a frame is lost.
    setTimeout(reveal, introTime + 1500);
  }
  resize();
  document.fonts?.ready.then(resize);
  if (typeof ResizeObserver === 'function') new ResizeObserver(resize).observe(field);
  else window.addEventListener('resize', resize);
  if (!reduced.matches) requestDraw();
})();
