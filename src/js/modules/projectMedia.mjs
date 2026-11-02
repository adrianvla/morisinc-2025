/** Lightweight browser-side renderer for the single project-media catalogue. */
export function projectRouteKey(value){
  if (typeof value!=='string') return '';
  let s=value.includes('/project?')?value.split('/project?').pop():value;
  try {s=decodeURIComponent(s);} catch { /* keep original */ }
  return s.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g,'');
}

const escapeHTML=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const safeAsset=value=>typeof value==='string' && /^\/assets\/(?:img(?:-low-res)?|booklets(?:-en)?)\/[a-zA-Z0-9_.~%/\-]+$/.test(value);
const assetKey=value=>{
  try {return decodeURIComponent(String(value)).replace(/^.*?(\/assets\/)/,'/assets/');}
  catch {return String(value);}
};
export function mediaForRoute(manifest,name){
  return manifest?.pages?.[projectRouteKey(name)]||null;
}

export function renderProjectMedia(record,{exclude=[]}={}){
  const used=new Set(exclude.map(assetKey));
  const images=[];
  const archive=[];
  const add=(array,target)=>{
    for(const media of array||[]){
      if(!safeAsset(media.url)||used.has(assetKey(media.url)))continue;
      used.add(assetKey(media.url));
      target.push(media);
    }
  };
  add(record?.images,images);
  add(record?.archive,archive);
  if(!images.length&&!archive.length)return '';
  const firstRoundCount=images.filter(x=>(x.round??1)===0).length;
  const initial=Math.max(8,Math.min(firstRoundCount,12));
  const principal=images.slice(0,initial);
  const remainder=images.slice(initial);
  const visibleFirst=new Set();
  const tile=(media,index)=>{
    const url=escapeHTML(media.url);
    const thumb=escapeHTML(safeAsset(media.thumbnail)?media.thumbnail:media.url.replace(/^\/assets\/img\//,'/assets/img-low-res/'));
    const source=String(media.sourceTitle||'').trim();
    const description=String(media.caption||'').trim();
    const sourceKey=media.sourceEntry||media.sourcePage||source;
    const firstForSource=!visibleFirst.has(sourceKey);
    visibleFirst.add(sourceKey);
    const important=(media.round??1)===0 || firstForSource;
    const featured=important&&index<4;
    const className='project-media-tile'+(featured?' is-featured':important?' is-primary':' is-secondary');
    const caption=description&&description.toLowerCase()!==source.toLowerCase()?description:'';
    const accessible=escapeHTML([source,caption].filter(Boolean).join(' — ')||description||'Image');
    const label=source?`<span>${escapeHTML(source)}</span>`:'';
    const detail=caption?`<small>${escapeHTML(caption)}</small>`:'';
    const item=`<a href="${url}" target="_blank" rel="noopener noreferrer" data-pointer aria-label="Open image: ${accessible}"><img src="${thumb}" data-src="${url}" alt="${accessible}" loading="lazy" decoding="async"></a>`;
    return `<figure class="${className}" data-round="${Number(media.round)||0}">${item}<figcaption>${label}${detail}</figcaption></figure>`;
  };
  let index=0;
  const grid=(rows)=>`<div class="project-media-mosaic"><div class="project-media-grid">${rows.map(x=>tile(x,index++)).join('')}</div></div>`;
  const main=principal.length?grid(principal):'';
  const more=remainder.length?`<details class="project-media-more"><summary data-pointer>More images (${remainder.length})</summary>${grid(remainder)}</details>`:'';
  const archival=archive.length?`<details class="project-media-archive"><summary data-pointer>Archive (${archive.length})</summary>${grid(archive)}</details>`:'';
  return `<section class="project-media-gallery" aria-label="Project images">${main}${more}${archival}</section>`;
}

/** Hero artwork for pages without a manually selected header image.
 * Shares the recursive project catalogue used elsewhere, but does not create
 * a second gallery inside the article. The first distinct child images take
 * most of the hero space; remaining images form the smaller second tier. */
export function renderProjectHeroMedia(record){
  // The collage is a single asset composed by the build script, NOT a DOM grid.
  // Retain the site's existing low-res -> high-res lazy-load contract.
  const full=record?.hero?.full;
  const low=record?.hero?.low;
  if(!safeAsset(full)||!safeAsset(low)||!full.startsWith('/assets/img/generated-heroes/')||
     !low.startsWith('/assets/img-low-res/generated-heroes/'))return '';
  return `<div class="project-hero-mosaic" aria-hidden="true"><img src="${escapeHTML(low)}" data-src="${escapeHTML(full)}" alt="" loading="lazy" decoding="async"></div>`;
}

let indexPromise=null;
export function loadProjectMedia(){
  if(!indexPromise){
    indexPromise=fetch('/assets/project-media.json')
      .then(response=>{if(!response.ok)throw Error(String(response.status));return response.json();})
      .catch(()=>null);
  }
  return indexPromise;
}

export async function insertProjectMedia(content,projectName){
  if(!content||!projectName)return false;
  const manifest=await loadProjectMedia();
  const record=mediaForRoute(manifest,projectName);
  if(!record)return false;

  // An explicit project cover wins. Never insert generated collage tiles over it.
  const hero=content.closest('main')?.querySelector('section.project.hero');
  if(!hero||hero.querySelector('img, picture'))return false;
  if(hero.querySelector('.project-hero-mosaic'))return true;
  const compiled=renderProjectHeroMedia(record);
  if(!compiled)return false;
  hero.insertAdjacentHTML('afterbegin',compiled);
  return true;
}
