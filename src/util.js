import path from 'node:path';

import log from 'fancy-log';
import colors from 'ansi-colors';

/** Log a message in bold red. */
export function logFailure( message ) {
	log( colors.bold( colors.red( message ) ) );
}

/** Log an error from a task. esbuild has already printed its own errors. */
export function logError( error ) {
	if ( Array.isArray( error?.errors ) && error.errors.length > 0 ) {
		return;
	}
	logFailure( `${error?.name ?? 'Error'}: ${error?.message ?? error}` );
}

/** Use / on all platforms, like glob patterns. */
export const toPosix = p => p.split( path.sep ).join( '/' );
