import { config, configName, customConfig, configError, taskError, analyze, findLegacyConfig, findMissingConfig } from './config.js';
import { logError, logFailure } from './util.js';

import init from './tasks/init.js';
import clean from './tasks/clean.js';
import copy from './tasks/copy.js';
import scriptsStyles from './tasks/esbuild.js';
import dist from './tasks/dist.js';
import compress from './tasks/compress.js';

import log from 'fancy-log';
import colors from 'ansi-colors';

const steps = [
	() => scriptsStyles( 'esm' ),
	() => scriptsStyles( 'iife' ),
	() => copy(),
];

/** Thrown when the errors were already logged. */
class TaskFailed extends Error {}

/** Run scripts, styles and copy in parallel; throw after all have finished if any failed. */
async function runScriptsStylesCopyInParallel() {
	const results = await Promise.allSettled( steps.map( step => step() ) );
	const failed = results.filter( r => r.status === 'rejected' );
	if ( failed.length > 0 ) {
		failed.forEach( r => logError( r.reason ) );
		throw new TaskFailed();
	}
}

/** Run scripts, styles and copy one after another. Errors are logged, so watching goes on. */
async function runScriptsStylesCopyInSeries() {
	for ( const step of steps ) {
		try {
			await step();
		} catch ( error ) {
			logError( error );
		}
	}
}

/** Log problems with the config in red. */
function logProblems( heading, problems ) {
	logFailure( heading );
	for ( const problem of problems ) {
		log( colors.red( `  - ${problem}` ) );
	}
}

/**
 * Stop before cleaning if the task or config is unusable, so existing output
 * is kept. Returns false if the task should not run.
 */
function checkConfig() {
	if ( taskError ) {
		logFailure( taskError );
		return false;
	}

	if ( configError ) {
		logFailure( configError );
		if ( ! customConfig ) {
			log( colors.red( 'Create a .master-builder config file, or name one with config=<file>. See .master-builder-wordpress-example in the master-builder package for an example.' ) );
		}
		return false;
	}

	const legacy = findLegacyConfig();
	if ( legacy.length > 0 ) {
		logProblems( 'This config format is no longer supported:', legacy );
		log( colors.red( 'Use "sourceFolder", "sourceFiles", "destinationFolder" and "outputName" in "scripts.files" and "styles.files".' ) );
		log( colors.red( 'See .master-builder-wordpress-example in the master-builder package for an example.' ) );
		return false;
	}

	const missing = findMissingConfig();
	if ( missing.length > 0 ) {
		logProblems( `The config file ${configName} is incomplete:`, missing );
		return false;
	}

	return true;
}

export async function performTask( taskName ) {
	await init();
	if ( customConfig && ! configError ) {
		log( `Using config file: ${configName}` );
	}
	if ( ! checkConfig() ) {
		process.exitCode = 1;
		return;
	}
	if ( analyze && config.env.mode !== 'production' ) {
		log( colors.yellow( '"analyze" only works with build and deploy, ignored.' ) );
	}

	try {
		await clean();
		if ( config.env.mode === 'production' ) {
			await runScriptsStylesCopyInParallel();
			await dist();
			if ( taskName === 'deploy' ) {
				await compress();
			}
		} else {
			await runScriptsStylesCopyInSeries();
		}
	} catch ( error ) {
		if ( ! ( error instanceof TaskFailed ) ) {
			logError( error );
		}
		logFailure( `${taskName} failed.` );
		process.exitCode = 1;
	}
}
