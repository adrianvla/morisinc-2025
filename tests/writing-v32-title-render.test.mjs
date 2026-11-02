import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));

test('Writing builder preserves canonical article titles in source metadata and HTML', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'writing-v32-title-'));
  try {
    for (const rel of ['scripts/build-writing.mjs', 'scripts/vendor/marked.cjs']) {
      const dst = path.join(temp,rel);
      fs.mkdirSync(path.dirname(dst),{recursive:true});
      fs.copyFileSync(path.join(root,rel),dst);
    }
    const assets = path.join(temp,'src/assets');
    fs.mkdirSync(path.join(assets,'writing/posts'),{recursive:true});
    fs.writeFileSync(path.join(assets,'projects.json'),JSON.stringify([{category:'HIDDEN',items:[]}]));
    fs.writeFileSync(path.join(assets,'writing/posts/report.html'),
      '<h1 data-slug="report" data-date="2026-10-29" data-kind="report">64-bit CPU report</h1>\n<p>64-bit prose.</p>');
    const run=spawnSync(process.execPath,[path.join(temp,'scripts/build-writing.mjs')],{encoding:'utf8'});
    assert.equal(run.status,0,run.stderr);
    const project=JSON.parse(fs.readFileSync(path.join(assets,'projects.json'),'utf8'))[0].items[0];
    assert.equal(project.displayName,'64-bit CPU report');
    const page=fs.readFileSync(path.join(assets,'site-content/writing-posts/report.html'),'utf8');
    assert.match(page,/<h1 data-toc="64-bit CPU report">64-bit CPU report<\/h1>/);
    assert.match(page,/64-bit prose\./);
  } finally {fs.rmSync(temp,{recursive:true,force:true});}
});

test('runtime title normalization handles ASCII hyphen without altering nested markup or metadata', async () => {
  const {normalizeWritingTitles}=await import('../src/js/modules/writingTypography.mjs');
  const heroText={nodeValue:'64-bit CPU report'};
  const emText={nodeValue:'pre-post'};
  const htmlTitle={tagName:'H1',dataset:{toc:'pre-post'},childNodes:[{tagName:'EM',childNodes:[emText]}]};
  const hero={tagName:'H1',childNodes:[heroText]};
  const notTitle={nodeValue:'A 64-bit processor in the body.'};
  const scope={
    querySelectorAll(selector){
      assert.equal(selector,'section.project.hero h1, section.content h1');
      return [hero,htmlTitle];
    },
    createTreeWalker(root,mask){
      assert.equal(mask,4);
      const nodes=[];
      function walk(n){if(typeof n.nodeValue==='string')nodes.push(n);for(const child of n.childNodes||[])walk(child);}
      walk(root);
      return {nextNode(){return nodes.shift()||null;}};
    }
  };
  normalizeWritingTitles(scope);
  assert.equal(heroText.nodeValue,'64\u2011bit CPU report');
  assert.equal(emText.nodeValue,'pre\u2011post');
  assert.equal(htmlTitle.dataset.toc,'pre-post');
  assert.equal(notTitle.nodeValue,'A 64-bit processor in the body.');
  normalizeWritingTitles(scope); // idempotent for repeated page navigations
  assert.equal(heroText.nodeValue,'64\u2011bit CPU report');
});

test('project page applies display glyph repair only on Writing routes, before fitting fonts',()=>{
  const script=fs.readFileSync(path.join(root,'src/js/modules/projects.js'),'utf8');
  assert.match(script,/import\s*\{\s*normalizeWritingTitles\s*\}/);
  assert.match(script,/p\.name\.startsWith\(['"]Writing--['"]\)/);
  assert.ok(script.indexOf('normalizeWritingTitles(')>-1);
  assert.ok(script.indexOf('normalizeWritingTitles(')<script.indexOf('initAutoFitText();',script.indexOf('const nameOfTitle')));
});
