import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {layoutTimeline, renderTimeline, validateTimeline} from '../scripts/build-timeline.mjs';

const load = () => JSON.parse(fs.readFileSync(new URL('../src/assets/timeline.json',import.meta.url),'utf8'));
const find = (data, id) => data.entries.find(e => e.id === id);

test('neuroscience is placed from the September 2024 course, without inventing a later start date', () => {
  const data=load(), e=find(data,'neuroscience');
  assert.equal(e.period?.axis,'calendar');
  assert.equal(e.period?.from,'2024-09');
  assert.equal(e.period?.ongoing,true);
  assert.match(e.when,/September 2024/i);
  assert.match(e.summary,/simulat|morpholog|neuroscien/i);
  assert.match(e.source.note,/December 2024/i);
  assert.ok(layoutTimeline(data,data.views[0]).items.some(i=>i.entry.id==='neuroscience'));
});

test('artificial-agent history separates early 2025 conceptual work from March 2026 mLearn experiments', () => {
  const data=load(), e=find(data,'agents');
  assert.equal(e.phases?.length,2);
  const theory=e.phases.find(p=>p.id==='concept');
  const experiments=e.phases.find(p=>p.id==='mlearn-tests');
  assert.ok(theory && experiments);
  assert.equal(theory.period.from,'2025');
  assert.equal(theory.period.ongoing,true);
  assert.equal(theory.period.approximate,true);
  assert.equal(experiments.period.from,'2026-03');
  assert.equal(experiments.period.ongoing,true);
  assert.match(experiments.note,/mLearn/i);
  const html=renderTimeline(data,data.views[0]);
  assert.match(html,/data-timeline-entry="agents"[^>]*data-timeline-phase="mlearn-tests"/);
});

test('LNC joining, later website and its domain milestone remain distinct in provenance', () => {
  const data=load(), e=find(data,'lnc');
  assert.equal(e.period?.from,'2025-10');
  assert.equal(e.period?.ongoing,true);
  assert.equal(e.period?.intermittent,true);
  assert.match(e.summary,/joined|October 2025/i);
  assert.match(e.source.note,/domain/i);
  assert.match(e.source.note,/2026/);
});

test('age-only childhood events are dated by age without invented calendar birth-year projection', () => {
  const data=load(), view=data.views.find(v=>v.id==='all');
  for (const id of ['glasses','arduino']) {
    const e=find(data,id);
    assert.equal(e.period.axis,'age');
    assert.ok(!e.datetime);
    assert.ok(!layoutTimeline(data,view).items.some(item=>item.entry.id===id));
  }
  assert.equal(find(data,'arduino').period.from,5);
  assert.equal(find(data,'arduino').period.to,6);
  assert.equal(find(data,'glasses').period.at,8);
  assert.equal(find(data,'piano').period.axis,'calendar');
  assert.equal(find(data,'piano').period.approximate,true);
  const html=renderTimeline(data,view);
  assert.doesNotMatch(html,/id="period-ages"|>By age<\/h1>|timeline-unplaced/);
  for (const id of ['glasses','arduino','piano']) assert.match(html,new RegExp(`id="event-${id}"`));
  assert.ok(!html.includes('Start undated'));
});

test('piano and formal pre-college ending remain distinct records, preserving the original training dates', () => {
  const data=load(), piano=find(data,'piano'), precollege=find(data,'precollege');
  assert.match(piano.when,/age five/i);
  assert.equal(precollege.period.from,'2024');
  assert.equal(precollege.period.to,'2025');
  assert.match(precollege.source.note,/academic year|2024–25/i);
  assert.doesNotMatch(precollege.summary+' '+precollege.chartWhen,/examination passed|exam passed/i);
  assert.ok(!/piano (ended|stopped) in 2025/i.test(piano.summary));
});

test('the public timeline has no undated group or undated placeholder labels', () => {
  const data=load();
  assert.ok(!data.groups.some(g=>g.id==='undated'));
  validateTimeline(data);
  for (const view of data.views) {
    const html=renderTimeline(data,view);
    assert.ok(!/start undated|by age \/ undated|date undecoded|date unrecorded/i.test(html),view.id);
  }
});
