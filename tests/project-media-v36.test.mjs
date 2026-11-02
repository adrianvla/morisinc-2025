import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {collectProjectMedia} from '../scripts/build-project-media.mjs';
import {renderProjectMedia} from '../src/js/modules/projectMedia.mjs';

const media=(id,n)=>({url:`/assets/img/${id}${n}.png`,thumbnail:`/assets/img-low-res/${id}${n}.png`,caption:`${id}${n}`});
const groups=(names)=>[{category:'HIDDEN',items:names.map(name=>({name,url:`${name.toLowerCase()}.html`,image:''}))}];

// The same project links and custom [direct_a] tags used by authored articles.
const linked={
  'root.html':'<p>[direct_a href="/project?A"]A[/direct_a] [direct_a href="/project?B"]B[/direct_a]</p>',
  'a.html':'<p>[direct_a media-child href="/project?C"]C[/direct_a]</p>',
  'b.html':'<p>[direct_a href="/project?Root"]Root[/direct_a]</p>', // cycle
  'c.html':'<div class="carousel">[img src="/assets/img/c1.png"]C1[/img]</div>',
};
const setup=()=>({
  projects:groups(['Root','A','B','C']),
  data:{entries:[
    {id:'a',title:'A',categories:['work'],links:[{href:'/project?A'}]},
    {id:'b',title:'B',categories:['work'],links:[{href:'/project?B'}]},
    {id:'c',title:'C',categories:['work'],links:[{href:'/project?C'}]},
  ],views:[]},
  mediaFor(entry){
    const imgs={a:[media('a',1),media('a',2)],b:[media('b',1),media('b',2)],c:[media('c',1),media('c',2)]};
    return {main:imgs[entry.id]||[],archive:[]};
  },
});

test('recursive project graph round-robins distinct child branches and does not loop on backlinks',()=>{
  const {projects,data,mediaFor}=setup();
  const manifest=collectProjectMedia(data,projects,mediaFor,{articles:linked});
  const gallery=manifest.pages.root;
  assert.ok(gallery,'Root has images even though its cover and own image list are empty');
  assert.deepEqual(gallery.images.map(x=>x.url).slice(0,4),[
    '/assets/img/a1.png','/assets/img/b1.png','/assets/img/c1.png','/assets/img/b2.png'
  ]);
  assert.deepEqual(gallery.images.map(x=>x.url),[ // remaining A2 and C2 appear in later rounds
    '/assets/img/a1.png','/assets/img/b1.png','/assets/img/c1.png','/assets/img/b2.png','/assets/img/a2.png','/assets/img/c2.png'
  ]);
  assert.equal(gallery.images.length,new Set(gallery.images.map(x=>x.url)).size);
  assert.equal(gallery.images[0].round,0);
  assert.equal(gallery.images[1].round,0);
  assert.ok(gallery.images.at(-1).round>0);
});

test('a child existing carousel feeds parent media without producing an unowned placeholder',()=>{
  const projects=groups(['Root','C']);
  const data={entries:[],views:[]};
  const manifest=collectProjectMedia(data,projects,()=>({main:[],archive:[]}),{articles:{
    'root.html':'<a data-media-child="true" href="/project?C">C</a>',
    'c.html':'<div class="carousel">[img src="/assets/img/c1.png"]C1[/img]</div>'
  }});
  assert.equal(manifest.pages.root.images[0].url,'/assets/img/c1.png');
  assert.equal(manifest.pages.root.images[0].sourcePage,'c');
});

test('duplicate assets with different paths are deduplicated by content, not only URL',()=>{
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'project-media-dedup-'));
  try {
    const dir=path.join(temp,'src','assets','img');fs.mkdirSync(dir,{recursive:true});
    fs.writeFileSync(path.join(dir,'a1.png'),Buffer.from('identical-image-data'));
    fs.writeFileSync(path.join(dir,'b1.png'),Buffer.from('identical-image-data'));
    fs.writeFileSync(path.join(dir,'a2.png'),Buffer.from('different-image-data'));
    const {data,projects,mediaFor}=setup();
    const manifest=collectProjectMedia(data,projects,mediaFor,{root:temp,articles:linked});
    const urls=manifest.pages.root.images.map(x=>x.url);
    assert.ok(urls.includes('/assets/img/a1.png'));
    assert.ok(!urls.includes('/assets/img/b1.png'));
    assert.ok(urls.includes('/assets/img/a2.png'));
  } finally {fs.rmSync(temp,{recursive:true,force:true});}
});

