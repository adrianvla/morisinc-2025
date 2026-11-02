import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {mediaFor,renderMedia} from '../scripts/timeline-media.mjs';
import {discoverVideoFallbacks,extractVideoFrames,chooseFrameTimes,videoUrls} from '../scripts/extract-timeline-video-frames.mjs';
import {renderTimeline} from '../scripts/build-timeline.mjs';
const root=path.resolve(new URL('../',import.meta.url).pathname);
const data=JSON.parse(fs.readFileSync(path.join(root,'src/assets/timeline.json'),'utf8'));
const get=id=>data.entries.find(e=>e.id===id);

test('five user-supplied Intelligent Subtitles screenshots are shown, not modern mLearn media',()=>{
 const s=mediaFor(get('subtitles'),data).main;
 assert.equal(s.length,5);
 assert.ok(s.every(item=>item.url.startsWith('/assets/img/author-media/subtitles/')),JSON.stringify(s));
 for(const asset of s)assert.ok(fs.existsSync(path.join(root,'src',asset.url)),asset.url);
 assert.ok(renderMedia(get('subtitles'),data).includes('timeline-media-collage'));
 const html=renderTimeline(data,data.views[0]);
 assert.match(html,/data-timeline-entry="subtitles"/);
 assert.match(html,/src="\/assets\/img-low-res\/author-media\/subtitles\//);
 assert.ok(mediaFor(get('mlearn'),data).main.every(x=>!x.url.includes('author-media/subtitles')));
});

test('Intelligent Subtitles has a distinct internal project route, no forced mLearn redirect',()=>{
 const entry=get('subtitles');
 assert.ok(entry.links.some(link=>link.href==='/project?Intelligent-Subtitles'));
 assert.ok(!entry.links.some(link=>link.href==='/project?mLearn'));
 assert.ok(fs.existsSync(path.join(root,entry.source.file)));
 const projects=JSON.parse(fs.readFileSync(path.join(root,'src/assets/projects.json'),'utf8'));
 assert.ok(projects.some(c=>c.items.some(i=>i.name==='Intelligent Subtitles'&&i.url==='intelligent-subtitles.html')));
});

test('video-only entries are queued until images have been extracted',()=>{
 const tasks=discoverVideoFallbacks({data,root});
 const entry=get('learn-online');
 const html=fs.readFileSync(path.join(root,entry.source.file),'utf8');
 const videos=videoUrls(html).filter(url=>/\.(?:mp4|webm|mov|m4v)(?:[?#]|$)/i.test(url));
 assert.ok(videos.length>0,'Learn Online must retain its source video');
 const media=mediaFor(entry,data);
 const task=tasks.find(x=>x.entryId==='learn-online');
 if(media.main.length||media.archive.length){
  // Sampling is a one-time migration; existing frames mean there is no work left.
  assert.equal(task,undefined,'Already-illustrated projects must not be queued again');
 }else{
  assert.ok(task,'Projects without images must be discovered for sampling');
  assert.ok(videos.includes(task.url),'The queued video must belong to this project');
 }
 assert.ok(tasks.every(x=>{
  const resolved=mediaFor(get(x.entryId),data);
  return !resolved.main.length&&!resolved.archive.length;
 }),'Only entries without images may be queued');
 assert.ok(!tasks.some(x=>x.entryId==='subtitles'));
});

test('five distinct temporal sample targets avoid opening and closing frames',()=>{
 assert.deepEqual(chooseFrameTimes(100).map(Math.round),[15,30,50,70,85]);
});

test('local test video can be sampled into real image stills', {timeout:40000},async t=>{
 if(spawnSync('ffmpeg',['-version']).status!==0){t.skip('ffmpeg unavailable');return;}
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'timeline-video-test-'));
 try {
  const input=path.join(dir,'demo.mp4');
  const movie=spawnSync('ffmpeg',['-y','-loglevel','error','-f','lavfi','-i','testsrc2=size=320x180:rate=5:duration=12','-an','-pix_fmt','yuv420p',input],{timeout:15000});
  assert.equal(movie.status,0,movie.stderr?.toString());
  const out=path.join(dir,'output');
  const result=await extractVideoFrames({input,outputDir:out,maxFrames:5});
  assert.ok(result.files.length>=4,JSON.stringify(result));
  for(const f of result.files){
    const bytes=fs.readFileSync(f);
    if(f.endsWith('.webp')){
      assert.equal(bytes.toString('ascii',0,4),'RIFF');
      assert.equal(bytes.toString('ascii',8,12),'WEBP');
    } else {
      assert.ok(f.endsWith('.png'),`Unexpected image extension: ${f}`);
      assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
    }
  }
 } finally {fs.rmSync(dir,{recursive:true,force:true});}
});

test('frame extraction works with FFmpeg that has PNG but no libwebp encoder', {timeout:40000}, async t=>{
 if(spawnSync('ffmpeg',['-version']).status!==0){t.skip('ffmpeg unavailable');return;}
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'timeline-no-webp-'));
 const originalPath=process.env.PATH;
 try {
  const input=path.join(dir,'fixture.mp4');
  const video=spawnSync('ffmpeg',['-y','-loglevel','error','-f','lavfi','-i','testsrc2=size=320x180:rate=5:duration=12','-an','-pix_fmt','yuv420p',input],{timeout:15000});
  assert.equal(video.status,0,video.stderr?.toString());
  const actualFfmpeg=originalPath.split(path.delimiter).map(p=>path.join(p,'ffmpeg')).find(f=>fs.existsSync(f));
  assert.ok(actualFfmpeg,'ffmpeg binary not found');
  const bin=path.join(dir,'bin');fs.mkdirSync(bin);
  const sh=path.join(bin,'ffmpeg');
  // This executable delegates real decoding/PNG encoding while rejecting WebP.
  // Its advertised encoders deliberately omit libwebp, reproducing macOS builds.
  fs.writeFileSync(sh,`#!/bin/sh\nfor arg in "$@"; do\n if [ "$arg" = "-encoders" ]; then\n  printf ' V..... png PNG encoder\\n'\n  exit 0\n fi\n if [ "$arg" = "libwebp" ]; then\n  echo "Unknown encoder 'libwebp'" >&2\n  exit 8\n fi\ndone\nexec '${actualFfmpeg.replaceAll("'","'\\''")}' "$@"\n`,{mode:0o755});
  process.env.PATH=bin+path.delimiter+originalPath;
  const out=path.join(dir,'frames');
  const result=await extractVideoFrames({input,outputDir:out});
  assert.ok(result.files.length>=4,JSON.stringify(result));
  for(const f of result.files){
   assert.ok(f.endsWith('.png'),`Expected PNG fallback: ${f}`);
   const signature=fs.readFileSync(f).subarray(0,8).toString('hex');
   assert.equal(signature,'89504e470d0a1a0a');
  }
 } finally {process.env.PATH=originalPath;fs.rmSync(dir,{recursive:true,force:true});}
});

test('PNG video fallback is discoverable by the normal project collage',()=>{
 const folder=path.join(root,'src/assets/img/video-frames/learn-online');
 const filename=path.join(folder,'frame-99.png');
 fs.mkdirSync(folder,{recursive:true});
 assert.ok(!fs.existsSync(filename),'Test fixture must not overwrite a real image');
 try {
  fs.writeFileSync(filename,Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScL/nwAAAABJRU5ErkJggg==','base64'));
  const fresh=structuredClone(data);
  const images=mediaFor(get('learn-online'),fresh).main;
  assert.ok(images.some(x=>x.url.endsWith('/video-frames/learn-online/frame-99.png')),JSON.stringify(images));
 } finally {fs.rmSync(filename,{force:true});}
});
