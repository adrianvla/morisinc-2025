import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {inspectorPosition,trailImageList} from '../src/js/modules/timeline.js';

const css=fs.readFileSync(new URL('../src/css/timeline.css',import.meta.url),'utf8');

test('inspector is positioned adjacent to the click when space permits',()=>{
  const result=inspectorPosition({x:140,y:130},{width:290,height:220},{width:1000,height:740});
  assert.ok(result.x>=150&&result.x<=180,JSON.stringify(result));
  assert.ok(Math.abs(result.y-130)<=36,JSON.stringify(result));
});

test('inspector flips away from the viewport boundaries and stays in view on mobile',()=>{
  const nearRight=inspectorPosition({x:972,y:80},{width:320,height:350},{width:1000,height:740});
  assert.ok(nearRight.x+320<972,JSON.stringify(nearRight));
  const atBottom=inspectorPosition({x:300,y:712},{width:300,height:300},{width:1000,height:740});
  assert.ok(atBottom.y+300<=728,JSON.stringify(atBottom));
  const mobile=inspectorPosition({x:300,y:410},{width:350,height:520},{width:390,height:680});
  assert.ok(mobile.x>=12&&mobile.x+350<=378,JSON.stringify(mobile));
  assert.ok(mobile.y>=12&&mobile.y+520<=668,JSON.stringify(mobile));
});

test('cursor images come only from each project record and preserve order without duplicates',()=>{
  const fake=(items)=>({querySelectorAll:()=>items.map(([src,alt])=>({getAttribute:name=>name==='src'?src:name==='alt'?alt:null}))});
  assert.deepEqual(trailImageList(fake([['/assets/a.webp','first'],['/assets/b.webp','second'],['/assets/a.webp','dupe']])),[
    {src:'/assets/a.webp',alt:'first'}, {src:'/assets/b.webp',alt:'second'}
  ]);
  assert.deepEqual(trailImageList(fake([])),[]);
});

test('CSS establishes a non-intercepting ephemeral trail below the anchored inspector',()=>{
  assert.match(css,/\.timeline-image-trail\s*\{/);
  assert.match(css,/\.timeline-image-trail\s*\{[^}]*pointer-events\s*:\s*none/s);
  assert.match(css,/\.timeline-trail-frame\s*\{/);
  assert.match(css,/prefers-reduced-motion\s*:\s*reduce/);
  assert.match(css,/\.timeline-flyout\s*\{/);
  assert.doesNotMatch(css,/#[0-9a-f]{3,8}\b/i);
});

test('visual archive and project collages remain intact',()=>{
  const build=fs.readFileSync(new URL('../scripts/build-timeline.mjs',import.meta.url),'utf8');
  const media=fs.readFileSync(new URL('../scripts/timeline-media.mjs',import.meta.url),'utf8');
  assert.match(build,/renderVisualArchive\(visible,data\)/);
  assert.match(media,/timeline-media-collage/);
});
