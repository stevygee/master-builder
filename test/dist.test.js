import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

import {
	createProject, cleanupProjects, runBuilder, listFiles, read, exists, baseProject,
} from './helpers.js';

after( cleanupProjects );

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
		dir = await createProject( baseProject() );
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
} );
