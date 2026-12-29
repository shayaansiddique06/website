# Public website checks

Run from the repository root with Python 3.11+, Node 22.18+, Playwright and Chrome. The browser checks used Playwright 1.60.0. Install Playwright in a development directory above the checkout or use an existing development installation. Keep snapshots, dependencies and screenshots outside the site.

## Collect the public inputs once

```sh
python3 checks/fixtures.py ../fixtures
```

This makes ordinary GET requests to the configured Ploy host for public documents and their referenced scripts and styles. Use a new or empty destination. The careers landing page is local and has no published Markdown document on Ploy. The five role pages do.

## Repeat offline

```sh
python3 checks/fixtures.py --offline ../fixtures
node checks/site.mjs ../fixtures ../rendered
python3 checks/content.py ../rendered
node checks/browser.mjs ../fixtures ../screenshots
node checks/site-check.cjs ../static-screenshots
node checks/motion.cjs
```

Use a fresh output directory for each middleware run. The browser checks intercept requests and use local fixtures. They do not submit real forms, send visits or verify delivery. The opt-in check uses a stub for the analytics script. The form checks cover keyboard focus and navigation. The middleware check uses a mock receiver.

## Maintenance

The HTML, Markdown, text and Astro modules belong to the same Ploy snapshot. The middleware changes the served representations together to keep the initial HTML and React content consistent. Ploy template edits can change the wording or module names these transformations recognize. Refresh the inputs and run the checks after each upstream publish. Prefer moving the changes into the upstream templates when those are available, then remove the corresponding transformations.

When the content changes, update the affected sitemap dates. For edits shared across all guides, set the date in `lib/site-layout.js` as well. Bump the asset revision if scripts or styles change. Regenerate the YOLO pages with `python3 -B yolo-src/build.py` after editing the sources.

On an approved deployment, run `python3 -B checks/headers.py` to verify the public HTML, text and Markdown HEAD responses. The edge needs explicit response types for bodyless middleware responses. Also verify redirects, Markdown GETs, standard Python client access, cookie filtering, consent, keyboard behavior, the security page and security.txt. HSTS preload requires confirmation that every subdomain supports HTTPS and a separate domain-owner decision.
