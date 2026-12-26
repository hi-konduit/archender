# ArchEnder v2: hook and pacing scores, export, side by side

## What the scores mean (never break this)

A score says how FAST a video is cut next to the real Shorts of its genre that we measured. It never says how good the video is or how many views it will get.
We tested it: in all three genres, opening speed does not separate breakouts from the others (see `luck` in `measured.stats`). The page has to say so next to every score.
Every number is counted. No AI. No invented scale, no "strong" or "weak" words.

`pool` = the breakouts, normal videos and flops of the genre with measurements. Famous creators are left out.
`rank` of one number = `Math.round(100 * (slower + same / 2) / pool)`: the share of the pool that is slower, ties count half.
- Hook score = the rounded middle of the ranks of `opening_cuts` (more is faster) and `first_change` (less is faster).
- Pacing score = the rounded middle of the ranks of `gap` and `longest_still` (less is faster for both).

The first 3 seconds are the "opening". A cut at exactly 3.0 counts.

## Files

Plain scripts, no build step, no packages. Each file is one closure that sets one global, like `site/check.js`.

### `site/report.js`: `globalThis.REPORT = { diagnose, versus }`

`diagnose({ seconds, cuts }, genre, library)` returns `null` without measurements, else:

```js
{ genre: "story", seconds: 44.3, cuts: [1.2, 2.9, ...], pool: 15, hits: 5, others: 10,
  opening: { seconds: 3, cuts: 2, rate: 0.7 },      // seconds = min(3, length). rate = cuts per second, one decimal
  hook: { score: 63, parts: [PART, PART] },          // opening_cuts, first_change
  pacing: { score: 41, parts: [PART, PART] },        // gap, longest_still
  shots: [{ from: 0, to: 1.2, seconds: 1.2, opening: true, longest: false }, ...], // opening: starts before 3 s. longest: only the first longest shot
  separates: [],                                     // keys of the parts whose luck is below ENGINE.LINE
  meaning: "..." }                                   // one or two sentences: a score is speed, not quality, and whether breakouts differ here
PART = { key: "first_change", label: "First cut", value: 1.2, show: "1.2 seconds", rank: 70,
         hits: 1, others: 1.85, showHits: "1 second", showOthers: "1.9 seconds", luck: 0.248 }
```
Labels: `opening_cuts` "Cuts in the first 3 seconds", `first_change` "First cut", `gap` "New shot every", `longest_still` "Longest shot".
`hits` and `others` are the middles from `CHECK.middle`. `luck` comes from `library.measured.stats[genre][key].luck` or is `null`.
A video without cuts: `first_change` shows "No cuts", opening rate 0, one shot.

`versus(a, b, genre, library)`, where a and b are `{ name, seconds, cuts }`, returns:

```js
{ genre, a: { name, seconds, cuts, diagnosis }, b: { ... },
  rows: [{ key, label, a: "1.2 seconds", b: "0.6 seconds", faster: "a" | "b" | "same" | null }, ...],
  // keys: hook, pacing ("72 out of 100"), opening_cuts, first_change, gap, longest_still, cuts (faster: null), length (faster: null)
  rhythm: { step: 5, a: [3, 2, 1], b: [4, 4] },  // cuts in each 5 seconds. A cut on a border belongs to the later step
  claims: [{ mark: "proven", text }] }           // 2 to 4 plain sentences with both numbers. No advice.
```
Both sides are scored against the same genre. Without measurements, `diagnosis` is `null` and the two score rows are left out.

### `site/export.js`: `globalThis.EXPORT = { markdown, json, filename }`

Input `{ kind: "check", name, seconds, cuts, genre, line, made: "2026-12-25", diagnosis, claims, notes, examples }` or `{ kind: "versus", made, versus }`.
`json` gives text that parses back, with `app: "ArchEnder"`, `format: 1`, and the meaning of the scores. `examples` only keep id, title, creator, type, times_normal, link.
`markdown` is readable: scores, meaning, part table, cut list with times, claims with Proven or Guess, notes, videos with links. Names from the user are escaped, so `|`, `*`, `[`, `<`, backticks and line breaks can't break the page or a table.
`filename("My film.mp4", "md")` gives `archender-my-film.md`. Empty names give `archender-report.md`.

### `site/panel.js`: `globalThis.PANEL = { diagnosis, exports }`

Draws with `globalThis.UI` (see `site/app.js`). Text goes in with `UI.el`, never as HTML.
- `PANEL.diagnosis(diagnosis, previewUrl)` returns one element with class `diagnosis`: two score tiles `[data-score=hook]` and `[data-score=pacing]`, the part table, `.meaning`, and the timeline: a small player, a bar `.timeline` with the opening shaded, one `button.cutmark` for each cut (`data-time`, spoken label "Cut 3 at 0:07.2"), ticks, and the longest shot marked. Pressing a mark moves the player there.
- `PANEL.exports(report)` returns buttons `[data-export=md]` and `[data-export=json]` that save a file.

### `site/versus.js`: `globalThis.VERSUS = { page }`

`VERSUS.page(box)` fills the section `#versus` once. Two sides, A "Your video" (a file) and B "Compare with" (a library video from a list, or a file). Pick the kind. Result `.versus` shows both strips on one time scale, the rows as a table, the rhythm chart, the claims, the meaning and the export buttons.

## Rules

- Simple words. The page never says a number causes views.
- Works at 390 and 1280 pixels wide without sideways scroll, with a keyboard, and with reduced motion.
- Colors come from the variables in `site/style.css`. Red is for breakouts, ink for the user's video.
