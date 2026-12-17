import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';

import {
	createProject, cleanupProjects, runBuilder, listFiles, read, exists,
	isMinified, baseProject, baseConfig, startBuilder, waitFor,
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
} );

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

	it( 'still builds the legacy config format and warns about it', async () => {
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
		} ) );

		// This config has no dist files, so only the build output is checked.
		const result = await runBuilder( dir, [ 'build' ] );

		assert.ok( exists( dir, 'js/app.js' ), result.output );
		// Legacy styles drop the leading "src/" and keep the rest of the path.
		assert.ok( exists( dir, 'css/scss/style.css' ), result.output );
		assert.match( result.output, /Building 1 scripts in legacy format/ );
		assert.match( result.output, /Building 1 styles in legacy format/ );
	} );
} );

describe( 'config', () => {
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
