import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {layoutTimeline,renderTimeline} from '../scripts/build-timeline.mjs';
const data=()=>JSON.parse(fs.readFileSync(new URL('../src/assets/timeline.json',import.meta.url),'utf8'));

test('one chronological horizontal axis and one row per calendar-dated record',()=>{
  const d=data(),c=layoutTimeline(d,d.views[0]);
  assert.equal(c.orientation,'horizontal');
  assert.equal(c.rows.length,51); // Piano is now explicitly projected as a long-running, approximate calendar activity.
  assert.equal(new Set(c.rows.map(r=>r.entry.id)).size,c.rows.length);
  assert.equal(c.groups.flatMap(g=>g.rows).length,c.rows.length);
});
test('years increase left-to-right at constant spacing',()=>{
  const d=data(),c=layoutTimeline(d,d.views[0]);
  for(let i=1;i<c.ticks.length;i++) {
    assert.equal(c.ticks[i].value-c.ticks[i-1].value,1);
    assert.ok(Math.abs(c.ticks[i].left-c.ticks[i-1].left-c.unit)<1e-7);
  }
  const e=c.rows.find(r=>r.entry.id==='euler');
  assert.ok(Math.abs(e.segments[0].width-5*c.unit)<1e-7);
});
test('all phases of a project stay in one labelled row',()=>{
  const d=data(),c=layoutTimeline(d,d.views[0]),h=renderTimeline(d,d.views[0]);
  for(const id of ['decks','card','chemistry','agents']) {
    assert.equal(c.rows.filter(r=>r.entry.id===id).length,1);
    const row=c.rows.find(r=>r.entry.id===id);
    assert.equal(row.segments.length,d.entries.find(e=>e.id===id).phases.length);
    assert.equal((h.match(new RegExp(`data-timeline-row="${id}"`,'g'))||[]).length,1);
  }
});
test('overlapping use and work phases allocate separate subtracks within a row',()=>{
  const d=data(),c=layoutTimeline(d,d.views[0]),r=c.rows.find(r=>r.entry.id==='decks');
  assert.ok(r.trackCount>=2);
  for(let i=0;i<r.segments.length;i++)for(let j=i+1;j<r.segments.length;j++) {
    const a=r.segments[i],b=r.segments[j];
    if(a.end>=b.start&&b.end>=a.start)assert.notEqual(a.track,b.track);
  }
});
test('discontinuous Chemistry work retains an empty two-year gap in the same row',()=>{
  const d=data(),c=layoutTimeline(d,d.views[0]),r=c.rows.find(r=>r.entry.id==='chemistry');
  const a=r.segments.find(s=>s.phase.id==='original'),b=r.segments.find(s=>s.phase.id==='stoichiometry');
  assert.ok(b.left-a.left-a.width>2*c.unit);
  assert.equal(a.track,b.track);
  assert.equal(r.segments.length,2);
});
test('school ruler uses the exact same horizontal projection as project dates',()=>{
  const d=data(),c=layoutTimeline(d,d.views[0]),g=c.schoolTicks.find(t=>t.label==='10S');
  assert.ok(g);
  assert.ok(Math.abs(g.width-c.unit)<1e-7);
  assert.ok(Math.abs(g.left-((2020+7/12)-c.min)*c.unit)<1e-7);
});
test('milestones stay zero-duration points; known-week work uses bounded placement',()=>{
  const d=data(),c=layoutTimeline(d,d.views[0]);
  const milestone=c.rows.find(r=>r.entry.id==='blender-city').segments[0];
  const clock=c.rows.find(r=>r.entry.id==='clock').segments[0];
  assert.equal(milestone.kind,'point');assert.equal(milestone.width,0);
  assert.equal(clock.kind,'window');assert.ok(clock.width>0);
  const h=renderTimeline(d,d.views[0]);
  assert.match(h,/data-timeline-placement="clock"/);
  assert.match(h,/<button[^>]*class="[^"]*timeline-phase[^"]*is-moment[^>]*data-timeline-entry="blender-city"/);
});
test('row labels remain horizontal and are not constrained to abbreviated chart titles',()=>{
  const d=data(),h=renderTimeline(d,d.views[0]);
  assert.match(h,/data-orientation="horizontal"/);
  assert.ok(h.includes('Electronic business card'));
  assert.ok(!h.includes('timeline-arc'));
  const css=fs.readFileSync(new URL('../src/css/timeline.css',import.meta.url),'utf8');
  assert.ok(!/writing-mode\s*:\s*vertical/.test(css));
});
test('occupied subject headings, rather than horizontal year ticks, populate the page TOC',()=>{
  const d=data(),h=renderTimeline(d,d.views[0]);
  assert.match(h,/<h1[^>]*id="timeline-group-software"/);
  assert.ok(!/<h1[^>]*class="timeline-tick"/.test(h));
  const c=layoutTimeline(d,d.views.find(v=>v.id==='hardware'));
  assert.ok(c.groups.every(g=>g.rows.length));
});
test('the horizontal chart has fit/detail scale and explicit date-navigation controls',()=>{
  const d=data(),h=renderTimeline(d,d.views[0]);
  for(const scale of ['fit','year','month'])assert.ok(h.includes(`data-timeline-scale="${scale}"`));
  assert.ok(h.includes('data-timeline-recent'));
  assert.ok(h.includes('data-timeline-ruler'));
});
test('phase material styling uses theme colours only, without opacity or invented palettes',()=>{
  const css=fs.readFileSync(new URL('../src/css/timeline.css',import.meta.url),'utf8').split('/* 11. CURSOR-PAINTED')[0];
  assert.ok(!/(?:#[0-9a-f]{3,8}\b|\brgba?\s*\(|\bhsla?\s*\(|color-mix\s*\(|\bopacity\s*:)/i.test(css));
  assert.ok(css.includes('var(--primary)')&&css.includes('var(--secondary)'));
  assert.match(css,/repeating-linear-gradient/);
});
test('same calendar range is shared between filters, without inventing childhood years',()=>{
  const d=data(),c=layoutTimeline(d,d.views[0]);
  for(const v of d.views) {
    const f=layoutTimeline(d,v);
    if(f){assert.equal(f.min,c.min);assert.equal(f.max,c.max);}
  }
  for(const id of ['arduino','glasses'])assert.ok(!c.rows.some(r=>r.entry.id===id));
  assert.ok(c.rows.some(r=>r.entry.id==='piano')); // User-requested approximate calendar projection.
});
test('calendar and group layout never mutate original records or approved dates',()=>{
  const d=data(),before=JSON.stringify(d);
  for(const v of d.views){layoutTimeline(d,v);renderTimeline(d,v);}
  assert.equal(JSON.stringify(d),before);
});
