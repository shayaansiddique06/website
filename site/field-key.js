(() => {
  // The opening screen: a key and the lock it opens, drawn on faint graph paper, with no words.
  //
  // The key's cut edge is the graph of a bitting function b(u), u measured back from its tip: six
  // V-cuts, each as deep as one of the first six digits of π, 3 1 4 1 5 9. The lock reads that
  // graph. It has six pins, each resting on the cut edge at its own place xᵢ, so pin i stands at
  // b(xᵢ − s) when the key is in to depth s, and its split sits a fixed length kᵢ below that. The
  // lengths kᵢ are cut for this key: only when s is fully in do all six splits fall on the same
  // line, the shear line, and the plug turns. Anywhere else at least one pin is wrong, and the
  // lock stays shut.
  //
  // When the page opens, the paper and the lock come in, the key slides home with its pins
  // rising and falling over the cuts, the splits meet the shear line and the plug turns. Then
  // the pointer has the key: move it left and right and the pins follow the edge; bring it home
  // and the lock opens again. On a touch screen, drag along the hero.
  const field = document.querySelector('.hero-field');
  const hero = field?.closest('.hero');
  const canvas = field?.querySelector('canvas');
  const pen = canvas?.getContext('2d');
  if (!pen || !hero) return;

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const DIGITS = [3, 1, 4, 1, 5, 9];
  const TAU = Math.PI * 2;
  const introTime = 3400;
  let layout;
  let frame = 0;
  let previous = 0;
  let start;
  let intro = reduced.matches ? 1 : 0; // 0 to 1 over the opening
  let depth = reduced.matches ? 0 : 1; // how far out the key is: 0 home, 1 all the way out
  let aim = 0;
  let turn = reduced.matches ? 1 : 0; // the plug's turn once the pins line up, 0 to 1
  let pointerOn = false;

  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  const ease = t => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
  const smooth = t => t * t * (3 - 2 * t);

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
    const mid = height * (narrow ? .44 : .42);
    const R = Math.min(height * .12, width * (narrow ? .13 : .07));
    const w = R * .3;
    const teeth = R * .75;
    const blade = width * (narrow ? .46 : .4); // collar to tip
    const home = width * (narrow ? .84 : .76); // where the tip rests when the key is home
    const cutsFrom = -blade * .66; // in the key's own u, measured back from the tip
    const cutsTo = -w * 1.9;
    const span = (cutsTo - cutsFrom) / DIGITS.length;
    const pins = DIGITS.map((_, i) => home + cutsFrom + (i + .5) * span);
    const shear = mid + w + teeth + R * .32;
    const stop = mid - w * .35; // how high a pin rises with no key under it
    const driver = R * .55;
    const floor = shear + driver + R * .9;
    layout = {
      width, height, narrow, mid, R, w, teeth, blade, home, cutsFrom, cutsTo, span, pins, shear, stop, driver, floor,
      travel: blade * .92 + R * 1.2,
      pinWidth: Math.min(span * .42, R * .3),
      lock: { left: home + cutsFrom - span * .9, right: home + R * .55, top: mid - w - R * .55, bottom: floor + R * .18 },
      left: bounds.left + window.scrollX,
    };
    // Each pin's key-pin length is cut so that, with the key home, its split falls on the shear line.
    layout.keyPins = pins.map(x => shear - edgeAt(x, 0));
    draw();
  }

  // The bitting function in the key's own u (0 at the tip, negative toward the bow): how far the
  // cut edge sits below the blade's lower line.
  function bitting(u) {
    const { cutsFrom, cutsTo, teeth, span, w } = layout;
    if (u >= 0) return 0;
    if (u > cutsTo) return teeth * (1 - (u - cutsTo) / -cutsTo) * .9; // the tip's slope
    if (u < cutsFrom) return teeth;
    const i = Math.min(DIGITS.length - 1, Math.floor((u - cutsFrom) / span));
    const local = (u - cutsFrom - i * span) / span;
    const v = 1 - Math.abs(local - .5) / .5;
    return teeth * (1 - (.12 + .8 * DIGITS[i] / 9) * v) + 0 * w;
  }
  // The cut edge's height at screen x with the key out by the given depth; with no key there, the
  // highest a pin can rise.
  function edgeAt(x, out) {
    const { home, travel, blade, mid, w, stop } = layout;
    const tip = home - out * travel;
    const u = x - tip;
    if (u > 0 || u < -blade) return stop;
    return mid + w + bitting(u);
  }

  function keyShape(out) {
    const { home, travel, blade, mid, w, R, cutsFrom } = layout;
    const tip = home - out * travel;
    const collar = tip - blade;
    const cx = collar - R * 1.08;
    const ch = w * 1.5;
    const p = new Path2D();
    const a = Math.asin(ch / R);
    p.arc(cx, mid, R, -a, a, true);
    p.lineTo(collar, mid + ch);
    p.lineTo(collar, mid + w);
    p.lineTo(tip + cutsFrom - layout.teeth * .55, mid + w);
    for (let u = cutsFrom; u <= 0; u += 1) p.lineTo(tip + u, mid + w + bitting(u));
    p.lineTo(tip, mid);
    p.lineTo(tip - w * 1.2, mid - w);
    p.lineTo(collar, mid - w);
    p.lineTo(collar, mid - ch);
    p.closePath();
    return { p, cx, collar, tip };
  }

  function spring(x, top, bottom, half) {
    const turns = 7;
    pen.moveTo(x, top);
    for (let k = 1; k <= turns * 2; k++) {
      pen.lineTo(x + (k % 2 ? half : -half), top + (bottom - top) * (k - .5) / (turns * 2));
    }
    pen.lineTo(x, bottom);
  }

  function draw() {
    if (!layout) return;
    const { width, height, mid, R, w, pins, shear, driver, floor, lock, pinWidth, keyPins, narrow } = layout;
    pen.clearRect(0, 0, width, height);
    pen.strokeStyle = '#000';
    pen.fillStyle = '#000';
    const show = t0 => clamp((intro - t0) / .25, 0, 1);

    // Graph paper: a faint lattice of points, and the axis through the key's middle.
    const paper = show(0);
    if (paper) {
      const step = narrow ? 26 : 32;
      pen.globalAlpha = .16 * paper;
      for (let y = step / 2; y < height; y += step) {
        for (let x = step / 2; x < width; x += step) pen.fillRect(x - .6, y - .6, 1.2, 1.2);
      }
      pen.globalAlpha = .14 * paper;
      pen.lineWidth = .8;
      pen.beginPath();
      pen.moveTo(0, mid);
      pen.lineTo(width, mid);
      pen.stroke();
    }

    // The lock: its housing, the keyway's mouth, the pin chambers and the shear line.
    const body = show(.1);
    const turned = smooth(turn);
    if (body) {
      pen.globalAlpha = .9 * body;
      pen.lineWidth = 1.4;
      pen.beginPath();
      pen.moveTo(lock.left, mid - w - 6);
      pen.lineTo(lock.left, lock.top);
      pen.lineTo(lock.right, lock.top);
      pen.lineTo(lock.right, lock.bottom);
      pen.lineTo(lock.left, lock.bottom);
      pen.lineTo(lock.left, mid + w + layout.teeth + 6);
      pen.stroke();
      // The plug: the part that turns, above the shear line; it fills as it turns.
      if (turned) {
        pen.globalAlpha = .06 * turned;
        pen.fillRect(lock.left, lock.top, lock.right - lock.left, shear - lock.top);
      }
      pen.globalAlpha = (.35 + .55 * turned) * body;
      pen.lineWidth = turned > .5 ? 1.4 : 1;
      pen.setLineDash(turned > .5 ? [] : [4, 5]);
      pen.beginPath();
      pen.moveTo(lock.left, shear);
      pen.lineTo(lock.right, shear);
      pen.stroke();
      pen.setLineDash([]);
      pen.globalAlpha = .22 * body;
      pen.lineWidth = .9;
      pen.beginPath();
      for (const x of pins) {
        pen.rect(x - pinWidth / 2 - 3, mid + w + layout.teeth + 6, pinWidth + 6, floor - (mid + w + layout.teeth + 6));
      }
      pen.stroke();
    }

    // The key, sliding along the axis.
    const key = show(.2);
    if (key) {
      const { p, cx } = keyShape(depth);
      pen.globalAlpha = .04 * key;
      pen.fill(p);
      pen.globalAlpha = .95 * key;
      pen.lineWidth = 1.7;
      pen.stroke(p);
      pen.beginPath();
      pen.arc(cx - R * .48, mid, R * .17, 0, TAU);
      pen.lineWidth = 1.3;
      pen.stroke();
    }

    // The pins: each rests on the cut edge where it stands; its split sits its own length below.
    if (body) {
      pins.forEach((x, i) => {
        const top = Math.max(edgeAt(x, depth), layout.stop);
        const split = top + keyPins[i];
        const half = pinWidth / 2;
        const onLine = Math.abs(split - shear) < 1.2;
        pen.globalAlpha = body;
        pen.lineWidth = 1.2;
        // The key pin, from the cut edge to the split, rounded where it touches the key.
        pen.beginPath();
        pen.moveTo(x - half, split);
        pen.lineTo(x - half, top + half);
        pen.arc(x, top + half, half, Math.PI, 0);
        pen.lineTo(x + half, split);
        pen.closePath();
        pen.fillStyle = '#fff';
        pen.fill();
        pen.stroke();
        // The driver pin above the spring.
        pen.beginPath();
        pen.rect(x - half, split, pinWidth, driver);
        pen.fillStyle = onLine ? '#0b0b0b' : '#fff';
        pen.globalAlpha = body * (onLine ? .85 : 1);
        pen.fill();
        pen.globalAlpha = body;
        pen.stroke();
        pen.fillStyle = '#000';
        // The spring, from the driver down to the chamber's floor.
        pen.beginPath();
        spring(x, split + driver, floor, half * .8);
        pen.globalAlpha = .55 * body;
        pen.lineWidth = .9;
        pen.stroke();
      });
    }
    pen.globalAlpha = 1;
  }

  function aligned() {
    return depth < .002;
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
      // The key slides home over the opening's middle stretch.
      const slide = clamp((intro - .3) / .55, 0, 1);
      if (!pointerOn) depth = 1 - ease(slide);
      if (intro === 1) reveal();
      moving = true;
    }
    if (pointerOn || intro === 1) {
      const target = pointerOn ? aim : 0;
      const d = target - depth;
      if (Math.abs(d) > .0005) { depth += d * (1 - Math.exp(-elapsed / 90)); moving = true; }
      else depth = target;
    }
    // The plug turns once every split is on the shear line, and turns back when it is not.
    const goal = aligned() ? 1 : 0;
    if (turn !== goal) {
      turn = goal > turn ? Math.min(1, turn + elapsed / 450) : Math.max(0, turn - elapsed / 220);
      moving = true;
    }
    draw();
    if (moving) requestDraw();
    else previous = 0;
  }

  function requestDraw() {
    if (!frame) frame = requestAnimationFrame(animate);
  }

  // The pointer has the key: its x is where the key's tip goes, between all the way out and home.
  function follow(event) {
    if (!layout || reduced.matches) return;
    const x = event.pageX - layout.left;
    aim = clamp((layout.home - x) / layout.travel, 0, 1);
    // Close to home, the key snaps in, as a real one seats.
    if (aim < .035) aim = 0;
    pointerOn = true;
    requestDraw();
  }
  hero.addEventListener('pointermove', event => { if (event.pointerType !== 'touch') follow(event); }, { passive: true });
  hero.addEventListener('pointerdown', event => { if (event.pointerType === 'touch') follow(event); }, { passive: true });
  hero.addEventListener('touchmove', event => { if (event.touches[0]) follow(event.touches[0]); }, { passive: true });
  hero.addEventListener('pointerleave', () => { pointerOn = false; requestDraw(); });
  hero.addEventListener('touchend', () => { pointerOn = false; requestDraw(); });

  reduced.addEventListener('change', () => {
    if (!reduced.matches) return;
    cancelAnimationFrame(frame);
    frame = 0;
    intro = 1;
    depth = 0;
    turn = 1;
    pointerOn = false;
    reveal();
    draw();
  });

  if (!reduced.matches) {
    hero.classList.add('is-drawing');
    document.documentElement.classList.add('is-drawing');
    // The top bar never waits longer than this, even if a frame is lost.
    setTimeout(reveal, introTime + 1500);
  }
  resize();
  if (typeof ResizeObserver === 'function') new ResizeObserver(resize).observe(field);
  else window.addEventListener('resize', resize);
  if (!reduced.matches) requestDraw();
})();
