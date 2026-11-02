import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const modulePath = path.join(root, 'scripts/build-timeline.mjs');

test('the timeline has a dependency-free static builder', () => {
  assert.ok(fs.existsSync(modulePath), 'scripts/build-timeline.mjs must exist');
});

const fixture = {
  version: 1,
  groups: [{id:'2024', title:'2024'}, {id:'school', title:'School years'}, {id:'undated', title:'Undated'}],
  categories: [{id:'software', title:'Software', route:'Software'}, {id:'hardware', title:'Hardware', route:'Hardware'}],
  views: [{id:'all', title:'Timeline', route:'Timeline', file:'all-work.html', tags:[]}, {id:'software', title:'Software', route:'Software', file:'software.html', tags:['software']}],
  entries: [
    {id:'first', title:'One <thing>', when:'July 2024', datetime:'2024-07', group:'2024', categories:['software','hardware'], summary:'A & B.', links:[{label:'Read', href:'/project?Sample'}], source:{kind:'page', file:'src/assets/site-content/sample.html', note:'July 2024'}},
    {id:'early', title:'Earlier', when:'Grades 9–10', group:'school', categories:['software'], summary:'User remembered the grade.', links:[], source:{kind:'recollection', note:'User stated grades 9–10.'}},
    {id:'unknown', title:'Unplaced', when:'Date unrecorded', group:'undated', categories:['hardware'], summary:'No guessed year.', links:[], source:{kind:'page', file:'src/assets/site-content/sample.html', note:'No date.'}}
  ]
};
async function mod() { return import(modulePath); }

// With no runtime filtering, the generated HTML itself is the user-visible contract.
test('subject views contain only their entries, once each', async () => {
  const {renderTimeline} = await mod();
  const html=renderTimeline(fixture, fixture.views[1]);
  assert.equal((html.match(/id="event-first"/g)||[]).length, 1);
  assert.ok(html.includes('event-early'));
  assert.ok(!html.includes('event-unknown'));
});
test('literal school-grade dates survive without invented calendar dates', async () => {
  const {renderTimeline} = await mod();
  const html=renderTimeline(fixture, fixture.views[0]);
  assert.ok(html.includes('Grades 9–10'));
  const entry=html.split('id="event-early"')[1].split('</details>')[0];
  assert.ok(!entry.includes('datetime='));
  assert.ok(html.includes('datetime="2024-07"'));
});
test('text and URLs are escaped, while internal links retain custom-cursor hooks', async () => {
  const {renderTimeline}=await mod();
  const html=renderTimeline(fixture, fixture.views[0]);
  assert.ok(html.includes('One &lt;thing&gt;'));
  assert.ok(html.includes('A &amp; B.'));
  assert.match(html, /href="\/project\?Sample"[^>]*data-pointer/);
});
test('unplaced records stay in text view without adding an extra chart heading', async () => {
  const {renderTimeline}=await mod();
  const html=renderTimeline(fixture, fixture.views[1]);
  assert.ok(!html.includes('id="period-undated"'));
  assert.ok(!html.includes('id="period-unplaced"'));
  assert.ok(html.includes('id="event-early"'));
  assert.ok(!html.includes('<h3'));
});
test('builder refuses invented dates for undated entries and unsafe destinations', async () => {
  const {validateTimeline}=await mod();
  const bad=structuredClone(fixture);
  bad.entries[2].datetime='2020';
  assert.throws(()=>validateTimeline(bad), /undated/i);
  const unsafe=structuredClone(fixture);
  unsafe.entries[0].links[0].href='javascript:alert(1)';
  assert.throws(()=>validateTimeline(unsafe), /link|URL/i);
});
test('duplicate IDs, unknown groups and unknown categories are rejected', async () => {
  const {validateTimeline}=await mod();
  const duplicate=structuredClone(fixture); duplicate.entries.push(duplicate.entries[0]);
  assert.throws(()=>validateTimeline(duplicate), /duplicate/i);
  const group=structuredClone(fixture); group.entries[0].group='invented';
  assert.throws(()=>validateTimeline(group), /group/i);
  const tag=structuredClone(fixture); tag.entries[0].categories.push('invented');
  assert.throws(()=>validateTimeline(tag), /categor/i);
});
test('rendering is deterministic and never mutates the chronology', async () => {
  const {renderTimeline}=await mod();
  const before=JSON.stringify(fixture);
  assert.equal(renderTimeline(fixture, fixture.views[0]), renderTimeline(fixture, fixture.views[0]));
  assert.equal(JSON.stringify(fixture), before);
});

