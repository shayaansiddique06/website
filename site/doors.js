(() => {
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const glyphs = '∀∃⊢≤≥≠∧∨¬λΣ∫ℝℕ∎';

  for (const card of document.querySelectorAll('.mr-door-card')) {
    const code = card.querySelector('[data-door-code]');
    const mark = card.querySelector('.mr-door-mark');
    const original = code.textContent;
    // The resting mark is an SVG arrow (a text arrow is drawn as an emoji on iPhones), so it is kept as markup.
    const defaultMark = mark.innerHTML;
    let frame = 0;

    function reset() {
      cancelAnimationFrame(frame);
      code.textContent = original;
      mark.innerHTML = defaultMark;
    }

    function shimmer() {
      if (motion.matches) return;
      cancelAnimationFrame(frame);
      const started = performance.now();

      function step(now) {
        const progress = Math.min(1, (now - started) / 360);
        if (progress === 1) {
          code.textContent = original;
          mark.textContent = '∎';
          return;
        }

        code.textContent = Array.from(original, (character, index) => {
          const revealed = progress >= index / original.length + .18;
          if (revealed || character === ' ' || character === '·') return character;
          return glyphs[Math.floor(Math.random() * glyphs.length)];
        }).join('');
        mark.textContent = '⊢';
        frame = requestAnimationFrame(step);
      }

      frame = requestAnimationFrame(step);
    }

    card.addEventListener('mouseenter', shimmer);
    card.addEventListener('mouseleave', reset);
    card.addEventListener('focus', () => {
      if (card.matches(':focus-visible')) shimmer();
    });
    card.addEventListener('blur', reset);
    motion.addEventListener('change', reset);
  }
})();
