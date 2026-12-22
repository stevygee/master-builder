import { config } from '../config.js';

import log from 'fancy-log';
import colors from 'ansi-colors';
import { glob } from 'glob';
import { zipSync } from 'fflate';
import { readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { deleteAsync } from 'del';

// Already compressed, deflating them again only costs time
const storedExtensions = /\.(png|jpe?g|gif|webp|avif|woff2?|zip|gz|mp3|mp4|webm|pdf)$/i;

// 2310000 → "2.31 MB", like gulp-size did
function formatSize( bytes ) {
	const units = [ 'B', 'kB', 'MB', 'GB' ];
	let i = 0;
	while ( bytes >= 1000 && i < units.length - 1 ) {
		bytes /= 1000;
		i++;
	}
	return ( i === 0 ? bytes : Number( bytes.toPrecision( 3 ) ) ) + ' ' + units[ i ];
}

export default async function perform() {
	const { distRoot, packageName, readmeName } = config.dist;
	const archiveFolder = `${distRoot}/packages`;
	const zipName = `${packageName}.zip`;

	// Collect the package files; paths keep the `<packageName>/` prefix, dotfiles are skipped
	const fileNames = ( await glob( `${packageName}/**/*`, {
		cwd: archiveFolder,
		nodir: true,
		dot: false,
		posix: true,
	} ) ).sort();

	// Compress package dir
	const files = {};
	for ( const f of fileNames ) {
		const filePath = path.join( archiveFolder, f );
		const fileStat = await stat( filePath );

		files[ f ] = [ await readFile( filePath ), {
			level: storedExtensions.test( f ) ? 0 : 6,
			mtime: fileStat.mtime,
			// Unix permissions
			os: 3,
			attrs: ( fileStat.mode & 0xffff ) << 16,
		} ];
	}

	const zipped = zipSync( files );
	await writeFile( path.join( archiveFolder, zipName ), zipped );

	log( `${colors.cyan( 'ZIP file generated:' )} ${colors.blue( zipName )} ${formatSize( zipped.length )}` );

	// Clean everything but the zip, the readme and the bundle analysis from `analyze`
	const keep = [
		distRoot,
		archiveFolder,
		`${archiveFolder}/${zipName}`,
		`${distRoot}/meta-*.json`,
		...( readmeName ? [ `${distRoot}/${packageName}-${path.basename( readmeName )}` ] : [] ),
	];
	const res = await deleteAsync( [
		`${distRoot}/**`,
		`${archiveFolder}/**`,
		...keep.map( p => `!${p}` ),
	] );
	log( `Cleaned ${colors.magenta( res.length )} files` );
}
