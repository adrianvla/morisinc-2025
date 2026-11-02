/**
 * Locally mirror cover images from the author's verified Planet Minecraft posts.
 * The importer is an opt-in build step, never a client-side network request.
 * It never overwrites an existing local asset and validates the JPEG signature.
 */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEST_EXTENSIONS = ['jpg','jpeg','png','webp','gif','avif'];
const MAX_BYTES = 12 * 1024 * 1024;
const getManifest = () => JSON.parse(fs.readFileSync(path.join(HERE,'timeline-datapack-sources.json'),'utf8'));
const validJpeg = b => b.length >= 4 && b[0]===0xff && b[1]===0xd8 && b[b.length-2]===0xff && b[b.length-1]===0xd9;

function validSource(item) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(item.id)) throw Error('Invalid datapack id');
  const image = new URL(item.imageUrl);
  const source = new URL(item.sourcePage);
  if(image.protocol!=='https:' || image.hostname!=='static.planetminecraft.com' ||
    source.protocol!=='https:' || source.hostname!=='www.planetminecraft.com' ||
    !image.pathname.endsWith('.jpg')) throw Error('Unverified image URL for '+item.id);
}

/** Purely offline local check, useful for installer preflight. */
export function datapackCoverStatus({root=process.cwd(),sources=getManifest()}={}) {
  const dir=path.resolve(root,'src/assets/img');
  return sources.map(item=>{
    validSource(item);
    const base='datapack-'+item.id;
    const existing=DEST_EXTENSIONS.map(ext=>`${base}.${ext}`).find(name=>fs.existsSync(path.join(dir,name)));
    return {id:item.id,filename:existing||`${base}.jpg`,exists:!!existing,source:item.sourcePage};
  });
}

export async function importDatapackCovers({root=process.cwd(),sources=getManifest(),fetchFn=globalThis.fetch}={}) {
  const imported=[],skipped=[],failed=[];
  const dir=path.resolve(root,'src/assets/img');
  for (const item of sources) {
    const base='datapack-'+item.id;
    try {
      validSource(item);
      const existing=DEST_EXTENSIONS.map(ext=>`${base}.${ext}`).find(name=>fs.existsSync(path.join(dir,name)));
      if (existing) {skipped.push(existing);continue;}
      const res=await fetchFn(item.imageUrl,{
        headers:{'Accept':'image/jpeg','Referer':'https://www.planetminecraft.com/','User-Agent':'Mozilla/5.0 (Timeline media archive)'},
        signal:AbortSignal.timeout(20000)
      });
      if(!res.ok) throw Error(`HTTP ${res.status}`);
      const advertisedLength=Number(res.headers?.get('content-length')||0);
      if(advertisedLength>MAX_BYTES) throw Error('Image exceeds 12 MB');
      const bytes=Buffer.from(await res.arrayBuffer());
      if(bytes.length>MAX_BYTES || !validJpeg(bytes)) throw Error('Not a valid JPEG response (possibly a blocked HTML page)');
      fs.mkdirSync(dir,{recursive:true});
      const name=`${base}.jpg`;
      const target=path.join(dir,name);
      // Do not replace a user's manually imported image.
      if(fs.existsSync(target)){skipped.push(name);continue;}
      const temp=path.join(dir,`.${name}.${randomUUID()}.tmp`);
      try{fs.writeFileSync(temp,bytes,{flag:'wx'});fs.renameSync(temp,target);}
      finally{if(fs.existsSync(temp))fs.rmSync(temp,{force:true});}
      imported.push(name);
    }catch(error){failed.push({id:item.id,reason:error.message});}
  }
  return {imported,skipped,failed};
}

if(process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const args=process.argv.slice(2);
  if(args.length!==1 || !['--apply','--check'].includes(args[0])){
    console.error('Usage: node scripts/import-timeline-minecraft-images.mjs --check|--apply');
    process.exitCode=2;
  } else if(args[0]==='--check') {
    const statuses=datapackCoverStatus();
    for (const s of statuses) console.log(`${s.exists?'present':'missing'}: ${s.filename}`);
    console.log(`${statuses.filter(s=>s.exists).length}/${statuses.length} original datapack covers available`);
  } else {
    const r=await importDatapackCovers();
    console.log(`Datapack covers: ${r.imported.length} downloaded, ${r.skipped.length} already present, ${r.failed.length} failed`);
    for (const f of r.failed) console.error(`  ${f.id}: ${f.reason}`);
    if(r.failed.length) {
      console.error('Retry later; the remaining source URLs are listed in scripts/timeline-datapack-sources.json. Existing images were preserved.');
      process.exitCode=1;
    }
  }
}
