import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {importDatapackCovers} from '../scripts/import-timeline-minecraft-images.mjs';

// Small valid JPEG generated once and embedded so tests never require network/FFmpeg.
const validJpeg=Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////2wBDAf//////////////////////////////////////////////wAARCAABAAEDASIAAhEBAxEB/8QAFwABAQEBAAAAAAAAAAAAAAAAAAYHCP/EABkQAAMAAwAAAAAAAAAAAAAAAAABAgMEBf/EABYBAQEBAAAAAAAAAAAAAAAAAAABAv/EABkRAQADAQEAAAAAAAAAAAAAAAABAgMREv/aAAwDAQACEQMRAD8AZhwHVymdhSHaGTiBIlEZ3Kf/2Q==','base64');
const one = {id:'death-swap',title:'Death Swap',sourcePage:'https://www.planetminecraft.com/data-pack/minecraft-death-swap/',imageUrl:'https://static.planetminecraft.com/files/image/minecraft/data-pack/2020/151/13647005_l.jpg'};

test('downloads an original datapack cover to the datapacks-owned image filename',async()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'timeline-import-'));
  try {
    const fetchFn=async()=>new Response(validJpeg,{status:200,headers:{'content-type':'image/jpeg'}});
    const result=await importDatapackCovers({root,sources:[one],fetchFn});
    assert.deepEqual(result.failed,[]);
    assert.deepEqual(result.imported,['datapack-death-swap.jpg']);
    assert.deepEqual(fs.readFileSync(path.join(root,'src/assets/img/datapack-death-swap.jpg')),validJpeg);
  }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test('skips existing images without downloading or overwriting',async()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'timeline-import-'));
  try {
    const dir=path.join(root,'src/assets/img');fs.mkdirSync(dir,{recursive:true});
    fs.writeFileSync(path.join(dir,'datapack-death-swap.jpg'),validJpeg);
    const result=await importDatapackCovers({root,sources:[one],fetchFn:async()=>{throw Error('Should not fetch')}});
    assert.deepEqual(result.skipped,['datapack-death-swap.jpg']);
    assert.deepEqual(result.imported,[]);
  }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test('does not save HTML error pages as photographs',async()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'timeline-import-'));
  try {
    const result=await importDatapackCovers({root,sources:[one],fetchFn:async()=>new Response('<html>blocked</html>',{status:200,headers:{'content-type':'text/html'}})});
    assert.equal(result.failed.length,1);
    assert.deepEqual(result.imported,[]);
    assert.ok(!fs.existsSync(path.join(root,'src/assets/img/datapack-death-swap.jpg')));
  }finally{fs.rmSync(root,{recursive:true,force:true});}
});
