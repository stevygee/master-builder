import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

import {
	createProject, cleanupProjects, runBuilder, listFiles, read, exists, baseProject, baseConfig,
} from './helpers.js';

after( cleanupProjects );

// Starts like a .mo file and contains bytes that aren't valid UTF-8.
const BINARY = Buffer.from( [ 0xde, 0x12, 0x04, 0x95, 0x00, 0x00, 0x00, 0x00, 0xff, 0xfe, 0x80, 0xc3, 0x28, 0x00, 0x01, 0x02 ] );

describe( 'copy and dist (build)', () => {
	let dir, result;

	before( async () => {
		dir = await createProject( baseProject( {
			'src/images/icons/arrow.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>\n',
		} ) );
		result = await runBuilder( dir, [ 'build' ] );
	} );

	it( 'exits successfully', () => {
		assert.equal( result.code, 0, result.output );
	} );

	it( 'copies files with their folder structure', async () => {
		assert.deepEqual( await listFiles( `${dir}/images` ), [ 'icons/arrow.svg', 'logo.svg' ] );
	} );

	it( 'assembles the package folder', async () => {
		const files = await listFiles( `${dir}/dist/packages/pkg` );
		for ( const f of [ 'css/style.css', 'js/entry1.js', 'js/entry2.js', 'js/legacy.js', 'images/logo.svg', 'images/icons/arrow.svg' ] ) {
			assert.ok( files.includes( f ), `missing ${f} in ${files}` );
		}
		assert.ok( files.some( f => /^js\/chunk-.+\.js$/.test( f ) ), files.join( ', ' ) );
	} );

	it( 'copies the readme with the package name as prefix', async () => {
		assert.equal( await read( dir, 'dist/pkg-readme.txt' ), 'Readme\n' );
	} );
} );

describe( 'deploy', () => {
	let dir, result;

	before( async () => {
		const config = baseConfig();
		config.dist.files.push( { title: 'languages', sourceFolder: './languages', sourceFiles: [ '*' ], destinationFolder: '/languages' } );
		dir = await createProject( baseProject( {
			'.master-builder': config,
			'languages/de_DE.mo': BINARY,
			// stored without compression
			'languages/flag.png': BINARY,
		} ) );
		result = await runBuilder( dir, [ 'deploy' ] );
	} );

	it( 'exits successfully', () => {
		assert.equal( result.code, 0, result.output );
	} );

	it( 'leaves only the zip and the readme in dist', async () => {
		assert.deepEqual( await listFiles( `${dir}/dist` ), [ 'packages/pkg.zip', 'pkg-readme.txt' ] );
	} );

	it( 'zips the package folder', () => {
		const entries = execFileSync( 'unzip', [ '-Z1', `${dir}/dist/packages/pkg.zip` ], { encoding: 'utf-8' } )
			.split( '\n' ).filter( Boolean );
		for ( const f of [ 'pkg/css/style.css', 'pkg/js/legacy.js', 'pkg/images/logo.svg' ] ) {
			assert.ok( entries.includes( f ), `missing ${f} in ${entries}` );
		}
	} );

	it( 'zips text files unchanged', async () => {
		const zipped = execFileSync( 'unzip', [ '-p', `${dir}/dist/packages/pkg.zip`, 'pkg/images/logo.svg' ], { encoding: 'utf-8' } );
		assert.equal( zipped, await read( dir, 'src/images/logo.svg' ) );
	} );

	it( 'keeps the build output outside dist', () => {
		assert.ok( exists( dir, 'js/legacy.js' ) );
		assert.ok( exists( dir, 'css/style.css' ) );
	} );

	it( 'zips binary files byte for byte', () => {
		for ( const f of [ 'pkg/languages/de_DE.mo', 'pkg/languages/flag.png' ] ) {
			assert.deepEqual( execFileSync( 'unzip', [ '-p', `${dir}/dist/packages/pkg.zip`, f ] ), BINARY, f );
		}
	} );

	it( 'passes the zip integrity check', () => {
		execFileSync( 'unzip', [ '-tq', `${dir}/dist/packages/pkg.zip` ] );
	} );
} );

describe( 'without readmeName', () => {
	it( 'builds and deploys without a readme', async () => {
		const config = baseConfig();
		delete config.dist.readmeName;
		const dir = await createProject( baseProject( { '.master-builder': config } ) );

		const result = await runBuilder( dir, [ 'deploy' ] );
		assert.equal( result.code, 0, result.output );
		assert.deepEqual( await listFiles( `${dir}/dist` ), [ 'packages/pkg.zip' ] );
	} );
} );

describe( 'readme with another extension', () => {
	it( 'keeps the readme after deploy', async () => {
		const config = baseConfig();
		config.dist.readmeName = './README.md';
		const dir = await createProject( baseProject( { '.master-builder': config, 'README.md': '# Readme\n' } ) );

		const result = await runBuilder( dir, [ 'deploy' ] );
		assert.equal( result.code, 0, result.output );
		assert.deepEqual( await listFiles( `${dir}/dist` ), [ 'packages/pkg.zip', 'pkg-README.md' ] );
	} );
} );

describe( 'dist destination folders', () => {
	it( 'accepts destinationFolder with or without a leading ./', async () => {
		const config = baseConfig();
		config.dist.files = [
			{ title: 'scripts', sourceFolder: './js', sourceFiles: [ 'legacy.js' ], destinationFolder: './js' },
			{ title: 'styles', sourceFolder: './css', sourceFiles: [ '*.css' ], destinationFolder: 'css' },
			{ title: 'images', sourceFolder: './images', sourceFiles: [ '*.svg' ], destinationFolder: '/images' },
		];
		const dir = await createProject( baseProject( { '.master-builder': config } ) );

		const result = await runBuilder( dir, [ 'build' ] );
		assert.equal( result.code, 0, result.output );
		assert.deepEqual( await listFiles( `${dir}/dist/packages/pkg` ), [ 'css/style.css', 'images/logo.svg', 'js/legacy.js' ] );
	} );
} );
