import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';

import { rm, rename, mkdir } from 'node:fs/promises';

import {
	createProject, cleanupProjects, startDev, waitFor, read, exists, baseProject, baseConfig,
} from './helpers.js';

after( cleanupProjects );

describe( 'development watch', () => {
	it( 're-copies a changed file', async () => {
		const dir = await createProject( baseProject() );
		const builder = await startDev( dir );
		try {
			const svg = '<svg xmlns="http://www.w3.org/2000/svg" id="changed"/>\n';
			await writeFile( `${dir}/src/images/logo.svg`, svg );
			await waitFor( async () => await read( dir, 'images/logo.svg' ) === svg, { message: 'copied change' } );
		} finally {
			await builder.stop();
		}
	} );

	it( 'rebuilds a changed script', async () => {
		const dir = await createProject( baseProject() );
		const builder = await startDev( dir );
		try {
			await writeFile( `${dir}/src/js/legacy.js`, "console.log( 'rebuilt-marker' );\n" );
			await waitFor( async () => ( await read( dir, 'js/legacy.js' ) ).includes( 'rebuilt-marker' ), { message: 'rebuild' } );
		} finally {
			await builder.stop();
		}
	} );

	it( 'rebuilds a changed SCSS partial', async () => {
		const dir = await createProject( baseProject() );
		const builder = await startDev( dir );
		try {
			await writeFile( `${dir}/src/scss/_headings.scss`, 'h1 { color: blue; }\n' );
			await waitFor( async () => /color:\s*blue/.test( await read( dir, 'css/style.css' ) ), { message: 'rebuild' } );
		} finally {
			await builder.stop();
		}
	} );

	it( 'sees changes in subfolders', async () => {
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

	it( 'deletes the copy of a deleted file', async () => {
		const dir = await createProject( baseProject( {
			'src/images/icons/arrow.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>\n',
		} ) );
		const builder = await startDev( dir );
		try {
			await waitFor( () => exists( dir, 'images/icons/arrow.svg' ), { message: 'initial nested copy' } );
			await rm( `${dir}/src/images/icons/arrow.svg` );
			await waitFor( () => ! exists( dir, 'images/icons/arrow.svg' ), { timeout: 5000, message: 'deleted copy' } );
			assert.ok( exists( dir, 'images/logo.svg' ) );
		} finally {
			await builder.stop();
		}
	} );

	it( 'keeps the destination file if the deleted file did not match sourceFiles', async () => {
		const dir = await createProject( baseProject( {
			'src/images/notes.txt': 'source',
			'images/notes.txt': 'not a copy',
		} ) );
		const builder = await startDev( dir );
		try {
			await rm( `${dir}/src/images/notes.txt` );
			await new Promise( resolve => setTimeout( resolve, 1000 ) );
			assert.ok( exists( dir, 'images/notes.txt' ) );
		} finally {
			await builder.stop();
		}
	} );

	it( 'skips a copy entry whose sourceFolder does not exist', async () => {
		const config = baseConfig();
		config.copy.push( { title: 'fonts', sourceFolder: './src/fonts', sourceFiles: [ '*' ], destinationFolder: './fonts' } );
		const dir = await createProject( baseProject( { '.master-builder': config } ) );
		const builder = await startDev( dir );
		try {
			const svg = '<svg xmlns="http://www.w3.org/2000/svg" id="changed"/>\n';
			await writeFile( `${dir}/src/images/logo.svg`, svg );
			await waitFor( async () => await read( dir, 'images/logo.svg' ) === svg, { message: 'copied change' } );
		} finally {
			await builder.stop();
		}
	} );

	it( 'copies the files of a folder moved in', async () => {
		const dir = await createProject( baseProject( {
			'outside/icons/a.svg': '<svg xmlns="http://www.w3.org/2000/svg" id="a"/>\n',
			'outside/icons/sub/b.svg': '<svg xmlns="http://www.w3.org/2000/svg" id="b"/>\n',
			'outside/icons/notes.txt': 'not matched',
		} ) );
		const builder = await startDev( dir );
		try {
			await rename( `${dir}/outside/icons`, `${dir}/src/images/icons` );
			await waitFor( () => exists( dir, 'images/icons/a.svg' ) && exists( dir, 'images/icons/sub/b.svg' ), { timeout: 5000, message: 'copied folder' } );
			assert.ok( ! exists( dir, 'images/icons/notes.txt' ) );
		} finally {
			await builder.stop();
		}
	} );

	it( 'deletes the copies of a folder moved out, and the folders left empty', async () => {
		const dir = await createProject( baseProject( {
			'src/images/icons/a.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>\n',
			'src/images/icons/sub/b.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>\n',
			'src/images/old/c.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>\n',
		} ) );
		const builder = await startDev( dir );
		try {
			await waitFor( () => exists( dir, 'images/icons/sub/b.svg' ) && exists( dir, 'images/old/c.svg' ), { message: 'initial copy' } );
			// A file in the destination that isn't a copy keeps its folder
			await writeFile( `${dir}/images/old/keep.txt`, 'not a copy' );
			await mkdir( `${dir}/outside` );
			await rename( `${dir}/src/images/icons`, `${dir}/outside/icons` );
			await rename( `${dir}/src/images/old`, `${dir}/outside/old` );
			await waitFor( () => ! exists( dir, 'images/icons' ) && ! exists( dir, 'images/old/c.svg' ), { timeout: 5000, message: 'deleted copies' } );
			assert.ok( exists( dir, 'images/old/keep.txt' ) );
			assert.ok( exists( dir, 'images/logo.svg' ) );
		} finally {
			await builder.stop();
		}
	} );
} );
