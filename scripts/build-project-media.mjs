/**
 * Project-owned media graph. Every route resolves its own visual assets and
 * recursively follows the authored projects it contains, with fair sampling
 * across branches. A project header image is optional and never the source
 * of ownership.
 *
 * The timeline's existing file discovery is an input, not the owner of the
 * resulting collage. Keep the shared Minecraft ownership rules in that input.
 */
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {mediaFor} from './timeline-media.mjs';
import {compileProjectHeroes} from './compile-project-heroes.mjs';
import {projectRouteKey} from '../src/js/modules/projectMedia.mjs';
export {projectRouteKey};

const DEFAULT_ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const IMAGE_EXT=/\.(?:png|jpe?g|webp|gif|avif)$/i;
const isVideo=image=>image?.type==='video'&&typeof image.url==='string'&&
  (/^https:\/\/[^\s\"'<>]+\.(?:mp4|webm|mov|m4v|ogv)(?:[?#]|$)/i.test(image.url) ||
  /^\/assets\/videos\/[a-zA-Z0-9_.~%/\-]+\.(?:mp4|webm|mov|m4v|ogv)(?:[?#]|$)/i.test(image.url));
const isImage=image=>typeof image?.url==='string'&&/^\/assets\/(?:img(?:-low-res)?|booklets(?:-en)?)\//.test(image.url);
const isAsset=image=>isImage(image)||isVideo(image);
const fullResUrl=url=>typeof url==='string'?url.replace(/^\/assets\/img-low-res\//,'/assets/img/'):url;
const normalizeAsset=url=>{
  if(typeof url!=='string')return '';
  try{return decodeURIComponent(url.split(/[?#]/)[0]).replace(/\/+/g,'/');}
  catch{return url.split(/[?#]/)[0].replace(/\/+/g,'/');}
};
const titleOf=(record)=>record?.title||record?.name||'Image';
const sourceName=(entry)=>String(entry.title||entry.name||'Image');
const simplifyCaption=(caption,name)=>{
  const actual=String(caption||'').trim();
  return !actual||projectRouteKey(actual)===projectRouteKey(name)?name:actual;
};
const sourceMedia=(image,entry,kind='main')=>({
  url:fullResUrl(image.url),
  type:image.type==='video'?'video':'image',
  thumbnail:fullResUrl(image.url),
  caption:simplifyCaption(image.caption,sourceName(entry)),
  sourceTitle:sourceName(entry),
  sourceEntry:entry.id||null,
  sourcePage:entry.page||null,
  kind,
});

/** Read links from authored HTML and the site's existing [direct_a] syntax. */
export function projectLinks(article){
  if(typeof article!=='string')return [];
  const links=[];
  const add=href=>{
    const match=String(href||'').match(/(?:^|\/)project\?([^\s#&]+)/i);
    if(!match)return;
    const key=projectRouteKey(match[1]);
    if(key&&!links.includes(key))links.push(key);
  };
  for(const tag of article.matchAll(/\[(?:direct_a|a)\b([^\]]*)\]/gi)){
    const a=tag[1].match(/\bhref\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s\]]+))/i);
    if(a)add(a[1]||a[2]||a[3]);
  }
  for(const tag of article.matchAll(/<a\b([^>]*)>/gi)){
    const a=tag[1].match(/\bhref\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i);
    if(a)add(a[1]||a[2]||a[3]);
  }
  return links;
}

/** Include images already present in an author's carousel, inline shortcodes,
 * and ordinary <img> tags, even without a corresponding timeline record. */
export function articleImages(article){
  if(typeof article!=='string')return [];
  const found=[];
  for(const match of article.matchAll(/\[img\b([^\]]*)\]([\s\S]*?)\[\/img\]/gi)){
    const src=match[1].match(/\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s\]]+))/i);
    if(src)found.push({url:src[1]||src[2]||src[3],caption:match[2].replace(/<[^>]*>/g,'').trim()});
  }
  for(const match of article.matchAll(/<img\b([^>]*)>/gi)){
    const src=match[1].match(/\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i);
    const alt=match[1].match(/\balt\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    if(src)found.push({url:src[1]||src[2]||src[3],caption:alt?.[1]||alt?.[2]||''});
  }
  return found.filter(isImage);
}
/** The same authored article may contain both still images and videos.
 * Video sources are media in their own right, not a last-resort fallback. */
export function articleVideos(article){
  if(typeof article!=='string')return [];
  const results=[];
  const add=(url,caption='')=>{
    const video={url:String(url||''),caption:String(caption||'').trim(),type:'video'};
    if(isVideo(video)&&!results.some(x=>x.url===video.url))results.push(video);
  };
  for(const m of article.matchAll(/\[video\b([^\]]*)\]([\s\S]*?)\[\/video\]/gi)){
    const src=m[1].match(/\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s\]]+))/i);
    if(src)add(src[1]||src[2]||src[3],m[2].replace(/<[^>]*>/g,''));
  }
  for(const m of article.matchAll(/<(?:video|source)\b([^>]*)>/gi)){
    const src=m[1].match(/\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i);
    if(src)add(src[1]||src[2]||src[3]);
  }
  return results;
}

/** Fairly interleave complete child streams, rather than flattening all A
 * images followed by all B images. The parent round determines prominence. */
export function fairMerge(branches){
  const out=[];
  const longest=Math.max(0,...branches.map(x=>x.length));
  for(let round=0;round<longest;round++){
    for(const branch of branches){
      if(branch[round])out.push({...branch[round],round});
    }
  }
  return out;
}

/**
 * Build a reusable visual catalogue for ALL project routes. Linked children
 * and category views use the same recursion. Cover images are optional.
 *
 * options.root: site root for generated file discovery and exact-byte hashing
 * options.articles: in-memory article map, used for tests or extensions
 */
export function collectProjectMedia(data,projects,readMedia=mediaFor,options={}){
  const root=options.root||DEFAULT_ROOT;
  const assets=path.join(root,'src','assets');
  const articleOverrides=options.articles||null;
  const items=(projects||[]).flatMap(group=>group.items||[]).filter(p=>!p.directURL);
  const pagesByKey=new Map(items.map(p=>[projectRouteKey(p.name),p]));
  const generatedViewFiles=new Set((data?.views||[]).map(view=>view.file).filter(Boolean));
  const articleUsers=new Map();
  for(const page of items){
    const url=page.url;
    if(typeof url!=='string'||!url.endsWith('.html'))continue;
    articleUsers.set(url,(articleUsers.get(url)||0)+1);
  }
  const entries=data?.entries||[];
  const timelineOwners=new Map();
  const entriesByPage=new Map();
  for(const entry of entries){
    const route=(entry.links||[]).map(l=>l.href).find(x=>typeof x==='string'&&/\/project\?/i.test(x));
    const owner=route?projectRouteKey(route):projectRouteKey(entry.title);
    timelineOwners.set(entry.id,owner);
    if(!pagesByKey.has(owner))continue;
    if(!entriesByPage.has(owner))entriesByPage.set(owner,[]);
    entriesByPage.get(owner).push(entry);
  }
  const articleCache=new Map();
  const readArticle=(page)=>{
    if(!page?.url||!page.url.endsWith('.html'))return '';
    if(articleCache.has(page.url))return articleCache.get(page.url);
    let text='';
    if(articleOverrides&&Object.prototype.hasOwnProperty.call(articleOverrides,page.url)){
      text=String(articleOverrides[page.url]);
    } else {
      const file=path.resolve(assets,'site-content',page.url);
      if(file.startsWith(path.join(assets,'site-content')+path.sep) && fs.existsSync(file)){
        text=fs.readFileSync(file,'utf8');
      }
    }
    articleCache.set(page.url,text);
    return text;
  };
  const existsImage=url=>{
    const rel=normalizeAsset(fullResUrl(url));
    if(!/^\/assets\/(?:img|booklets(?:-en)?)\//.test(rel)||!IMAGE_EXT.test(rel))return false;
    if(articleOverrides)return true;
    const file=path.resolve(assets,rel.slice('/assets/'.length));
    return file.startsWith(assets+path.sep)&&fs.existsSync(file);
  };
  const fingerprintCache=new Map();
  const fingerprint=url=>{
    const normalized=normalizeAsset(fullResUrl(url));
    if(fingerprintCache.has(normalized))return fingerprintCache.get(normalized);
    let id=normalized;
    const file=path.resolve(assets,normalized.slice('/assets/'.length));
    if(normalized.startsWith('/assets/')&&file.startsWith(assets+path.sep)&&fs.existsSync(file)){
      try{id='sha256:'+createHash('sha256').update(fs.readFileSync(file)).digest('hex');}
      catch {id=normalized;}
    }
    fingerprintCache.set(normalized,id);
    return id;
  };
  // A link from an article back to a broad navigation page is a navigational
  // affordance, not a declaration that the current project contains the site.
  const NAV_ONLY=new Set(['browse','timeline','projectindex','allwork','explore','archive','about','cv','publications','writing']);
  const categoryViews=new Map((data?.views||[]).filter(v=>v?.route).map(v=>[projectRouteKey(v.route),v]));
  const allCategories=new Set(entries.flatMap(e=>e.categories||[]).map(projectRouteKey));
  const isCategoryHub=key=>categoryViews.has(key)||allCategories.has(key);
  const directCache=new Map();
  const entryDirect=(entry)=>{
    if(!directCache.has(entry.id)){
      const m=readMedia(entry,data)||{};
      const imageKind=kind=>(m[kind]||[]).filter(x=>isAsset(x)&&!/^\/assets\/img\/(?:generated-heroes|video-frames\/compiled)\//.test(x.url)).map(x=>sourceMedia(x,entry,kind));
      directCache.set(entry.id,{main:imageKind('main'),archive:imageKind('archive')});
    }
    return directCache.get(entry.id);
  };
  const pageDirect=(key)=>{
    const page=pagesByKey.get(key);
    if(!page)return {main:[],archive:[]};
    const article=readArticle(page);
    // Shared article URLs cannot determine which section owns an image.
    // Let timeline record ownership decide (notably Creepler vs. Maps).
    const media=(articleUsers.get(page.url)||0)>1||generatedViewFiles.has(page.url)?[]:articleImages(article);
    const own=[];
    const filename=page?.image;
    if(filename&&existsImage(filename))own.push({url:fullResUrl(filename),caption:page.name});
    for(const image of media){if(existsImage(image.url))own.push({...image,url:fullResUrl(image.url)});}
    // Do not require a project to have ZERO stills before accepting a video.
    if((articleUsers.get(page.url)||0)===1&&!generatedViewFiles.has(page.url)){
      const videos=articleVideos(article);
      // The earlier video-only importer already creates representative frames
      // for single-video projects. Don't show that same clip again as a video.
      const sampled=(entriesByPage.get(key)||[]).some(entry=>
        entryDirect(entry).main.some(img=>img.url.includes(`/video-frames/${entry.id}/`)));
      if(!sampled||videos.length>1)own.push(...videos);
    }
    return {main:own.map(x=>sourceMedia(x,{name:page.name,page:key})),archive:[]};
  };
  const entryNode=id=>`entry:${id}`;
  const pageNode=key=>`page:${key}`;

  const children=(key)=>{
    const page=pagesByKey.get(key);
    if(!page)return [];
    const children=[];
    const add=(node)=>{if(!children.includes(node))children.push(node);};
    // Direct records are first: an entry's own screenshot outranks its descendants.
    for(const entry of entriesByPage.get(key)||[])add(entryNode(entry.id));
    const article=readArticle(page);
    const linked=projectLinks(article);
    const explicit=(page.mediaChildren||page.children||[]).map(projectRouteKey);
    // A one-off contextual mention of another project (e.g. Learn Online's
    // comparison to mLearn) is not a child relationship. Authors can mark a
    // true child in any article, regardless of its depth, using media-child.
    for(const tag of article.matchAll(/(?:\[(?:direct_a|a)\b[^\]]*\]|<a\b[^>]*>)/gi)){
      if(/(?:data-media-child|media-child)(?:\s*=|\b)/i.test(tag[0])){
        explicit.push(...projectLinks(tag[0]));
      }
    }
    for(const child of explicit){if(child!==key&&pagesByKey.has(child))add(pageNode(child));}
    // Infer descendants automatically for category/overview pages, but not
    // ordinary leaf prose. All pages still use the same recursive algorithm.
    const ownCount=(entriesByPage.get(key)||[]).length;
    const isOverview=isCategoryHub(key)||ownCount>1||(ownCount===0&&linked.length>1);
    if(isOverview){
      for(const child of linked){
        if(child!==key&&pagesByKey.has(child)&&!NAV_ONLY.has(child)&&!isCategoryHub(child)){
          add(pageNode(child));
        }
      }
    }
    // Category views are data-driven, not special-cased to Research.
    const view=categoryViews.get(key);
    const tags=view?.tags?.length?view.tags:
      (view?.id==='all'?[]:[...new Set(entries.flatMap(e=>e.categories||[]))].filter(t=>projectRouteKey(t)===key));
    const categoryRecords=(view?.id==='all')?entries:
      (view?.archiveOnly?entries.filter(e=>e.archived):tags?.length?entries.filter(e=>(e.categories||[]).some(t=>tags.includes(t))):[]);
    for(const entry of categoryRecords){
      const owner=timelineOwners.get(entry.id);
      if(owner===key){add(entryNode(entry.id));continue;}
      if(owner&&pagesByKey.has(owner))add(pageNode(owner));
      else add(entryNode(entry.id));
    }
    return children;
  };
  const dedup=arr=>{
    const seen=new Set();
    return arr.filter(x=>{
      if(!isAsset(x))return false;
      const hash=fingerprint(x.url);
      if(seen.has(hash))return false;
      seen.add(hash);
      return true;
    });
  };
  const descend=(node,active)=>{
    if(active.has(node))return {main:[],archive:[]};
    const next=new Set(active);next.add(node);
    if(node.startsWith('entry:')){
      const entry=entries.find(e=>e.id===node.slice(6));
      return entry?entryDirect(entry):{main:[],archive:[]};
    }
    const key=node.slice(5);
    if(!pagesByKey.has(key))return {main:[],archive:[]};
    const streams=[];
    // Record-owned sources win attribution when an authored article embeds
    // the same file. The article then fills only genuinely missing images.
    for(const child of children(key).filter(x=>x.startsWith('entry:'))){
      const branch=descend(child,next);
      if(branch.main.length||branch.archive.length)streams.push(branch);
    }
    const own=pageDirect(key);
    if(own.main.length||own.archive.length)streams.push(own);
    for(const child of children(key).filter(x=>!x.startsWith('entry:'))){
      const branch=descend(child,next);
      if(branch.main.length||branch.archive.length)streams.push(branch);
    }
    return {
      main:dedup(fairMerge(streams.map(s=>s.main))),
      archive:dedup(fairMerge(streams.map(s=>s.archive))),
    };
  };
  const result=Object.create(null);
  for(const key of pagesByKey.keys()){
    const gallery=descend(pageNode(key),new Set());
    if(!gallery.main.length&&!gallery.archive.length)continue;
    // A file may occur in primary and archived sources; show it only once.
    const mainFingerprints=new Set(gallery.main.map(x=>fingerprint(x.url)));
    result[key]={images:gallery.main,archive:gallery.archive.filter(x=>!mainFingerprints.has(fingerprint(x.url)))};
  }
  return {version:2,pages:result};
}

export function buildProjectMedia({root=DEFAULT_ROOT,write=true,copyToDist=false}={}){
  const assets=path.join(root,'src','assets');
  const timeline=JSON.parse(fs.readFileSync(path.join(assets,'timeline.json'),'utf8'));
  const projects=JSON.parse(fs.readFileSync(path.join(assets,'projects.json'),'utf8'));
  const result=collectProjectMedia(timeline,projects,mediaFor,{root});
  if(write){
    const json=JSON.stringify(result,null,2)+'\n';
    fs.writeFileSync(path.join(assets,'project-media.json'),json);
    if(copyToDist){
      const dest=path.join(root,'dist','assets','project-media.json');
      fs.mkdirSync(path.dirname(dest),{recursive:true});
      fs.writeFileSync(dest,json);
    }
    const pages=Object.keys(result.pages).length;
    const images=Object.values(result.pages).reduce((n,p)=>n+p.images.length+p.archive.length,0);
    console.log(`Project media: ${pages} pages, ${images} linked images (recursive, source deduplicated)`);
  }
  return result;
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const args=process.argv.slice(2);
  if(args.some(x=>!['--copy-to-dist','--fetch-videos','--refresh-video-frames'].includes(x))){
    console.error('Usage: node scripts/build-project-media.mjs [--copy-to-dist] [--fetch-videos] [--refresh-video-frames]');
    process.exitCode=2;
  } else {
    const copyToDist=args.includes('--copy-to-dist');
    const result=buildProjectMedia({copyToDist});
    const projects=JSON.parse(fs.readFileSync(path.join(DEFAULT_ROOT,'src','assets','projects.json'),'utf8'));
    await compileProjectHeroes(result,projects,{
      root:DEFAULT_ROOT, copyToDist,
      fetchRemoteVideos:args.includes('--fetch-videos'),
      forceVideoFrames:args.includes('--refresh-video-frames'),
    });
    const output=JSON.stringify(result,null,2)+'\n';
    fs.writeFileSync(path.join(DEFAULT_ROOT,'src','assets','project-media.json'),output);
    if(copyToDist){
      const target=path.join(DEFAULT_ROOT,'dist','assets','project-media.json');
      fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,output);
    }
  }
}
