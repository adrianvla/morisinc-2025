/** Compile one optimized, lazy-loadable hero image per project.
 * Only local/generated stills enter the browser: videos are sampled here by FFmpeg.
 * The output uses the same img / img-low-res directory pairing as other project images.
 */
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {spawnSync} from 'node:child_process';

const require=createRequire(import.meta.url);
const FULL_WIDTH=1600;
const FULL_HEIGHT=760;
const LOW_HEIGHT=144;
const MAX_PRIMARY=6;
const MAX_SECONDARY=8;
// Encode exactly once; tune quality here. Output filenames include these settings.
const HERO_WEBP = Object.freeze({quality:95,effort:6,smartSubsample:true});
const hash=s=>createHash('sha256').update(String(s)).digest('hex').slice(0,14);
const safeKey=k=>String(k).replace(/[^a-z0-9_-]/gi,'-').slice(0,90);
const assetPath=(root,url)=>{
  if(typeof url!=='string'||!/^\/assets\/(img|videos)\/[a-zA-Z0-9_.~%/\-]+$/i.test(url))return null;
  let pathname;
  try{pathname=decodeURIComponent(url)}catch{return null}
  const base=path.resolve(root,'src','assets');
  const full=path.resolve(base,pathname.slice('/assets/'.length));
  return full.startsWith(base+path.sep)?full:null;
};
const relativeUrl=(folder,file)=>`/assets/${folder}/${file}`;
function sharpModule(){
  try{return require('sharp')}catch(error){throw Error('Compile-time collages require sharp. Run `npm install --save-dev sharp` once. '+error.message)}
}
function videoInput(root,url,fetchRemote){
  if(typeof url!=='string')return null;
  if(url.startsWith('/assets/videos/')){
    const local=assetPath(root,url);
    return local&&fs.existsSync(local)?local:null;
  }
  return fetchRemote&&/^https:\/\/[^\s"'<>]+\.(?:mp4|webm|mov|m4v|ogv)(?:[?#]|$)/i.test(url)?url:null;
}
function movieDuration(input){
  const r=spawnSync('ffprobe',['-v','error','-show_entries','format=duration','-of','default=noprint_wrappers=1:nokey=1',input],{encoding:'utf8',timeout:6000});
  const value=Number(r.stdout?.trim());
  return r.status===0&&Number.isFinite(value)&&value>0?value:null;
}
/** Video frames are generated once, saved as optimized WebP, then used as stills.
 * Network videos can be permitted for the explicit compilation pass. */
export async function sampleVideoFrames(root,url,{fetchRemote=true,force=false,sharp=sharpModule()}={}){
  const base=path.resolve(root,'src','assets','img','video-frames','compiled');
  const id=hash(url);
  const files=[0,1].map(i=>path.join(base,`${id}-${i+1}.webp`));
  const available=files.filter(p=>fs.existsSync(p)&&fs.statSync(p).size>0);
  if(available.length===files.length&&!force)return files.map(p=>relativeUrl('img',path.relative(path.resolve(root,'src','assets','img'),p).replaceAll(path.sep,'/')));
  const input=videoInput(root,url,fetchRemote);
  if(!input)return available.map(p=>relativeUrl('img',path.relative(path.resolve(root,'src','assets','img'),p).replaceAll(path.sep,'/')));
  fs.mkdirSync(base,{recursive:true});
  const duration=movieDuration(input);
  const samples=duration?[duration*0.22,duration*0.64]:[1,4];
  const output=[];
  for(let i=0;i<samples.length;i++){
    const target=files[i];
    if(!force&&fs.existsSync(target)&&fs.statSync(target).size>0){output.push(target);continue;}
    const png=path.join(base,`.${id}-${i}.png`);
    const r=spawnSync('ffmpeg',['-hide_banner','-loglevel','error','-nostdin','-y','-ss',String(samples[i]),'-i',input,'-frames:v','1','-vf','scale=min(1024\\,iw):-2',png],{encoding:'utf8',timeout:12000});
    try{
      if(r.status===0&&fs.existsSync(png)&&fs.statSync(png).size){
        await sharp(png).rotate().resize({width:1024,withoutEnlargement:true}).webp({quality:76,effort:4}).toFile(target);
        const low=target.replace(`${path.sep}img${path.sep}`,`${path.sep}img-low-res${path.sep}`);
        fs.mkdirSync(path.dirname(low),{recursive:true});
        await sharp(target).resize({height:144}).webp({quality:35}).toFile(low);
        output.push(target);
      }else if(i===0){console.warn(`Project media: could not sample video ${url}: ${String(r.stderr||r.error||'unknown error').slice(0,130)}`);}
    }finally{fs.rmSync(png,{force:true});}
  }
  return output.map(p=>relativeUrl('img',path.relative(path.resolve(root,'src','assets','img'),p).replaceAll(path.sep,'/')));
}
/** Generate the same 144px lightweight twin as UTIL_gen-low-res.js.
 * Never overwrite an author's existing placeholder or the original image. */
async function ensurePlaceholder(root,url,sharp){
  if(typeof url!=='string'||!url.startsWith('/assets/img/'))return null;
  const source=assetPath(root,url);
  if(!source||!fs.existsSync(source))return null;
  const lowUrl=url.replace('/assets/img/','/assets/img-low-res/');
  const target=path.resolve(root,'src',lowUrl.slice(1));
  if(target===source)return null;
  if(fs.existsSync(target))return lowUrl;
  const extension=path.extname(target).toLowerCase();
  if(!['.png','.jpg','.jpeg','.webp'].includes(extension))return null;
  fs.mkdirSync(path.dirname(target),{recursive:true});
  try{
    let pipeline=sharp(source).rotate().resize({height:144,withoutEnlargement:true});
    if(extension==='.png')pipeline=pipeline.png({compressionLevel:9});
    else if(extension==='.webp')pipeline=pipeline.webp({quality:38});
    else pipeline=pipeline.jpeg({quality:40});
    await pipeline.toFile(target);
    return lowUrl;
  }catch(error){
    console.warn(`Project media: could not make thumbnail ${url}: ${error.message}`);
    fs.rmSync(target,{force:true});return null;
  }
}

/** Select a representative from every source first, then secondary images.
 * The input was already fairly interleaved by the recursive project catalogue. */
// Hero source quality selection: choose a sharp primary, not the first thumbnail.
export function chooseCollageImages(images,dimensions=new Map()){
  const groups=new Map(),urls=new Set(),unique=[];
  // Preserve source ownership/diversity and the existing media ordering.
  for(const media of images){
    if(!media?.url||urls.has(media.url))continue;
    urls.add(media.url); unique.push(media);
    const owner=String(media.sourceEntry||media.sourcePage||media.sourceTitle||media.url);
    if(!groups.has(owner))groups.set(owner,[]);
    groups.get(owner).push(media);
  }
  const primaryCount=Math.min(groups.size,MAX_PRIMARY);
  const hasSecondRow=unique.length>primaryCount;
  const targetW=FULL_WIDTH/Math.max(1,primaryCount);
  const targetH=hasSecondRow?Math.round(FULL_HEIGHT*0.70):FULL_HEIGHT;
  const scale=media=>{
    const dim=dimensions.get(media.url);
    if(!dim?.width||!dim?.height)return Infinity;
    // Sharp's fit:'cover' scale: >1 means missing detail must be invented.
    return Math.max(targetW/dim.width,targetH/dim.height);
  };
  const first=[];
  for(const group of groups.values()){
    let best=group[0],bestScale=scale(best);
    for(const candidate of group.slice(1)){
      const candidateScale=scale(candidate);
      if(candidateScale<bestScale){best=candidate;bestScale=candidateScale;}
    }
    first.push(best);
  }
  const preferred=new Set(first.map(media=>media.url));
  const extra=unique.filter(media=>!preferred.has(media.url));
  return {
    primary:first.slice(0,MAX_PRIMARY),
    secondary:[...first.slice(MAX_PRIMARY),...extra].slice(0,MAX_SECONDARY)
  };
}
const cropTile=async(sharp,file,left,top,width,height)=>({
  input:await sharp(file).rotate().resize(width,height,{fit:'cover',position:'attention'}).png().toBuffer(),
  left,top,
});
const layoutTiles=(primary,secondary)=>{
  const result=[];
  const gap=4, h1=secondary.length?Math.round(FULL_HEIGHT*0.70):FULL_HEIGHT;
  const add=(list,y,h)=>{
    if(!list.length)return;
    const n=list.length;
    for(let i=0;i<n;i++){
      const left=Math.round(FULL_WIDTH*i/n),right=Math.round(FULL_WIDTH*(i+1)/n);
      result.push({media:list[i],left:left+(i?gap:0),top:y,width:Math.max(1,right-left-(i?gap:0)),height:Math.max(1,h)});
    }
  };
  add(primary,0,h1);
  add(secondary,h1+gap,FULL_HEIGHT-h1-gap);
  return result;
};
export async function compileProjectHeroes(manifest,projects,{root=process.cwd(),copyToDist=false,disableVideos=false,fetchRemoteVideos=true,forceVideoFrames=false}={}){
  const sharp=sharpModule();
  const choices=new Map((projects||[]).flatMap(group=>group.items||[]).map(p=>[
    String(p.name||'').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g,''),p
  ]));
  const base=path.join(root,'src','assets');
  const fullDir=path.join(base,'img','generated-heroes');
  const lowDir=path.join(base,'img-low-res','generated-heroes');
  const frames=new Map();
  fs.mkdirSync(fullDir,{recursive:true});fs.mkdirSync(lowDir,{recursive:true});
  let compiled=0;
  for(const [key,record] of Object.entries(manifest.pages||{})){
    const page=choices.get(key);
    if(!page)continue;
    delete record.hero;
    // Missing low-res twins are created once during compilation and reused
    // by the site's existing lazy loader on all project pages/cards.
    const lowForCover=page.image?await ensurePlaceholder(root,page.image,sharp):null;
    for(const media of [...(record.images||[]),...(record.archive||[])]){
      if(media.type==='video')continue;
      const low=await ensurePlaceholder(root,media.url,sharp);
      if(low)media.thumbnail=low;
    }
    // Explicit author-selected image ALWAYS wins. No collage is built or loaded.
    if(page.image){record.images=(record.images||[]).filter(x=>x.type!=='video');continue;}
    const sources=[];
    for(const item of [...(record.images||[]),...(record.archive||[])]){
      if(item.type==='video'){
        if(disableVideos)continue;
        let urls=frames.get(item.url);
        if(!urls){urls=await sampleVideoFrames(root,item.url,{sharp,fetchRemote:fetchRemoteVideos,force:forceVideoFrames});frames.set(item.url,urls);}
        for(const url of urls)sources.push({...item,url,type:'image'});
      }else sources.push({...item,type:'image'});
    }
    // Never ship external videos to the browser as automatic project media.
    record.images=sources;
    const valid=sources.filter(x=>{
      const file=assetPath(root,x.url);
      return file&&fs.existsSync(file)&&/\.(png|jpe?g|webp|gif|avif)$/i.test(file);
    });
    // Read source dimensions before choosing the large hero tiles.
    // Metadata only: no image transcoding, no edits to originals.
    const dimensions=new Map();
    for(const media of valid){
      if(dimensions.has(media.url))continue;
      try{
        const meta=await sharp(assetPath(root,media.url)).metadata();
        const rotated=[5,6,7,8].includes(meta.orientation);
        const width=rotated?meta.height:meta.width;
        const height=rotated?meta.width:meta.height;
        if(width>0&&height>0)dimensions.set(media.url,{width,height});
      }catch(error){
        console.warn(`Project media: cannot inspect ${media.url}: ${error.message}`);
      }
    }
    const {primary,secondary}=chooseCollageImages(valid,dimensions);
    if(!primary.length)continue;
    const tiles=layoutTiles(primary,secondary);
    const primaryURLs=new Set(primary.map(media=>media.url));
    for(const tile of tiles){
      if(!primaryURLs.has(tile.media.url))continue;
      const size=dimensions.get(tile.media.url);
      if(!size)continue;
      const enlargement=Math.max(tile.width/size.width,tile.height/size.height);
      if(enlargement>1.05){
        console.warn(`Project media: ${key} primary tile upscales ${tile.media.url} by ${enlargement.toFixed(2)}x`);
      }
    }
    const identity=tiles.map(t=>{
      const f=assetPath(root,t.media.url),s=fs.statSync(f);
      return `${t.media.url}:${s.size}:${Math.round(s.mtimeMs)}:${t.left}:${t.width}`;
    });
    const filename=`${safeKey(key)}-${hash(`v40-lossless-tiles:${FULL_WIDTH}x${FULL_HEIGHT}:${JSON.stringify(HERO_WEBP)}:${identity.join('|')}`)}.webp`;
    const fullFile=path.join(fullDir,filename),lowFile=path.join(lowDir,filename);
    if(!fs.existsSync(fullFile)||!fs.existsSync(lowFile)){
      const layers=[];
      for(const t of tiles)layers.push(await cropTile(sharp,assetPath(root,t.media.url),t.left,t.top,t.width,t.height));
      await sharp({create:{width:FULL_WIDTH,height:FULL_HEIGHT,channels:3,background:'#171717'}})
        .composite(layers)
        .webp(HERO_WEBP)
        .toFile(fullFile);
      await sharp(fullFile).resize({height:LOW_HEIGHT}).webp({quality:35,effort:4}).toFile(lowFile);
    }
    record.hero={full:relativeUrl('img',`generated-heroes/${filename}`),low:relativeUrl('img-low-res',`generated-heroes/${filename}`)};
    compiled++;
    if(copyToDist){
      for(const [source,folder] of [[fullFile,'img'],[lowFile,'img-low-res']]){
        const out=path.join(root,'dist','assets',folder,'generated-heroes',filename);
        fs.mkdirSync(path.dirname(out),{recursive:true});fs.copyFileSync(source,out);
      }
    }
  }
  console.log(`Project media: ${compiled} build-time hero collages, lazy placeholders generated`);
  return manifest;
}
