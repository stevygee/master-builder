# Roadmap

Based on `master-builder-v7.txt`, the original plan for the esbuild rewrite. Open bugs are tracked separately in [known-issues.md](known-issues.md).

## Goals of the esbuild rewrite

| Goal | Status |
|---|---|
| Support existing config files, including `copy` | Done |
| Use esbuild for scripts and styles | Done |
| Drop gulp | Done: gulp is gone, only the gulp plugins `gulp-zip` and `gulp-size` remain (run through vinyl-fs) |
| Make the readme optional | Open: `dist` still copies `dist.readmeName` |
| Support a `.browserslistrc` file | Done |
| Decide the output target (ES6 or later?) | Open: targets come from browserslist |
| Don't bundle, output modules instead | Partly: ESM output with code splitting exists, but `bundle` is always on |

## Done

- esbuild: multiple output directories
  - base directory (`sourceFolder`) when using globs
  - optional multiple style pairs
- Chunk locations (`scripts.chunkNames`)
- Source maps (development mode)
- Local `.browserslistrc` config file
- README update
- OS notifications on build errors
- ESM output per file (`"format": "esm"`)
- Watch and re-copy `copy` files
- Override esbuild settings (`esbuild.settings`)
- Custom config file name (`config=<file>`)

## Up next

- Update all dependencies and replace the zip packages: [dependency-update-plan.md](dependency-update-plan.md)

## Optional

- Options for external files (currently a fixed list of image and font extensions)
- Options for loaders (currently only `.js` as JSX)
- Allow `sourceFolder` without a trailing `/`
- Option to override the target instead of using browserslist
- Option to analyze the esbuild metafile
