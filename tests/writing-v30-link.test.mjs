import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));

function generatedIndex(){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'writing-v30-link-'));
  try {
    for(const name of ['scripts/build-writing.mjs','scripts/vendor/marked.cjs']){
      const dest=path.join(dir,name);
      fs.mkdirSync(path.dirname(dest),{recursive:true});
      fs.copyFileSync(path.join(root,name),dest);
    }
    fs.mkdirSync(path.join(dir,'src/assets/writing/posts'),{recursive:true});
    fs.writeFileSync(path.join(dir,'src/assets/projects.json'),JSON.stringify([{category:'HIDDEN',items:[]}]));
    fs.writeFileSync(path.join(dir,'src/assets/writing/posts/booklet.html'),'<h1 data-slug="cpu-report" data-period="2024–2025" data-kind="report" data-toc="CPU report">CPU &amp; FPGA</h1>\n<p>Hardware and assembler.</p>');
    const out=spawnSync(process.execPath,[path.join(dir,'scripts/build-writing.mjs')],{encoding:'utf8'});
    assert.equal(out.status,0,out.stderr);
    return fs.readFileSync(path.join(dir,'src/assets/site-content/publications.html'),'utf8');
  } finally {fs.rmSync(dir,{recursive:true,force:true});}
}

test('each writing entry has one native, full-row link that survives heading text-reveal',()=>{
  const html=generatedIndex();
  assert.match(html,/<h2\b[^>]*class="writing-entry-title"[^>]*>CPU &amp; FPGA<\/h2>/);
  assert.match(html,/<a\b[^>]*class="writing-entry-hitbox"[^>]*href="\/project\?Writing--cpu-report"[^>]*data-pointer[^>]*aria-labelledby="cpu-report"[^>]*><\/a>/);
  assert.doesNotMatch(html,/\[direct_a href="\/project\?Writing--cpu-report"\]/);
  assert.equal((html.match(/class="writing-entry-hitbox"/g)||[]).length,1);
});

test('row hitbox covers the entry and shows hover/focus affordances without new page styles',()=>{
  const css=fs.readFileSync(path.join(root,'src/css/writing.css'),'utf8');
  assert.match(css,/\.writing-index \.writing-entry\s*\{[^}]*position:\s*relative;/);
  assert.match(css,/\.writing-index \.writing-entry-hitbox\s*\{[^}]*position:\s*absolute;[^}]*inset:\s*0;/);
  assert.match(css,/\.writing-entry:focus-within/);
  assert.match(css,/\.writing-entry:hover/);
  assert.doesNotMatch(css,/main:has\(|section\.project|font-family\s*:/);
});

test('the site does not let GSAP SplitText replace the publication row anchor',()=>{
  const js=fs.readFileSync(path.join(root,'src/js/modules/projects.js'),'utf8');
  assert.match(js,/const els2 = document\.querySelectorAll\("section\.content p, section\.content li"\);/);
  assert.match(js,/\.closest\(['"]\.writing-entry['"]\)/);
});
