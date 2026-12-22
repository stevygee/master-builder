import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, writeFile, readdir, readFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const BIN = fileURLToPath( new URL( '../bin/index.js', import.meta.url ) );

const temps = [];

/**
 * Create a temporary project. `files` maps relative paths to contents
 * (strings or Buffers); objects are written as JSON.
 */
export async function createProject( files = {} ) {
	const dir = await mkdtemp( path.join( tmpdir(), 'master-builder-test-' ) );
	temps.push( dir );
	await writeFiles( dir, files );
	return dir;
}

export async function writeFiles( dir, files ) {
	for ( const [ rel, content ] of Object.entries( files ) ) {
		const file = path.join( dir, rel );
		await mkdir( path.dirname( file ), { recursive: true } );
		const data = typeof content === 'string' || Buffer.isBuffer( content )
			? content
			: JSON.stringify( content, null, '\t' );
		await writeFile( file, data );
	}
}

export async function cleanupProjects() {
	await Promise.all( temps.splice( 0 ).map( dir => rm( dir, { recursive: true, force: true } ) ) );
}

/** Run the CLI to completion in `cwd` with the given arguments. */
export function runBuilder( cwd, args = [], { timeout = 60000 } = {} ) {
	return new Promise( ( resolve, reject ) => {
		const child = spawn( process.execPath, [ BIN, ...args ], { cwd, env: { ...process.env, NO_COLOR: '1', MASTER_BUILDER_NOTIFICATIONS: '0' } } );
		let output = '';
		child.stdout.on( 'data', d => output += d );
		child.stderr.on( 'data', d => output += d );
		const timer = setTimeout( () => {
			child.kill();
			reject( new Error( `master-builder ${args.join( ' ' )} timed out:\n${output}` ) );
		}, timeout );
		child.on( 'close', code => {
			clearTimeout( timer );
			resolve( { code, output } );
		} );
	} );
}

/**
 * Start the CLI in watch mode. Returns the child process and a getter for its
 * output so far. Call `stop()` when done.
 */
export function startBuilder( cwd, args = [] ) {
	const child = spawn( process.execPath, [ BIN, ...args ], { cwd, env: { ...process.env, NO_COLOR: '1', MASTER_BUILDER_NOTIFICATIONS: '0' } } );
	let output = '';
	child.stdout.on( 'data', d => output += d );
	child.stderr.on( 'data', d => output += d );
	const exited = new Promise( resolve => child.on( 'close', resolve ) );
	return {
		child,
		output: () => output,
		async stop() {
			child.kill();
			await exited;
		},
	};
}

/** Start the dev task and wait until the initial build and copy are done. */
export async function startDev( dir, args = [] ) {
	const builder = startBuilder( dir, args );
	try {
		await waitFor( () => exists( dir, 'js/legacy.js' ) && exists( dir, 'css/style.css' ) && exists( dir, 'images/logo.svg' ), { message: `initial build:\n${builder.output()}` } );
		// Give the copy watchers and esbuild contexts a moment to start.
		await sleep( 500 );
	} catch ( e ) {
		await builder.stop();
		throw e;
	}
	return builder;
}

/** Poll until `check()` returns truthy, or throw after `timeout` ms. */
export async function waitFor( check, { timeout = 15000, interval = 100, message = 'condition' } = {} ) {
	const start = Date.now();
	while ( Date.now() - start < timeout ) {
		const result = await check();
		if ( result ) {
			return result;
		}
		await sleep( interval );
	}
	throw new Error( `Timed out waiting for ${message}` );
}

export const sleep = ms => new Promise( resolve => setTimeout( resolve, ms ) );

/** All files below `dir`, as sorted relative POSIX paths. */
export async function listFiles( dir ) {
	if ( ! existsSync( dir ) ) {
		return [];
	}
	const entries = await readdir( dir, { recursive: true, withFileTypes: true } );
	return entries
		.filter( e => e.isFile() )
		.map( e => path.relative( dir, path.join( e.parentPath, e.name ) ).split( path.sep ).join( '/' ) )
		.sort();
}

export const read = ( dir, rel ) => readFile( path.join( dir, rel ), 'utf-8' );

export const exists = ( dir, rel ) => existsSync( path.join( dir, rel ) );

/** Minified esbuild output has (almost) no line breaks. */
export const isMinified = code => code.trim().split( '\n' ).length <= 3;

/** A typical project: ESM + IIFE scripts, SCSS, copied images and a dist package. */
export function baseProject( overrides = {} ) {
	return {
		'.browserslistrc': 'safari 12\n',
		'readme.txt': 'Readme\n',
		'src/js/_shared.js': 'export function hello( s ) { console.log( `Hello ${s}` ); }\n',
		'src/js/entry1.js': "import { hello } from './_shared.js';\nhello( 'entry1' );\n",
		'src/js/entry2.js': "import { hello } from './_shared.js';\nhello( 'entry2' );\n",
		'src/js/legacy.js': "import { hello } from './_shared.js';\nconst name = globalThis.who ?? 'legacy';\nconst run = () => hello( name );\nrun();\n",
		'src/scss/_headings.scss': 'h1 { color: red; }\n',
		'src/scss/style.scss': "@use 'headings';\n.wrap { .inner { user-select: none; } }\n",
		'src/images/logo.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>\n',
		'.master-builder': baseConfig(),
		...overrides,
	};
}

export function baseConfig() {
	return {
		copy: [
			{
				title: 'images',
				sourceFolder: './src/images',
				sourceFiles: [ '**/*.svg' ],
				destinationFolder: './images',
			},
		],
		scripts: {
			files: [
				{
					sourceFolder: './src/js/',
					sourceFiles: [ 'entry1.js', 'entry2.js' ],
					destinationFolder: './js',
					outputName: '[name].js',
					format: 'esm',
				},
				{
					sourceFolder: './src/js/',
					sourceFiles: [ 'legacy.js' ],
					destinationFolder: './js',
					outputName: '[name].js',
				},
			],
			chunkNames: './js/[name]-[hash]',
			cleanFiles: [ './js/*.{js,map}' ],
		},
		styles: {
			files: [
				{
					sourceFolder: './src/scss/',
					sourceFiles: [ 'style.scss' ],
					destinationFolder: './css',
					outputName: '[name].css',
				},
			],
			cleanFiles: [ './css/*.{css,map}' ],
		},
		dist: {
			packageName: 'pkg',
			readmeName: './readme.txt',
			distRoot: './dist',
			files: [
				{ title: 'scripts', sourceFolder: './js', sourceFiles: [ '*.js' ], destinationFolder: '/js' },
				{ title: 'styles', sourceFolder: './css', sourceFiles: [ '*.css' ], destinationFolder: '/css' },
				{ title: 'images', sourceFolder: './images', sourceFiles: [ '**/*' ], destinationFolder: '/images' },
			],
			cleanFiles: [ './dist/**/*' ],
		},
	};
}
