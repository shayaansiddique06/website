(() => {
  // Sends an application form (/careers/<role>/ or /fellowship/) to the `apply` endpoint, which
  // emails it with the resume or CV (jobs to careers@, the fellowship to ibby@). Without scripts
  // the form posts as a plain form and the endpoint sends the browser back here with ?sent=1 or
  // ?error=....
  // Keep a small source label in the application only. Never copy raw tags, referrers,
  // click IDs or browser attribution storage into the application payload.
  const params = new URLSearchParams(location.search);
  const sourceTags = new Map([
    ['handshake', 'handshake'],
    ['linkedin', 'linkedin'],
    ['hn', 'hacker-news'],
    ['hackernews', 'hacker-news'],
    ['hacker-news', 'hacker-news'],
    ['fvjobs', 'fvjobs'],
    ['aistackjobs', 'aistackjobs'],
    ['google', 'google'],
    ['google_jobs_apply', 'google'],
  ]);
  const tags = params.getAll('utm_source');
  const source = tags.length === 1 ? sourceTags.get(tags[0].trim().toLowerCase()) : undefined;
  if (source) {
    // A tagged link may land on the index rather than on an individual role.
    for (const link of document.querySelectorAll('.career-role-list .career-role-row')) {
      const url = new URL(link.href);
      if (url.origin !== location.origin) continue;
      url.searchParams.set('utm_source', source);
      link.href = url.href;
    }
  }
  const form = document.querySelector('form.apply-form');
  if (source && form?.elements.career_source) form.elements.career_source.value = source;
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
    box.innerHTML = '<h3>Thank you. Your application was sent.</h3><p>We will be in touch if we move forward.</p>';
    form.replaceWith(box);
  }

  // Whether to offer the email address too: whenever the fault is not one the applicant can fix
  // in the form (an unknown answer, a busy or unreachable endpoint).
  function explain(error) {
    const known = MESSAGES[error];
    const fixable = known && error !== 'unavailable' && error !== 'busy';
    return (known || MESSAGES.unavailable) + (fixable ? '' : fallback);
  }

  // Coming back from a plain form post. The answer is taken out of the address, so a reload
  // shows the form again rather than the same message.
  if (params.get('sent') === '1') done();
  else if (params.get('error')) say(explain(params.get('error')), 'error');
  if (params.has('sent') || params.has('error')) history.replaceState(null, '', location.pathname);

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
        // A send that hangs gives way after two minutes (a 5 MB file on a slow phone line takes
        // well under that), so the button never stays stuck.
        ...(AbortSignal.timeout ? { signal: AbortSignal.timeout(120000) } : {}),
      });
      const answer = await res.json().catch(() => ({ ok: false, error: 'unavailable' }));
      if (answer.ok) return done();
      say(explain(answer.error), 'error');
    } catch {
      say(MESSAGES.unavailable + fallback, 'error');
    }
    button.disabled = false;
  });
})();
