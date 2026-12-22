import fs from 'node:fs';

// Arguments: an optional task name, `config=<file>` and `analyze`, in any order
const args = process.argv.slice( 2 );
const configArg = args.find( a => a.startsWith( 'config=' ) );
const taskArg = args.find( a => ! a.startsWith( 'config=' ) && a !== 'analyze' );

/** Whether to print and save the esbuild bundle analysis (build and deploy only). */
export const analyze = args.includes( 'analyze' );

// Task names and the mode they run in
const tasks = {
	development: 'development',
	dev: 'development',
	build: 'production',
	deploy: 'production',
};

/** The task to run: `development`, `build`, `deploy`, or an unknown name (see `taskError`). */
export const taskName = taskArg ?? 'development';

/** Set if the task name is unknown; the task must not run. */
export const taskError = taskName in tasks ? null : `Unknown task "${taskName}". Use development (or no task), build or deploy.`;

/** The config file name, relative to the working directory. */
export const configName = configArg ? configArg.substring( 'config='.length ) : '.master-builder';

/** Whether the config file was named with `config=`. */
export const customConfig = !! configArg;

/** Set if the config file is missing or can't be read; the task must not run. */
export let configError = null;

const configPath = `${process.cwd()}/${configName}`;
let configData = {};
if ( ! fs.existsSync( configPath ) ) {
	configError = `No config file found: ${configName} (in ${process.cwd()})`;
} else {
	try {
		configData = JSON.parse( fs.readFileSync( configPath, 'utf-8' ) );
	} catch ( error ) {
		configError = `Could not read config file ${configName}: ${error.message}`;
	}
}
export const config = configData;

// Set mode
config.env = { mode: tasks[ taskName ] ?? 'development' };

/**
 * Find config entries in the old format, which is no longer supported:
 * script entries without `sourceFolder`, and `styles.sourceFiles`.
 * Returns one message per problem.
 */
export function findLegacyConfig() {
	const problems = [];

	const legacyScripts = ( config.scripts?.files ?? [] ).filter( v => ! ( 'sourceFolder' in v ) );
	if ( legacyScripts.length > 0 ) {
		problems.push( `${legacyScripts.length} entr${legacyScripts.length === 1 ? 'y' : 'ies'} in "scripts.files" without "sourceFolder"` );
	}

	if ( config.styles && 'sourceFiles' in config.styles ) {
		problems.push( '"styles.sourceFiles" (use "styles.files")' );
	}

	return problems;
}

/**
 * Find missing settings that the task needs. Returns one message per problem.
 */
export function findMissingConfig() {
	const problems = [];

	if ( config.env.mode === 'production' ) {
		if ( ! config.dist ) {
			problems.push( `"dist" is required for ${taskName}` );
		} else {
			for ( const key of [ 'distRoot', 'packageName' ] ) {
				if ( ! config.dist[ key ] ) {
					problems.push( `"dist.${key}" is required for ${taskName}` );
				}
			}
		}
	}

	return problems;
}
