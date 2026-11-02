import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read=path=>fs.readFileSync(new URL(path,import.meta.url),'utf8');

test('closing has two staggered site-color pseudo-elements, not one black overlay',()=>{
 const css=read('../src/css/timeline.css');
 assert.match(css,/\/\* v39 two-layer inspector wipe \*\//);
 assert.match(css,/\.timeline-flyout::before \{ background:var\(--background\)/);
 assert.match(css,/\.timeline-flyout::after \{ background:var\(--black\)/);
 assert.match(css,/\.timeline-flyout.is-closing::before/);
 assert.match(css,/\.timeline-flyout.is-closing::after/);
});

test('the same window stays displayed until the wipe completes even if not pinned',()=>{
 const js=read('../src/js/modules/timeline.js');
 assert.match(js,/\/\* v39 inspector exit wipe \*\//);
 assert.doesNotMatch(js,/!immediate\s*&&\s*pinned\s*&&\s*!panel.hidden/);
 assert.match(js,/closingTimer=win.setTimeout\(\(\)=>closeImmediately\(restoreFocus\),460\)/);
});

test('the close patch does not remove the inspector before the animated dismissal',()=>{
 const js=read('../src/js/modules/timeline.js');
 assert.match(js,/panel\.classList\.add\('is-closing'\)/);
 assert.match(js,/closeImmediately\(restoreFocus\)/);
 assert.match(js,/if \(immediate\) closeImmediately\(restoreFocus\)/);
});
