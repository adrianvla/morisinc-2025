import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {collectProjectMedia} from '../scripts/build-project-media.mjs';
import * as renderer from '../src/js/modules/projectMedia.mjs';

const m=(id,n,src)=>({url:`/assets/img/${id}-${n}.png`,caption:id,sourceEntry:src??id});
const projectNames=['Overview','Branch A','Branch B','Subproject'];
const projects=[{category:'Explore',items:projectNames.map(name=>({name,url:name.replaceAll(' ','-').toLowerCase()+'.html',image:''}))}];
const articles={
 'overview.html':'[direct_a href="/project?Branch-A"]Branch A[/direct_a] [direct_a href="/project?Branch-B"]Branch B[/direct_a]',
 'branch-a.html':'[direct_a media-child href="/project?Subproject"]Subproject[/direct_a]',
 'branch-b.html':'',
 'subproject.html':'[img src="/assets/img/subproject-1.png"]sub[/img]'
};
const data={entries:[
 {id:'a',title:'Branch A',links:[{href:'/project?Branch-A'}],categories:['research']},
 {id:'b',title:'Branch B',links:[{href:'/project?Branch-B'}],categories:['research']},
 {id:'sub',title:'Subproject',links:[{href:'/project?Subproject'}],categories:['research']}
],views:[]};
const mediaFor=e=>({main:e.id==='a'?[m('a',1),m('a',2)]:e.id==='b'?[m('b',1),m('b',2)]:[],archive:[]});

test('shared collection recursively samples first media of every child before seconds',()=>{
 const catalogue=collectProjectMedia(data,projects,mediaFor,{articles});
 const urls=catalogue.pages.overview.images.map(x=>x.url);
 assert.deepEqual(urls.slice(0,3),['/assets/img/a-1.png','/assets/img/b-1.png','/assets/img/subproject-1.png']);
 assert.ok(urls.indexOf('/assets/img/a-2.png')>urls.indexOf('/assets/img/b-1.png'));
});

test('project hero renders one compiled image with the existing lazy loader',()=>{
 const html=renderer.renderProjectHeroMedia({hero:{
  full:'/assets/img/generated-heroes/overview.webp',
  low:'/assets/img-low-res/generated-heroes/overview.webp'
 }});
 assert.match(html,/class="project-hero-mosaic/);
 assert.equal((html.match(/<img\b/g)||[]).length,1);
 assert.match(html,/data-src="\/assets\/img\/generated-heroes\/overview\.webp/);
 assert.doesNotMatch(html,/project-hero-tile|<video\b/);
});

test('hero CSS only paints a compiled image and keeps the title above it',()=>{
 const css=fs.readFileSync(new URL('../src/css/project.css',import.meta.url),'utf8');
 assert.match(css,/section\.project\s+\.project-hero-mosaic/);
 assert.match(css,/project-hero-mosaic\s*>\s*\.pixelation-wrapper/);
 assert.match(css,/project-hero-mosaic\s*~\s*h1/);
 assert.doesNotMatch(css,/project-hero-primary|project-hero-tile\.is-video/);
});

test('no-image hero uses its compiled collage without creating an article gallery',async()=>{
 const originalFetch=global.fetch;
 global.fetch=async()=>({ok:true,json:async()=>({pages:{overview:{hero:{full:'/assets/img/generated-heroes/x.webp',low:'/assets/img-low-res/generated-heroes/x.webp'}}}})});
 try{
  let heroMarkup='';const hero={querySelector:()=>null,insertAdjacentHTML(_where,html){heroMarkup+=html}};
  const main={querySelector(sel){return sel==='section.project.hero'?hero:null}};
  const content={closest(){return main}};
  assert.equal(await renderer.insertProjectMedia(content,'Overview'),true);
  assert.match(heroMarkup,/project-hero-mosaic/);
 }finally{global.fetch=originalFetch}
});

test('a manually configured cover remains, even if a compiled image is available',async()=>{
 const path=await import('../src/js/modules/projectMedia.mjs?cover-v40');
 const prior=global.fetch;
 global.fetch=async()=>({ok:true,json:async()=>({pages:{overview:{hero:{full:'/assets/img/generated-heroes/x.webp',low:'/assets/img-low-res/generated-heroes/x.webp'}}}})});
 try {
  let heroMarkup='';const img={};
  const hero={querySelector(sel){return sel.includes('img')?img:null},insertAdjacentHTML(_p,s){heroMarkup+=s}};
  const main={querySelector:()=>hero};const content={closest:()=>main};
  assert.equal(await path.insertProjectMedia(content,'Overview'),false);
  assert.equal(heroMarkup,'');
 }finally{global.fetch=prior}
});

test('uncompiled URLs cannot create a runtime collage, and untrusted URLs are rejected',()=>{
 assert.equal(renderer.renderProjectHeroMedia({images:[m('a',1)]}),'');
 assert.equal(renderer.renderProjectHeroMedia({hero:{full:'javascript:evil()',low:'javascript:evil()'}}),'');
});
