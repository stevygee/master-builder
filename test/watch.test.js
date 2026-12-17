import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';

import {
	createProject, cleanupProjects, startDev, waitFor, read, baseProject,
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
} );
