(() => {
  // The opening screen's graph: one function, drawn from left to right, whose graph is a key.
  //
  // In the manner of the well-known heart curve, y = x^(2/3) + 0.9·√(5 − x²)·sin(aπx), it is
  //   y(x) = c(x) + e(x) · sin(ω·x),
  // a fast sine wave between two bounds: c is the middle of the key at x and e is half its height
  // there, so the wave fills the key exactly and the key is what the eye sees. The bounds are the
  // key's outline taken slice by slice: the bow, the circle x² + y² = R², whose half-height is
  // √(R² − x²); a collar; the blade, between y = ±w; the cuts along its lower edge, V-shaped and as
  // deep as the first six digits of π, 3 1 4 1 5 9; and the tip, closing to a point. Since it is one
  // function of x, it cannot leave a hole in the bow, so the bow is drawn whole.
  //
  // It is drawn from left to right on graph paper, and the headline comes in when it is done. Then
  // the pointer is a loupe: under it the frequency drops, gently, so the strokes open out there,
  //   phase(x) = ω·x − ω·k·s·σ·tanh((x − p)/σ),
  // whose slope, ω·(1 − k·s·sech²((x − p)/σ)), is the local frequency: lowest at the pointer p,
  // back to ω a few σ away. Away from the loupe the wave keeps its place, so moving the pointer
  // stirs only what is under it; the loupe eases after the pointer and fades in and out (s).
  // (Changing ω for the whole wave, as the heart's slider does, made the far end race by dozens
  // of strokes at the smallest move; the owner found it too volatile, 2026-12-11.) On a touch
  // screen, drag across it.
  const field = document.querySelector('.hero-field');
  const hero = field?.closest('.hero');
  const copy = hero?.querySelector('.hero__copy');
  const headline = copy?.querySelector('h1');
  const canvas = field?.querySelector('canvas');
  const pen = canvas?.getContext('2d');
  if (!pen || !hero) return;

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  // Shown already drawn, without the opening: with reduced motion, and when the visitor came from
  // another page of this site (the head script marks the root), so a tab change does not replay it.
  const settled = () => reduced.matches || document.documentElement.getAttribute('data-arrived') === 'inside';
  const TAU = Math.PI * 2;
  const DIGITS = [3, 1, 4, 1, 5, 9];
  const drawTime = 3400;
  let layout;
  let frame = 0;
  let previous = 0;
  let start;
  let progress = settled() ? 1 : 0;
  // The loupe where it is (x, in the field's pixels) and how strongly it shows (s, 0 to 1), and
  // where the pointer asks it to be.
  const lens = { x: 0, s: 0 };
  const aim = { x: 0, s: 0 };
  const LENS_DEPTH = .5; // k: at the loupe's middle the wave's period doubles

  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  const ease = t => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
  const smooth = (a, b, t) => a + (b - a) * (t * t * (3 - 2 * t));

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
    let clear = null;
    let below = 0; // the foot of the words (headline and the line under it), in the field's coordinates
    if (headline) {
      const r = (copy || headline).getBoundingClientRect();
      if (r.width) {
        clear = { x: r.left - bounds.left + r.width / 2, y: r.top - bounds.top + r.height / 2, rx: r.width * .58, ry: r.height * 1.15 };
        below = r.bottom - bounds.top;
      }
    }
    // The key sits below the headline, so the words read on clear ground.
    let mid = height * (narrow ? .73 : .69);
    // On a phone the width sets the key's size, so it runs nearly edge to edge.
    let R = Math.min(height * (narrow ? .12 : .15), width * (narrow ? .15 : .1));
    const teethShare = narrow ? .85 : .75;
    // On a short screen (a phone held sideways) the key moves down, and only if it still does not
    // fit, shrinks, so that the bow never reaches into the headline or the key past the frame.
    const ceiling = below + 16;
    // The arrow down to the research sits at the foot; the key stays above it.
    const arrow = hero.querySelector('.hero__down')?.getBoundingClientRect();
    const floor = Math.min(height - 16, arrow?.height ? arrow.top - bounds.top - 6 : height);
    const reach = .3 + teethShare; // how far below the middle the teeth go, in units of R
    R = Math.max(0, Math.min(R, (floor - ceiling) / (1 + reach)));
    mid = clamp(mid, ceiling + R, floor - reach * R);
    const w = R * .3;
    const key = {
      cx: narrow ? width * .03 + R : width * .17,
      R,
      w,
      collarH: w * 1.5,
      teeth: R * teethShare,
      tip: width * (narrow ? .97 : .88),
    };
    key.from = key.cx - R;
    key.join = key.cx + Math.sqrt(R * R - key.collarH ** 2);
    key.collarTo = key.join + R * .22;
    // The cuts get more of a short blade, so each V spans several waves.
    key.cutsFrom = key.collarTo + (key.tip - key.collarTo) * (narrow ? .2 : .32);
    key.cutsTo = key.tip - w * 2.2;
    key.bevel = key.tip - w * 1.4;
    const base = narrow ? 4.4 : 8; // pixels per wave at rest
    layout = {
      width, height, narrow, mid, key, clear, base,
      lensWidth: R * .55, // σ
      grid: narrow ? 44 : 64,
      left: bounds.left + window.scrollX,
    };
    draw();
  }

  // How far the key's lower edge sits below the blade's lower line along the cuts: a V for each
  // digit, between peaks at the teeth's full depth.
  function cut(x) {
    const { cutsFrom, cutsTo, teeth } = layout.key;
    if (x <= cutsFrom || x >= cutsTo) return teeth;
    const span = (cutsTo - cutsFrom) / DIGITS.length;
    const i = Math.min(DIGITS.length - 1, Math.floor((x - cutsFrom) / span));
    const v = 1 - Math.abs((x - cutsFrom - i * span) / span - .5) / .5;
    return teeth * (1 - (.12 + .8 * DIGITS[i] / 9) * v);
  }

  // The key's top and bottom at x (screen y grows downward), or null outside it.
  function bounds(x) {
    const { mid, key } = layout;
    const { cx, R, w, collarH, join, collarTo, cutsFrom, teeth, bevel, tip } = key;
    if (x < key.from || x > tip) return null;
    if (x <= join) {
      const half = Math.sqrt(Math.max(0, R * R - (x - cx) ** 2));
      return [mid - half, mid + half];
    }
    if (x <= collarTo) return [mid - collarH, mid + collarH];
    // The blade: straight above; below, the straight edge, a ramp down to the teeth, then the cuts.
    const ramp = teeth * .6;
    let low;
    if (x < cutsFrom - ramp) low = mid + w;
    else if (x < cutsFrom) low = mid + w + teeth * (x - (cutsFrom - ramp)) / ramp;
    else low = mid + w + cut(x);
    if (x <= bevel) return [mid - w, low];
    // The tip: the top bevels down and the bottom rises, to meet at a point.
    const t = (x - bevel) / (tip - bevel);
    return [smooth(mid - w, mid, t), smooth(low, mid, t)];
  }

  function draw() {
    if (!layout) return;
    const { width, height, mid, key, clear, grid } = layout;
    pen.clearRect(0, 0, width, height);
    pen.strokeStyle = '#000';
    pen.fillStyle = '#000';
    const reach = key.from + (key.tip - key.from) * ease(progress);

    // Graph paper: a square grid, the x-axis through the key's middle and the y-axis through the
    // bow's centre, as in a plotted graph.
    const paper = Math.min(1, progress * 4 + (progress === 1 ? 1 : 0));
    pen.globalAlpha = .09 * paper;
    pen.lineWidth = 1;
    pen.beginPath();
    const ox = key.cx % grid;
    const oy = mid % grid;
    for (let x = ox; x < width; x += grid) { pen.moveTo(x, 0); pen.lineTo(x, height); }
    for (let y = oy; y < height; y += grid) { pen.moveTo(0, y); pen.lineTo(width, y); }
    pen.stroke();
    pen.globalAlpha = .3 * paper;
    pen.lineWidth = 1.1;
    pen.beginPath();
    pen.moveTo(0, mid);
    pen.lineTo(width, mid);
    pen.moveTo(key.cx, 0);
    pen.lineTo(key.cx, height);
    for (let x = ox; x < width; x += grid) { pen.moveTo(x, mid - 5); pen.lineTo(x, mid + 5); }
    for (let y = oy; y < height; y += grid) { pen.moveTo(key.cx - 5, y); pen.lineTo(key.cx + 5, y); }
    pen.stroke();

    // The function: y = c(x) + e(x)·sin(phase(x)), sampled every half pixel.
    const omega = TAU / layout.base;
    const sigma = layout.lensWidth;
    const bend = omega * LENS_DEPTH * lens.s * sigma;
    pen.beginPath();
    let first = true;
    let tip = null;
    for (let x = key.from; x <= reach; x += .5) {
      const b = bounds(x);
      if (!b) continue;
      const c = (b[0] + b[1]) / 2;
      const e = (b[1] - b[0]) / 2;
      const phase = omega * (x - key.from) - (bend ? bend * Math.tanh((x - lens.x) / sigma) : 0);
      const y = c + e * Math.sin(phase - Math.PI / 2);
      if (first) { pen.moveTo(x, y); first = false; } else pen.lineTo(x, y);
      tip = [x, y];
    }
    pen.globalAlpha = .92;
    pen.lineWidth = layout.narrow ? .9 : 1.5;
    pen.stroke();

    // The pen's tip while the graph is being drawn.
    if (progress < 1 && tip) {
      pen.beginPath();
      pen.arc(tip[0], tip[1], 3, 0, TAU);
      pen.globalAlpha = 1;
      pen.fill();
    }

    // The graph thins out behind the headline, so the words stay clear.
    if (clear) {
      pen.save();
      pen.globalCompositeOperation = 'destination-out';
      pen.translate(clear.x, clear.y);
      pen.scale(clear.rx, clear.ry);
      const fade = pen.createRadialGradient(0, 0, 0, 0, 0, 1);
      fade.addColorStop(0, 'rgba(0,0,0,.8)');
      fade.addColorStop(.6, 'rgba(0,0,0,.5)');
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
    if (progress < 1) {
      progress = Math.min((now - start) / drawTime, 1);
      if (progress === 1) reveal();
      moving = true;
    }
    // The loupe eases after the pointer, and in and out, slowly enough to feel calm.
    const dx = aim.x - lens.x;
    if (Math.abs(dx) > .05) { lens.x += dx * (1 - Math.exp(-elapsed / 260)); moving = true; }
    else lens.x = aim.x;
    const ds = aim.s - lens.s;
    if (Math.abs(ds) > .001) { lens.s += ds * (1 - Math.exp(-elapsed / 420)); moving = true; }
    else lens.s = aim.s;
    draw();
    if (moving) requestDraw();
    else previous = 0;
  }

  function requestDraw() {
    if (!frame) frame = requestAnimationFrame(animate);
  }

  // The loupe goes where the pointer is; when it first shows, it starts there rather than sliding
  // in from where it last was.
  function follow(point) {
    if (!layout || reduced.matches || progress < 1) return;
    aim.x = clamp(point.pageX - layout.left, 0, layout.width);
    aim.s = 1;
    if (lens.s < .01) lens.x = aim.x;
    requestDraw();
  }
  function release() {
    aim.s = 0;
    requestDraw();
  }
  hero.addEventListener('pointermove', event => { if (event.pointerType !== 'touch') follow(event); }, { passive: true });
  hero.addEventListener('touchmove', event => { if (event.touches[0]) follow(event.touches[0]); }, { passive: true });
  hero.addEventListener('pointerleave', release);
  hero.addEventListener('touchend', release);

  reduced.addEventListener('change', () => {
    if (!reduced.matches) return;
    cancelAnimationFrame(frame);
    frame = 0;
    progress = 1;
    aim.s = lens.s = 0;
    reveal();
    draw();
  });

  if (!settled()) {
    hero.classList.add('is-drawing');
    document.documentElement.classList.add('is-drawing');
    // The words never wait longer than this, even if a frame is lost.
    setTimeout(reveal, drawTime + 1500);
  }
  resize();
  document.fonts?.ready.then(resize);
  if (typeof ResizeObserver === 'function') new ResizeObserver(resize).observe(field);
  else window.addEventListener('resize', resize);
  if (!settled()) requestDraw();
})();
