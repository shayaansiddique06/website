# The YOLO waitlist page: sources

`/yolo/` and `/yolo/leave/` are built from the parts in this folder. Nothing in here is served:
`.vercelignore` leaves the folder out of the site. The site has no build step, so the built
files in `yolo/` are committed next to these sources.

## Change something

| To change | Edit |
| --- | --- |
| Main copy on either page and the share text | `copy.py` |
| Colours, spacing, type, motion | `page.css` (the palette and spacing are at the top) |
| The page's structure and the illustration | `body.html`, `part-mb.html`, `part-defs.html`, `head.html` |
| Supported-agent logo strip | `part-agents.html`, `agents.css` |
| What the form does | `script.js` |
| The remove-me page | `leave.html`, `leave.js` |

In `copy.py`, a hyphenated word that must stay on one line is wrapped in
`<span class='nb'>...</span>`: the page's fonts have no non-breaking hyphen.

Then build, from the repository root:

```bash
python3 yolo-src/build.py
```

That rewrites `yolo/index.html`, `yolo/leave/index.html` and `yolo/favicon.png`. Each page names
its one script by a hash in its Content-Security-Policy tag; the build works the hash out again,
so a change to a script needs nothing else. Commit the built files together with the sources.

The share image, `yolo/og.png`, is drawn from the page itself, so it needs the page served and
Node with Playwright, installed inside `yolo-src/` so that nothing lands in the site's root:

```bash
cd yolo-src && npm i playwright && npx playwright install chromium
```

Then, from the repository root:

```bash
python3 -m http.server 8765
```

```bash
python3 yolo-src/build.py --og=http://localhost:8765/yolo/
```

To look at a change without touching `yolo/`, build a copy and serve its parent folder (the
pages ask for `/yolo/fonts/...`, so the copy has to sit in a folder named `yolo`):

```bash
python3 yolo-src/build.py /tmp/preview/yolo
```

For an interactive local signup preview, run `python3 yolo-src/preview.py` and open
`http://localhost:4317/yolo/`. Both email forms use the same markup and submit handler as the
release. The loopback server validates test submissions in memory and discards them. The release
continues to submit to the existing Supabase waitlist from the production domain.

## The opening

On load the mark's two brackets part across the headline and the rest of the page follows. It
waits for the headline's typeface: `script.js` adds `lit` to `<html>` when the font is in, or
after one second without it, and until then every animation is held at its start
(`html.js:not(.lit)` in `page.css`). With scripts off, or with reduced motion asked for, the page
is simply there.

The headline is sized to fill the column exactly, so it has a stand-in for when its typeface
never arrives: `Plex stand-in` in `head.html`, a face already on the machine, scaled to be no
wider than Plex and to sit on the same baseline. On wide screens the headline never wraps, because
the form hangs one line below the top of it.

## The illustration

The desktop at the top of the page is HTML and CSS: no video, no image, no script. It loops
every 20 seconds (`--loop` in `page.css`).

- An element with `--at:<how>-<NN>` arrives at NN percent of the loop. `how` is one of `at`
  (fades up), `on` (cuts in), `ty` (typed out), `bb` (a chat bubble), `sl` (shuts in from the
  right). `build.py` writes the keyframes for every moment it finds in `body.html`.
- `--cl:<what>-<NN>` is the mark's two brackets around a word: `clamp` closes on it, `free`
  lets it go.
- The four captions under the desktop are radio buttons. Choosing one holds the picture on
  that moment. Choose it again to resume the whole session. This also works with scripts off.
- With reduced motion asked for, nothing on the page moves and the desktop shows its last frame.

## The mark

The `<>` mark is two strokes, written once in `build.py` (`MARK`, with `MARK_L` and `MARK_R` for
one bracket at a time) and in `favicon.svg`. To swap in another drawing, replace the two `d`
values and keep the two paths and their class names (`mk__l`, `mk__r`): every animation moves the
brackets separately. `favicon.png` is `favicon.svg` at 128 pixels.

## Checks

They need Node with Playwright and the page served on port 8765 from the repository root (see
above). The form checks answer the page's requests themselves; nothing reaches the live backend.

```bash
bash yolo-src/checks/run.sh
```

About five minutes: the form's states at two sizes, the remove-me page, the demo captions, the keyboard,
216 caption clicks that must not move the page (scripts on and off), and 21 widths with nothing
outside the viewport and the headline on one line clear of the form. The widths are measured
again with a scrollbar that takes up room (Windows, Linux, a Mac with a mouse), and once more
with the web fonts missing. It ends with a non-zero exit code if anything failed. Three more
look at one thing each:

```bash
node yolo-src/checks/modes.js http://localhost:8765 /tmp/yolo-modes
```

```bash
node yolo-src/checks/contrast.js http://localhost:8765
```

```bash
node yolo-src/checks/caret.js http://localhost:8765/yolo/
```

`modes.js` is reduced motion and scripts off (everything visible, nothing moving, no request
leaves the machine). `contrast.js` measures every piece of text against what is painted behind
it. `caret.js` measures alignment at 20 widths. `checks/look.js` takes one picture of the page in
a chosen state; its options are at the top of the file.

The backend is in `supabase/`, with its own README.
