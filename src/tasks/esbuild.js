import { config, analyze } from '../config.js';
import { notifierPlugin } from '../notifier.js';
import { toPosix } from '../util.js';

import { glob } from 'glob';
import path from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
import log from 'fancy-log';
import colors from 'ansi-colors';

import * as esbuild from 'esbuild';
import { sassPlugin } from 'esbuild-sass-plugin';

import postcss from 'postcss';
import autoprefixer from 'autoprefixer';
import postcssPresetEnv from 'postcss-preset-env';

import browserslist from 'browserslist';
import {
	esbuildPluginBrowserslist,
	resolveToEsbuildTarget,
} from 'esbuild-plugin-browserslist';

/**
 * Print esbuild's size report and save the metafile to
 * `<distRoot>/meta-<format>.json`, for https://esbuild.github.io/analyze/
 */
async function reportAnalysis( metafile, scriptsFormat ) {
	const title = scriptsFormat === 'esm' ? 'ES module scripts and styles' : 'other scripts';
	const file = path.join( config.dist.distRoot, `meta-${scriptsFormat}.json` );
	await mkdir( config.dist.distRoot, { recursive: true } );
	await writeFile( file, JSON.stringify( metafile ) );
	log( `${colors.cyan( `Bundle analysis (${title}):` )}\n${await esbuild.analyzeMetafile( metafile )}\nSaved ${colors.blue( file )}, open it in https://esbuild.github.io/analyze/` );
}

/** `blocks.v1/[name].js` → `blocks.v1/[name]`; dots in folder names are kept. */
const stripExtension = p => p.slice( 0, p.length - path.posix.extname( p ).length );

const isObject = v => v !== null && typeof v === 'object' && ! Array.isArray( v );

/**
 * Apply `esbuild.settings` from the config: objects (loader, define, alias…)
 * are merged by key, plugins are added after the built-in ones, and all other
 * values replace the defaults.
 */
export function mergeSettings( defaults, overrides ) {
	const merged = { ...defaults };
	for ( const [ key, value ] of Object.entries( overrides ) ) {
		if ( key === 'plugins' && Array.isArray( value ) ) {
			merged.plugins = [ ...( defaults.plugins ?? [] ), ...value ];
		} else if ( isObject( value ) && isObject( defaults[ key ] ) ) {
			merged[ key ] = { ...defaults[ key ], ...value };
		} else {
			merged[ key ] = value;
		}
	}
	return merged;
}

/**
 * The entry points of one pass: ES-module scripts and all styles for `esm`,
 * the other scripts for `iife`.
 */
async function collectEntryPoints( scriptsFormat ) {
	const esm = scriptsFormat === 'esm';
	const entries = [
		...( config.scripts?.files ?? [] ).filter( v => ( v.format === 'esm' ) === esm ),
		...( esm ? config.styles?.files ?? [] : [] ),
	];

	const entryPoints = [];
	for ( const v of entries ) {
		const outputPattern = stripExtension( v.outputName );
		// sourceFolder works with or without a trailing /
		const sourceFolder = path.posix.normalize( toPosix( v.sourceFolder ) );

		for ( const sourceFile of v.sourceFiles ) {
			for ( const f of await glob( path.posix.join( sourceFolder, sourceFile ), { posix: true } ) ) {
				// Path below sourceFolder, without extension, in the output pattern and folder
				const name = stripExtension( path.posix.relative( sourceFolder, f ) );
				entryPoints.push( { in: f, out: `${v.destinationFolder}/${outputPattern.replace( '[name]', name )}` } );
			}
		}
	}
	return entryPoints;
}

/** Build (or, in development, watch) one pass: `esm` or `iife`. */
export default async function perform( scriptsFormat ) {
	const entryPoints = await collectEntryPoints( scriptsFormat );
	if ( entryPoints.length < 1 ) {
		return;
	}

	let settings = {
		entryPoints,
		bundle: true,
		splitting: scriptsFormat === 'esm' && !! config.scripts?.chunkNames,
		chunkNames: config.scripts?.chunkNames ?? './js/[name]-[hash]',
		write: true,
		minify: config.env.mode === 'production',
		sourcemap: config.env.mode === 'development',
		format: scriptsFormat === 'esm' ? 'esm' : 'iife',
		loader: {
			'.js': 'jsx',
		},
		external: [ '*.gif', '*.jpeg', '*.jpg', '*.png', '*.webp', '*.svg', '*.woff2', '*.woff' ],
		logLevel: 'info',
		outdir: './',
		plugins: [
			// Targets come from browserslist, unless esbuild.settings sets `target`
			...( config.esbuild?.settings?.target ? [] : [ esbuildPluginBrowserslist( browserslist(), {
				printUnknownTargets: false,
			} ) ] ),
			sassPlugin( {
				embedded: true,
				//type: 'local-css',
				async transform( source, resolveDir, filePath ) {
					const { css } = await postcss( [
						autoprefixer,
						postcssPresetEnv( { stage: 0 } ),
					] ).process( source, {
						// The file itself, not its folder: source map paths are relative
						// to `to`, and esbuild reads them relative to the .scss file
						from: filePath,
						to: filePath,
						// Keep the Sass map (inline in `source`) when esbuild writes maps;
						// `settings` is read when the transform runs, after the overrides
						map: settings.sourcemap ? { inline: true, sourcesContent: true } : false,
					} );
					return css;
				},
			} ),
			notifierPlugin(),
		],
	};

	// Apply overrides to settings
	settings = mergeSettings( settings, config.esbuild?.settings ?? {} );

	if ( config.env.mode === 'development' ) {
		const ctx = await esbuild.context( settings );
		await ctx.watch();
	} else {
		if ( analyze ) {
			settings.metafile = true;
		}
		const result = await esbuild.build( settings );
		if ( analyze ) {
			await reportAnalysis( result.metafile, scriptsFormat );
		}
	}
}
