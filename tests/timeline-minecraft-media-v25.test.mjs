import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL, fileURLToPath} from 'node:url';

const sourceModule = fileURLToPath(new URL('../scripts/timeline-media.mjs', import.meta.url));
const fixtureImage = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9NO9cAAAAASUVORK5CYII=','base64');

function fixture() {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'timeline-mc-media-'));
  const dir=path.join(root,'src/assets');
  fs.mkdirSync(path.join(root,'scripts'),{recursive:true});
  fs.mkdirSync(path.join(dir,'img'),{recursive:true});
  fs.mkdirSync(path.join(dir,'site-content'),{recursive:true});
  fs.copyFileSync(sourceModule,path.join(root,'scripts/timeline-media.mjs'));
  for(const name of ['mc-map-cs1.png','keke-morisinc-net.png','datapack-death-swap.png','datapack-acid-rain.png','creepler-spawn.png']) {
    fs.writeFileSync(path.join(dir,'img',name),fixtureImage);
  }
  fs.writeFileSync(path.join(dir,'site-content/minecraft.html'),`<div>
    <h2>Maps</h2>[img src="/assets/img/mc-map-cs1.png"]Map[/img]
    <h2>Datapacks</h2>
    <h2>Creepler Network</h2>[img src="/assets/img/keke-morisinc-net.png"]Old website[/img]
  </div>`);
  fs.writeFileSync(path.join(dir,'projects.json'),JSON.stringify([
    {category:'HIDDEN',items:[{name:'Minecraft',url:'minecraft.html',image:'/assets/img/keke-morisinc-net.png'}]}
  ]));
  const data={entries:['datapacks','maps','creepler'].map(id=>({id,title:id,links:[{href:'/project?Minecraft'}],...(['datapacks','creepler'].includes(id)?{image:'/assets/img/keke-morisinc-net.png'}:{})}))};
  return {root,data,cleanup:()=>fs.rmSync(root,{recursive:true,force:true})};
}

test('shared Minecraft page cannot leak screenshots between datapacks, maps and Creepler', async ()=>{
  const {root,data,cleanup}=fixture();
  try {
    const {mediaFor,renderMedia}=await import(pathToFileURL(path.join(root,'scripts/timeline-media.mjs')).href);
    const list = id=>mediaFor(data.entries.find(e=>e.id===id),data).main.map(m=>path.basename(decodeURIComponent(m.url)));
    assert.deepEqual(list('datapacks'),['datapack-acid-rain.png','datapack-death-swap.png']);
    assert.deepEqual(list('maps'),['mc-map-cs1.png']);
    assert.deepEqual(list('creepler'),['creepler-spawn.png']);
    assert.match(renderMedia(data.entries[0],data),/datapack-death-swap\.png/);
    assert.doesNotMatch(renderMedia(data.entries[2],data),/keke-morisinc-net\.png|mc-map-/);
  } finally {cleanup();}
});
