# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

`@stevygee/master-builder` is a CLI (`bin/index.js`) that other projects (mostly WordPress themes/plugins) install as a dev dependency to compile JS/JSX and SCSS with esbuild, copy assets, and package a distributable ZIP. It is plain ESM JavaScript (`"type": "module"`), with no TypeScript or linter.

Target Node 26 (`.nvmrc`; `engines` requires >=26).

## Commands

Run from the repo root; the root `.master-builder` config builds the files in `example/`:

- `node bin/index.js`: development mode. Builds in series, then watches (esbuild context + `fs.watch` on copy folders). Does not exit.
- `node bin/index.js build`: production build (minified, no sourcemaps) and assembles `dist/packages/<packageName>/`.
- `node bin/index.js deploy`: `build` + zips the package to `dist/packages/<packageName>.zip`, then deletes everything in `dist/` except the zip and the renamed readme.
- `node bin/index.js build config=.master-builder-wordpress-example`: use another config file (`config=<filename>` in any position, relative to cwd).
- `node bin/index.js build analyze`: also print esbuild's bundle analysis and save `<distRoot>/meta-{esm,iife}.json` (build/deploy only; `compress` keeps them).
- `npm run serve`: serve `dist/packages/master-builder` on :8080 (http-server, no caching) to view `example/index.html`.

## Tests

- `npm test`: runs all tests (`node:test`, no extra dependencies; takes ~10 s).
- `node --test test/build.test.js`: one file; add `--test-name-pattern="deploy"` to filter by name.

Tests are integration tests: `src/config.js` reads `cwd` and `argv` at import time, so each test creates a temp project (`createProject( baseProject( {...} ) )` in `test/helpers.js`) and runs `bin/index.js` as a child process. Dev-mode tests use `startDev()`/`startBuilder()` and must `stop()` the watcher. `test/known-issues.test.js` holds one `todo` test per bug in `docs/known-issues.md`; they fail without failing the suite. When fixing a bug, remove its `todo` option. The helpers set `MASTER_BUILDER_NOTIFICATIONS=0`, so tests don't show OS notifications. `test/notifier.test.js` is the exception: it imports `notifierPlugin()` directly and passes a fake `notify`.

Build output from manual runs (`js/`, `css/`, `images/`, `dist/`) is gitignored. To test against a real project, point that project's dependency at a sibling checkout (`"@stevygee/master-builder": "../master-builder"`) and `npm install`.

## Architecture

- `src/config.js` runs at import time: parses argv (task name plus optional `config=<file>` and `analyze`, any order), reads the JSON config from `process.cwd()` (default `.master-builder`), and sets `config.env.mode` from the task (`build`/`deploy`: production; `development`/`dev`/none: development). A missing or invalid config file or unknown task sets `configError`/`taskError` instead of throwing; `checkConfig()` in `src/index.js` reports them. Every task imports this shared `config` singleton.
- `src/index.js` `performTask()` sequences tasks: `init` (ASCII banner) → `checkConfig()` → `clean` → scripts/styles/copy → `dist` → `compress`. Dev runs the middle step in series, logging errors and watching on; build/deploy run it in parallel (`Promise.allSettled`) and any error sets exit code 1 and skips `dist`/`compress`. Tasks throw on errors rather than logging them, except the copy watcher. `src/util.js` holds the shared `logError()`/`logFailure()` (bold red) and `toPosix()`.
- `src/tasks/esbuild.js` is called twice per run: once as `('esm')` for ES-module scripts plus all styles, once as `('iife')` for the remaining scripts (`collectEntryPoints()`). Script entries with `"format": "esm"` go in the first pass, all others in the second. Code splitting (`chunkNames`) only applies to the ESM pass.
  - Entry points come from `config.scripts.files` / `config.styles.files` (`sourceFolder` + glob `sourceFiles`, `outputName` pattern with `[name]`, `destinationFolder`). The old config format (`scripts.files[]` entries without `sourceFolder`, `styles.sourceFiles`) was removed in 0.9.0: `findLegacyConfig()` in `src/config.js` detects it and `performTask()` stops with exit code 1 before `clean`.
  - SCSS goes through `esbuild-sass-plugin` with a PostCSS transform (autoprefixer + postcss-preset-env stage 0). The transform passes the `.scss` file as PostCSS `from` and `to` and keeps the inline Sass map when `settings.sourcemap` is on; with a folder or without `to`, the map paths come out wrong. Targets come from the consuming project's `.browserslistrc` via `esbuild-plugin-browserslist`. `.js` is loaded as JSX. Image/font imports are external.
  - `config.esbuild.settings` is merged over the computed esbuild settings by `mergeSettings()`: objects (`loader`, `define`…) merge by key, `plugins` are appended, everything else replaces. If it sets `target`, the browserslist plugin is left out (it throws when a target is set); PostCSS still reads `.browserslistrc`.
  - `src/notifier.js` exports `notifierPlugin()`, which creates an esbuild plugin (one per pass, each with its own state) that sends OS notifications on build errors and on recovery; off with `"notifications": false` in the config or `MASTER_BUILDER_NOTIFICATIONS=0`.
- `src/tasks/clean.js` deletes `cleanFiles` from `scripts`, `styles`, and `dist` (each optional; `dist` is required for build/deploy by `findMissingConfig()`).
- `src/tasks/copy.js` exports `copyFiles()` (cpy with `base: 'cwd'` to keep folder structure; missing explicit files are filtered out first because cpy 13 throws on them), which `dist.js` reuses to copy `dist.files` into the package dir with a path prefix. `copy.js` passes `warn: true` to log missing copy sources; `dist` stays quiet. In dev it watches each `sourceFolder` recursively and copies changed files or deletes the copies of deleted ones (`path.matchesGlob` against `sourceFiles`). Moved folders are reported as one event without their files, so `syncFile()` copies a moved-in folder's files and `deleteCopiedFolder()` cleans up a moved-out one.
- `src/tasks/compress.js` zips `<distRoot>/packages/<packageName>/` with fflate `zipSync` (in memory): entries keep the `<packageName>/` prefix, are sorted, skip dotfiles, store mtime and Unix permissions, and already-compressed formats (images, fonts) are stored with level 0.

See `.master-builder` (example) and `.master-builder-wordpress-example` (typical WordPress theme) for the config schema; there is no other schema documentation.

## Notes and known issues

- `docs/known-issues.md` lists open bugs, fragile code and limitations; keep it updated when fixing or finding issues.
- `docs/roadmap.md` tracks planned and done features, and the open steps for the next release.
- `docs/release-notes.md` collects user-facing changes per release, including what consuming projects need to check; add to the unreleased section when a change affects users.
- Style follows WordPress coding standards (`.editorconfig`): tabs, spaces inside parentheses and brackets (`foo( a, b )`), LF line endings, CRLF for `.txt`.
- Releases are version bumps in `package.json` ("Bump to x.y.z" commits).
