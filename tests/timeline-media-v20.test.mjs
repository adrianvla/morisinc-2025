import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {mediaFor,renderMedia} from '../scripts/timeline-media.mjs';
import {renderTimeline} from '../scripts/build-timeline.mjs';
import {offscreenPhases} from '../src/js/modules/timeline.js';

const root=new URL('../',import.meta.url);
const data=JSON.parse(fs.readFileSync(new URL('src/assets/timeline.json',root),'utf8'));
const get=id=>data.entries.find(e=>e.id===id);

function resolves(url) {
  assert.ok(url.startsWith('/assets/'));
  const file=path.join(new URL('../src/',import.meta.url).pathname,decodeURIComponent(url).replace(/^\//,''));
  return fs.existsSync(file);
}

test('images come only from existing local assets and avoid duplicate source images',()=>{
  let images=0,records=0;
  for(const entry of data.entries) {
    const {main,archive}=mediaFor(entry,data),urls=[...main,...archive].map(x=>x.url);
    if(urls.length)records++;
    assert.equal(urls.length,new Set(urls).size,entry.id);
    for(const part of [...main,...archive]) {
      assert.ok(resolves(part.url),part.url);
      assert.ok(resolves(part.thumbnail),part.thumbnail);
      assert.ok(part.caption.length>0);
      images++;
    }
  }
  assert.ok(records>=20,`Found imagery for ${records} records`);
  assert.ok(images>=100,`Found ${images} reusable images`);
});

test('the media resolver does not conflate neighboring projects in shared articles',()=>{
  assert.ok(mediaFor(get('maps'),data).main.every(i=>/timeline-maps|mc-map|header-minecraft/.test(i.url)));
  assert.ok(mediaFor(get('sim'),data).main.every(i=>/timeline-sim|sim-phys/.test(i.url)));
  assert.ok(mediaFor(get('voxel'),data).main.every(x=>x.url.startsWith('/assets/img/video-frames/voxel/')));
  // Author-provided originals override GitHub imports and never borrow mLearn assets.
  assert.equal(mediaFor(get('subtitles'),data).main.length,5);
  assert.ok(mediaFor(get('subtitles'),data).main.every(x=>
    /\/assets\/img\/author-media\/subtitles\//i.test(x.url)));
  assert.ok(mediaFor(get('triangles'),data).main.every(x=>
    /\/assets\/img\/repo-imports\/triangles\/timeline-triangles-/i.test(x.url)));
  assert.ok(mediaFor(get('datapacks'),data).main.every(x=>/\/assets\/img\/(?:datapack-|author-media\/datapacks\/|video-frames\/datapacks\/)/.test(x.url)), 'Datapacks can only show datapack media');
  assert.ok(mediaFor(get('creepler'),data).main.every(x=>/\/assets\/img\/(?:creepler-|author-media\/creepler\/|video-frames\/creepler\/)/.test(x.url)), 'Creepler must not inherit Minecraft maps or the website');
});

test('gallery includes source images, lazy thumbnails, captions, optional folded booklet',()=>{
  const m=renderMedia(get('mwatch'),data);
  assert.match(m,/timeline-media-collage/);
  assert.match(m,/loading="lazy" decoding="async"/);
  assert.match(m,/mwatch-board1\.png/);
  assert.match(m,/target="_blank" rel="noopener noreferrer"/);
  const booklet=renderMedia(get('tm'),data);
  assert.match(booklet,/timeline-media-archive/);
  assert.match(booklet,/Booklet pages/);
  assert.ok(mediaFor(get('voxel'),data).main.length === 0 || /timeline-media-collage/.test(renderMedia(get('voxel'),data)));
});

test('generated pages expose the mosaic only with correct project ownership',()=>{
  const html=renderTimeline(data,data.views[0]);
  const match=html.match(/id="event-mwatch"[\s\S]*?id="event-(?:clock|[a-z0-9-]+)"/);
  assert.ok(match);
  assert.match(html,/timeline-card-media/);
  assert.match(html,/class="timeline-visual-grid"/);
  assert.match(html,/data-timeline-entry="mwatch"/);
  assert.doesNotMatch(html,/Original project images/);
  assert.match(html,/data-record-body="mwatch"/);
});

test('zero-width dated milestones are discoverable, partially seen work is not',()=>{
  assert.deepEqual(offscreenPhases([{start:3,end:3},{start:45,end:45}],10,40),{left:0,right:1});
  assert.deepEqual(offscreenPhases([{start:5,end:12},{start:38,end:47}],10,40),{left:-1,right:-1});
});
