import { config } from '../config.js';
import pkg from '../../package.json' with { type: 'json' };

import colors from 'ansi-colors';
import figlet from 'figlet';

export default function perform() {
	const production = config.env.mode === 'production';
	const mode = production ? 'Production' : 'Development';
	const color = production ? 'red' : 'blue';
	const version = `v${pkg.version}`;

	// Right-align the version with the banner below
	console.log( colors.white( '\n ' + mode + version.padStart( 51, ' ' ) ) );

	// bring out some ASCII art
	console.log( colors[ color ]( figlet.textSync( 'MASTER BUILDER', { font: 'Cybermedium' } ) ) + '\n' );
}
