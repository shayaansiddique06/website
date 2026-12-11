(() => {
  // One line across the hero, drawn from left to right before the headline comes in. It is the
  // graph of a sum of slow waves whose frequencies share no common period, so it never repeats
  // and never settles into a pattern: it climbs toward the top, falls toward the bottom and turns
  // back, at every scale at once. It is squeezed through tanh, so however far the sum runs, the
  // line stays inside the hero. It changes slowly over time, and the pointer pulls the part of the
  // line nearest it toward itself, like a hand on a string.
  const field = document.querySelector('.hero-field');
  const hero = field?.closest('.hero');
  const copy = hero?.querySelector('.hero__copy');
  const headline = copy?.querySelector('h1');
  const canvas = field?.querySelector('canvas');
  const pen = canvas?.getContext('2d');
  if (!pen || !copy) return;

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const drawTime = 2800;
  const drift = .00016; // how fast the line changes shape, per millisecond
  const pointerDeadZone = 2.5;
  const pointer = { x: .5, y: .5, strength: 0 };
  const target = { x: .5, y: .5, strength: 0 };
  let layout;
  let frame = 0;
  let previous = 0;
  let progress = reduced.matches ? 1 : 0;
  let start;
  let time = 0;
  let inView = true;

  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  const ease = t => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
  const TAU = Math.PI * 2;

  // The waves: frequency across the page, size, starting phase and how fast each one turns. The
  // frequencies are irrational multiples of each other, so the sum has no repeating shape.
  const waves = [
    [.83, 1, 5.64, .7],
    [1.51, .7, 6.28, -.9],
    [2.37, .45, 3.08, 1.3],
    [3.71, .25, 5.61, -1.7],
    [5.9, .13, 2.65, 2.3],
    [9.3, .06, 5.43, -2.9],
  ];
  const wander = (t, time) => waves.reduce((sum, [f, a, p, w]) => sum + a * Math.sin(TAU * f * t + p + w * time), 0);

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
          ry: r.height * 1.05,
        };
      }
    }
    layout = {
      width, height, clear,
      samples: clamp(Math.ceil(width / 2), 240, 900),
      middle: height * .5,
      // How far the line may reach from the middle: most of the way to the top and the bottom.
      reach: height * .45,
      left: bounds.left + window.scrollX, top: bounds.top + window.scrollY,
    };
    draw();
  }

  function yAt(t) {
    const { middle, reach, height, width } = layout;
    let y = middle + reach * Math.tanh(1.25 * wander(t, time));
    if (pointer.strength) {
      // The pull: strongest right under the pointer, fading over about a tenth of the page.
      const d = (t - pointer.x) * width / Math.max(width * .09, 70);
      y += (pointer.y * height - y) * .78 * pointer.strength * Math.exp(-d * d);
    }
    return y;
  }

  function draw() {
    if (!layout) return;
    const { width, height, samples, clear } = layout;
    pen.clearRect(0, 0, width, height);
    const reach = ease(progress) * width;

    pen.beginPath();
    let tip = null;
    for (let i = 0; i <= samples; i++) {
      const t = i / samples;
      const x = t * width;
      if (x > reach + .5) break;
      const y = yAt(t);
      if (i === 0) pen.moveTo(x, y); else pen.lineTo(x, y);
      tip = [x, y];
    }
    pen.strokeStyle = '#000';
    pen.globalAlpha = .9;
    pen.lineWidth = 1.6;
    pen.stroke();

    // The line fades where it passes behind the headline, so the words stay clear.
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
    }

    // The pen's tip while the line is being drawn.
    if (progress < 1 && tip) {
      pen.beginPath();
      pen.arc(tip[0], tip[1], 3.2, 0, TAU);
      pen.fillStyle = '#000';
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
    const elapsed = Math.min(now - (previous || now - 16), 50);
    previous = now;
    if (progress < 1) {
      progress = Math.min((now - start) / drawTime, 1);
      if (progress === 1) reveal();
    }
    if (!reduced.matches) time += elapsed * drift;

    const follow = 1 - Math.exp(-elapsed / 110);
    for (const coordinate of ['x', 'y', 'strength']) {
      const distance = target[coordinate] - pointer[coordinate];
      pointer[coordinate] = Math.abs(distance) < .0005 ? target[coordinate] : pointer[coordinate] + distance * follow;
    }
    draw();
    // The line keeps changing while the hero is in view; it rests when it is not.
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
