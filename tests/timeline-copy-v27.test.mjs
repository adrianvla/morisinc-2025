import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {renderTimeline,buildTimeline} from '../scripts/build-timeline.mjs';

const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=(relative)=>fs.readFileSync(path.join(ROOT,relative),'utf8');
const timeline=JSON.parse(read('src/assets/timeline.json'));
const projects=JSON.parse(read('src/assets/projects.json'));
const byId=(id)=>timeline.entries.find(entry=>entry.id===id);
const byName=(name)=>projects.flatMap(section=>section.items).find(item=>item.name===name);

test('timeline navigation describes current interactions without portfolio boilerplate',()=>{
  const html=renderTimeline(timeline,timeline.views[0]);
  assert.match(html,/timeline-visual-grid/,'the visual collage is retained');
  assert.doesNotMatch(html,/Original project images/);
  assert.doesNotMatch(html,/records\s*·\s*\d+\s*images/);
  assert.match(html,/Hover over a bar for images/);
  assert.doesNotMatch(html,/hover \/ click for details/);
  assert.doesNotMatch(read('src/js/modules/timeline.js'),/Click \/ Enter to keep open and show links/);
});

test('historical summaries describe the work, not the portfolio UI',()=>{
  assert.doesNotMatch(byId('maps').summary,/posts and screenshots survive/);
  assert.match(byId('maps').summary,/Counter Strike/);
  assert.match(byId('piano').summary,/^I (?:began|started)/);
  assert.doesNotMatch(byId('piano').summary,/timeline/);
  assert.match(byId('film-scoring').summary,/2022.23/);
  assert.match(byId('early-websites').summary,/adri101fr\.wordpress\.com/);
  assert.equal(timeline.views.find(view=>view.id==='archive').intro,'Older projects and things I no longer maintain.');
});

test('project cards avoid third-person review language and redundant site labels',()=>{
  for(const name of ['Geo Game','mCall','8BIT.js','2022 morisinc.net','Minecraft creations website','XWatch','IoT Home Automation','meteor-m.com','morisinc.net','Intelligent Subtitles']) {
    assert.ok(byName(name)?.desc?.length>10,`${name} should retain a meaningful project description`);
  }
  assert.equal(byName('mLearn website')?.desc,'');
  assert.doesNotMatch(byName('Geo Game').desc,/functional.*known bugs/i);
  assert.match(byName('mCall').desc,/WebRTC/);
  assert.doesNotMatch(byName('8BIT.js').desc,/production.intended/i);
  assert.match(byName('Research').desc,/^Questions I'm/);
  assert.equal(byName('publications').desc,'Reports, notes, and essays.');
  assert.ok(!/earlier route alias|compatible alias/i.test(byName('All-Work').desc+byName('Project Index').desc));
});

test('generated project aliases keep editorial copy after rebuilding',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'timeline-copy-v27-'));
  try {
    fs.mkdirSync(path.join(dir,'src/assets'),{recursive:true});
    fs.copyFileSync(path.join(ROOT,'src/assets/timeline.json'),path.join(dir,'src/assets/timeline.json'));
    fs.copyFileSync(path.join(ROOT,'src/assets/projects.json'),path.join(dir,'src/assets/projects.json'));
    fs.cpSync(path.join(ROOT,'src/assets/site-content'),path.join(dir,'src/assets/site-content'),{recursive:true});
    for(const entry of timeline.entries) {
      const paths=[entry.image,...entry.links.map(link=>link.href)].filter(x=>x?.startsWith('/assets/'));
      for(const asset of paths){
        const file=path.join(dir,'src',asset);
        fs.mkdirSync(path.dirname(file),{recursive:true});
        fs.writeFileSync(file,''); // Builder checks existence; pixels are irrelevant to this test.
      }
    }
    buildTimeline(dir);
    const updated=JSON.parse(fs.readFileSync(path.join(dir,'src/assets/projects.json'),'utf8'));
    const hidden=updated.find(section=>section.category==='HIDDEN').items;
    assert.equal(hidden.find(item=>item.name==='All-Work').desc,'');
    assert.equal(hidden.find(item=>item.name==='Project Index').desc,'');
    assert.equal(hidden.find(item=>item.name==='Archive').desc,'Older projects and things I no longer maintain.');
    assert.equal(updated.find(section=>section.category==='Selected').items.find(item=>item.name==='morisinc.net').desc,byName('morisinc.net').desc);
  } finally {fs.rmSync(dir,{recursive:true,force:true});}
});
