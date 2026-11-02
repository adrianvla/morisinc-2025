#!/usr/bin/env node
/** Extract actual stills from timeline projects with videos but no images.
 * Run explicitly via npm run timeline:frames; the normal site build stays offline.
 * Requires ffmpeg/ffprobe. Never substitutes images from an unrelated project.
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {mediaFor} from './timeline-media.mjs';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const VIDEO_RE=/\[video\s+src\s*=\s*["']([^"']+)["']\s*\]|<video\b[^>]*\bsrc\s*=\s*["']([^"']+)["']|<source\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi;
const FRAME_PCT=[.15,.30,.50,.70,.85];
const MAX_BYTES=350*1024*1024;
export function chooseFrameTimes(duration){
 if(!Number.isFinite(duration)||duration<=0)throw new Error('Video has no positive duration');
 return FRAME_PCT.map(fraction=>Math.min(Math.max(0.1,duration*fraction),Math.max(0.1,duration-0.1)));
}
export function videoUrls(html){
 return [...html.matchAll(VIDEO_RE)].map(m=>m[1]||m[2]||m[3]).filter(Boolean);
}
export function discoverVideoFallbacks({data,root=ROOT}){
 const seen=new Set(),tasks=[];
 for(const entry of data.entries){
  // mediaFor is the source-of-truth gallery. A project with real imagery
  // must never be overwritten by extracted video frames.
  const available=mediaFor(entry,data);
  if(available.main.length || available.archive.length)continue;
  const source=entry.source?.file;
  if(!source || !source.endsWith('.html'))continue;
  const file=path.resolve(root,source),base=path.join(root,'src/assets/site-content');
  if(!(file.startsWith(base+path.sep)&&fs.existsSync(file)))continue;
  const links=videoUrls(fs.readFileSync(file,'utf8'));
  for(const url of links){
   if(!/\.(?:mp4|webm|mov|m4v)(?:[?#]|$)/i.test(url))continue;
   if(!seen.has(entry.id)){tasks.push({entryId:entry.id,title:entry.title,url,article:source});seen.add(entry.id);}
   break;
  }
 }
 return tasks.sort((a,b)=>Number(b.entryId==='learn-online')-Number(a.entryId==='learn-online'));
}
function run(command,args,{timeout=60000}={}){
 const proc=spawnSync(command,args,{encoding:'utf8',timeout,maxBuffer:1024*1024*4});
 if(proc.error)throw new Error(`${command}: ${proc.error.message}`);
 if(proc.status!==0)throw new Error(`${command} exited ${proc.status}: ${proc.stderr?.slice(-700)||'unknown error'}`);
 return proc.stdout.trim();
}
/** Prefer small WebP stills, but macOS/other FFmpeg builds may lack libwebp. */
function preferredFrameFormat(){
 try {
  const encoders=run('ffmpeg',['-hide_banner','-encoders'],{timeout:10000});
  return /(?:^|\s)libwebp(?:\s|$)/m.test(encoders)?'webp':'png';
 } catch {return 'png';}
}
function luminanceFeatures(filename){
 const proc=spawnSync('ffmpeg',['-hide_banner','-loglevel','error','-i',filename,'-frames:v','1','-vf','scale=16:16,format=gray','-f','rawvideo','-'],{encoding:null,timeout:12000,maxBuffer:500000});
 if(proc.status!==0 || proc.stdout.length!==256)throw new Error('Failed to analyze sample frame');
 const values=proc.stdout,mean=values.reduce((a,v)=>a+v,0)/values.length;
 const variance=values.reduce((a,v)=>a+(v-mean)**2,0)/values.length;
 return {values,mean,variance};
}
function sufficientlyDifferent(feature,previous){
 if(feature.mean<10||feature.mean>248||feature.variance<38)return false;
 return previous.every(old=>{
  let delta=0;
  for(let i=0;i<feature.values.length;i++)delta+=Math.abs(feature.values[i]-old.values[i]);
  return delta/feature.values.length>=3.0;
 });
}
/** Fully local extractor; `input` can be a real downloaded video or a test fixture. */
export async function extractVideoFrames({input,outputDir,maxFrames=5}){
 const duration=Number(run('ffprobe',['-v','error','-show_entries','format=duration','-of','default=noprint_wrappers=1:nokey=1',input],{timeout:30000}));
 if(!Number.isFinite(duration)||duration<=0)throw new Error('ffprobe could not determine duration');
 const count=Math.min(5,Math.max(1,Math.floor(maxFrames)));
 const videoInfo=JSON.parse(run('ffprobe',['-v','error','-select_streams','v:0','-show_entries','stream=width','-of','json',input],{timeout:30000}));
 const sourceWidth=videoInfo.streams?.[0]?.width||960;
 const outputWidth=Math.min(960,sourceWidth);
 await fsp.mkdir(outputDir,{recursive:true});
 const features=[],files=[],times=chooseFrameTimes(duration).slice(0,count);
 let format=preferredFrameFormat();
 for(let i=0;i<times.length;i++){
  const base=path.join(outputDir,`frame-${String(i+1).padStart(2,'0')}`);
  let accepted=false;
  // A small time offset can dodge transition/blank frames while remaining
  // near the intended 15/30/50/70/85 percent sampling positions.
  for(const offset of [0,.02,-.02,.05,-.05]){
   const time=Math.min(Math.max(0,times[i]+duration*offset),Math.max(0,duration-.1));
   try{
    const encode=selected=>{
      const output=`${base}.${selected}`;
      const args=['-nostdin','-hide_banner','-loglevel','error','-y','-ss',time.toFixed(3),'-i',input,
        '-frames:v','1','-vf',`scale=${outputWidth}:-2`,'-c:v',selected==='webp'?'libwebp':'png'];
      if(selected==='webp')args.push('-quality','81','-compression_level','4');
      run('ffmpeg',[...args,output],{timeout:45000});
      return output;
    };
    let output;
    try {output=encode(format);}
    catch (error) {
      if(format!=='webp')throw error;
      // Some binaries advertise libwebp but cannot actually initialize it.
      // Fall back for this frame and the rest of the video.
      await fsp.rm(`${base}.webp`,{force:true});
      output=encode('png');
      format='png';
    }
    const feature=luminanceFeatures(output);
    if(!sufficientlyDifferent(feature,features))continue;
    features.push(feature);files.push(output);accepted=true;break;
   }catch(e){
    if(offset===-.05)throw e;
   }
  }
  if(!accepted){
   await fsp.rm(`${base}.webp`,{force:true});
   await fsp.rm(`${base}.png`,{force:true});
  }
 }
 if(!files.length)throw new Error('Every sampled frame was blank or visually duplicated');
 return {duration,files};
}
/** Streaming download with a size cap; no URL is stored in the website. */
async function downloadVideo(url,destination){
 const u=new URL(url);
 if(u.protocol!=='https:'||u.username||u.password)throw new Error('Only HTTPS video sources are supported');
 const response=await fetch(u,{signal:AbortSignal.timeout(120000)});
 if(!response.ok||!response.body)throw new Error(`Video returned HTTP ${response.status}`);
 if(new URL(response.url).protocol!=='https:')throw new Error('Video redirect must remain HTTPS');
 const stated=Number(response.headers.get('content-length'));
 if(stated>MAX_BYTES)throw new Error('Video exceeds 350 MiB cap');
 let count=0;
 const file=await fsp.open(destination,'wx');
 try{
  for await(const bytes of response.body){
   count+=bytes.length;
   if(count>MAX_BYTES)throw new Error('Video exceeds 350 MiB cap');
   await file.write(bytes);
  }
 }finally{await file.close();}
 if(count<4096)throw new Error('Video download is empty or too small');
}
export async function extractMissingVideoMedia({data,root=ROOT,only=null,localFile=null}){
 const all=discoverVideoFallbacks({data,root});
 const tasks=only?all.filter(task=>task.entryId===only):all;
 const report=[];
 for(const task of tasks){
  try {
   const target=path.join(root,'src/assets/img/video-frames',task.entryId);
   const present=fs.existsSync(target)?fs.readdirSync(target).filter(n=>/^frame-\d+\.(?:webp|png)$/.test(n)):[];
   if(present.length){report.push({...task,status:'already-extracted',frames:present.length});continue;}
   const scratch=await fsp.mkdtemp(path.join(os.tmpdir(),`timeline-${task.entryId}-`));
   try{
    let input=localFile;
    if(!input){input=path.join(scratch,'video.mp4');await downloadVideo(task.url,input);}
    const output=path.join(scratch,'frames');
    const result=await extractVideoFrames({input,outputDir:output});
    // Never publish a half-extracted gallery if a download, decode or render fails.
    await fsp.mkdir(path.dirname(target),{recursive:true});
    await fsp.rename(output,target);
    report.push({...task,status:'extracted',frames:result.files.length,duration:result.duration});
   } finally{await fsp.rm(scratch,{recursive:true,force:true});}
  } catch(error) {report.push({...task,status:'failed',frames:0,error:error.message});}
 }
 return report;
}
async function main(){
 const args=process.argv.slice(2),apply=args.includes('--apply');
 if(!apply && !args.includes('--check'))throw new Error('Usage: npm run timeline:frames -- --check|--apply [--only learn-online] [--file /local/video.mp4]');
 const index=args.indexOf('--only'),fileIndex=args.indexOf('--file');
 const only=index>=0?args[index+1]:null;
 const localFile=fileIndex>=0?path.resolve(args[fileIndex+1]):null;
 const data=JSON.parse(await fsp.readFile(path.join(ROOT,'src/assets/timeline.json'),'utf8'));
 if(!apply){for(const item of discoverVideoFallbacks({data,root:ROOT}))console.log(`${item.entryId}: ${item.url}`);return;}
 const results=await extractMissingVideoMedia({data,root:ROOT,only,localFile});
 for(const result of results)console.log(`${result.entryId}: ${result.status} (${result.frames} frames)${result.error?' — '+result.error:''}`);
 if(!results.length)console.log('No video-only projects need sampling.');
 if(results.some(x=>x.status==='failed'))process.exitCode=1;
 console.log('Rebuild timeline with: npm run timeline');
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(e=>{console.error(e.message);process.exitCode=1;});
