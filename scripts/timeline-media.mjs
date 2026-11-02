/** Discover original timeline imagery without inventing assets or dates.
 * Sources: hand-linked project articles, projects.json cover images, the
 * timeline's own image field and recursively found locally named asset files.
 * No remote fetching; all public URLs refer to real files in src/assets.
 */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ASSETS = path.join(ROOT, 'src/assets');
const IMAGE_EXT = /\.(?:png|jpe?g|webp|gif|avif)$/i;
const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const slug = value => String(value).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '');
const unescapePath = value => {
  try { return decodeURIComponent(value); } catch { return value; }
};

/** Recursive traversal also sees future subfolders, unlike a hard-coded list. */
function scan(directory) {
  if (!fs.existsSync(directory)) return [];
  const found=[];
  for (const item of fs.readdirSync(directory,{withFileTypes:true})) {
    if (item.name.startsWith('.') || item.name==='Thumbs.db') continue;
    const full=path.join(directory,item.name);
    if (item.isDirectory()) found.push(...scan(full));
    else if (item.isFile() && IMAGE_EXT.test(item.name)) found.push(full);
  }
  return found.sort((a,b)=>a.localeCompare(b,'en',{numeric:true}));
}
function publicUrl(full) {
  const rel=path.relative(ASSETS, full).replaceAll(path.sep,'/');
  if (rel.startsWith('..') || path.isAbsolute(rel)) return null;
  return '/assets/' + rel.split('/').map(encodeURIComponent).join('/');
}
function assetPath(url) {
  if (typeof url!=='string' || !url.startsWith('/assets/')) return null;
  const full=path.resolve(ASSETS,unescapePath(url.slice('/assets/'.length)));
  if (!full.startsWith(ASSETS+path.sep) || !fs.existsSync(full) || !IMAGE_EXT.test(full)) return null;
  return full;
}
function readable(file) {
  return path.basename(file).replace(IMAGE_EXT,'').replace(/[-_]+/g,' ').replace(/([a-z])([0-9])/g,'$1 $2').trim();
}
function articleImages(filename) {
  if (!filename) return [];
  const article=path.join(ASSETS,'site-content',filename);
  if (!fs.existsSync(article)) return [];
  const html=fs.readFileSync(article,'utf8');
  const matches=[];
  const special=/\[img\s+src\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\]\s]+))\s*\]([\s\S]*?)\[\/img\]/gi;
  for (const m of html.matchAll(special)) matches.push({url:m[1]||m[2]||m[3],caption:m[4].replace(/<[^>]*>/g,'').trim()});
  const native=/<img\b[^>]*?\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi;
  for (const m of html.matchAll(native)) {
    const alt=/\balt\s*=\s*["']([^"']+)["']/i.exec(m[0]);
    matches.push({url:m[1],caption:alt?.[1]||''});
  }
  return matches.filter(x=>assetPath(x.url));
}

/** Shared articles need disambiguation: a Minecraft map is not a datapack;
 * the physics engine isn't a 2025 voxel renderer; language study isn't mLearn.
 * Other projects use their actual linked article and asset-name matches. */
const RULES={
  'mlearn':{prefixes:['mlearn-','mlearn.','timeline-mlearn']},
  'subtitles':{article:false,prefixes:[]},
  'japanese':{article:false,prefixes:[]},
  'sim':{prefixes:['sim-phys','timeline-sim'],articleFilter:/^(sim-phys)/i},
  'voxel':{article:false,prefixes:[]},
  'maps':{prefixes:['mc-map-','timeline-maps'],articleFilter:/^mc-map-/i},
  'datapacks':{article:false,prefixes:['datapack-']},
  'creepler':{article:false,prefixes:['creepler-']},
  'chemistry':{article:false,prefixes:[]},
  'tm':{prefixes:['tm2024','timeline-tm'],booklets:true},
  'blender-city':{prefixes:['9th-grade-geo-project','timeline-blender-city']},
  'image-models':{prefixes:['imgen-','header-image-models','timeline-image-models']},
  'card':{prefixes:['bc-','header-business-card','timeline-card']},
  'site-2025':{prefixes:['morisinc-net.','timeline-site-2025']},
  'site-2022':{prefixes:['old-morisinc-net.','timeline-site-2022']},
  'mwatch':{prefixes:['mwatch-','header-mwatch','timeline-mwatch']},
  'xwatch':{prefixes:['xwatch-','header-xwatch']},
  'clock':{prefixes:['clock-','clock.','timeline-clock']},
  'decks':{prefixes:['decks-','decks.','timeline-decks']},
  'quick':{prefixes:['quick','timeline-quick']},
  'iot':{prefixes:['iot-','iot.','timeline-iot']},
  '8bit':{prefixes:['8bitjs','timeline-8bit']},
  'geo':{prefixes:['geo-game','timeline-geo']},
  'tetris':{prefixes:['tetris','timeline-tetris']},
  'dynweb':{prefixes:['dynweb','timeline-dynweb']},
  'geiger':{prefixes:['m5gs','timeline-geiger']},
  'mcall':{prefixes:['mcall','timeline-mcall']},
  'learn-online':{prefixes:['learn-online']},
  'air-control':{prefixes:['air-control']},
  'medit':{prefixes:['medit']}
};

