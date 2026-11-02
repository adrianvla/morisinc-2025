import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
const root=fileURLToPath(new URL('../',import.meta.url));
function fixture(){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'writing-single-list-'));
  for(const src of ['scripts/build-writing.mjs','scripts/vendor/marked.cjs']){
    const dest=path.join(dir,src);fs.mkdirSync(path.dirname(dest),{recursive:true});
    fs.copyFileSync(path.join(root,src),dest);
  }
  for(const dirName of ['src/assets/writing/posts','src/assets/writing/blog'])fs.mkdirSync(path.join(dir,dirName),{recursive:true});
  fs.writeFileSync(path.join(dir,'src/assets/projects.json'),JSON.stringify([{category:'HIDDEN',items:[]}],null,2));
  fs.writeFileSync(path.join(dir,'src/assets/writing/posts/reports.html'),`<h1 data-slug="older" data-date="2024-01-03" data-kind="report">First &amp; foremost</h1><p>2024 report</p>\n<h1 data-slug="latest" data-date="2026-10-23" data-kind="report">Later results</h1><p>2026 report</p>`);
  fs.writeFileSync(path.join(dir,'src/assets/writing/blog/new.md'),`---\nslug: notebook\ntitle: Building & learning\ndate: 2025-06-02\nsummary: A blog post\n---\n\nHi **there**.\n`);
  return dir;
}

test('one chronological list merges publications and blog posts with distinct types',()=>{
  const dir=fixture();try {
    const run=spawnSync(process.execPath,[path.join(dir,'scripts/build-writing.mjs')],{encoding:'utf8'});
    assert.equal(run.status,0,run.stderr);
    const html=fs.readFileSync(path.join(dir,'src/assets/site-content/publications.html'),'utf8');
    assert.equal((html.match(/<ol\b[^>]*class="writing-list"/g)||[]).length,1);
    assert.doesNotMatch(html,/writing-shelf|writing-entry-index|writing-shelf-count|No posts yet/);
    assert.equal((html.match(/<li\b[^>]*class="writing-entry"/g)||[]).length,3);
    const ordered=['Later results','Building &amp; learning','First &amp; foremost'];
    assert.ok(ordered.every((s,i)=>html.indexOf(s)>-1 && (i===0||html.indexOf(ordered[i-1])<html.indexOf(s))), 'must be one descending chronology');
    assert.equal((html.match(/data-writing-type="publication"/g)||[]).length,2);
    assert.equal((html.match(/data-writing-type="blog"/g)||[]).length,1);
    assert.match(html,/<a class="writing-entry-hitbox" href="\/project\?Writing--notebook" data-pointer/);
    assert.match(html,/<a href="\/assets\/rss.xml"|\[a href="\/assets\/rss.xml"\]/);
    for(const locale of ['fr','de','ru','jp']){
      const intl=fs.readFileSync(path.join(dir,`src/assets/site-content/lang-${locale}/publications.html`),'utf8');
      assert.equal((intl.match(/<ol\b[^>]*class="writing-list"/g)||[]).length,1);
      assert.equal((intl.match(/data-writing-type="blog"/g)||[]).length,1);
    }
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('writing CSS changes only the list, preserving existing hero, content typography and layout',()=>{
  const css=fs.readFileSync(path.join(root,'src/css/writing.css'),'utf8');
  assert.doesNotMatch(css,/main:has\(|section\.project|section\.content|font-family\s*:|(?:^|\s)font\s*:/m);
  assert.match(css,/\[data-writing-type="publication"\]/);
  assert.match(css,/\[data-writing-type="blog"\]/);
  assert.match(css,/var\(--primary\)/);
  assert.match(css,/var\(--secondary\)/);
  assert.doesNotMatch(css,/writing-shelf|writing-shelf-head|grid-template-columns/);
});

test('explicit Markdown kind publication is accepted without changing historical report records',()=>{
  const dir=fixture();try{
    fs.writeFileSync(path.join(dir,'src/assets/writing/blog/article.md'),`---\nslug: published-paper\ntitle: A new result\ndate: 2026-10-26\nkind: publication\n---\n\n**Abstract** here.\n`);
    const run=spawnSync(process.execPath,[path.join(dir,'scripts/build-writing.mjs')],{encoding:'utf8'});
    assert.equal(run.status,0,run.stderr);
    const html=fs.readFileSync(path.join(dir,'src/assets/site-content/publications.html'),'utf8');
    assert.match(html,/<li class="writing-entry" data-writing-type="publication">[\s\S]*?A new result/);
    const records=JSON.parse(fs.readFileSync(path.join(dir,'src/assets/writing.json'),'utf8'));
    assert.equal(records.find(x=>x.id==='published-paper').kind,'publication');
    assert.equal(records.find(x=>x.id==='older').kind,'report');
  } finally{fs.rmSync(dir,{recursive:true,force:true});}
});
