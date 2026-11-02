import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const cp=(src,dest)=>{fs.mkdirSync(path.dirname(dest),{recursive:true});fs.copyFileSync(src,dest);};
const fixture=()=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'v28-writing-'));
 cp(path.join(root,'scripts/build-writing.mjs'),path.join(temp,'scripts/build-writing.mjs'));
 const src=path.join(root,'scripts/vendor/marked.cjs');
 if(fs.existsSync(src))cp(src,path.join(temp,'scripts/vendor/marked.cjs'));
 const projects=[{category:'HIDDEN',items:[]}];
 fs.mkdirSync(path.join(temp,'src/assets/writing/blog'),{recursive:true});
 fs.mkdirSync(path.join(temp,'src/assets/writing/posts'),{recursive:true});
 fs.writeFileSync(path.join(temp,'src/assets/projects.json'),JSON.stringify(projects));
 return temp;
};
const run=(temp)=>spawnSync(process.execPath,[path.join(temp,'scripts/build-writing.mjs')],{encoding:'utf8'});
test('markdown blog entries render to HTML with protected standalone shortcodes and raw HTML',()=>{
 const temp=fixture();
 try{
 fs.writeFileSync(path.join(temp,'src/assets/writing/blog/notes.md'),`---\nslug: testing-markdown\ntitle: Notes & sketches\ntoc: Notes\ndate: 2026-10-25\nkind: blog\ntags: software, experiments\nsummary: A small test post\n---\n\nA paragraph with **bold**, an [ordinary link](https://example.org), and [direct_a href="/project?mLearn"]mLearn[/direct_a].\n\n[img src="/assets/img/test.webp"]Caption[/img]\n\n[reader src="/assets/booklets/tm2024.json"]Booklet[/reader]\n\n<div class="authored">A raw element</div>\n\n- First\n- Second\n`);
 const p=run(temp);assert.equal(p.status,0,p.stderr);
 const article=fs.readFileSync(path.join(temp,'src/assets/site-content/writing-posts/testing-markdown.html'),'utf8');
 assert.match(article,/<strong>bold<\/strong>/);
 assert.match(article,/<a href="https:\/\/example.org">ordinary link<\/a>/);
 assert.match(article,/\[direct_a href="\/project\?mLearn"\]mLearn\[\/direct_a\]/);
 assert.doesNotMatch(article,/<p>\s*\[(?:img|reader)\b/);
 assert.match(article,/\[img src="\/assets\/img\/test.webp"\]Caption\[\/img\]/);
 assert.match(article,/\[reader src="\/assets\/booklets\/tm2024.json"\]Booklet\[\/reader\]/);
 assert.match(article,/<div class="authored">A raw element<\/div>/);
 assert.match(article,/<li>First<\/li>/);
 const index=fs.readFileSync(path.join(temp,'src/assets/site-content/publications.html'),'utf8');
 assert.match(index,/writing-index/);assert.match(index,/data-writing-type="blog"/);assert.doesNotMatch(index,/writing-shelf/);
 assert.match(index,/Notes &amp; sketches/);
 const feed=fs.readFileSync(path.join(temp,'src/assets/rss.xml'),'utf8');assert.match(feed,/<strong>bold<\/strong>/);
 }finally{fs.rmSync(temp,{recursive:true,force:true});}
});
test('old HTML writing entries remain supported in Reports without rewriting authored tags',()=>{
 const temp=fixture();try{
 fs.writeFileSync(path.join(temp,'src/assets/writing/posts/report.html'),'<h1 data-slug="existing-report" data-period="2024–2025" data-kind="report" data-toc="Report">CPU &amp; FPGA</h1>\n<p>Plain [direct_a href="/project?mLearn"]mLearn[/direct_a] text.</p>');
 const p=run(temp);assert.equal(p.status,0,p.stderr);
 const index=fs.readFileSync(path.join(temp,'src/assets/site-content/publications.html'),'utf8');assert.match(index,/data-writing-type="publication"/);assert.match(index,/CPU &amp; FPGA/);
 const article=fs.readFileSync(path.join(temp,'src/assets/site-content/writing-posts/existing-report.html'),'utf8');assert.match(article,/Plain \[direct_a/);
 } finally{fs.rmSync(temp,{recursive:true,force:true});}
});
test('piano is an ongoing approximate calendar bar while precollege remains distinct',async()=>{
 const {layoutTimeline}=await import('../scripts/timeline-layout.mjs');
 const data=JSON.parse(fs.readFileSync(path.join(root,'src/assets/timeline.json'),'utf8'));
 const piano=data.entries.find(x=>x.id==='piano');
 const pre=data.entries.find(x=>x.id==='precollege');
 assert.equal(piano.period.axis,'calendar');assert.equal(piano.period.ongoing,true);assert.equal(piano.period.approximate,true);
 const chart=layoutTimeline(data,data.views.find(v=>v.id==='life'));
 const row=chart.rows.find(r=>r.entry.id==='piano');assert.ok(row);
 assert.equal(row.segments[0].kind,'span');assert.ok(row.segments[0].width>8*chart.unit);
 assert.match(pre.title,/Precollege/);
});
