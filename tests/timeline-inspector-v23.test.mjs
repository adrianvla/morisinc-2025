import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {timelineAnchorToRoot} from '../src/js/modules/timeline.js';
const css=fs.readFileSync(new URL('../src/css/timeline.css',import.meta.url),'utf8');
const js=fs.readFileSync(new URL('../src/js/modules/timeline.js',import.meta.url),'utf8');

test('inspector lives in timeline coordinate space instead of viewport fixed space',()=>{
 assert.match(css,/\.timeline-view\s*\{[^}]*position\s*:\s*relative/s);
 assert.match(css,/\.timeline-flyout\s*\{[^}]*position\s*:\s*absolute/s);
 assert.doesNotMatch(css,/\.timeline-flyout\s*\{[^}]*position\s*:\s*fixed/s);
 assert.match(js,/root\.appendChild\(panel\)/);
 // Dragging never changes the component's parent or its theme scope.
 assert.doesNotMatch(js,/doc\.body\.appendChild\(panel\)/);
 assert.match(js,/if \(detached && floatingPoint\)/);
});

test('same anchor has stable timeline-relative location during page scroll',()=>{
 const viewportPosition={x:412,y:440};
 const rootRect={left:120,top:230};
 const initial=timelineAnchorToRoot(viewportPosition,rootRect,{dx:16,dy:18});
 const afterVerticalScroll=timelineAnchorToRoot({x:412,y:120},{left:120,top:-90},{dx:16,dy:18});
 assert.deepEqual(initial,afterVerticalScroll);
});

test('horizontal timeline pan moves inspector with the selected bar',()=>{
 const initial=timelineAnchorToRoot({x:650,y:320},{left:60,top:100},{dx:16,dy:18});
 const panned=timelineAnchorToRoot({x:450,y:320},{left:60,top:100},{dx:16,dy:18});
 assert.equal(panned.x-initial.x,-200);
 assert.equal(panned.y,initial.y);
});

test('collage, cursor trail and explicit close remain available',()=>{
 assert.match(js,/timeline-image-trail/);
 assert.match(js,/trailImageList/);
 assert.match(js,/timeline-card-media/);
 assert.match(js,/timeline-close/);
});