function catalogue(data) {
  const projectsFile=path.join(ASSETS,'projects.json');
  const projects=fs.existsSync(projectsFile)?JSON.parse(fs.readFileSync(projectsFile,'utf8')):[];
  const named=new Map(projects.flatMap(cat=>cat.items).map(item=>[slug(item.name),item]));
  const allImages=scan(path.join(ASSETS,'img'));
  const allImagesLow=scan(path.join(ASSETS,'img-low-res'));
  const lowSet=new Set(allImagesLow.map(f=>path.relative(path.join(ASSETS,'img-low-res'),f)));
  const map=new Map();
  for (const entry of data.entries) {
    const used=new Set(), main=[],archive=[];
    const add=(candidate,caption='',bucket=main)=>{
      const full=assetPath(candidate);
      if (!full) return;
      const url=publicUrl(full);
      if (used.has(url))return;
      used.add(url);
      const rel=path.relative(path.join(ASSETS,'img'),full);
      const thumbnail=full.startsWith(path.join(ASSETS,'img')+path.sep) && lowSet.has(rel)
        ? publicUrl(path.join(ASSETS,'img-low-res',rel)) : url;
      bucket.push({url,thumbnail,caption:String(caption).trim()||readable(full)});
    };
    const rule=RULES[entry.id]||{};
    // Author-supplied screenshots take precedence over repo fallbacks, even
    // when the project's article currently redirects to another product.
    // This prevents 2024 Intelligent Subtitles images mixing with mLearn.
    const authorImages=scan(path.join(ASSETS,'img','author-media',entry.id));
    if(authorImages.length){
      for(const full of authorImages)add(publicUrl(full));
      map.set(entry.id,{main,archive});
      continue;
    }
    // Intentional cover is first. It belongs to the author-confirmed record.
    // Minecraft Maps, Datapacks, and Creepler share a page/route but not an
    // image collection. Ignore inherited generic Minecraft covers here.
    const sharedMinecraft=['maps','datapacks','creepler'].includes(entry.id);
    if(entry.image && (!sharedMinecraft || (rule.prefixes||[]).some(prefix=>
      path.basename(unescapePath(entry.image)).toLowerCase().startsWith(prefix.toLowerCase())
    ))) add(entry.image,entry.title);
    const route=(entry.links||[]).map(link=>link.href).find(href=>href.startsWith('/project?'));
    const project=route?named.get(slug(unescapePath(route.split('?')[1]))):null;
    if(project?.image && !['subtitles','japanese','voxel','maps','datapacks','creepler','chemistry'].includes(entry.id)) {
      const projectImage=project.image;
      if(!(entry.id==='sim' && !path.basename(projectImage).startsWith('sim-')))
        add(projectImage,entry.title);
    }
    const article=rule.article===false?null:project?.url?.endsWith('.html')?project.url:null;
    for(const ref of articleImages(article)) {
      if(rule.articleFilter && !rule.articleFilter.test(path.basename(unescapePath(ref.url))))continue;
      add(ref.url,ref.caption);
    }
    const prefixes=rule.prefixes??(entry.id.length>=3?[entry.id+'-',entry.id+'.','timeline-'+entry.id]:[]);
    for(const full of allImages) {
      const base=path.basename(full).toLowerCase();
      if(prefixes.some(prefix=>base.startsWith(prefix.toLowerCase())))add(publicUrl(full));
    }
    if(rule.booklets) {
      // Documentation and translations can be lengthy; keep them available
      // without crowding the primary project-photo collage.
      for(const dirname of ['booklets','booklets-en']) {
        for(const full of scan(path.join(ASSETS,dirname))) {
          const n=/(\d+)/.exec(path.basename(full))?.[1]||'?';
          add(publicUrl(full),`${dirname==='booklets-en'?'English':'Original'} booklet · page ${n}`,archive);
        }
      }
    }
    // A video-only article may gain sampled stills through the explicit
    // offline importer. Never borrow images from an unrelated project.
    if(!main.length&&!archive.length){
      for(const full of scan(path.join(ASSETS,'img','video-frames',entry.id))) add(publicUrl(full));
    }
    if(main.length||archive.length)map.set(entry.id,{main,archive});
  }
  return map;
}

let lastData=null, lastCatalogue=null;
export function mediaFor(entry,data) {
  if(data!==lastData){lastData=data;lastCatalogue=catalogue(data);}
  return lastCatalogue.get(entry.id)||{main:[],archive:[]};
}

function tile(asset) {
  return `<figure class="timeline-media-tile"><a href="${esc(asset.url)}" target="_blank" rel="noopener noreferrer" data-pointer aria-label="Open image: ${esc(asset.caption)}"><img src="${esc(asset.thumbnail || asset.url)}" alt="${esc(asset.caption)}" loading="lazy" decoding="async"></a><figcaption>${esc(asset.caption)}</figcaption></figure>`;
}
export function renderMedia(entry,data) {
  const {main,archive}=mediaFor(entry,data);
  if(!main.length&&!archive.length)return '';
  const count=main.length+archive.length;
  return `<section class="timeline-card-media" aria-label="Images of ${esc(entry.title)}">
    <div class="timeline-media-heading">Images <span>${count}</span></div>
    ${main.length?`<div class="timeline-media-collage">${main.map(tile).join('')}</div>`:''}
    ${archive.length?`<details class="timeline-media-archive"><summary data-pointer>Booklet pages <span>${archive.length}</span></summary><div class="timeline-media-collage">${archive.map(tile).join('')}</div></details>`:''}
  </section>`;
}