test('generated HTML has no trailing whitespace', async () => {
  const {renderTimeline}=await mod();
  assert.ok(!renderTimeline(fixture, fixture.views[0]).split('\n').some(line => /[\t ]+$/.test(line)));
});
test('calendar metadata rejects impossible months and days', async () => {
  const {validateTimeline}=await mod();
  for (const datetime of ['2024-13','2024-02-30','2023-02-29']) {
    const data=structuredClone(fixture);data.entries[0].datetime=datetime;
    assert.throws(()=>validateTimeline(data), /date/i);
  }
  const leap=structuredClone(fixture);leap.entries[0].datetime='2024-02-29';
  assert.doesNotThrow(()=>validateTimeline(leap));
});

test('build keeps selected projects, adds visible timeline navigation and retains aliases', async () => {
  const {buildTimeline}=await mod();
  const {mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync}=fs;
  const {tmpdir}=await import('node:os');
  const dir=mkdtempSync(path.join(tmpdir(), 'morisinc-timeline-'));
  try {
    mkdirSync(path.join(dir,'src/assets/site-content'),{recursive:true});
    writeFileSync(path.join(dir,'src/assets/site-content/sample.html'), '<div><p>Author text stays.</p></div>');
    const selected={category:'Selected',items:[{name:'Sample',url:'sample.html',image:'',directURL:false,desc:'Original description.'}]};
    const data=structuredClone(fixture);
    for (const [id,title] of [['hardware','Hardware'],['games','Games'],['libraries','Libraries']]) {
      data.categories.push(...(data.categories.some(c=>c.id===id)?[]:[{id,title,route:title}]));
      data.views.push({id,title,route:title,file:id+'.html',tags:[id]});
    }
    writeFileSync(path.join(dir,'src/assets/timeline.json'), JSON.stringify(data));
    writeFileSync(path.join(dir,'src/assets/projects.json'), JSON.stringify([selected,{category:'Explore',items:[]},{category:'HIDDEN',items:[]}]));
    buildTimeline(dir);
    const file=path.join(dir,'src/assets/projects.json');
    const once=readFileSync(file,'utf8');const projects=JSON.parse(once);
    assert.deepEqual(projects[0],selected);
    assert.ok(projects.find(c=>c.category==='Explore').items.some(item=>item.name==='Timeline'));
    const hidden=projects.find(c=>c.category==='HIDDEN').items;
    for (const name of ['Browse','All-Work','Project Index','Explore']) assert.equal(hidden.find(item=>item.name===name)?.url,'all-work.html');
    assert.equal(readFileSync(path.join(dir,'src/assets/site-content/sample.html'),'utf8'),'<div><p>Author text stays.</p></div>');
    buildTimeline(dir);
    assert.equal(readFileSync(file,'utf8'),once);
    assert.ok(readFileSync(path.join(dir,'src/assets/site-content/software.html'),'utf8').includes('event-first'));
  } finally { rmSync(dir,{recursive:true,force:true}); }
});

test('repository timeline has valid metadata and every source/image exists', async () => {
  const {validateTimeline}=await mod();
  const data=validateTimeline(JSON.parse(fs.readFileSync(path.join(root,'src/assets/timeline.json'),'utf8')));
  for (const entry of data.entries) {
    if (entry.source.file) assert.ok(fs.existsSync(path.join(root,entry.source.file)),entry.source.file);
    if (entry.image) assert.ok(fs.existsSync(path.join(root,'src',entry.image)),entry.image);
  }
});

