import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {renderTimeline,validateTimeline} from '../scripts/build-timeline.mjs';
import {offscreenPhases} from '../src/js/modules/timeline.js';

const root = new URL('../',import.meta.url);
const data = validateTimeline(JSON.parse(readFileSync(new URL('src/assets/timeline.json',root),'utf8')));
const html = () => renderTimeline(data,data.views.find(x=>x.id==='all'));

test('timeline keeps school years in its ruler without a redundant explanation below',()=>{
  const content=html();
  assert.match(content,/class="timeline-school-scale"/);
  assert.doesNotMatch(content,/class="timeline-alignment"|>School-year scale<|The school-year ruler is aligned/);
});

test('age-only records remain available in collapsed text view without an age section below the chart',()=>{
  const content=html();
  assert.doesNotMatch(content,/class="timeline-unplaced"|id="period-ages"|>By age<|These are dated by age/);
  for(const id of ['glasses','arduino','piano']) assert.match(content,new RegExp(`id="event-${id}"`));
  const section=content.slice(content.indexOf('class="timeline-record-list"'));
  for(const id of ['glasses','arduino','piano']) assert.match(section,new RegExp(`id="event-${id}"`));
});

test('global edge controls are absent while the sticky ruler remains',()=>{
  const content=html();
  assert.doesNotMatch(content,/timeline-edge-nav|data-timeline-edge|data-timeline-pan/);
  assert.match(content,/data-timeline-ruler/);
  assert.match(content,/data-timeline-rail-track/);
});

test('continuation cues live inside each timeline row, with no global arrow widgets',()=>{
  const s=html();
  assert.doesNotMatch(s,/timeline-edge-nav|data-timeline-edge|data-timeline-pan/);
  assert.match(s,/data-timeline-row="euler"[^>]*>[\s\S]*?data-timeline-overflow="-1"[\s\S]*?data-timeline-overflow="1"/);
  assert.match(s,/data-timeline-row="decks"[^>]*>[\s\S]*?data-timeline-overflow="-1"[\s\S]*?data-timeline-overflow="1"/);
  const candidates=s.match(/data-timeline-overflow="-1"/g)||[];
  assert.ok(candidates.length>20,'Every dated row supplies its own cue');
  assert.match(s,/data-timeline-rail-track/,'Top transport stays available for panning');
});

test('discovery cues appear for completely unseen phases on each side',()=>{
  const disjoint=[{start:10,end:30},{start:75,end:90}];
  assert.deepEqual(offscreenPhases(disjoint,40,60),{left:0,right:1});
  assert.deepEqual(offscreenPhases([{start:15,end:90}],40,60),{left:-1,right:-1});
  assert.deepEqual(offscreenPhases([{start:40,end:60}],40,60),{left:-1,right:-1});
  assert.deepEqual(offscreenPhases([{start:50,end:50}],40,60),{left:-1,right:-1});
  assert.deepEqual(offscreenPhases([{start:75,end:75}],40,60),{left:-1,right:0});
  assert.deepEqual(offscreenPhases([{start:10,end:10}],40,60),{left:0,right:-1});
});

test('continuation styling is subtle, noninteractive and uses existing theme variables only',()=>{
  const css=readFileSync(new URL('../src/css/timeline.css',import.meta.url),'utf8');
  assert.match(css,/\.timeline-view \.timeline-row-continuation\s*\{/);
  assert.match(css,/pointer-events\s*:\s*none/);
  assert.doesNotMatch(css,/\.timeline-view \.timeline-edge-nav\s*\{/);
  assert.doesNotMatch(css,/(?:#[0-9a-f]{3,8}\b|\brgba?\s*\(|\bhsla?\s*\(|color-mix\s*\()/i);
  const s=html();
  assert.match(s,/data-timeline-overflow="-1"[^>]*aria-hidden="true"/);
  assert.match(s,/data-timeline-overflow="1"[^>]*aria-hidden="true"/);
});

test('crossing bars are visible; points, placement windows and distant segments get discovery cues',()=>{
  const crossing=[{start:10,end:50},{start:50,end:90}];
  assert.deepEqual(offscreenPhases(crossing,40,60),{left:-1,right:-1});
  assert.deepEqual(offscreenPhases([{start:15,end:90}],40,60),{left:-1,right:-1});
  assert.deepEqual(offscreenPhases([{start:10,end:30},{start:75,end:90}],40,60),{left:0,right:1});
  assert.deepEqual(offscreenPhases([{start:10,end:10}],40,60),{left:0,right:-1});
  assert.deepEqual(offscreenPhases([{start:10,end:30,window:true}],40,60),{left:0,right:-1});
  assert.deepEqual(offscreenPhases([{start:40,end:60}],40,60),{left:-1,right:-1});
  const multiple=[{start:0,end:9},{start:12,end:24},{start:44,end:50},{start:72,end:83}];
  assert.deepEqual(offscreenPhases(multiple,40,60),{left:1,right:3});
  assert.deepEqual(offscreenPhases([{start:Number.NaN,end:0}],40,60),{left:-1,right:-1});
});

test('placement windows use seamless background-coloured diagonal cuts with work length separate',()=>{
  const css=readFileSync(new URL('../src/css/timeline.css',import.meta.url),'utf8');
  const windowRule=css.match(/\.timeline-view \.timeline-phase\.is-window \.timeline-phase-surface\s*\{([^}]*)\}/s)?.[1]||'';
  assert.match(windowRule,/var\(--timeline-placement-hatch\)/);
  assert.doesNotMatch(windowRule,/background-size/);
  const material=css.match(/--timeline-placement-hatch:\s*([^;]+);/)?.[1]||'';
  assert.match(material,/repeating-linear-gradient\(-45deg/);
  assert.match(material,/var\(--background\)/);
  assert.match(material,/var\(--(?:primary|black|secondary)\)/);
  const s=html();
  assert.doesNotMatch(s,/class="timeline-phase-caption">Date range<\/span>/);
  // If a date is a window, the mark is its possible placement—not elapsed work.
  const layout=readFileSync(new URL('../scripts/timeline-layout.mjs',import.meta.url),'utf8');
  assert.match(layout,/kind:period\.current\?/);
});
