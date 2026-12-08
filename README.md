# Hiragana, stroke by stroke

One page for [Advent of AI Slop](https://advent-of-slop.quesma.com) day 8, *Learning languages*: a flashcard that
teaches the 46 basic hiragana. One character at a time, drawn live in the correct stroke order — every stroke
numbered, with an arrow showing its direction — plus the romaji and a spoken pronunciation. Browse with the arrow
keys or the buttons, or open the menu to see the whole alphabet and jump to any character.

```sh
pnpm install
pnpm dev      # http://localhost:5173/
pnpm build    # typecheck and build to dist/
```

The stroke data is regenerated from scratch with `node scripts/fetch-strokes.mjs`, which downloads each kana's SVG
from KanjiVG and reduces it to plain path data in `src/strokes.ts`.

## Sources

- **Stroke order data:** [KanjiVG](http://kanjivg.tagaini.net) by Ulrich Apel,
  [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). `src/strokes.ts` is derived from it and keeps
  the attribution header.
- **Pronunciation:** the browser's own [Web Speech API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Speech_API)
  (`speechSynthesis`) with a Japanese voice — no audio files. If the device has no Japanese voice, the page says so.
- **Font:** [Zen Maru Gothic](https://fonts.google.com/specimen/Zen+Maru+Gothic) via Google Fonts, SIL Open Font
  License.

## How it was made

- Agent: omp, a coding agent in the terminal.
- Model: `lm-studio/qwen4-35b-a3b`.
- Tokens: roughly 120k in and 15k out over the session (estimate; the harness does not report exact counts).