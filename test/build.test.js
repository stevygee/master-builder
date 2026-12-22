import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { stripVTControlCharacters } from 'node:util';
import { SourceMap } from 'node:module';
import { existsSync } from 'node:fs';
import path from 'node:path';

import {
	createProject, cleanupProjects, runBuilder, listFiles, read, exists,
	isMinified, baseProject, baseConfig, startBuilder, startDev, waitFor, sleep,
} from './helpers.js';

after( cleanupProjects );

describe( 'build (production)', () => {
	let dir, result;

	before( async () => {
		dir = await createProject( baseProject() );
		result = await runBuilder( dir, [ 'build' ] );
	} );

	it( 'exits successfully', () => {
		assert.equal( result.code, 0, result.output );
		assert.doesNotMatch( result.output, /Oops/ );
	} );

	it( 'outputs ESM entries as modules with a shared chunk', async () => {
		const js = await listFiles( `${dir}/js` );
		const chunks = js.filter( f => /^chunk-.+\.js$/.test( f ) );
		assert.equal( chunks.length, 1, `expected one chunk, got ${js}` );

		for ( const entry of [ 'entry1.js', 'entry2.js' ] ) {
			const code = await read( dir, `js/${entry}` );
			assert.match( code, new RegExp( `from\\s*"\\./${chunks[ 0 ].replace( '.', '\\.' )}"` ) );
		}
	} );

	it( 'outputs other entries as IIFE without imports', async () => {
		const code = await read( dir, 'js/legacy.js' );
		assert.match( code, /^\(\(\)\s*=>\s*\{/ );
		assert.doesNotMatch( code, /\bimport\b/ );
	} );

	it( 'minifies and writes no source maps', async () => {
		assert.ok( isMinified( await read( dir, 'js/legacy.js' ) ) );
		assert.ok( isMinified( await read( dir, 'css/style.css' ) ) );
		const maps = [ ...await listFiles( `${dir}/js` ), ...await listFiles( `${dir}/css` ) ].filter( f => f.endsWith( '.map' ) );
		assert.deepEqual( maps, [] );
	} );

	it( 'compiles SCSS with partials and nesting', async () => {
		const css = await read( dir, 'css/style.css' );
		assert.match( css, /h1\s*\{\s*color:\s*red/ );
		assert.match( css, /\.wrap \.inner/ );
	} );

	it( 'prefixes CSS for the project browserslist', async () => {
		const css = await read( dir, 'css/style.css' );
		assert.match( css, /-webkit-user-select:\s*none/ );
	} );

	it( 'lowers JS syntax for the project browserslist', async () => {
		// legacy.js uses `??`, which Safari 12 doesn't support.
		const code = await read( dir, 'js/legacy.js' );
		assert.doesNotMatch( code, /\?\?/ );
		assert.match( code, /legacy/ );
	} );
} );

describe( 'development mode', () => {
	let dir, result;

	before( async () => {
		// Development mode watches forever: wait for the output, then stop it.
		dir = await createProject( baseProject() );
		const builder = startBuilder( dir, [ 'development' ] );
		try {
			await waitFor( () => exists( dir, 'js/legacy.js' ) && exists( dir, 'css/style.css' ) && exists( dir, 'js/entry1.js' ), { message: 'dev output' } );
			await waitFor( () => exists( dir, 'images/logo.svg' ), { message: 'copied images' } );
		} finally {
			result = builder.output();
			await builder.stop();
		}
	} );

	it( 'writes source maps', async () => {
		const files = [ ...await listFiles( `${dir}/js` ), ...await listFiles( `${dir}/css` ) ];
		assert.ok( files.includes( 'legacy.js.map' ), files.join( ', ' ) );
		assert.ok( files.includes( 'style.css.map' ), files.join( ', ' ) );
	} );

	it( 'does not minify', async () => {
		assert.ok( ! isMinified( await read( dir, 'js/legacy.js' ) ), result );
	} );

	it( 'maps the CSS to the SCSS files and lines', async () => {
		await assertScssMap( dir );
	} );
} );

/** Check that css/style.css.map points to the SCSS sources of baseProject(). */
async function assertScssMap( dir ) {
	const data = JSON.parse( await read( dir, 'css/style.css.map' ) );
	assert.deepEqual( [ ...data.sources ].sort(), [ '../src/scss/_headings.scss', '../src/scss/style.scss' ] );
	for ( const source of data.sources ) {
		assert.ok( existsSync( path.resolve( dir, 'css', source ) ), source );
	}

	// Where a CSS line starts, in its source: [ file name, line ] (1-based)
	const map = new SourceMap( data );
	const lines = ( await read( dir, 'css/style.css' ) ).split( '\n' );
	const origin = text => {
		const i = lines.findIndex( l => l.includes( text ) );
		assert.ok( i >= 0, `no "${text}" in the CSS` );
		const entry = map.findEntry( i, lines[ i ].indexOf( text ) );
		return [ path.basename( entry.originalSource ?? '' ), entry.originalLine + 1 ];
	};
	// Works for minified CSS too: first match on the line
	assert.deepEqual( origin( 'h1' ), [ '_headings.scss', 1 ] );
	assert.deepEqual( origin( '.wrap .inner' ), [ 'style.scss', 2 ] );
	assert.deepEqual( origin( '-webkit-user-select' ), [ 'style.scss', 2 ] );
}

describe( 'entry points and output names', () => {
	it( 'applies the [name] pattern and keeps nested folders', async () => {
		const config = baseConfig();
		config.scripts.files = [ {
			sourceFolder: './src/js/',
			sourceFiles: [ '**/*.js' ],
			destinationFolder: './js',
			outputName: '[name].min.js',
		} ];
		const dir = await createProject( baseProject( {
			'.master-builder': config,
			'src/js/sub/deep.js': "console.log( 'deep' );\n",
		} ) );

		const result = await runBuilder( dir, [ 'build' ] );
		assert.equal( result.code, 0, result.output );

		const js = await listFiles( `${dir}/js` );
		for ( const f of [ 'entry1.min.js', 'entry2.min.js', 'legacy.min.js', '_shared.min.js', 'sub/deep.min.js' ] ) {
			assert.ok( js.includes( f ), `missing js/${f} in ${js}` );
		}
	} );

	it( 'keeps dots in folder names of the output pattern', async () => {
		const config = baseConfig();
		config.scripts.files = [ {
			sourceFolder: './src/js/',
			sourceFiles: [ 'legacy.js' ],
			destinationFolder: './js',
			outputName: 'v1.2/[name]',
		} ];
		const dir = await createProject( baseProject( { '.master-builder': config } ) );

		const result = await runBuilder( dir, [ 'build' ] );
		assert.equal( result.code, 0, result.output );
		assert.deepEqual( await listFiles( `${dir}/js` ), [ 'v1.2/legacy.js' ] );
	} );
} );

describe( 'config', () => {
	it( 'refuses the legacy config format and keeps existing output', async () => {
		const dir = await createProject( baseProject( {
			'.master-builder': {
				scripts: {
					files: [ {
						sourceFiles: [ './src/js/legacy.js' ],
						destinationFolder: './js',
						outputName: 'app.js',
					} ],
					cleanFiles: [ './js/*.js' ],
				},
				styles: {
					sourceFiles: [ './src/scss/style.scss' ],
					destinationFolder: './css',
					cleanFiles: [ './css/**/*.css' ],
				},
				dist: { cleanFiles: [] },
			},
			'js/old.js': "console.log( 'old' );\n",
		} ) );

		const result = await runBuilder( dir, [ 'build' ] );

		assert.equal( result.code, 1, result.output );
		assert.match( result.output, /no longer supported/ );
		assert.match( result.output, /1 entry in "scripts\.files" without "sourceFolder"/ );
		assert.match( result.output, /"styles\.sourceFiles"/ );
		assert.ok( exists( dir, 'js/old.js' ), 'clean should not run' );
		assert.ok( ! exists( dir, 'js/app.js' ), result.output );
	} );

	it( 'applies esbuild.settings overrides', async () => {
		const config = baseConfig();
		config.esbuild = { settings: { minify: false } };
		const dir = await createProject( baseProject( { '.master-builder': config } ) );

		const result = await runBuilder( dir, [ 'build' ] );
		assert.equal( result.code, 0, result.output );
		assert.ok( ! isMinified( await read( dir, 'js/legacy.js' ) ) );
	} );

	it( 'loads the config file named by config=', async () => {
		const files = baseProject( { 'custom.json': baseConfig() } );
		delete files[ '.master-builder' ];
		const dir = await createProject( files );

		const result = await runBuilder( dir, [ 'build', 'config=custom.json' ] );
		assert.equal( result.code, 0, result.output );
		assert.match( result.output, /Using config file: custom\.json/ );
		assert.ok( exists( dir, 'js/legacy.js' ) );
	} );
} );

describe( 'clean', () => {
	it( 'removes only files matching cleanFiles', async () => {
		const dir = await createProject( baseProject( {
			'js/stale.js': 'stale',
			'js/stale.js.map': 'stale',
			'js/notes.txt': 'keep',
			'css/old.css': 'stale',
			'dist/old/file.txt': 'stale',
		} ) );

		const result = await runBuilder( dir, [ 'build' ] );
		assert.equal( result.code, 0, result.output );

		assert.ok( ! exists( dir, 'js/stale.js' ) );
		assert.ok( ! exists( dir, 'js/stale.js.map' ) );
		assert.ok( ! exists( dir, 'css/old.css' ) );
		assert.ok( ! exists( dir, 'dist/old/file.txt' ) );
		assert.ok( exists( dir, 'js/notes.txt' ) );
	} );
} );

describe( 'errors', () => {
	it( 'a failed build exits non-zero and skips dist', async () => {
		const dir = await createProject( baseProject( {
			'src/js/legacy.js': 'let x = ;\n',
		} ) );

		const result = await runBuilder( dir, [ 'build' ] );
		assert.equal( result.code, 1, result.output );
		assert.match( result.output, /build failed/ );
		assert.ok( ! exists( dir, 'dist/packages/pkg' ), 'dist should not run' );
	} );

	it( 'a failed deploy does not create a zip', async () => {
		const dir = await createProject( baseProject( {
			'src/scss/style.scss': '.wrap { color: ; \n',
		} ) );

		const result = await runBuilder( dir, [ 'deploy' ] );
		assert.equal( result.code, 1, result.output );
		assert.ok( ! exists( dir, 'dist/packages/pkg.zip' ), 'compress should not run' );
	} );

	it( 'a missing readme file fails the build', async () => {
		const config = baseConfig();
		config.dist.readmeName = './missing.txt';
		const dir = await createProject( baseProject( { '.master-builder': config } ) );

		const result = await runBuilder( dir, [ 'build' ] );
		assert.equal( result.code, 1, result.output );
		assert.match( result.output, /missing\.txt/ );
	} );

	it( 'stops for an unknown task name', async () => {
		const dir = await createProject( baseProject( { 'js/old.js': 'old' } ) );

		const result = await runBuilder( dir, [ 'biuld' ] );
		assert.equal( result.code, 1, result.output );
		assert.match( result.output, /Unknown task "biuld"/ );
		assert.ok( exists( dir, 'js/old.js' ), 'clean should not run' );
	} );
} );

describe( 'tasks and modes', () => {
	it( 'the dev task builds in development mode', async () => {
		const dir = await createProject( baseProject() );
		const builder = await startDev( dir, [ 'dev' ] );
		await builder.stop();
		assert.ok( exists( dir, 'js/legacy.js.map' ), 'expected source maps' );
	} );

	it( 'config= works without a task name', async () => {
		const files = baseProject( { 'custom.json': baseConfig() } );
		delete files[ '.master-builder' ];
		const dir = await createProject( files );

		const builder = startBuilder( dir, [ 'config=custom.json' ] );
		try {
			await waitFor( () => exists( dir, 'js/legacy.js' ), { timeout: 10000, message: 'build with custom config' } );
			await sleep( 300 );
		} finally {
			await builder.stop();
		}
		assert.ok( exists( dir, 'js/legacy.js.map' ), 'expected development mode' );
	} );

	it( 'config= works before the task name', async () => {
		const files = baseProject( { 'custom.json': baseConfig() } );
		delete files[ '.master-builder' ];
		const dir = await createProject( files );

		const result = await runBuilder( dir, [ 'config=custom.json', 'build' ] );
		assert.equal( result.code, 0, result.output );
		assert.ok( isMinified( await read( dir, 'js/legacy.js' ) ), 'expected production mode' );
	} );
} );

describe( 'missing config', () => {
	it( 'a missing config file gives a clear error', async () => {
		const dir = await createProject( {} );
		const result = await runBuilder( dir, [ 'build' ] );
		assert.equal( result.code, 1, result.output );
		assert.doesNotMatch( result.output, /TypeError/ );
		assert.match( result.output, /No config file found: \.master-builder/ );
	} );

	it( 'a missing config= file gives a clear error', async () => {
		const dir = await createProject( baseProject() );
		const result = await runBuilder( dir, [ 'build', 'config=nope.json' ] );
		assert.equal( result.code, 1, result.output );
		assert.match( result.output, /No config file found: nope\.json/ );
	} );

	it( 'invalid JSON gives a clear error', async () => {
		const dir = await createProject( baseProject( { '.master-builder': '{ "scripts": ' } ) );
		const result = await runBuilder( dir, [ 'build' ] );
		assert.equal( result.code, 1, result.output );
		assert.match( result.output, /Could not read config file \.master-builder/ );
	} );

	it( 'build needs a dist section', async () => {
		const config = baseConfig();
		delete config.dist;
		const dir = await createProject( baseProject( { '.master-builder': config, 'js/old.js': 'old' } ) );

		const result = await runBuilder( dir, [ 'build' ] );
		assert.equal( result.code, 1, result.output );
		assert.match( result.output, /"dist" is required for build/ );
		assert.ok( exists( dir, 'js/old.js' ), 'clean should not run' );
	} );

	it( 'scripts and styles are optional', async () => {
		const config = baseConfig();
		delete config.scripts;
		delete config.styles;
		const dir = await createProject( baseProject( { '.master-builder': config } ) );

		const result = await runBuilder( dir, [ 'build' ] );
		assert.equal( result.code, 0, result.output );
		assert.ok( exists( dir, 'dist/packages/pkg/images/logo.svg' ) );
		assert.ok( ! exists( dir, 'js/legacy.js' ) );
	} );
} );

describe( 'config details', () => {
	it( 'accepts sourceFolder without a trailing slash', async () => {
		const config = baseConfig();
		config.scripts.files[ 1 ].sourceFolder = './src/js';
		config.styles.files[ 0 ].sourceFolder = 'src/scss';
		const dir = await createProject( baseProject( { '.master-builder': config } ) );

		const result = await runBuilder( dir, [ 'build' ] );
		assert.equal( result.code, 0, result.output );
		assert.ok( exists( dir, 'js/legacy.js' ), result.output );
		assert.ok( exists( dir, 'css/style.css' ), result.output );
	} );

	it( 'merges esbuild.settings objects with the defaults', async () => {
		const config = baseConfig();
		config.esbuild = { settings: { loader: { '.txt': 'text' }, define: { WHO: '"merged"' } } };
		const dir = await createProject( baseProject( {
			'.master-builder': config,
			'src/js/data.txt': 'text-marker',
			// JSX needs the default .js loader, the import needs the added .txt loader
			'src/js/legacy.js': "import data from './data.txt';\nconst h = ( t ) => t;\nconsole.log( data, WHO, <div /> );\n",
		} ) );

		const result = await runBuilder( dir, [ 'build' ] );
		assert.equal( result.code, 0, result.output );
		const code = await read( dir, 'js/legacy.js' );
		assert.match( code, /text-marker/ );
		assert.match( code, /merged/ );
		// Sass still works, so the plugins were kept
		assert.ok( exists( dir, 'css/style.css' ) );
	} );

	it( 'warns about a missing copy folder or file, but not about dist', async () => {
		const config = baseConfig();
		config.copy.push( { title: 'fonts', sourceFolder: './src/fonts', sourceFiles: [ '*' ], destinationFolder: './fonts' } );
		config.copy.push( { title: 'docs', sourceFolder: './', sourceFiles: [ 'readme.txt', 'missing.pdf' ], destinationFolder: './docs' } );
		config.dist.files.push( { title: 'vendor', sourceFolder: './vendor', sourceFiles: [ '**/*' ], destinationFolder: '/vendor' } );
		const dir = await createProject( baseProject( { '.master-builder': config } ) );

		const result = await runBuilder( dir, [ 'build' ] );
		assert.equal( result.code, 0, result.output );
		const output = stripVTControlCharacters( result.output );
		assert.match( output, /Skipped fonts: folder \.\/src\/fonts not found/ );
		assert.match( output, /Skipped docs: missing\.pdf not found/ );
		assert.doesNotMatch( output, /vendor/ );
		assert.ok( exists( dir, 'docs/readme.txt' ) );
	} );
} );

describe( 'esbuild options', () => {
	it( 'esbuild.settings.target replaces browserslist', async () => {
		const config = baseConfig();
		config.esbuild = { settings: { target: 'es2015' } };
		// .browserslistrc alone would keep ?? (safari 14 supports it)
		const dir = await createProject( baseProject( { '.master-builder': config, '.browserslistrc': 'safari 14\n' } ) );

		const result = await runBuilder( dir, [ 'build' ] );
		assert.equal( result.code, 0, result.output );
		assert.doesNotMatch( await read( dir, 'js/legacy.js' ), /\?\?/ );
	} );

	it( 'analyze prints the bundle analysis and keeps the metafiles after deploy', async () => {
		const dir = await createProject( baseProject() );

		const result = await runBuilder( dir, [ 'deploy', 'analyze' ] );
		assert.equal( result.code, 0, result.output );
		const output = stripVTControlCharacters( result.output );
		assert.match( output, /Bundle analysis \(ES module scripts and styles\)/ );
		assert.match( output, /Bundle analysis \(other scripts\)/ );
		assert.match( output, /js\/legacy\.js/ );
		const meta = JSON.parse( await read( dir, 'dist/meta-iife.json' ) );
		assert.ok( meta.outputs[ 'js/legacy.js' ], Object.keys( meta.outputs ).join( ', ' ) );
		assert.deepEqual( await listFiles( `${dir}/dist` ), [ 'meta-esm.json', 'meta-iife.json', 'packages/pkg.zip', 'pkg-readme.txt' ] );
	} );

	it( 'builds without analysis by default', async () => {
		const dir = await createProject( baseProject() );

		const result = await runBuilder( dir, [ 'build' ] );
		assert.equal( result.code, 0, result.output );
		assert.doesNotMatch( result.output, /Bundle analysis/ );
		assert.ok( ! exists( dir, 'dist/meta-esm.json' ) );
	} );
} );

describe( 'source maps in production', () => {
	it( 'maps the CSS to the SCSS sources when esbuild.settings turns maps on', async () => {
		const config = baseConfig();
		config.esbuild = { settings: { sourcemap: true } };
		const dir = await createProject( baseProject( { '.master-builder': config } ) );

		const result = await runBuilder( dir, [ 'build' ] );
		assert.equal( result.code, 0, result.output );
		await assertScssMap( dir );
	} );

	it( 'writes no CSS source map by default', async () => {
		const dir = await createProject( baseProject() );

		const result = await runBuilder( dir, [ 'build' ] );
		assert.equal( result.code, 0, result.output );
		assert.doesNotMatch( await read( dir, 'css/style.css' ), /sourceMappingURL/ );
		assert.ok( ! exists( dir, 'css/style.css.map' ) );
	} );
} );
