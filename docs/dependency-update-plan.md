# Plan: update all dependencies (0.9.0)

## Before starting
- Baseline: `npm test` (26 pass, 6 todo). Run it after every step; each step is one commit.
- `npm audit` shows high-severity issues in `brace-expansion` / `braces` (transitive): `npm audit fix` first.
- Add `"engines": { "node": ">=26" }` to package.json.

## Step 1: minor updates (no breaking changes)
- autoprefixer 10.7, browserslist 4.29, postcss 8.5.35, esbuild-sass-plugin 3.7, lodash 4.18 (dev).
- Run `npx update-browserslist-db@latest` (caniuse data is 16 months old).

## Step 2: esbuild group (must move together)
- esbuild 0.25 → 0.28, esbuild-plugin-browserslist 1 → 4 (needs esbuild ~0.28, browserslist ^4.28.2).
- Check the plugin 4.x API (`esbuildPluginBrowserslist`, `resolveToEsbuildTarget`) and the esbuild changelogs for 0.26–0.28.
- sass-embedded 1.72 → latest 1.x only: esbuild-sass-plugin 3.7 requires `^1.97.3`, so 2.x waits for a plugin release. Check Sass deprecation warnings (`@import`) in the output.

## Step 3: file tools
- glob 11 → 15, del 8 → 9: check changelogs, mostly Node-version bumps.
- cpy 8 → 13: ESM-only, options changed (`parents` became `flat`, `filter` receives a different object). Affects `copyFiles()` and the readme rename in `dist.js`; covered by the copy/dist/watch tests.
- postcss-preset-env 10 → 11: check which features changed at `stage: 0`.
- node-notifier 10 → 12: check API; consider making notifications optional (config or env), which would also quiet the tests.

## Step 4: compression
- Option A (minimal): keep vinyl-fs + gulp-zip + gulp-size, update them, add `encoding: false` (fixes the binary bug).
- Option B (recommended): replace all three with `archiver` 8 (maintained, streams, zips folders directly; log the size with `fs.stat`). Removes the gulp leftovers and the encoding trap.
- Option C: `yazl` (small, no dependencies) or `fflate` (fast, in-memory); fewer features, more code to walk the folder.
- Whichever option: zip entries keep the `<packageName>/` prefix and the cleanup in `compress.js` stays the same.
- Un-todo the binary test in `known-issues.test.js` and update `docs/known-issues.md`.

## Step 5: banner
- asciify has no release since 2022: replace with `figlet` (asciify wraps it) and drop the async callback, which fixes the banner order issue.

## Finish
- `npm outdated` clean except sass-embedded 2; `npm audit` clean.
- Test in one real project (sibling checkout), including a `deploy` with `.mo` and font files.
- Update README (requirements), CLAUDE.md, known-issues, bump to 0.9.0.
