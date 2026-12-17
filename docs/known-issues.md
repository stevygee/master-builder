# Known issues

Found in master-builder 0.8.0. Issues marked *verified* were reproduced on 2026-12-17; the others come from reading the code.

## Bugs

### `deploy` damages binary files in the zip

vinyl-fs 4 decodes every file as UTF-8 when zipping, which breaks `.mo` files, fonts and images. Fix: `encoding: false` in `src/tasks/compress.js`. Details: [binary-files-in-zip.md](binary-files-in-zip.md).

### A failed build still exits 0 and gets packaged (*verified*)

`runScriptsStylesCopyInParallel()` in `src/index.js` catches every error, logs "Oops! An error occurred…" and carries on. `build` then runs `dist`, and `deploy` zips whatever is in the package folder, which can be missing scripts or holding old ones. The process exits with code 0, so CI and scripts can't tell that it failed.

Errors in `clean`, `copy` and `dist` are only logged, too.

### `dev` and `config=` without a task run in production mode

`src/config.js` sets development mode only when the first argument is missing or literally `development`. Every other value means production:

- `master-builder dev` runs the dev task (series + watch) but minifies and drops source maps.
- `master-builder config=my-config` treats `config=my-config` as the task name (so it runs the dev task) and as the mode (so: production). The config file isn't used either, because it is only read from the second argument. A custom config needs an explicit task: `master-builder development config=my-config`.

### Running without a config file crashes (*verified*)

If there is no config file, `src/config.js` falls back to `{"builds":[{}]}`, a leftover from an old format. `clean` then reads `config.scripts.cleanFiles` and crashes with `TypeError: Cannot read properties of undefined (reading 'cleanFiles')`. The `scripts`, `styles` and `dist` sections are required in practice (`dist` only for `build` and `deploy`).

### Copy watcher doesn't see subfolders

`src/tasks/copy.js` calls `fs.watch( sourceFolder )` without `recursive: true`, so in development mode, changes in subfolders aren't copied, even when `sourceFiles` uses `**`. Deleted source files are not removed from the destination.

## Fragile code that works by accident

In `src/tasks/esbuild.js`:

- `if ( ! 'sourceFolder' in v )` parses as `( ! 'sourceFolder' ) in v`, i.e. `false in v`, which is always false. The skip never happens, so legacy-format script entries also go through the new-format loop. That only works because they glob `undefined<file>` and match nothing.
- `! 'format' in v` has the same problem; the condition happens to reduce to `v.format !== 'esm'`, which is the intended result.
- The ESM/IIFE entry condition mixes `&&` and `||` without parentheses around the `key === 'scripts'` part. It's correct only because the IIFE pass never processes styles.

## Limitations

- `sourceFolder` must end with `/`: the glob is built as `sourceFolder + sourceFile`.
- Legacy style entries (`styles.sourceFiles`) assume the base directory is `src/`.
- `esbuild.settings` overrides are a shallow merge: setting `plugins` or `loader` replaces the defaults completely, so it drops Sass, browserslist and the notifier.
- `dist.readmeName` is required for `build` and `deploy`.
- The ASCII banner from `init` is printed from an async callback, so it can appear after other log lines.
- OS notifications use the placeholder app name `my app`.
