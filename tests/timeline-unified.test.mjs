import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {layoutTimeline, renderTimeline, validateTimeline} from '../scripts/build-timeline.mjs';
const load = () => JSON.parse(fs.readFileSync(new URL('../src/assets/timeline.json',import.meta.url),'utf8'));

test('all dated and grade-based records occupy one calendar chart', () => {
  const d=load(), h=renderTimeline(d,d.views[0]);
  assert.equal((h.match(/data-axis="calendar"/g)||[]).length,1);
  assert.ok(!h.includes('data-axis="grade"') && !h.includes('data-axis="age"'));
  const chart=layoutTimeline(d,d.views[0]);
  const online=chart.items.find(x=>x.entry.id==='learn-online');
  assert.ok(online && online.start>2018 && online.end<2022);
  assert.ok(online.projected,'grade projection must be declared');
  assert.equal(d.entries.find(e=>e.id==='learn-online').when,'Grades 9–10');
});
test('school ruler shares the coordinate transform and marks reconstructed placement', () => {
  const d=load(), c=layoutTimeline(d,d.views[0]);
  const grade10=c.schoolTicks.find(x=>x.label==='10S');
  assert.ok(grade10);
  assert.equal(grade10.from,'2020-08');
  assert.equal(grade10.to,'2021-08');
  assert.equal(grade10.width,c.unit);
  assert.match(renderTimeline(d,d.views[0]),/approximate.*school|school.*approximate/is);
});
test('grade mapping is optional; absent mapping never guesses a calendar year', () => {
  const d=load(); delete d.schoolCalendar;
  const c=layoutTimeline(d,d.views[0]);
  assert.ok(!c.items.some(x=>x.entry.id==='learn-online'));
  const h=renderTimeline(d,d.views[0]);
  assert.ok(h.includes('Grades 9–10'));
});
test('birth-year-free childhood records stay unplaced rather than being silently dated', () => {
  const d=load(),c=layoutTimeline(d,d.views[0]);
  for(const id of ['glasses','arduino']) assert.ok(!c.items.some(x=>x.entry.id===id));
  assert.ok(c.items.some(x=>x.entry.id==='piano')); // Piano is now an ongoing approximate bar.
  const h=renderTimeline(d,d.views[0]);
  assert.ok(h.includes('Around age eight'));
  assert.ok(h.includes('event-glasses'));
});
test('every visible phase has a named, keyboard-operable target; no detached markers', () => {
  const d=load(),h=renderTimeline(d,d.views[0]);
  for(const [entry,phases] of [['card',['build','finish']],['chemistry',['original','stoichiometry']],['decks',['first-version','fixes','public','instructions','exam-use']]]) {
    for(const phase of phases) assert.match(h,new RegExp(`data-timeline-entry="${entry}"[^>]*data-timeline-phase="${phase}"`));
  }
  assert.ok(!h.includes('timeline-thread'));
  assert.ok(!h.includes('timeline-segment'));
});
test('sparse subject views allocate one row per project without empty category columns', () => {
  const d=load(),c=layoutTimeline(d,d.views.find(v=>v.id==='hardware'));
  assert.ok(c.rows.length>0);
  assert.equal(new Set(c.rows.map(r=>r.entry.id)).size,c.rows.length);
  assert.ok(c.groups.every(g=>g.rows.length>0));
});
test('filters retain the shared calendar for stable horizontal comparison', () => {
  const d=load(),all=layoutTimeline(d,d.views[0]),c=layoutTimeline(d,d.views.find(v=>v.id==='libraries'));
  assert.equal(c.min,all.min);assert.equal(c.max,all.max);
});
test('timeline-only styling uses opaque media framing rather than fading content', () => {
  const css=fs.readFileSync(new URL('../src/css/timeline.css',import.meta.url),'utf8').split('/* 11. CURSOR-PAINTED')[0];
  assert.ok(!/\bopacity\s*:/i.test(css));
  assert.ok(!css.includes('color-mix'));
  assert.match(css,/repeating-linear-gradient/);
  assert.match(css,/OffBit Trial Bold/);
});
test('projection and geometry never rewrite chronology records', () => {
  const d=load(),before=JSON.stringify(d);
  for(const v of d.views) { layoutTimeline(d,v); renderTimeline(d,v); }
  assert.equal(JSON.stringify(d),before);
});
test('school alignment rejects invalid anchors instead of producing bad geometry', () => {
  const d=load();d.schoolCalendar={anchorGrade:10,anchorStart:'bad',firstGrade:4,lastGrade:11};
  assert.throws(()=>validateTimeline(d),/school|anchor/i);
});
