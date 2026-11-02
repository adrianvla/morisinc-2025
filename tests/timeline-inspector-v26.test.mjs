import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const js=fs.readFileSync(new URL('../src/js/modules/timeline.js',import.meta.url),'utf8');
const css=fs.readFileSync(new URL('../src/css/timeline.css',import.meta.url),'utf8');

test('inspector is one stable timeline-owned component, never portalled on drag',()=>{
  assert.doesNotMatch(js,/doc\.body\.appendChild\(panel\)/);
  assert.match(js,/root\.appendChild\(panel\)/);
  assert.match(css,/\.timeline-flyout\.is-detached\s*\{\s*position:\s*absolute/);
});
test('header stays visible; only inspector body scrolls',()=>{
  assert.match(css,/\.timeline-flyout\s*\{[^}]*display:\s*flex[^}]*overflow:\s*hidden/s);
  assert.match(css,/\.timeline-flyout\s+\.timeline-flyout-header\s*\{[^}]*flex:\s*0\s+0\s+auto/s);
  assert.match(css,/\.timeline-flyout\s+\.timeline-flyout-body\s*\{[^}]*overflow-y:\s*auto/s);
});
test('detached panel remains viewport stationary by recomputing root-local coordinates',()=>{
  assert.match(js,/floatingPoint/);
  assert.match(js,/function position\(\)\s*\{[\s\S]*?if\s*\(detached\s*&&\s*floatingPoint\)/);
  assert.match(js,/if\s*\(detached\s*&&\s*panel\.hidden\s*===\s*false\)\s*return/);
});
test('close explicitly clears detached state and drag capture',()=>{
  assert.match(js,/function close\([^)]*\)\s*\{[\s\S]*?releasePointerCapture/);
  assert.match(js,/floatingPoint\s*=\s*null/);
  assert.match(js,/closeButton\.addEventListener\('click',\(\)=>close\(true\)\)/);
});
