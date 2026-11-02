import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as Builder from '../scripts/build-timeline.mjs';
import * as Timeline from '../src/js/modules/timeline.js';

const data=JSON.parse(fs.readFileSync(new URL('../src/assets/timeline.json',import.meta.url),'utf8'));
const html=Builder.renderTimeline(data,data.views[0]);
const css=fs.readFileSync(new URL('../src/css/timeline.css',import.meta.url),'utf8');
const runtime=fs.readFileSync(new URL('../src/js/modules/timeline.js',import.meta.url),'utf8');

test('only the project name is a direct project link; the date and bars still inspect',()=>{
  const row=html.slice(html.indexOf('data-timeline-row="subtitles"'),html.indexOf('data-timeline-row="subtitles"')+1300);
  assert.match(row,/<a\b[^>]*href="\/project\?Intelligent-Subtitles"[^>]*class="timeline-row-title timeline-row-title-link"[^>]*>Intelligent Subtitles<\/a>/);
  assert.match(row,/<button\b[^>]*class="timeline-row-inspect timeline-row-date"[^>]*data-timeline-entry="subtitles"/);
  assert.match(row,/<button\b[^>]*class="timeline-placement-slider/);
  assert.doesNotMatch(row,/<button[^>]*>[^<]*<a\b/);
  const withoutLink=html.slice(html.indexOf('data-timeline-row="sim-drone-2023"'),html.indexOf('data-timeline-row="sim-drone-2023"')+500);
  assert.match(withoutLink,/<button\b[^>]*class="timeline-row-label"/);
});

test('project URL chooses the Read route, otherwise a real project destination, never an unrelated tutorial',()=>{
  const by=id=>data.entries.find(e=>e.id===id);
  assert.equal(typeof Builder.primaryProjectHref,'function');
  assert.equal(Builder.primaryProjectHref(by('subtitles')),'/project?Intelligent-Subtitles');
  assert.equal(Builder.primaryProjectHref(by('voxel')),'/project?Simulation');
  assert.equal(Builder.primaryProjectHref(by('triangles')),'https://github.com/adrianvla/fast-filled-triangles');
  assert.equal(Builder.primaryProjectHref(by('sim-drone-2023')),null);
});

test('the inspector header itself has the primary link, so visitors need not scroll to Read',()=>{
  assert.match(runtime,/timeline-flyout-title-link/);
  assert.match(runtime,/querySelector\('\.timeline-card-heading a'\)/);
});

test('only project-title links use outlined hollow hover; unrelated labels are not links',()=>{
  assert.match(css,/\.timeline-row-title-link:is\(:hover,:focus-visible\)/);
  assert.match(css,/\.timeline-flyout-title-link:is\(:hover,:focus-visible\)/);
  assert.match(css,/-webkit-text-stroke:\s*1px\s+var\(--black\)/);
  assert.match(css,/\.timeline-flyout\.is-detached\s*\{[^}]*position:\s*absolute/s);
});

test('dragged inspector position clamps into viewport, including on mobile',()=>{
  assert.equal(typeof Timeline.clampDetachedPanel,'function');
  assert.deepEqual(Timeline.clampDetachedPanel(100,80,320,280,1280,800),{x:100,y:80});
  assert.equal(typeof Timeline.clampDetachedPanel,'function');
  assert.deepEqual(Timeline.clampDetachedPanel(999,-40,320,280,1280,800),{x:952,y:8});
  assert.equal(typeof Timeline.clampDetachedPanel,'function');
  assert.deepEqual(Timeline.clampDetachedPanel(200,600,360,560,390,690),{x:22,y:122});
});

test('drag detaches only after threshold and preserves persistence until explicit close',()=>{
  assert.match(runtime,/setPointerCapture/);
  assert.match(runtime,/timeline-flyout-header/);
  assert.match(runtime,/is-detached/);
  assert.doesNotMatch(runtime,/doc\.body\.appendChild\(panel\)/);
  assert.match(runtime,/if\s*\(detached\s*&&\s*floatingPoint\)/);
});
