(() => {
  // Sends a role's application form (/careers/<role>/) to the `apply` endpoint, which emails it
  // with the resume to careers@millenniumresearch.ai. Without scripts the form posts as a plain
  // form and the endpoint sends the browser back here with ?sent=1 or ?error=....
  const form = document.querySelector('form.apply-form');
  if (!form) return;
  const status = form.querySelector('.apply-status');
  const button = form.querySelector('button[type="submit"]');
  const MAX = 5 * 1024 * 1024;
  const KINDS = ['pdf', 'doc', 'docx'];
  const MESSAGES = {
    missing: 'Please fill in your name, email and why you, and attach your resume.',
    resume: 'Please attach your resume as a PDF or Word file of up to 5 MB.',
    'too-large': 'The application is too large. Please attach a resume of up to 5 MB.',
    busy: 'Too many attempts from your network. Please try again in an hour.',
    invalid: 'Something in the form could not be read. Please reload the page and try again.',
    unavailable: 'We could not send your application just now.',
  };
  // A page may word the two messages about its own fields (the fellowship asks for a CV, not a resume).
  if (form.dataset.missing) MESSAGES.missing = form.dataset.missing;
  if (form.dataset.file) MESSAGES.resume = form.dataset.file;
  const fellowship = form.elements.role && form.elements.role.value === 'fellowship';
  const fallback = fellowship
    ? ' You can also email your application to ibby@millenniumresearch.ai.'
    : ' You can also email your resume to careers@millenniumresearch.ai.';

  function say(text, kind) {
    status.textContent = text;
    status.dataset.kind = kind || '';
  }

  function done() {
    const box = document.createElement('div');
    box.className = 'apply-done';
    box.setAttribute('role', 'status');
    box.innerHTML = '<h3>Thank you. Your application was sent.</h3><p>We read every application and will reply by email.</p>';
    form.replaceWith(box);
  }

  // Coming back from a plain form post.
  const params = new URLSearchParams(location.search);
  if (params.get('sent') === '1') done();
  else if (params.get('error')) say((MESSAGES[params.get('error')] || MESSAGES.unavailable) + fallback, 'error');

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const file = form.elements.resume.files[0];
    const kind = file ? file.name.split('.').pop().toLowerCase() : '';
    if (!form.checkValidity()) {
      form.reportValidity();
      return;
    }
    if (!file || !KINDS.includes(kind) || file.size > MAX) {
      say(MESSAGES.resume, 'error');
      form.elements.resume.focus();
      return;
    }
    button.disabled = true;
    say('Sending your application…');
    try {
      const res = await fetch(form.action, {
        method: 'POST',
        body: new FormData(form),
        headers: { accept: 'application/json' },
      });
      const answer = await res.json().catch(() => ({ ok: false, error: 'unavailable' }));
      if (answer.ok) return done();
      say((MESSAGES[answer.error] || MESSAGES.unavailable) + (answer.error === 'unavailable' ? fallback : ''), 'error');
    } catch {
      say(MESSAGES.unavailable + fallback, 'error');
    }
    button.disabled = false;
  });
})();
