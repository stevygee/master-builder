import { config } from '../config.js';
import { logError, toPosix } from '../util.js';

import log from 'fancy-log';
import colors from 'ansi-colors';

import cpy from 'cpy';
import { hasMagic } from 'glob';
import path from 'node:path';
import { watch, existsSync } from 'node:fs';
import { stat, rm, rmdir, readdir } from 'node:fs/promises';

/**
 * Copy the files of each entry, keeping their paths below `sourceFolder`.
 * Options: `include( absolutePath )` limits which files are copied; `warn`
 * logs entries whose sourceFolder or explicitly named files are missing.
 */
export async function copyFiles( files, destinationPathPrefix = '', { include, warn = false } = {} ) {
	if ( ! files ) {
		return;
	}

	await Promise.all( files.map( async (v) => {
		const destinationFolder = path.resolve( path.join( destinationPathPrefix, v.destinationFolder ) );

		if ( ! existsSync( v.sourceFolder ) ) {
			if ( warn ) {
				const restart = config.env.mode === 'development' ? ' It is not watched: restart after creating it.' : '';
				log( colors.yellow( `Skipped ${colors.bold( `${v.title}:` )} folder ${v.sourceFolder} not found.${restart}` ) );
			}
			return;
		}

		// cpy throws for a missing explicit file (not a glob), skip those like cpy 8 did
		const isMissing = f => ! f.startsWith( '!' ) && ! hasMagic( f ) && ! existsSync( path.resolve( v.sourceFolder, f ) );
		const missing = v.sourceFiles.filter( isMissing );
		if ( warn && missing.length > 0 ) {
			log( colors.yellow( `Skipped ${colors.bold( `${v.title}:` )} ${missing.join( ', ' )} not found in ${v.sourceFolder}` ) );
		}
		const sourceFiles = v.sourceFiles.filter( f => ! isMissing( f ) );
		if ( sourceFiles.length < 1 ) {
			return;
		}

		const res = await cpy( sourceFiles, destinationFolder, {
			filter: file => include ? include( file.path ) : true,
			cwd: v.sourceFolder,
			// keep paths relative to cwd, including the folders before a glob (like the old `parents: true`)
			base: 'cwd',
		} );
		if ( res.length > 0 ) {
			log( `Copied ${colors.bold( `${v.title}:` )} ${colors.magenta( res.length )}` );
		}
	} ) );
}

/**
 * Whether `file` (relative to the entry's sourceFolder) matches the entry's
 * sourceFiles: at least one pattern and no `!` pattern.
 */
function matchesEntry( v, file ) {
	const normalize = p => p.replace( /^\.\//, '' );
	const negated = v.sourceFiles.filter( f => f.startsWith( '!' ) ).map( f => normalize( f.substring( 1 ) ) );
	const positive = v.sourceFiles.filter( f => ! f.startsWith( '!' ) ).map( normalize );
	return positive.some( p => path.matchesGlob( file, p ) ) && ! negated.some( p => path.matchesGlob( file, p ) );
}

/**
 * A source folder was deleted or moved away: delete the copies of its
 * matching files, then the folders left empty. Other files are kept.
 */
async function deleteCopiedFolder( v, folder, destination ) {
	const entries = await readdir( destination, { recursive: true, withFileTypes: true } );
	let deleted = 0;
	const folders = [ destination ];

	// A copy's path relative to the destination folder, and whether its source still exists
	const destinationRoot = path.resolve( v.destinationFolder );
	const relativeToRoot = absolute => toPosix( path.relative( destinationRoot, absolute ) );
	const sourceExists = rel => existsSync( path.resolve( v.sourceFolder, rel ) );

	for ( const e of entries ) {
		const absolute = path.join( e.parentPath, e.name );
		if ( e.isDirectory() ) {
			folders.push( absolute );
			continue;
		}
		const rel = relativeToRoot( absolute );
		if ( matchesEntry( v, rel ) && ! sourceExists( rel ) ) {
			await rm( absolute, { force: true } );
			deleted++;
		}
	}

	// Deepest first, so parents are empty by the time they come up
	folders.sort( ( a, b ) => b.length - a.length );
	for ( const f of folders ) {
		if ( sourceExists( relativeToRoot( f ) ) ) {
			continue;
		}
		// Fails if the folder isn't empty, which keeps it
		await rmdir( f ).catch( () => {} );
	}

	if ( deleted > 0 ) {
		log( `Deleted ${colors.bold( `${v.title}:` )} ${colors.magenta( deleted )} in ${colors.magenta( folder )}` );
	}
}

/** Copy a changed file or folder of one copy entry, or delete its copies if it was deleted. */
async function syncFile( v, filename ) {
	const filepath = path.resolve( v.sourceFolder, filename );
	const stats = await stat( filepath ).catch( () => null );

	if ( stats?.isDirectory() ) {
		// A folder moved in is reported once, without its files: copy them all
		await copyFiles( [ v ], '', { include: file => file.startsWith( filepath + path.sep ) } );
		return;
	}

	if ( stats ) {
		// Copy only the changed file
		await copyFiles( [ v ], '', { include: file => file === filepath } );
		return;
	}

	// Deleted: delete its copy, if there is one
	const destination = path.resolve( v.destinationFolder, filename );
	const destinationStats = await stat( destination ).catch( () => null );
	if ( destinationStats?.isDirectory() ) {
		await deleteCopiedFolder( v, filename, destination );
	} else if ( destinationStats && matchesEntry( v, filename ) ) {
		await rm( destination, { force: true } );
		log( `Deleted ${colors.bold( `${v.title}:` )} ${colors.magenta( filename )}` );
	}
}

export default async function perform() {
	if ( ! config.copy ) {
		return;
	}

	if ( config.env.mode !== 'development' ) {
		await copyFiles( config.copy, '', { warn: true } );
		return;
	}

	// In development, log errors and watch anyway
	await copyFiles( config.copy, '', { warn: true } ).catch( logError );

	// Watch folders, including subfolders
	for ( const v of config.copy ) {
		if ( ! existsSync( v.sourceFolder ) ) {
			continue;
		}
		watch( v.sourceFolder, { recursive: true }, ( eventType, filename ) => {
			// Only process events containing a filename
			if ( ! filename ) {
				return;
			}
			// Use / on all platforms, like the sourceFiles patterns
			filename = toPosix( filename );
			log( `File changed: ${colors.magenta( filename )}` );
			syncFile( v, filename ).catch( logError );
		} );
	}
}
