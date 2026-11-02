import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {createRequire} from 'node:module';
import {spawnSync} from 'node:child_process';
import {renderProjectHeroMedia} from '../src/js/modules/projectMedia.mjs';

const require=createRequire(import.meta.url);
const sharp=require('sharp');

test('hero requires compiled raster and renders ONE lazy img, never video or runtime tiles',()=>{
 const item={hero:{full:'/assets/img/generated-heroes/research.webp',low:'/assets/img-low-res/generated-heroes/research.webp'},images:[{url:'/assets/img/a.png'},{url:'https://cdn.example.test/a.mp4',type:'video'}]};
 const html=renderProjectHeroMedia(item);
 assert.match(html,/class="project-hero-mosaic/);
 assert.equal((html.match(/<img\b/g)||[]).length,1);
 assert.match(html,/src="\/assets\/img-low-res\/generated-heroes\/research\.webp"/);
 assert.match(html,/data-src="\/assets\/img\/generated-heroes\/research\.webp"/);
 assert.doesNotMatch(html,/<video\b|background-image:|project-hero-tile/);
 assert.equal(renderProjectHeroMedia({images:[{url:'/assets/img/a.png'}]}),'');
});

test('build creates ONE full-size collage and a 144px lazy placeholder using source images',async()=>{
 const {compileProjectHeroes}=await import('../scripts/compile-project-heroes.mjs');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'project-hero-v40-'));
 try{
  const dir=path.join(root,'src','assets','img'); fs.mkdirSync(dir,{recursive:true});
  await sharp({create:{width:500,height:400,channels:3,background:{r:210,g:70,b:35}}}).png().toFile(path.join(dir,'a.png'));
  await sharp({create:{width:700,height:400,channels:3,background:{r:35,g:80,b:210}}}).png().toFile(path.join(dir,'b.png'));
  const result={pages:{research:{images:[{url:'/assets/img/a.png',sourceEntry:'a',round:0},{url:'/assets/img/b.png',sourceEntry:'b',round:0}]},mlearn:{images:[{url:'/assets/img/a.png',sourceEntry:'a',round:0}]}}};
  const projects=[{category:'Explore',items:[{name:'Research',image:'',url:'research.html'},{name:'mLearn',image:'/assets/img/a.png',url:'mlearn.html'}]}];
  await compileProjectHeroes(result,projects,{root,disableVideos:true});
  assert.ok(result.pages.research.hero);
  assert.equal(result.pages.mlearn.hero,undefined,'explicit cover always wins');
  const big=path.join(root,'src',result.pages.research.hero.full.slice(1));
  const small=path.join(root,'src',result.pages.research.hero.low.slice(1));
  assert.ok(fs.existsSync(big));assert.ok(fs.existsSync(small));
  const a=await sharp(big).metadata(),b=await sharp(small).metadata();
  assert.equal(a.format,'webp');assert.equal(b.format,'webp');assert.equal(b.height,144);
  assert.ok(fs.statSync(small).size<fs.statSync(big).size);
 }finally{fs.rmSync(root,{recursive:true,force:true})}
});

test('local video is sampled at build time and never serialized as a video tile', {skip:spawnSync('ffmpeg',['-version']).status!==0},async()=>{
 const {compileProjectHeroes}=await import('../scripts/compile-project-heroes.mjs');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'project-video-v40-'));
 try{
  const dir=path.join(root,'src','assets','videos');fs.mkdirSync(dir,{recursive:true});
  const video=path.join(dir,'demo.mp4');
  const r=spawnSync('ffmpeg',['-hide_banner','-loglevel','error','-y','-f','lavfi','-i','testsrc2=size=320x180:rate=10','-t','3','-c:v','mpeg4',video]);
  assert.equal(r.status,0);
  const manifest={pages:{simulation:{images:[{type:'video',url:'/assets/videos/demo.mp4',sourceEntry:'sim'}]}}};
  const projects=[{category:'Explore',items:[{name:'Simulation',image:'',url:'simulation.html'}]}];
  await compileProjectHeroes(manifest,projects,{root});
  assert.ok(manifest.pages.simulation.hero);
  assert.equal(manifest.pages.simulation.images.length,2);
  assert.ok(manifest.pages.simulation.images.every(x=>x.type==='image'&&/\.webp$/.test(x.url)));
  assert.equal(renderProjectHeroMedia(manifest.pages.simulation).match(/<video\b/),null);
 }finally{fs.rmSync(root,{recursive:true,force:true})}
});

test('compilation fills missing low-resolution twins without changing original images',async()=>{
 const {compileProjectHeroes}=await import('../scripts/compile-project-heroes.mjs');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'project-lowres-v40-'));
 try{
  const images=path.join(root,'src','assets','img');fs.mkdirSync(images,{recursive:true});
  await sharp({create:{width:500,height:320,channels:3,background:'#aabbcc'}}).png().toFile(path.join(images,'source.png'));
  const input=fs.readFileSync(path.join(images,'source.png'));
  const manifest={pages:{mlearn:{images:[{url:'/assets/img/source.png',type:'image'}]},research:{images:[{url:'/assets/img/source.png',type:'image'}]}}};
  const projects=[{category:'Explore',items:[{name:'mLearn',image:'/assets/img/source.png'}, {name:'Research',image:''}]}];
  await compileProjectHeroes(manifest,projects,{root,disableVideos:true});
  const target=path.join(root,'src','assets','img-low-res','source.png');
  assert.ok(fs.existsSync(target));
  assert.equal((await sharp(target).metadata()).height,144);
  assert.equal(manifest.pages.research.images[0].thumbnail,'/assets/img-low-res/source.png');
  assert.equal(manifest.pages.mlearn.hero,undefined);
  assert.deepEqual(fs.readFileSync(path.join(images,'source.png')),input);
 }finally{fs.rmSync(root,{recursive:true,force:true})}
});
