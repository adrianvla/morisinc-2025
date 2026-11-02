import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {layoutTimeline, renderTimeline} from '../scripts/build-timeline.mjs';
const data=JSON.parse(fs.readFileSync(new URL('../src/assets/timeline.json',import.meta.url),'utf8'));
const html=()=>renderTimeline(data,data.views.find(v=>v.id==='all'));

test('navigation rail is above plot, keyboard accessible and tied to calendar range',()=>{
  const s=html();
  assert.match(s,/data-timeline-rail-track/);
  assert.match(s,/<button[^>]+data-timeline-rail-thumb[^>]+role="slider"/);
  assert.match(s,/aria-label="Pan timeline horizontally"/);
  assert.ok(s.indexOf('data-timeline-rail-track')<s.indexOf('data-timeline-ruler'));
});
test('moment markers have a visibly styled, readable minimum hit target without false duration',()=>{
  const s=html();
  assert.match(s,/timeline-phase[^"<>]*is-moment[^>]*data-timeline-entry="quick"/);
  assert.match(s,/data-timeline-placement="clock"/);
  assert.match(s,/timeline-phase[^"<>]*is-moment[^>]*data-timeline-entry="chemistry"[^>]*data-timeline-phase="stoichiometry"/);
  assert.doesNotMatch(s,/timeline-phase[^"<>]*is-moment[^>]*data-timeline-entry="euler"/);
  assert.match(s,/timeline-moment-label/);
  const row=layoutTimeline(data,data.views[0]).rows.find(r=>r.entry.id==='quick');
  assert.ok(row.segments[0].width<2,'Duration stays proportional in the data');
});
test('date and duration are readable without rendering internal plotting notes',()=>{
  const s=html();
  assert.match(s,/July 2021 · 2–3 weeks/);
  assert.match(s,/data-timeline-placement="geiger"/);
  assert.doesNotMatch(s,/Start and end supplied|duration not recorded|Approximate placement —/i);
});
test('the preview and opened detail share one panel and visual grammar',()=>{
  const js=fs.readFileSync(new URL('../src/js/modules/timeline.js',import.meta.url),'utf8');
  const css=fs.readFileSync(new URL('../src/css/timeline.css',import.meta.url),'utf8');
  assert.match(js,/data-timeline-rail-thumb/);
  assert.match(js,/setPointerCapture/);
  assert.match(css,/\.timeline-flyout \{/);
  assert.doesNotMatch(css,/box-shadow:\s*4px 4px/);
  assert.doesNotMatch(css,/\.timeline-flyout\.is-pinned\s*\{\s*width:/);
});
test('timeline theme uses existing CSS variables and material patterns',()=>{
  const css=fs.readFileSync(new URL('../src/css/timeline.css',import.meta.url),'utf8').split('/* 11. CURSOR-PAINTED')[0];
  assert.ok(css.includes('var(--primary)')&&css.includes('var(--secondary)'));
  assert.ok(!/(?:#[0-9a-f]{3,8}\b|\brgba?\s*\(|\bhsla?\s*\(|color-mix\s*\(|\bopacity\s*:)/i.test(css));
});
test('the revised website build remains a dated span; Smart Clock is a one-week placement window',()=>{
  const chart=layoutTimeline(data,data.views[0]);
  const site=chart.rows.find(r=>r.entry.id==='site-2025').segments[0];
  const clock=chart.rows.find(r=>r.entry.id==='clock').segments[0];
  assert.ok(site.start>2025.56&&site.start<2025.60);
  assert.ok(site.end>site.start && site.end<2025.7);
  assert.ok(clock.start>=2025+7/12&&clock.end<=2025+8/12);
  assert.equal(site.kind,'span');
  assert.equal(clock.kind,'window');
  assert.deepEqual(clock.period.activeDuration,{unit:'weeks',value:1});
  assert.equal(clock.approximate,false);
  assert.ok(site.width>0);
});

test('short dated events have genuinely compact markers with labels outside, not fake months-long boxes',()=>{
  const css=fs.readFileSync(new URL('../src/css/timeline.css',import.meta.url),'utf8');
  const moment=css.match(/\.timeline-view \.timeline-phase\.is-moment\s*\{([^}]*)\}/s)?.[1]||'';
  const surface=css.match(/\.timeline-view \.timeline-phase\.is-moment \.timeline-phase-surface\s*\{([^}]*)\}/s)?.[1]||'';
  const label=css.match(/\.timeline-view \.timeline-phase\.is-moment \.timeline-moment-label\s*\{([^}]*)\}/s)?.[1]||'';
  assert.match(moment,/width\s*:\s*calc\(max\(4px,\s*var\(--duration\)\)\s*\+\s*20px\)/);
  assert.doesNotMatch(moment,/106px|98px/,'The event is not a 100px bar');
  assert.match(surface,/overflow\s*:\s*visible/);
  assert.match(label,/position\s*:\s*absolute/);
  assert.match(label,/left\s*:\s*calc\(100%\s*\+\s*6px\)/);
  assert.match(label,/overflow\s*:\s*visible/);
});

test('Blender city belongs to ninth grade and its June 2020 render is a dated point, not a development span',()=>{
  const e=data.entries.find(e=>e.id==='blender-city');
  const chart=layoutTimeline(data,data.views[0]);
  const row=chart.rows.find(r=>r.entry.id===e.id);
  assert.match(e.when,/9th grade/);
  assert.match(e.when,/June 2020 renders/);
  assert.deepEqual(e.period,{axis:'calendar',at:'2020-06'});
  assert.equal(row.segments.length,1);
  assert.equal(row.segments[0].duration,0);
  const grade9=chart.schoolTicks.find(x=>x.label==='9S');
  assert.ok(grade9);
  assert.ok(grade9.left<row.segments[0].left);
  assert.ok(grade9.left+grade9.width>row.segments[0].left);
});

test('continuation notices belong to each row; global pan arrows are omitted',()=>{
  const s=html();
  const js=fs.readFileSync(new URL('../src/js/modules/timeline.js',import.meta.url),'utf8');
  assert.doesNotMatch(s,/timeline-edge-nav|data-timeline-edge|data-timeline-pan/);
  assert.match(s,/timeline-row-continuation/);
  assert.match(js,/offscreenPhases/);
});

test('MEdit summary does not invent a brand name for a group of historical websites',()=>{
  const entry=data.entries.find(e=>e.id==='medit');
  assert.equal(entry.summary,'My first CMS, written in 2020.');
  assert.doesNotMatch(html(),/MORiS INC websites/);
});


test('known durations within uncertain calendar windows are explicit, never inferred',()=>{
  for(const [id,phase,unit,value] of [
    ['site-2022',null,'months',1],['triangles',null,'weeks',2],['decks','first-version','weeks',1]
  ]) {
    const entry=data.entries.find(e=>e.id===id);
    const window=phase?entry.phases.find(p=>p.id===phase).period:entry.period;
    assert.deepEqual(window.activeDuration,{unit,value});
    assert.equal(window.kind,'window');
  }
  assert.equal(data.entries.find(e=>e.id==='dynweb').period.activeDuration,undefined);
});

test('known duration windows render a keyboard-operable placement slider within the same calendar range',()=>{
  const s=html();
  for(const id of ['site-2022','triangles','decks']) {
    assert.match(s,new RegExp(`data-timeline-placement="${id}"`));
  }
  assert.match(s,/role="slider"/);
  assert.match(s,/data-placement-from="2022-06"/);
  assert.match(s,/data-placement-to="2022-08"/);
  assert.match(s,/data-placement-unit="months"/);
  assert.match(s,/data-placement-value="1"/);
  assert.match(s,/timeline-placement-work/);
  assert.doesNotMatch(s,/data-timeline-placement="dynweb"/);
});

test('placement material uses a seamless theme-based hatch at every height',()=>{
  const css=fs.readFileSync(new URL('../src/css/timeline.css',import.meta.url),'utf8');
  const pattern=css.match(/\.timeline-view \.timeline-phase\.is-window \.timeline-phase-surface\s*\{([^}]*)\}/s)?.[1]||'';
  assert.match(pattern,/var\(--timeline-placement-hatch\)/);
  assert.doesNotMatch(pattern,/background-size/);
  const material=css.match(/--timeline-placement-hatch:\s*([^;]+);/)?.[1]||'';
  assert.match(material,/repeating-linear-gradient\(-45deg/);
  assert.match(material,/var\(--background\)/);
  assert.match(material,/var\(--(?:primary|black|secondary)\)/);
  assert.match(css,/\[data-key="window"\]::before[^}]+var\(--timeline-placement-hatch\)/);
  assert.match(css,/\.is-intermittent[^}]+var\(--timeline-placement-hatch\)/);
  assert.match(css,/\.timeline-placement-slider/);
});

test('placement date arithmetic is clamped to known windows and keeps its work length',async()=>{
  const {placementPreview}=await import('../src/js/modules/timelinePlacement.js');
  const period={axis:'calendar',kind:'window',from:'2023-07',to:'2023-09',activeDuration:{unit:'weeks',value:2}};
  const first=placementPreview(period,0),last=placementPreview(period,1000);
  assert.equal(first.start,'2023-07-01');
  assert.equal(first.endExclusive,'2023-07-15');
  assert.equal(last.endExclusive,'2023-09-01');
  assert.equal(last.offsetDays,last.maximumDays);
  assert.ok(last.leftPercent+last.widthPercent<100.00001);
  const middle=placementPreview(period);
  assert.ok(middle.offsetDays>0);
  assert.match(middle.text,/Possible placement:/);
  const month={axis:'calendar',kind:'window',from:'2022-06',to:'2022-08',activeDuration:{unit:'months',value:1}};
  assert.equal(placementPreview(month,0).endExclusive,'2022-07-01');
  assert.equal(placementPreview(month,100).start,'2022-07-01');
});

test('window duration metadata rejects invented, unbounded or inconsistent values',async()=>{
  const {validateTimeline}=await import('../scripts/build-timeline.mjs');
  for (const wrong of [
    {unit:'weeks',value:20}, {unit:'weeks',value:0}, {unit:'years',value:1}, {unit:'months',value:1,extra:true}
  ]) {
    const dataCopy=structuredClone(data);
    dataCopy.entries.find(e=>e.id==='triangles').period.activeDuration=wrong;
    assert.throws(()=>validateTimeline(dataCopy));
  }
  const wrongKind=structuredClone(data);
  wrongKind.entries.find(e=>e.id==='triangles').period.kind=undefined;
  assert.throws(()=>validateTimeline(wrongKind));
});

test('runtime supports actual slider dragging and keyboard adjustment without persisting a guessed date',()=>{
  const js=fs.readFileSync(new URL('../src/js/modules/timeline.js',import.meta.url),'utf8');
  assert.match(js,/\[data-timeline-placement\]/);
  assert.match(js,/control\.pointer/);
  assert.match(js,/setPointerCapture/);
  assert.match(js,/placementPreview\(/);
  assert.match(js,/\['ArrowLeft','ArrowRight','Home','End','PageUp','PageDown'\]/);
  assert.doesNotMatch(js,/fetch\(/);
  assert.doesNotMatch(js,/localStorage|sessionStorage/);
});

test('every author-confirmed month-level work duration has a bounded placement bar',()=>{
  const cases=[
    ['subtitles',null,'2024-07','2024-08','weeks',2],
    ['card','build','2025-10','2025-11','weeks',1],
    ['card','finish','2026-07','2026-08','days',2],
    ['clock',null,'2025-08','2025-09','weeks',1],
    ['geo',null,'2022-07','2022-08','weeks',2,3],
    ['geiger',null,'2021-07','2021-08','weeks',2,3],
    ['hackahealth',null,'2025-10','2025-11','days',3]
  ];
  const generated=html();
  for(const [id,phase,from,to,unit,value,maxValue] of cases){
    const entry=data.entries.find(e=>e.id===id);
    const p=phase?entry.phases.find(x=>x.id===phase).period:entry.period;
    assert.equal(p.kind,'window',`${id}/${phase||'main'} must not be a point`);
    assert.equal(p.from,from);
    assert.equal(p.to,to);
    assert.equal(p.activeDuration.unit,unit);
    assert.equal(p.activeDuration.value,value);
    assert.equal(p.activeDuration.maxValue,maxValue);
    const pattern=new RegExp(`data-timeline-placement="${id}"[^>]*${phase?`data-timeline-phase="${phase}"`:''}`);
    assert.match(generated,pattern);
  }
  const event=data.entries.find(e=>e.id==='hackahealth').period;
  assert.equal(event.activeDuration.startWeekday,5,'Hackahealth was Friday–Sunday');
  assert.deepEqual(data.entries.find(e=>e.id==='blender-city').period,{axis:'calendar',at:'2020-06'},'render milestone must remain a point');
});

test('duration bounds preserve 2–3 weeks and the slider cannot select an impossible weekend',async()=>{
  const {placementPreview}=await import('../src/js/modules/timelinePlacement.js');
  const weeks={axis:'calendar',kind:'window',from:'2022-07',to:'2022-08',activeDuration:{unit:'weeks',value:2,maxValue:3}};
  const start=placementPreview(weeks,0);
  assert.equal(start.start,'2022-07-01');
  assert.equal(start.endExclusive,'2022-07-15');
  assert.equal(start.latestEndExclusive,'2022-07-22');
  assert.match(start.duration,/2–3 weeks/);
  assert.ok(start.rangeExtraPercent>0);
  const last=placementPreview(weeks,999);
  assert.ok(last.latestEndExclusive<='2022-08-01');
  const fri={axis:'calendar',kind:'window',from:'2025-10',to:'2025-11',activeDuration:{unit:'days',value:3,startWeekday:5}};
  const first=placementPreview(fri,0),next=placementPreview(fri,first.offsetDays+1),end=placementPreview(fri,999);
  assert.equal(first.start,'2025-10-03');
  assert.equal(next.start,'2025-10-10');
  assert.equal(end.start,'2025-10-24');
  assert.equal(end.endExclusive,'2025-10-27');
  assert.match(next.text,/3 days/);
});

test('duration-range previews and weekend constraints survive markup, controller, and CSS',()=>{
  const generated=html();
  const css=fs.readFileSync(new URL('../src/css/timeline.css',import.meta.url),'utf8');
  const js=fs.readFileSync(new URL('../src/js/modules/timeline.js',import.meta.url),'utf8');
  assert.match(generated,/data-placement-max-value="3"/);
  assert.match(generated,/data-placement-start-weekday="5"/);
  assert.match(js,/maxValue:.*dataset\.placementMaxValue/);
  assert.match(js,/startWeekday:.*dataset\.placementStartWeekday/);
  assert.match(js,/--placement-uncertain-width/);
  assert.match(css,/\.timeline-placement-work\.has-range::before/);
  assert.match(css,/var\(--timeline-placement-hatch/);
});

test('a month marker with an author-confirmed multi-day or multi-week build is rejected',async()=>{
  const {validateTimeline}=await import('../scripts/build-timeline.mjs');
  const sample=structuredClone(data);
  const clock=sample.entries.find(e=>e.id==='clock');
  clock.period={axis:'calendar',at:'2025-08'};
  assert.throws(()=>validateTimeline(sample),/month-only.*duration|duration.*month-only/i);
});
