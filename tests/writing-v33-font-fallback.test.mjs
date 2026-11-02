import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = rel => fs.readFileSync(new URL('../'+rel,import.meta.url),'utf8');

test('Writing article identity is set and reset on the same main element', async()=>{
  const {markWritingArticle} = await import('../src/js/modules/writingTypography.mjs');
  assert.equal(typeof markWritingArticle,'function');
  const calls=[];
  const main={classList:{toggle:(name,enabled)=>calls.push({name,enabled})}};
  assert.equal(markWritingArticle(main,'Writing--cpu-diploma-booklet',''),true);
  assert.equal(markWritingArticle(main,'something-else',''),false);
  assert.equal(markWritingArticle(main,'generated-route','Writing--another-article'),true);
  assert.deepEqual(calls,[
    {name:'is-writing-article',enabled:true},
    {name:'is-writing-article',enabled:false},
    {name:'is-writing-article',enabled:true}
  ]);
});

test('writing headings use original Sterion outlines but exclude its decorative hyphen glyph',()=>{
  const css=read('src/css/writing.css');
  assert.match(css, /@font-face\s*\{[^}]*font-family:\s*['"]SterionWritingSafe['"][^}]*unicode-range:\s*U\+0000-002C,\s*U\+002E-10FFFF/s);
  assert.match(css,/main\.is-writing-article\s+section\.project\.hero\s+h1/);
  assert.match(css,/main\.is-writing-article\s+section\.content\s+h1/);
  assert.match(css,/font-family:\s*['"]SterionWritingSafe['"],\s*['"]PP Neue Montreal Mono['"]/);
  assert.match(read('src/css/imports.js'),/import ['"]\.\/writing\.css['"]/);
});

test('project renderer sets Writing-only class before inserting article headings',()=>{
  const js=read('src/js/modules/projects.js');
  assert.match(js,/import\s*\{\s*normalizeWritingTitles\s*\}/);
  assert.match(js,/import\s*\{\s*markWritingArticle\s*\}/);
  const cleared=js.indexOf('$("main").html("");');
  const marked=js.indexOf("const isWritingArticle = markWritingArticle(document.querySelector('main'), name, p.name);");
  const inserted=js.indexOf('        //create section',cleared);
  assert.ok(cleared>=0 && marked>cleared && inserted>marked,'class must be set before headings are inserted');
  assert.match(js, /if \(isWritingArticle\) \{\s*document\.fonts\.load\('400 100px \"SterionWritingSafe\"'/s, 'webfont re-measurement follows alias loading');
});
