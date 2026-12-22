# Release notes

## 0.9.0 (2026-12-22)

### Fixed
- **`deploy` no longer damages binary files in the zip** (`.mo` translations, fonts, images). vinyl-fs 4 (used by gulp 5) read every file as UTF-8 text, so packages zipped with it contain broken binary files; text files (PHP, CSS, JS, SVG, `.po`) were fine, so the site still ran. Symptoms: WordPress shows untranslated strings, and fonts and images are damaged. To check a package, look at the first bytes of a `.mo` file:
  ```sh
  unzip -p dist/packages/<name>.zip '*/languages/de_DE.mo' | xxd -l 4
  # damaged: efbf bd12   correct: de12 0495
  ```
  To fix it, update master-builder, bump your project's version and deploy again (the WordPress update checker only offers a new version), then check a `.mo` and a font file on the server.
- The banner is always printed first; before, it could appear after other log lines.
- **A failed `build` or `deploy` now exits with code 1** and skips `dist` and the zip. Before, errors in esbuild, copy, clean or dist were only logged, the package was assembled from whatever was there, and the process exited 0. Development mode still logs errors and keeps watching.
- **`dev` runs in development mode** (source maps, no minifying); it used to minify. `config=<file>` now works in any position, also without a task (`master-builder config=my-config` runs development mode with that file); before, it was only read after a task name.
- A missing or invalid config file stops with a clear error and exit code 1, instead of crashing with a `TypeError`.
- The copy watcher sees changes in subfolders, and deletes the copy of a deleted file (only files that match the entry's `sourceFiles`). A copy entry whose `sourceFolder` doesn't exist no longer crashes development mode.
- `deploy` keeps the readme in `dist` when it isn't named `*.txt` (before, `README.md` was deleted after zipping).
- `sourceFolder` in `scripts.files` and `styles.files` works without a trailing `/`.
- The copy watcher handles folders moved in (copies their matching files) and moved out (deletes their copies, then the folders left empty). Files in the destination that aren't copies are kept.
- OS notifications use the app name `master-builder` instead of `my app` (shown on Linux and Windows).
- **SCSS source maps point to the right files and lines.** They listed paths like `src/scss/src/_headings.scss` that don't exist, plus an extra entry, so browser dev tools couldn't open the SCSS files. CSS maps also follow `esbuild.settings.sourcemap` now, in production too.
- The "Success!" notification only comes when the failing build is fixed. Scripts and styles build in two esbuild passes, and a passing pass used to report the other, still failing one as fixed (for example at the start of development mode).
- `destinationFolder` in `dist.files` works with a leading `./` or without a leading `/` (`"./js"`, `"js"`). Before, it was appended to the package path as it was, so `"./js"` copied to `dist/packages/<name>./js`.
- An `outputName` with a dot in a folder name and no extension (`"v1.2/[name]"`) keeps the folder name; it used to be cut at the dot.
- `esbuild.settings.target` works: it used to fail the build with "esbuild-plugin-browserslist cannot be used with a set target". It now replaces the browserslist targets for JS; CSS prefixes still follow `.browserslistrc`.

### Breaking changes
- Requires Node.js 26 or later (`engines` in package.json).
- **Unknown task names stop with an error.** Before, any argument other than `build` or `deploy` (for example a typo like `biuld`) ran the dev task in production mode. Valid tasks: none or `development` (alias `dev`), `build`, `deploy`.
- **Build errors fail the build.** CI and scripts that ran `build` or `deploy` will now see exit code 1 where they used to see 0, for example if `dist.readmeName` names a missing file.
- **The old config format is no longer supported.** Script entries in `scripts.files` without `sourceFolder`, and `styles.sourceFiles`, used to build with a "legacy format" warning. Now the builder stops with an error before cleaning anything. Move them to the current format: `sourceFolder`, `sourceFiles`, `destinationFolder` and `outputName` in `scripts.files` and `styles.files`; see `.master-builder-wordpress-example`. Old style entries kept their path below `src/` in the output (`src/scss/style.scss` → `css/scss/style.css`), so check your output paths when you migrate.

### Updated dependencies
- esbuild 0.25 → 0.28, esbuild-plugin-browserslist 1 → 4, esbuild-sass-plugin 3.3 → 3.7, sass-embedded 1.72 → 1.109.
- autoprefixer 10.7, browserslist 4.29, postcss 8.5.35.
- cpy 8 → 13, del 8 → 9, glob 11 → 15, node-notifier 10 → 12, postcss-preset-env 10 → 11.
- The banner uses figlet instead of asciify (unmaintained since 2022).
- Zipping uses fflate instead of vinyl-fs + gulp-zip + gulp-size (60 fewer packages).
- Security fixes from `npm audit fix`.

### New
- `dist.readmeName` is optional: without it, no readme is copied.
- **`esbuild.settings` objects are merged with the defaults** instead of replacing them: setting `loader`, `define` or `alias` adds to the built-in settings, so `"loader": { ".txt": "text" }` keeps `.js` as JSX. Other values (strings, booleans, arrays like `external`) still replace the default.
- A `copy` entry whose `sourceFolder` doesn't exist, or whose explicitly named files are missing, logs a warning; the build continues. `dist.files` entries stay quiet, since configs often list folders a project doesn't have.
- `scripts` and `styles` are optional in the config. `dist` (with `distRoot` and `packageName`) is still required for `build` and `deploy`, and its absence stops the build before cleaning.
- `master-builder build analyze` (or `deploy analyze`) prints esbuild's bundle analysis and saves `meta-esm.json` / `meta-iife.json` in `distRoot` for [esbuild's bundle analyzer](https://esbuild.github.io/analyze/).
- The README documents `esbuild.settings`, with examples for `loader`, `external` and `target`.
- Notifications can be turned off with `"notifications": false` in the config or `MASTER_BUILDER_NOTIFICATIONS=0`.

### Things to check in your project
- **Sass `@import` is deprecated.** Builds now warn about `@import` in your SCSS; it will be removed in Dart Sass 3. Switch to `@use` / `@forward` ([migrator](https://sass-lang.com/d/import)).
- **`chunkNames` should include `[hash]`.** The next esbuild release will stop with an error when two code-splitting chunks get the same output path, where it used to merge them when their contents matched. The default (`./js/[name]-[hash]`) is fine. If your config sets `scripts.chunkNames`, make sure it contains `[hash]`.
- Minified output can differ slightly because of esbuild minifier fixes.
- If your `esbuild.settings` set `loader` (or another object setting) to replace the defaults, it now adds to them. To turn a default loader off, set it explicitly, for example `".js": "js"`.
- The zip no longer contains directory entries, and images and fonts are stored without compression. Extracting works the same.
- postcss-preset-env 11 adds new CSS features at `stage: 0` (for example mixins and custom functions), which can change the CSS output if you use that syntax.