const spanFixture = () => ({
  ...structuredClone(fixture),
  asOf: '2026-10',
  lanes: [{id:'study', title:'Study', categories:['software','hardware']}],
  entries: [
    { ...structuredClone(fixture.entries[0]), id:'euler', title:'Cours Euler', when:'2020–2025', datetime:undefined,
      period:{axis:'calendar',from:'2020',to:'2025'} },
    { ...structuredClone(fixture.entries[0]), id:'application', title:'Application', when:'October 2024 →', datetime:'2024-10',
      period:{axis:'calendar',from:'2024-10',ongoing:true} },
    { ...structuredClone(fixture.entries[0]), id:'recording', title:'Recording', when:'June 2025 recording',datetime:'2025-06' },
    { ...structuredClone(fixture.entries[1]),period:{axis:'grade',from:9,to:10} },
    structuredClone(fixture.entries[2])
  ]
});

test('multi-year arcs occupy a continuous proportional interval', async () => {
  const {layoutTimeline}=await mod();
  assert.equal(typeof layoutTimeline,'function');
  const data=spanFixture();
  const chart=layoutTimeline(data,data.views[0],'calendar');
  const euler=chart.items.find(item=>item.entry.id==='euler');
  assert.equal(euler.end-euler.start,5);
  assert.equal(euler.duration,5*chart.unit);
  assert.equal(euler.kind,'span');
});
test('ongoing arcs extend to the stated as-of date without a made-up end', async () => {
  const {layoutTimeline}=await mod();
  assert.equal(typeof layoutTimeline,'function');
  const data=spanFixture();
  const chart=layoutTimeline(data,data.views[0],'calendar');
  const ongoing=chart.items.find(item=>item.entry.id==='application');
  assert.equal(ongoing.end,2026+9/12);
  assert.equal(ongoing.start,2024+9/12);
  assert.equal(ongoing.ongoing,true);
});
test('single dates are markers rather than invented project durations', async () => {
  const {layoutTimeline}=await mod();
  assert.equal(typeof layoutTimeline,'function');
  const data=spanFixture();
  const recording=layoutTimeline(data,data.views[0],'calendar').items.find(item=>item.entry.id==='recording');
  assert.equal(recording.kind,'point');
  assert.equal(recording.duration,0);
});
test('grade-only spans stay unplaced until an explicit school alignment exists', async () => {
  const {layoutTimeline}=await mod();
  const data=spanFixture();
  assert.ok(!layoutTimeline(data,data.views[0]).items.some(item=>item.entry.id==='early'));
});
test('overlapping projects have distinct rows on the shared axis', async () => {
  const {layoutTimeline}=await mod();
  const data=spanFixture(), chart=layoutTimeline(data,data.views[0]);
  assert.equal(chart.rows.length,3);
  assert.equal(new Set(chart.rows.map(row=>row.entry.id)).size,3);
});
test('period validation rejects reversed, ambiguous and ungrounded ranges', async () => {
  const {validateTimeline}=await mod();
  for(const period of [
    {axis:'calendar',from:'2025',to:'2020'},
    {axis:'calendar',at:'2024',from:'2023'},
    {axis:'calendar',from:'2024',to:'2025',ongoing:true},
    {axis:'grade',from:'2020',to:'2025'},
    {axis:'calendar',from:'2024-13',to:'2025'},
    {axis:'calendar',from:'2024'},
    {axis:'other',at:10},
  ]) {
    const data=spanFixture();data.entries[0].period=period;
    assert.throws(()=>validateTimeline(data),/period|range|axis|date|grade/i,JSON.stringify(period));
  }
});
test('the overview renders continuous spans, markers and expandable details', async () => {
  const {renderTimeline}=await mod();
  const data=spanFixture();
  const html=renderTimeline(data,data.views[0]);
  assert.match(html,/class="timeline-chart"[^>]*data-axis="calendar"/);
  assert.match(html,/id="event-euler"[^>]*data-kind="span"/);
  assert.match(html,/id="event-recording"[^>]*data-kind="point"/);
  assert.match(html,/<summary[^>]*data-pointer/);
  assert.ok(html.includes('class="timeline-ruler"'));
  assert.ok(!html.includes('<script'));
});
test('the public timeline excludes Yappanese', () => {
  const data=JSON.parse(fs.readFileSync(path.join(root,'src/assets/timeline.json'),'utf8'));
  assert.ok(!data.entries.some(entry=>/yappanese/i.test(entry.id+' '+entry.title)));
});

