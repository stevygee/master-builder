// Tests for the bugs in docs/known-issues.md. They are marked `todo`, so they
// run and report but don't fail the suite. Remove `todo` when fixing a bug,
// and move the test to the test file for that area.
//
// No open bugs right now. Add a test like this one:
//
//   it( 'does the right thing', { todo: 'what goes wrong' }, async () => { ... } );
import { after } from 'node:test';

import { cleanupProjects } from './helpers.js';

after( cleanupProjects );
