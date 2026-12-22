import { config } from '../config.js';

import log from 'fancy-log';
import colors from 'ansi-colors';
import { deleteAsync } from 'del';

export default async function perform() {
	// Collect the paths to clean from the other tasks and delete them in one go
	const paths = [ 'scripts', 'styles', 'dist' ].flatMap( task => config[ task ]?.cleanFiles ?? [] );
	const res = await deleteAsync( paths );
	log( `Cleaned ${colors.magenta( res.length )} files` );
}
