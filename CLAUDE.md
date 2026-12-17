# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

`@stevygee/master-builder` is a CLI (`bin/index.js`) that other projects (mostly WordPress themes/plugins) install as a dev dependency to compile JS/JSX and SCSS with esbuild, copy assets, and package a distributable ZIP. It is plain ESM JavaScript (`"type": "module"`), with no TypeScript or linter.

Target Node 26 (`.nvmrc`).

## Commands

Run from the repo root; the root `.master-builder` config builds the files in `example/`:

- `node bin/index.js`: development mode. Builds in series, then watches (esbuild context + `fs.watch` on copy folders). Does not exit.
- `node bin/index.js build`: production build (minified, no sourcemaps) and assembles `dist/packages/<packageName>/`.
- `node bin/index.js deploy`: `build` + zips the package to `dist/packages/<packageName>.zip`, then deletes everything in `dist/` except the zip and the renamed readme.
- `node bin/index.js build config=.master-builder-wordpress-example`: use another config file (must be argv[3], `config=<filename>`, relative to cwd).
- `npm run serve`: serve `dist/packages/master-builder` on :8080 to view `example/index.html`.

## Tests

- `npm test`: runs all tests (`node:test`, no extra dependencies; takes ~30 s).
- `node --test test/build.test.js`: one file; add `--test-name-pattern="deploy"` to filter by name.

Tests are integration tests: `src/config.js` reads `cwd` and `argv` at import time, so each test creates a temp project (`createProject( baseProject( {...} ) )` in `test/helpers.js`) and runs `bin/index.js` as a child process. Dev-mode tests use `startDev()`/`startBuilder()` and must `stop()` the watcher. `test/known-issues.test.js` holds one `todo` test per bug in `docs/known-issues.md`; they fail without failing the suite. When fixing a bug, remove its `todo` option. Tests that trigger build errors show macOS notifications (from `src/notifier.js`) and take ~10 s each.

Build output from manual runs (`js/`, `css/`, `images/`, `dist/`) is gitignored. To test against a real project, point that project's dependency at a sibling checkout (`"@stevygee/master-builder": "../master-builder"`) and `npm install`.

## Architecture

- `src/config.js` runs at import time: reads the JSON config from `process.cwd()` (default `.master-builder`; falls back to `{"builds":[{}]}` if missing), and sets `config.env.mode`. Every task imports this shared `config` singleton.
- Mode quirk: mode is `development` only when argv[2] is missing or literally `development`. Any other value, including `dev`, sets production mode, even though `dev` runs the dev task in `src/index.js`.
- `src/index.js` `performTask()` sequences tasks: `init` (ASCII banner) → `clean` → scripts/styles/copy → `dist` → `compress`. Dev runs the middle step in series; build/deploy run it in parallel.
- `src/tasks/esbuild.js` is called twice per run: once as `('esm', true)` for ES-module scripts plus all styles, once as `('iife', false)` for the remaining scripts. Script entries with `"format": "esm"` go in the first pass, all others in the second. Code splitting (`chunkNames`) only applies to the ESM pass.
  - Entry points come from `config.scripts.files` / `config.styles.files` (`sourceFolder` + glob `sourceFiles`, `outputName` pattern with `[name]`, `destinationFolder`). A legacy config format (`scripts.files[]` without `sourceFolder`, `styles.sourceFiles`) is still supported and logs a deprecation warning.
  - SCSS goes through `esbuild-sass-plugin` with a PostCSS transform (autoprefixer + postcss-preset-env stage 0). Targets come from the consuming project's `.browserslistrc` via `esbuild-plugin-browserslist`. `.js` is loaded as JSX. Image/font imports are external.
  - `config.esbuild.settings` is shallow-merged over the computed esbuild settings, so users can override anything.
  - `src/notifier.js` is an esbuild plugin that sends OS notifications on build errors and on recovery.
- `src/tasks/clean.js` deletes `cleanFiles` from `scripts`, `styles`, and `dist`; those three config sections are required.
- `src/tasks/copy.js` exports `copyFiles()` (cpy with `parents: true`), which `dist.js` reuses to copy `dist.files` into the package dir with a path prefix.
- `src/tasks/compress.js` zips the package with vinyl-fs + gulp-zip (gulp plugins used without gulp).

See `.master-builder` (example) and `.master-builder-wordpress-example` (typical WordPress theme) for the config schema; there is no other schema documentation.

## Notes and known issues

- `docs/known-issues.md` lists open bugs, fragile code and limitations; keep it updated when fixing or finding issues. `docs/binary-files-in-zip.md` details the `deploy` bug that corrupts binary files (fix: `encoding: false` in `compress.js`).
- `docs/roadmap.md` tracks planned and done features. It was derived from `master-builder-v7.txt`, the author's original TODO list for the esbuild rewrite, which is kept as is.
- Style follows WordPress coding standards (`.editorconfig`): tabs, spaces inside parentheses and brackets (`foo( a, b )`), LF line endings, CRLF for `.txt`.
- Releases are version bumps in `package.json` ("Bump to x.y.z" commits).
