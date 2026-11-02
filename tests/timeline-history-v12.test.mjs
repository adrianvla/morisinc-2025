import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { validateTimeline, renderTimeline } from '../scripts/build-timeline.mjs';

const data = () => JSON.parse(fs.readFileSync(new URL('../src/assets/timeline.json',import.meta.url),'utf8'));
const entry = (items, id) => {
  const found=items.entries.find(e=>e.id===id);
  assert.ok(found, `Missing timeline entry: ${id}`);
  return found;
};

test('two distinct summers of physics simulation; earlier Lua/drone project was scrapped', () => {
  const d=data(), first=entry(d,'sim-drone-2023'), second=entry(d,'sim');
  assert.match(first.summary,/lua/i);
  assert.match(first.summary,/drone/i);
  assert.match(first.summary,/scrapp|abandon|unfinished|bug/i);
  assert.match(first.when,/2023/);
  assert.match(second.when,/2024/);
  assert.equal(first.period.axis,'calendar');
  assert.equal(second.period.axis,'calendar');
  assert.notEqual(first.period.from,second.period.from);
});

test('graphics experiments begin in April 2025 and continue through multiple implementations',()=>{
  const d=data(), e=entry(d,'voxel');
  assert.equal(e.period.from,'2025-04');
  assert.equal(e.period.ongoing,true);
  assert.match(e.summary,/NEON|ARM|SIMD/i);
  assert.match(e.summary,/render|ray trac/i);
  assert.match(e.source.note,/June 2025/i);
});

test('2025 website uses observed first build dates, separate from earlier discarded design',()=>{
  const e=entry(data(),'site-2025');
  assert.equal(e.period.from,'2025-07-29');
  assert.equal(e.period.to,'2025-08-17');
  assert.match(e.source.note,/discarded|abandoned|earlier/i);
});

test('confirmed period details are accurately represented without invented dates',()=>{
  const d=data();
  assert.match(entry(d,'medit').when,/one month|month/i);
  assert.equal(entry(d,'medit').period.approximate,true);
  assert.equal(entry(d,'xwatch').period.from,'2019-05');
  assert.equal(entry(d,'xwatch').period.to,'2019-07');
  assert.match(entry(d,'site-2022').when,/June.*July 2022/i);
  assert.match(entry(d,'subtitles').when,/two weeks|2 weeks/i);
  assert.match(entry(d,'triangles').when,/two weeks|2 weeks/i);
  assert.match(entry(d,'cpu-2023').source.note,/spring holiday|spring break/i);
});

test('2022 internship uses confirmed calendar dates and hackahealth spans three days',()=>{
  const d=data(), e=entry(d,'logitech-ai'), h=entry(d,'hackahealth');
  assert.equal(e.period.from,'2022-05-05');
  assert.equal(e.period.to,'2022-05-14'); // exclusive upper bound; last working day May 13
  assert.match(e.source.note,/6.*9|9.*6/);
  assert.match(h.when,/three days|3 days/i);
});

test('applied artificial-agent research continues after March 2026 instead of being a point',()=>{
  const d=data(),e=entry(d,'agents'), applied=e.phases.find(p=>p.id==='mlearn-tests');
  assert.equal(applied.period.from,'2026-03');
  assert.equal(applied.period.ongoing,true);
  assert.match(applied.when,/ongoing|present/i);
});

test('historical data is valid and generated routes include both physics generations',()=>{
  const d=validateTimeline(data());
  const html=renderTimeline(d,d.views.find(v=>v.id==='all'));
  assert.match(html, /data-timeline-entry="sim-drone-2023"/);
  assert.match(html, /data-timeline-entry="sim"/);
});

test('GitHub upload dates do not silently replace author-confirmed build periods',()=>{
  const d=data(), clock=entry(d,'clock'), card=entry(d,'card'), geo=entry(d,'geo');
  assert.equal(clock.period.from,'2025-08');
  assert.equal(clock.period.to,'2025-09');
  assert.deepEqual(clock.period.activeDuration,{unit:'weeks',value:1});
  assert.match(clock.source.note,/8 August 2025/);
  assert.match(clock.source.note,/does not establish/i);
  assert.equal(card.phases.find(p=>p.id==='finish').period.from,'2026-07');
  assert.deepEqual(card.phases.find(p=>p.id==='finish').period.activeDuration,{unit:'days',value:2});
  assert.match(card.source.note,/August 2026/);
  assert.match(card.source.note,/not silently/i);
  assert.match(geo.when,/July 2022/);
  assert.match(geo.source.note,/upload.*rather than proving/i);
});
