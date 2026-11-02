import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));

test('Writing builder retains canonical title punctuation without altering metadata or source',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'writing-sterion-title-'));
  try {
    for(const rel of ['scripts/build-writing.mjs','scripts/vendor/marked.cjs']){
      const output=path.join(dir,rel);
      fs.mkdirSync(path.dirname(output),{recursive:true});
      fs.copyFileSync(path.join(root,rel),output);
    }
    const assets=path.join(dir,'src/assets');
    fs.mkdirSync(path.join(assets,'writing/posts'),{recursive:true});
    fs.writeFileSync(path.join(assets,'projects.json'),JSON.stringify([{category:'HIDDEN',items:[]}]));
    fs.writeFileSync(path.join(assets,'writing/posts/report.html'),`<h1 data-slug="report" data-date="2026-10-27" data-kind="report">64-bit CPU report</h1>\n<p>Original details remain 64-bit.</p>`);
    fs.writeFileSync(path.join(assets,'writing/posts/other.html'),`<h1 data-slug="other" data-date="2026-10-26" data-kind="report">Research notes</h1>\n<p>Unrelated.</p>`);
    const out=spawnSync(process.execPath,[path.join(dir,'scripts/build-writing.mjs')],{encoding:'utf8'});
    assert.equal(out.status,0,out.stderr);
    const projects=JSON.parse(fs.readFileSync(path.join(assets,'projects.json'),'utf8'));
    const report=projects[0].items.find(item=>item.name==='Writing--report');
    assert.equal(report?.displayName,'64-bit CPU report','stored project titles retain their canonical spelling');
    const page=fs.readFileSync(path.join(assets,'site-content/writing-posts/report.html'),'utf8');
    assert.match(page,/<h1 data-toc="64-bit CPU report">64-bit CPU report<\/h1>/);
    assert.match(page,/Original details remain 64-bit\./,'prose must remain unchanged');
    const index=fs.readFileSync(path.join(assets,'site-content/publications.html'),'utf8');
    assert.match(index,/<h2[^>]*>64-bit CPU report<\/h2>/,'list title should preserve its normal spelling');
    assert.equal(projects[0].items.find(item=>item.name==='Writing--other')?.displayName,'Research notes');
    const records=JSON.parse(fs.readFileSync(path.join(assets,'writing.json'),'utf8'));
    assert.equal(records.find(x=>x.id==='report').title,'64-bit CPU report','data source stays unchanged');
  } finally {fs.rmSync(dir,{recursive:true,force:true});}
});

test('Writing builder preserves inline HTML and attributes in display-heading sources',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'writing-sterion-markup-'));
  try{
    for(const rel of ['scripts/build-writing.mjs','scripts/vendor/marked.cjs']){
      const output=path.join(dir,rel);fs.mkdirSync(path.dirname(output),{recursive:true});fs.copyFileSync(path.join(root,rel),output);
    }
    const assets=path.join(dir,'src/assets');fs.mkdirSync(path.join(assets,'writing/posts'),{recursive:true});
    fs.writeFileSync(path.join(assets,'projects.json'),JSON.stringify([{category:'HIDDEN',items:[]}]));
    fs.writeFileSync(path.join(assets,'writing/posts/markup.html'),`<h1 data-slug="markup" data-date="2026-10-26">A <em data-role="pre-post">pre-post</em> study</h1>\n<p>Body.</p>`);
    const out=spawnSync(process.execPath,[path.join(dir,'scripts/build-writing.mjs')],{encoding:'utf8'});
    assert.equal(out.status,0,out.stderr);
    const page=fs.readFileSync(path.join(assets,'site-content/writing-posts/markup.html'),'utf8');
    assert.match(page,/<em data-role="pre-post">pre-post<\/em>/,'keep attributes and markup intact');
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
