# Bug: `deploy` damages binary files in the zip

Found on 2026-12-17 in master-builder 0.8.0. It affects every project that packages with `master-builder deploy`, for example nsv-theme and nsv-cpt.

## Symptoms

- WordPress translations stop working: the site shows the English source strings, because WordPress can't read the `.mo` files.
- Web fonts (`.woff2`) and images (`.png`, `.jpg`, `.gif`) in the package are damaged.
- Text files (PHP, CSS, JS, SVG, `.po`) come through unharmed, so the site still runs and the bug is easy to miss.

The files in `dist/packages/<name>/` are correct before compressing, because `cpy` copies byte for byte. The damage happens when they are zipped.

## Cause

`src/tasks/compress.js` reads the package folder with vinyl-fs:

```js
vfs.src( archiveFolder + '/**/*', { base: archiveFolder } )
```

Since vinyl-fs 4 (the version gulp 5 uses), `src()` has an `encoding` option that defaults to `'utf8'`. It decodes every file as UTF-8 text. Any byte sequence that isn't valid UTF-8 becomes U+FFFD, the replacement character, written as the bytes `EF BF BD`. Binary files are full of such bytes, so they grow and break.

Example from nsv-theme 1.10.0, `languages/de_DE.mo`:

| | Size | First bytes |
|---|---|---|
| Source | 11401 bytes | `de 12 04 95` (the .mo magic number) |
| In the zip / on the server | 11671 bytes | `ef bf bd 12` |

To check a package, look at the first bytes of a binary file:

```sh
unzip -p dist/packages/<name>.zip '*/languages/de_DE.mo' | xxd -l 4
# damaged: efbf bd12   correct: de12 0495
```

## Fix

Turn the decoding off in `src/tasks/compress.js`:

```js
vfs.src( archiveFolder + '/**/*', { base: archiveFolder, encoding: false } )
```

With `encoding: false`, vinyl-fs passes the raw buffers to gulp-zip unchanged. A check with vinyl-fs 4.0.2 read `de_DE.mo` as 11671 bytes starting `efbfbd12` without the option, and as 11401 bytes starting `de120495` with it.

## After the fix

1. Release a new version of master-builder.
2. In each project that uses it, update the dependency, bump the project version and deploy again. The WordPress update checker only offers a new version, so re-uploading the same version isn't enough.
3. On the server, check a `.mo` file and a font file again with the command above.

Every package built with vinyl-fs 4 is affected. nsv-theme has had it in its lockfile since 2026-02-26, so releases since then may ship damaged files.
