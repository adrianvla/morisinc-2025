import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {renderProjectHeroMedia,mediaForRoute} from '../src/js/modules/projectMedia.mjs';
const read=path=>fs.readFileSync(new URL(path,import.meta.url),'utf8');
const js=()=>read('../src/js/modules/fetchProjects.js');
const projects=JSON.parse(read('../src/assets/projects.json'));
const catalogue=JSON.parse(read('../src/assets/project-media.json'));

test('Explore destinations render through the same addProject path as Selected projects',()=>{
  const source=js();
  assert.match(source,/category\.items\.forEach\(project\s*=>/);
  assert.doesNotMatch(source,/if\s*\(category\.category\s*===\s*["']Explore["']\)/);
  assert.doesNotMatch(source,/function addExploreLink\(/);
  assert.match(source,/addProject\(project\.name,\s*desc,\s*project\.image,\s*project\.directURL,\s*project\.url,/);
});

test('The existing addProject builds its background from the shared project collage',()=>{
  const source=js();
  assert.match(source,/from\s*["']\.\/projectMedia\.mjs["']/);
  assert.match(source,/renderProjectHeroMedia\(mediaRecord\)/);
  assert.match(source,/mediaForRoute\(mediaManifest,\s*project\.name\)/);
  assert.match(source,/await\s+loadProjectMedia\(\)/);
  assert.doesNotMatch(source,/img_src\.replace\('img','img-low-res'\).*\?\?/);
});

test('No-cover Explore pages use compiled media when the source images exist',()=>{
 const explore=projects.find(c=>c.category==='Explore').items;
 assert.ok(explore.some(p=>p.name==='Timeline'));
 assert.ok(explore.some(p=>p.name==='Research'));
 for(const p of explore){
  if(p.image)continue;
  const record=mediaForRoute(catalogue,p.name);
  if(!record?.hero)continue; // No valid images means no invented collage.
  const html=renderProjectHeroMedia(record);
  assert.match(html,/<img/);
  assert.doesNotMatch(html,/<video\b|project-hero-tile/);
 }
});

test('Shared home/project hero displays one compiled image and preserves the title',()=>{
 const css=read('../src/css/project.css');
 assert.match(css,/section\.project\s+\.project-hero-mosaic\s*\{/);
 assert.match(css,/project-hero-mosaic\s*~\s*h1/);
 assert.match(css,/project-hero-mosaic\s*>\s*\.pixelation-wrapper/);
});

test('Timeline header inherits the same height and typography as other project pages',()=>{
  const css=read('../src/css/timeline.css');
  assert.doesNotMatch(css,/\.main-content:has\(> \.content \.timeline-view\) > \.project\.hero\s*\{/);
  assert.doesNotMatch(css,/\.main-content:has\(> \.content \.timeline-view\) > \.project\.hero h1\s*\{/);
});
