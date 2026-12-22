# Roadmap

Planned and done features of the esbuild rewrite. Open bugs are tracked separately in [known-issues.md](known-issues.md).

## Goals of the esbuild rewrite

| Goal | Status |
|---|---|
| Support existing config files, including `copy` | Done |
| Use esbuild for scripts and styles | Done |
| Drop gulp | Done: gulp is gone, and 0.9.0 replaced the last gulp plugins (`gulp-zip`, `gulp-size`) with fflate |
| Make the readme optional | Done in 0.9.0: `dist.readmeName` can be left out |
| Support a `.browserslistrc` file | Done |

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

## Done in 0.9.0

- Update all dependencies and replace the zip packages (fflate instead of vinyl-fs + gulp-zip + gulp-size): [release-notes.md](release-notes.md)
- Option to turn off OS notifications
- `sourceFolder` without a trailing `/`
- Options for loaders and external files: `esbuild.settings.loader` adds to the defaults, `esbuild.settings.external` replaces them (documented in the README)
- Override the target instead of using browserslist: `esbuild.settings.target`
- Bundle analysis: `build analyze` / `deploy analyze`

## After releasing 0.9.0

- Redeploy the projects that shipped packages with damaged binary files (those that `deploy` with 0.8.0): update master-builder, bump the project version, deploy, and check a `.mo` and a font file on the server. A project's releases may be affected from the date vinyl-fs 4 entered its lockfile.
- Optional: test a `deploy` with `.mo` files in a real project. The test run so far covered fonts and images, but that project has no `languages/` folder.

## Up next

- sass-embedded 2, once esbuild-sass-plugin supports it
