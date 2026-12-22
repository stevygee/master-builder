import { config } from './config.js';

import notifier from 'node-notifier';

// Off with `"notifications": false` in the config or MASTER_BUILDER_NOTIFICATIONS=0
const notificationsEnabled = config.notifications !== false && process.env.MASTER_BUILDER_NOTIFICATIONS !== '0';

const send = options => notifier.notify( { 'app-name': 'master-builder', ...options } );

/**
 * An esbuild plugin that sends an OS notification on build errors, and on the
 * first successful build after one. Each build keeps its own state, so a
 * passing build doesn't report another, still failing one as fixed.
 */
export function notifierPlugin( { notify = send, enabled = notificationsEnabled } = {} ) {
	return {
		name: 'master-builder-esbuild-notifier',
		setup( build ) {
			if ( ! enabled ) {
				return;
			}

			let previouslyFailed = false;
			build.onEnd( result => {
				if ( result.errors.length > 0 ) {
					// Don't spam the OS: show the first error only
					notify( {
						title: 'master-builder: Error during esbuild 😓',
						message: result.errors[ 0 ].text,
					} );
					previouslyFailed = true;
				} else if ( previouslyFailed ) {
					notify( {
						title: '🚀 Success!',
						message: 'Compiled Successfully!!',
					} );
					previouslyFailed = false;
				}
			} );
		},
	};
}
