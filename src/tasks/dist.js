import { config } from '../config.js';
import { copyFiles } from './copy.js';

import log from 'fancy-log';
import colors from 'ansi-colors';
import cpy from 'cpy';

export default async function perform() {
	const { distRoot, packageName, readmeName } = config.dist;

	// Copy files to package dir
	await copyFiles( config.dist.files, `${distRoot}/packages/${packageName}` );

	// Copy readme file, if set
	if ( ! readmeName ) {
		return;
	}
	const res = await cpy( readmeName, distRoot, {
		// Copy to distRoot itself, not to a subfolder named after the source path
		flat: true,
		// Add package name to filename
		rename: ( source, destination ) => {
			destination.name = `${packageName}-${source.name}`;
		},
	} );
	log( `Copied ${colors.bold( 'readme:' )} ${colors.magenta( res.length )}` );
}