test('category-linked overview is constructed by the same recursion rule, not a Research special case',()=>{
  const projects=groups(['Research','Software','A','B','C']);
  const data={entries:[
    {id:'a',title:'A',categories:['research','software'],links:[{href:'/project?A'}]},
    {id:'b',title:'B',categories:['research'],links:[{href:'/project?B'}]},
    {id:'c',title:'C',categories:['research'],links:[{href:'/project?C'}]},
  ],views:[{id:'software',route:'Software',tags:['software']} ]};
  const manifest=collectProjectMedia(data,projects,e=>({main:[media(e.id,1)],archive:[]}),{articles:{'research.html':'', 'software.html':''}});
  assert.deepEqual(manifest.pages.research.images.map(x=>x.sourceEntry).sort(),['a','b','c']);
  assert.deepEqual(manifest.pages.software.images.map(x=>x.sourceEntry),['a']);
});

test('archived media from nested projects are retained but do not outrank primary images',()=>{
  const {projects,data,mediaFor}=setup();
  const extended=e=>e.id==='a'?{main:[media('a',1)],archive:[{...media('a-booklet',1),url:'/assets/booklets/001.png'},{...media('a-booklet',2),url:'/assets/booklets-en/002.png'}]}:mediaFor(e);
  const gallery=collectProjectMedia(data,projects,extended,{articles:linked}).pages.root;
  assert.ok(gallery.images.some(x=>x.sourceEntry==='b'));
  assert.deepEqual(gallery.archive.map(x=>x.url),['/assets/booklets/001.png','/assets/booklets-en/002.png']);
});


test('a cross-reference to a different project never makes it a child of a leaf page',()=>{
  const projects=groups(['Learn Online','mLearn','Research','Simulation']);
  const data={entries:[
    {id:'learn-online',title:'Learn Online',categories:['software'],links:[{href:'/project?Learn-Online'}]},
    {id:'mlearn',title:'mLearn',categories:['software','research'],links:[{href:'/project?mLearn'}]},
    {id:'sim',title:'Physics simulator',categories:['research'],links:[{href:'/project?Simulation'}]},
  ],views:[]};
  const articles={
    'learn online.html':'[direct_a href="/project?mLearn"]mLearn[/direct_a] is a different project',
    'mlearn.html':'',
    'simulation.html':'[direct_a href="/project?Research"]Research[/direct_a]',
    'research.html':'[direct_a href="/project?Simulation"]Simulation[/direct_a]'
  };
  const graph=collectProjectMedia(data,projects,e=>({main:[media(e.id,1)],archive:[]}),{articles});
  assert.deepEqual(graph.pages.learnonline.images.map(x=>x.sourceEntry),['learn-online']);
  assert.deepEqual(graph.pages.simulation.images.map(x=>x.sourceEntry),['sim']);
  assert.ok(graph.pages.research.images.some(x=>x.sourceEntry==='mlearn'));
  assert.ok(graph.pages.research.images.some(x=>x.sourceEntry==='sim'));
});

test('gallery renders a weighted mosaic with source labels, and collapses secondary rounds',()=>{
  const html=renderProjectMedia({images:[
    {...media('a',1),sourceEntry:'a',sourceTitle:'A',round:0},
    {...media('b',1),sourceEntry:'b',sourceTitle:'B',round:0},
    {...media('a',2),sourceEntry:'a',sourceTitle:'A',round:1},
    {...media('b',2),sourceEntry:'b',sourceTitle:'B',round:1},
  ],archive:[{...media('a-booklet',1),sourceTitle:'A',round:2}]});
  assert.match(html,/class="project-media-mosaic"/);
  assert.match(html,/class="[^"]*is-featured/);
  assert.match(html,/data-round="0"/);
  assert.match(html,/project-media-archive/);
  assert.doesNotMatch(html,/A: A/);
  assert.equal((html.match(/<img /g)||[]).length,5);
});
