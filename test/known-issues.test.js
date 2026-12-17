// Tests for the bugs in docs/known-issues.md. They are marked `todo`, so they
// run and report but don't fail the suite. Remove `todo` when fixing a bug.
import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';

import {
	createProject, cleanupProjects, runBuilder, startBuilder, startDev, waitFor, sleep,
	read, exists, baseProject, baseConfig,
} from './helpers.js';

after( cleanupProjects );

// Starts like a .mo file and contains bytes that aren't valid UTF-8.
const BINARY = Buffer.from( [ 0xde, 0x12, 0x04, 0x95, 0x00, 0x00, 0x00, 0x00, 0xff, 0xfe, 0x80, 0xc3, 0x28, 0x00, 0x01, 0x02 ] );

describe( 'known issues', () => {
	it( 'deploy zips binary files byte for byte', { todo: 'docs/binary-files-in-zip.md' }, async () => {
		const config = baseConfig();
		config.dist.files.push( { title: 'languages', sourceFolder: './languages', sourceFiles: [ '*.mo' ], destinationFolder: '/languages' } );
		const dir = await createProject( baseProject( {
			'.master-builder': config,
			'languages/de_DE.mo': BINARY,
		} ) );

		const result = await runBuilder( dir, [ 'deploy' ] );
		assert.equal( result.code, 0, result.output );

		const zipped = execFileSync( 'unzip', [ '-p', `${dir}/dist/packages/pkg.zip`, 'pkg/languages/de_DE.mo' ] );
		assert.deepEqual( zipped, BINARY );
	} );

	it( 'a failed build exits non-zero and skips dist', { todo: 'errors are caught and logged only' }, async () => {
		const dir = await createProject( baseProject( {
			'src/js/legacy.js': 'let x = ;\n',
		} ) );

		const result = await runBuilder( dir, [ 'build' ] );
		assert.notEqual( result.code, 0, 'build should fail' );
		assert.ok( ! exists( dir, 'dist/packages/pkg' ), 'dist should not run' );
	} );

	it( 'the dev task builds in development mode', { todo: '"dev" is treated as production' }, async () => {
		const dir = await createProject( baseProject() );
		const builder = await startDev( dir, [ 'dev' ] );
		await builder.stop();
		assert.ok( exists( dir, 'js/legacy.js.map' ), 'expected source maps' );
	} );

	it( 'config= works without a task name', { todo: 'config= is only read from the second argument' }, async () => {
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

	it( 'a missing config file gives a clear error', { todo: 'crashes with a TypeError' }, async () => {
		const dir = await createProject( {} );
		const result = await runBuilder( dir, [ 'build' ] );
		assert.notEqual( result.code, 0 );
		assert.doesNotMatch( result.output, /TypeError/ );
		assert.match( result.output, /config/i );
	} );

	it( 'the copy watcher sees changes in subfolders', { todo: 'fs.watch is not recursive' }, async () => {
		const dir = await createProject( baseProject( {
			'src/images/icons/arrow.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>\n',
		} ) );
		const builder = await startDev( dir );
		try {
			await waitFor( () => exists( dir, 'images/icons/arrow.svg' ), { message: 'initial nested copy' } );
			const svg = '<svg xmlns="http://www.w3.org/2000/svg" id="changed"/>\n';
			await writeFile( `${dir}/src/images/icons/arrow.svg`, svg );
			await waitFor( async () => await read( dir, 'images/icons/arrow.svg' ) === svg, { timeout: 5000, message: 'copied nested change' } );
		} finally {
			await builder.stop();
		}
	} );
} );
