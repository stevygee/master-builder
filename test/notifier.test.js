import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { notifierPlugin } from '../src/notifier.js';

/** A stand-in for esbuild's plugin build object; `end( n )` finishes a build with n errors. */
function fakeBuild( plugin ) {
	let onEnd;
	plugin.setup( { onEnd: callback => onEnd = callback } );
	return {
		end: ( errorCount = 0 ) => onEnd?.( { errors: Array.from( { length: errorCount }, ( _, i ) => ( { text: `error ${i}` } ) ) } ),
	};
}

describe( 'notifications', () => {
	it( 'reports the first error, then the recovery', () => {
		const sent = [];
		const build = fakeBuild( notifierPlugin( { notify: n => sent.push( n ), enabled: true } ) );

		build.end( 0 );
		build.end( 2 );
		build.end( 0 );
		build.end( 0 );

		assert.deepEqual( sent.map( n => n.message ), [ 'error 0', 'Compiled Successfully!!' ] );
	} );

	it( "doesn't report a failing build as fixed when another build passes", () => {
		const sent = [];
		const notify = n => sent.push( n );
		const esm = fakeBuild( notifierPlugin( { notify, enabled: true } ) );
		const iife = fakeBuild( notifierPlugin( { notify, enabled: true } ) );

		esm.end( 1 );
		iife.end( 0 );
		assert.deepEqual( sent.map( n => n.message ), [ 'error 0' ] );

		esm.end( 0 );
		assert.deepEqual( sent.map( n => n.message ), [ 'error 0', 'Compiled Successfully!!' ] );
	} );

	it( 'sends nothing when turned off', () => {
		const sent = [];
		const build = fakeBuild( notifierPlugin( { notify: n => sent.push( n ), enabled: false } ) );
		build.end( 1 );
		build.end( 0 );
		assert.deepEqual( sent, [] );
	} );
} );
