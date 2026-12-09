# FerroBid presentation (`ppt/`)

A 4-slide, animation-heavy, light-themed web deck for FerroBid. Self-contained: it does not import from `prototype_v2/` or `server/`.

## Run

```bash
cd ppt
npm install
npm run dev      # http://localhost:5180
npm run build    # static build in dist/ (relative base + hash routes, works on any host)
```

## Opening the deck

The entry page (`#/`) mirrors the famysys.com footer: a small dot beside the FerroBid logo. Click it to open the deck (`#/deck/1`).
You can also go straight to a slide: `#/deck/1` to `#/deck/4`.

## Slides

1. Intro: split screen. Left (FerroBid theme): logo and wordmark, self-playing bidding-room demo cycling Classic / Board / Quick (click the switcher to jump), flow ribbon. Right (Famysys theme): "Powered by Famysys" with the mark, "We Engineer Clarity", the quote and an animated checker field. A seam with a × badge joins the two halves
2. Seller: wordless step-by-step story, 6 still scenes (each plays once, then holds; ↑ next step, ↓ back) (List, Inspect, Approve, Publish, Sell, Paid) in `src/slides/story/sellerScenes.tsx`; one-word labels only, bottom rail is clickable
3. Buyer: wordless step-by-step story, 5 still scenes (↑ next step, ↓ back) (Browse, Fund, Lock, Bid with live vs sealed, Collect) in `src/slides/story/buyerScenes.tsx`; shared engine in `StoryStage.tsx`, styles in `styles/story.css`
4. Outro: next steps and contact

## Controls

Arrow keys / Space navigate, Home / End jump, `O` overview grid, `F` fullscreen, `Esc` closes overview.
Animation honours `prefers-reduced-motion`.

## Structure

```
src/
  App.tsx              route switch (landing vs deck)
  components/          Landing (the dot), Deck shell, Reveal (entrance animation)
  lib/                 hash routing, 1920x1080 stage scaling
  slides/              one file per slide + index.ts (order, tab labels)
  styles/              theme.css (tokens, shell), slides.css (slide layouts)
```

Slides are laid out on a fixed 1920x1080 stage that is scaled to fit the window. Tokens mirror the app's "Forge" theme
(`prototype_v2/ferrobid/src/index.css`). Figures on slides (rates, reserve/commission example) are illustrative sample values.
