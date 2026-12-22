# Known issues

Open bugs, fragile code and limitations. Each open bug has a `todo` test in `test/known-issues.test.js`.

## Bugs

No open bugs. The four bugs found in 0.8.0 (failed builds exiting 0, `dev` and `config=` running in production mode, a crash without a config file, and the copy watcher missing subfolders) were fixed in 0.9.0; see [release-notes.md](release-notes.md).

## Limitations

- `deploy` builds the zip in memory (fflate `zipSync`): every file and the whole zip are held in RAM at once. Fine for themes and plugins, but a very large package (for example a big `vendor/` folder) can use a lot of memory. fflate's streaming `Zip` class would avoid that.
- In development mode, a copy entry whose `sourceFolder` doesn't exist at startup isn't watched; creating the folder later needs a restart (the startup warning says so).
- `esbuild.settings` can't add plugins: the config is JSON, so it can't hold plugin objects.