test('ongoing work without a known start is a current marker, never a fabricated span', async () => {
  const {validateTimeline,layoutTimeline}=await mod();
  const data=spanFixture();
  data.entries.push({...structuredClone(fixture.entries[0]),id:'current',title:'Current research',datetime:undefined,when:'Ongoing',group:'2024',period:{axis:'calendar',current:true}});
  assert.doesNotThrow(()=>validateTimeline(data));
  const entry=layoutTimeline(data,data.views[0],'calendar').items.find(item=>item.entry.id==='current');
  assert.equal(entry.kind,'current');
  assert.equal(entry.duration,0);
  assert.equal(entry.start,null);
  assert.equal(entry.end,2026+9/12);
});

// Confirmed chronology: a project can have separated work, publication and use.
const phaseFixture = () => {
  const data = spanFixture();
  data.entries = [{
    ...structuredClone(fixture.entries[0]), id:'phases', title:'A project', datetime:undefined,
    when:'Built 2023; returned 2026',
    phases:[
      {id:'build',kind:'development',when:'2023',period:{axis:'calendar',from:'2023',to:'2023-06'}},
      {id:'fix',kind:'maintenance',when:'February 2026',period:{axis:'calendar',at:'2026-02'},note:'Two days.'}
    ]
  }];
  return data;
};

test('separated phases keep one project record and individually named targets without filling dormant gaps', async () => {
  const {validateTimeline,layoutTimeline,renderTimeline}=await mod();
  const data=phaseFixture();
  assert.doesNotThrow(()=>validateTimeline(data));
  const chart=layoutTimeline(data,data.views[0]);
  assert.ok(chart,'phased project must be placed on the chart');
  const item=chart.items[0];
  assert.equal(item.kind,'phased');
  assert.equal(item.segments.length,2);
  const first=item.segments.find(segment=>segment.phase.id==='build');
  const last=item.segments.find(segment=>segment.phase.id==='fix');
  assert.ok(Math.abs(first.duration-5/12*chart.unit)<1e-6);
  assert.equal(last.duration,0);
  assert.ok(last.left>first.left+first.width+200,'the intervening years are empty');
  const html=renderTimeline(data,data.views[0]);
  assert.equal((html.match(/id="event-phases"/g)||[]).length,1);
  assert.equal((html.match(/data-timeline-entry="phases"/g)||[]).length,3);
  assert.match(html,/data-phase-kind="development"/);
  assert.match(html,/data-phase-kind="maintenance"/);
  assert.ok(html.includes('Development'));
  assert.ok(html.includes('Fixes / additions'));
});

test('continued use can overlap fixes without being presented as development', async () => {
  const {validateTimeline,layoutTimeline,renderTimeline}=await mod();
  const data=phaseFixture();
  data.entries[0].phases.push({id:'use',kind:'use',when:'Still in use',period:{axis:'calendar',from:'2023-06',ongoing:true}});
  assert.doesNotThrow(()=>validateTimeline(data));
  const chart=layoutTimeline(data,data.views[0]);
  assert.ok(chart);
  const use=chart.items[0].segments.find(s=>s.phase.id==='use');
  assert.equal(use.ongoing,true);
  assert.equal(use.end,2026+9/12);
  assert.equal(chart.items[0].segments.find(s=>s.phase.id==='build').ongoing,false);
  const html=renderTimeline(data,data.views[0]);
  assert.match(html,/data-phase-kind="use"/);
  assert.match(html,/Still in use/);
  assert.ok(html.includes('Continued use'));
  assert.ok(!html.includes('<script'));
});

test('phase metadata rejects ambiguous records instead of guessing', async () => {
  const {validateTimeline}=await mod();
  for (const edit of [
    e=>{e.phases=[];},
    e=>{e.phases[1].id='build';},
    e=>{e.phases[0].kind='fulltime-until-now';},
    e=>{e.phases[0].when='';},
    e=>{e.phases[0].period={axis:'calendar',from:'2025',to:'2024'};},
    e=>{e.phases[0].period={axis:'grade',at:10};},
    e=>{e.period={axis:'calendar',at:'2020'};},
    e=>{e.datetime='2020';},
    e=>{e.phases[1].id='bad" onclick="';}
  ]) {
    const data=phaseFixture();edit(data.entries[0]);
    assert.throws(()=>validateTimeline(data),/phase|period|range|date|axis/i);
  }
});

