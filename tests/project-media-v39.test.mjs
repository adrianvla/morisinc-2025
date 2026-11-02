import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as builder from '../scripts/build-project-media.mjs';
import {renderProjectHeroMedia,renderProjectMedia} from '../src/js/modules/projectMedia.mjs';
const {collectProjectMedia}=builder;

const html=`<h1>Simulation</h1>
  <div class="carousel">[img src="/assets/img/sim-phys1.png"]Photo[/img]
  [img src="/assets/img/sim-phys2.png"]Photo[/img]</div>
  <p>[img src="/assets/img/sim-phys3-debug.png"]Debug[/img]</p>
  [video src="https://cdn.example.test/simulation-2024.mp4"]Physics[/video]
  [video src="https://cdn.example.test/voxels-2025.mp4"]Voxel[/video]
  <video><source src="/assets/videos/raytracing.webm" type="video/webm"></video>`;
const data={entries:[{id:'sim',title:'Physics simulator',categories:['research'],links:[{href:'/project?Simulation'}]}],views:[]};
const projects=[{category:'Explore',items:[{name:'Simulation',image:'',url:'simulation.html'}]}];
const imageFor=()=>({main:[{url:'/assets/img/sim-phys1.png',thumbnail:'/assets/img-low-res/sim-phys1.png'}],archive:[]});

test('article videos and stills are discovered for compile-time extraction',()=>{
  const videos=builder.articleVideos(html);
  assert.deepEqual(videos.map(x=>x.url),[
    'https://cdn.example.test/simulation-2024.mp4','https://cdn.example.test/voxels-2025.mp4','/assets/videos/raytracing.webm'
  ]);
  const images=collectProjectMedia(data,projects,imageFor,{articles:{'simulation.html':html}}).pages.simulation.images;
  assert.equal(images.filter(x=>x.type==='video').length,3);
  assert.equal(images.filter(x=>x.type!=='video').length,3);
});

test('the hero uses only a compiled raster with an ordinary low/high lazy-loaded img',()=>{
  const record={images:[{type:'video',url:'https://cdn.example.test/x.mp4'}],hero:{full:'/assets/img/generated-heroes/simulation.webp',low:'/assets/img-low-res/generated-heroes/simulation.webp'}};
  const hero=renderProjectHeroMedia(record);
  assert.equal((hero.match(/<img\b/g)||[]).length,1);
  assert.match(hero,/src="\/assets\/img-low-res\/generated-heroes\/simulation\.webp"/);
  assert.match(hero,/data-src="\/assets\/img\/generated-heroes\/simulation\.webp"/);
  assert.doesNotMatch(hero,/<video\b|project-hero-tile|background-image:/);
});

test('automatic auxiliary galleries never embed video and preserve the bandwidth placeholder',()=>{
  const output=renderProjectMedia({images:[
    {url:'/assets/img/original.png',thumbnail:'/assets/img-low-res/original.png',type:'image',sourceTitle:'Photo'},
    {url:'https://cdn.example.test/presentation.mp4',type:'video',sourceTitle:'Recording'},
  ]});
  assert.match(output,/src="\/assets\/img-low-res\/original\.png"/);
  assert.match(output,/data-src="\/assets\/img\/original\.png"/);
  assert.doesNotMatch(output,/<video\b/);
});

test('catalogue resolves low-res article references to the original source for compilation',()=>{
  const article='[img src="/assets/img-low-res/mlearn.webp"]Original[/img]';
  const collection=collectProjectMedia(data,projects,()=>({main:[],archive:[]}),{articles:{'simulation.html':article}});
  assert.equal(collection.pages.simulation.images[0].url,'/assets/img/mlearn.webp');
});

test('home cards use author-selected covers and keep the existing low/high loading pair',()=>{
  const code=fs.readFileSync(new URL('../src/js/modules/fetchProjects.js',import.meta.url),'utf8');
  assert.match(code,/const artwork\s*=\s*img_src/);
  assert.match(code,/renderProjectHeroMedia\(mediaRecord\)/);
  assert.match(code,/img_src\.replace\('img','img-low-res'\)/);
  assert.doesNotMatch(code,/mediaRecord\?\.images\?\.length\s*>\s*1/);
});

test('existing manually selected page cover is not removed or replaced',async()=>{
  const renderer=await import('../src/js/modules/projectMedia.mjs?author-cover-v40');
  const prior=global.fetch;
  global.fetch=async()=>({ok:true,json:async()=>({pages:{simulation:{hero:{full:'/assets/img/generated-heroes/x.webp',low:'/assets/img-low-res/generated-heroes/x.webp'}}}})});
  try{
    let inserted='';const image={remove(){throw Error('author cover must not be removed')}};
    const hero={querySelector(sel){return sel==='img, picture'?image:null;},insertAdjacentHTML(_p,x){inserted+=x;}};
    const main={querySelector(){return hero}};
    const content={closest(){return main}};
    assert.equal(await renderer.insertProjectMedia(content,'Simulation'),false);
    assert.equal(inserted,'');
  }finally{global.fetch=prior}
});
