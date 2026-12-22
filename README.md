# Master Builder
A reusable SCSS / JS builder, now based on esbuild!

<img src="https://media.giphy.com/media/3ZALZoBtI1KJa/200w_d.gif" alt="Lego timelapse" width="256" height="144">

### Requirements
- Node 26 or later
- macOS 12 or later, or Linux with kernel 3.2 or later (required by esbuild)

See [release notes](docs/release-notes.md) for what changed in each version.

### Features
- Super fast!
- JSX
- Sass / SCSS
- PostCSS
- Autoprefixer
- Browserslist support
- Copy additional files
- Compress all files into a ZIP
- etc.

### Getting started
1. Add scripts to your project's package.json:
```
	"scripts": {
		"start": "master-builder",
		"build": "master-builder build",
		"deploy": "master-builder deploy"
	},
```
2. ```npm install @stevygee/master-builder --save-dev```
3. ```npm start```

Before step 3, copy a config file to your project root as `.master-builder` and configure it to your needs. `.master-builder-wordpress-example` is a typical WordPress theme setup. Without a config file, master-builder stops with an error. Optionally copy `.browserslistrc` as well, to choose the target browsers.

### Tasks
- `master-builder` (or `master-builder development`, `master-builder dev`): build with source maps, then watch and rebuild on changes.
- `master-builder build`: minified production build, assembled in `dist/packages/<packageName>/`.
- `master-builder deploy`: `build`, then zip the package to `dist/packages/<packageName>.zip`.
- Add `config=<file>` to use a config file other than `.master-builder`, for example `master-builder build config=.master-builder-staging`.

- Add `analyze` to `build` or `deploy` to print the size of each output file and what's in it, for example `master-builder build analyze`. It also saves `meta-esm.json` and `meta-iife.json` in `distRoot`, which you can open in [esbuild's bundle analyzer](https://esbuild.github.io/analyze/).

If anything fails, `build` and `deploy` stop before packaging and exit with code 1, so CI and scripts can detect it. Development mode logs errors and keeps watching.

### esbuild settings
`esbuild.settings` in the config passes [esbuild options](https://esbuild.github.io/api/) through. Objects (`loader`, `define`, `alias`…) are added to the built-in ones; all other values replace them.
```json
"esbuild": {
	"settings": {
		"loader": { ".txt": "text", ".svg": "file" },
		"external": [ "*.gif", "*.jpeg", "*.jpg", "*.png", "*.webp", "*.woff2", "*.woff" ],
		"assetNames": "./images/[name]-[hash]",
		"target": "es2018"
	}
}
```
- `loader`: `.js` is loaded as JSX by default; add loaders for other file types.
- `external`: imports of these files are left as they are. The default list is the one above plus `*.svg`; set your own list to change it. Here, SVGs are no longer external: the `.svg` loader copies each imported SVG to `assetNames` (relative to the project root, so set it, or the files land there) and points the import at the copy.
- `target`: by default, JS targets come from `.browserslistrc`. Setting `target` overrides that for JS only; CSS prefixes still follow `.browserslistrc`.

### Notifications
Build errors show an OS notification. To turn them off, add `"notifications": false` to your `.master-builder` config, or set the environment variable `MASTER_BUILDER_NOTIFICATIONS=0`.

### Building for production
1. ```npm run build```

### Building for production and create a zip file
1. ```npm run deploy```
2. Upload the zip file in dist/packages for use in WordPress (install theme/plugin).

### Development
1. Checkout this repo
2. ```npm install```
3. Instead of `npm start`, use `node bin/index.js` or `node bin/index.js deploy` to build the example files
4. ```npm run serve``` to view the built example at http://localhost:8080
5. ```npm test``` to run the tests

### Development using your project
How to add as a local dependency:
1. Checkout this repository in a sibling directory next to your project
2. Change the dependency path in your project's package.json:
```
	"devDependencies": {
		...
		"@stevygee/master-builder": "../master-builder"
	}
```
3. Use ```npm install``` to continously update the package after you've made a change.

<img src="https://media.giphy.com/media/JJhiRdcYfcokU/giphy.gif" alt="Lego Batman" width="256" height="167">