test('phase notes are escaped and generation does not mutate the source', async () => {
  const {renderTimeline}=await mod();
  const data=phaseFixture();
  data.entries[0].phases[1].note='<script>A & B</script>';
  const before=JSON.stringify(data);
  const html=renderTimeline(data,data.views[0]);
  assert.ok(html.includes('&lt;script&gt;A &amp; B&lt;/script&gt;'));
  assert.equal(renderTimeline(data,data.views[0]),html);
  assert.equal(JSON.stringify(data),before);
});

test('all formerly undated projects now retain the confirmed precision', () => {
  const data=JSON.parse(fs.readFileSync(path.join(root,'src/assets/timeline.json'),'utf8'));
  const ids=['card','clock','decks','iot','8bit','geo','tetris','dynweb','quick','geiger','turing','organ','hackahealth','triangles','chemistry','kodu'];
  for (const id of ids) {
    const entry=data.entries.find(e=>e.id===id);
    assert.ok(entry,id);
    assert.ok(entry.period||entry.phases?.length,id+' needs explicit timing');
    assert.notEqual(entry.group,'undated',id);
  }
  const get=id=>data.entries.find(e=>e.id===id);
  assert.equal(get('8bit').period.axis,'grade');
  assert.equal(get('8bit').period.kind,'window');
  assert.equal(get('kodu').period.approximate,true);
  assert.equal(get('iot').period.axis,'grade');
  assert.equal(get('clock').period.from,'2025-08');
  assert.equal(get('clock').period.to,'2025-09');
  assert.deepEqual(get('clock').period.activeDuration,{unit:'weeks',value:1});
  assert.ok(!get('clock').period.ongoing);
});

test('Decks remains in use and publication dates are separate from development', () => {
  const data=JSON.parse(fs.readFileSync(path.join(root,'src/assets/timeline.json'),'utf8'));
  const decks=data.entries.find(e=>e.id==='decks');
  assert.notEqual(decks.archived,true);
  assert.ok(decks.phases?.some(p=>p.kind==='use'&&p.period.ongoing));
  assert.ok(decks.phases.some(p=>p.kind==='publication'&&p.period.at==='2024-08'));
  assert.ok(decks.phases.some(p=>p.kind==='maintenance'&&p.period.at==='2025-08-21'));
  assert.ok(!decks.phases.some(p=>p.kind==='development'&&p.period.ongoing));
});

test('card and Chemistry have separate short returns, not multi-year development spans', () => {
  const data=JSON.parse(fs.readFileSync(path.join(root,'src/assets/timeline.json'),'utf8'));
  const card=data.entries.find(e=>e.id==='card');
  const chemistry=data.entries.find(e=>e.id==='chemistry');
  assert.equal(card.phases?.length,2);
  assert.equal(card.phases[0].period.from,'2025-10');
  assert.deepEqual(card.phases[0].period.activeDuration,{unit:'weeks',value:1});
  assert.equal(card.phases[1].period.from,'2026-07');
  assert.deepEqual(card.phases[1].period.activeDuration,{unit:'days',value:2});
  assert.equal(chemistry.phases?.length,2);
  assert.equal(chemistry.phases[0].period.from,'2023-12-24');
  assert.equal(chemistry.phases[1].period.from,'2026-02-20');
  assert.equal(chemistry.phases[1].period.to,'2026-02-21');
});

test('Scratch provenance, separate music periods and approximate early websites survive', () => {
  const data=JSON.parse(fs.readFileSync(path.join(root,'src/assets/timeline.json'),'utf8'));
  const scratch=data.entries.find(e=>e.id==='scratch');
  assert.ok(scratch?.period?.at===9);
  assert.match(scratch.summary,/framework.*map.*other|framework.*map.*third.party/i);
  const scoring=data.entries.find(e=>e.id==='film-scoring');
  assert.equal(scoring?.when,'Academic year 2022–23');
  assert.equal(data.entries.find(e=>e.id==='organ')?.when,'Academic years 2023–25');
  const early=data.entries.find(e=>e.id==='early-websites');
  assert.equal(early?.period?.approximate,true);
});
