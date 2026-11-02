import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {layoutTimeline,renderTimeline} from '../scripts/build-timeline.mjs';
const data=JSON.parse(fs.readFileSync(new URL('../src/assets/timeline.json',import.meta.url),'utf8'));
const view=data.views.find(v=>v.id==='all');
const record=id=>data.entries.find(e=>e.id===id);
const chart=()=>layoutTimeline(data,view);

test('public timeline never displays implementation or uncertainty boilerplate',()=>{
 const html=renderTimeline(data,view);
 assert.doesNotMatch(html,/start and end supplied|duration not recorded in geometry|recorded month only|recorded year only|date boundaries uncertain|date only — duration not recorded|school-year placement is approximate/i);
 assert.doesNotMatch(html,/data-time-precision=/);
});
test('known month is not equated with an uncertain historical date',()=>{
 for(const id of ['clock','geiger','geo','hackahealth','triangles','lnc']){
  const row=chart().rows.find(x=>x.entry.id===id);
  assert.ok(row,id);
  assert.ok(row.segments.every(s=>!s.approximate),id);
 }
 assert.match(record('geiger').when,/July 2021.*2.3 weeks/i);
});
test('short dates have readable time labels rather than single-letter codes',()=>{
 const html=renderTimeline(data,view);
 for(const label of ['July 2021 · 2–3 weeks','August 2025 · one week','20–22 AUG','20–21 FEB','24 DEC–JAN','DEC–JAN']) assert.ok(html.includes(label),label);
 assert.doesNotMatch(html,/<span class="timeline-moment-symbol">[WFRU?]<\/span>/);
 assert.match(html,/timeline-moment-label/);
});
test('personal timeline avoids irrelevant exams and corrected public school-years',()=>{
 const precollege=record('precollege'),turing=record('turing');
 assert.ok(!/exam passed|examination passed/i.test(precollege.summary+' '+precollege.chartWhen));
 assert.ok(!/provisional|c\. 2023|approximate/i.test(turing.when+' '+turing.chartWhen));
 assert.match(turing.when,/2023.*2025/);
});
test('image-models history distinguishes archive dates and intermittency',()=>{
 const e=record('image-models');
 assert.match(e.summary,/boyman/i);
 assert.match(e.summary,/existing.*LoRA|character.*LoRA/i);
 assert.match(e.source.note,/December 2023/i);
});
test('the inspector does not inject precision jargon or redundant placement blocks',()=>{
 const js=fs.readFileSync(new URL('../src/js/modules/timeline.js',import.meta.url),'utf8');
 assert.doesNotMatch(js,/button\.dataset\.timePrecision|School-year placement is approximate/);
});
