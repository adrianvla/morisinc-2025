import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {collectProjectMedia,projectRouteKey,buildProjectMedia} from '../scripts/build-project-media.mjs';
import {mediaFor} from '../scripts/timeline-media.mjs';
import {renderProjectMedia,mediaForRoute} from '../src/js/modules/projectMedia.mjs';

const base=path.dirname(fileURLToPath(import.meta.url));
const root=path.resolve(base,'..');
const fixtures=()=>({
  projects:[{category:'Explore',items:[
    {name:'Learn Online',image:'',url:'learn-online.html'},
    {name:'Research',image:'',url:'research.html'},
    {name:'Creepler Network',image:'',url:'minecraft.html'},
    {name:'Minecraft Datapacks',image:'',url:'minecraft.html'},
  ]}],
  data:{entries:[
    {id:'learn-online',title:'Learn Online',categories:['software'],links:[{href:'/project?Learn-Online'}]},
    {id:'neuroscience',title:'Neuroscience',categories:['research'],links:[{href:'/project?Research'}]},
    {id:'agents',title:'Agents',categories:['research'],links:[{href:'/project?Research'}]},
    {id:'mlearn',title:'mLearn',categories:['software','research'],links:[{href:'/project?mLearn'}]},
    {id:'creeper',title:'Creepler Network',categories:['games'],links:[{href:'/project?Creepler-Network'}]},
    {id:'datapacks',title:'Minecraft Datapacks',categories:['games'],links:[{href:'/project?Minecraft-Datapacks'}]},
  ]},
  imageFor(entry){
    const imgs={
      'learn-online':['/assets/img/video-frames/learn-online/frame-01.png','/assets/img/video-frames/learn-online/frame-02.png'],
      'mlearn':['/assets/img/mlearn.webp'],
      'agents':['/assets/img/agents-1.png'],
      'creeper':['/assets/img/creepler-spawn.png'],
      'datapacks':['/assets/img/datapack-death-swap.png'],
    };
    return {main:(imgs[entry.id]||[]).map(url=>({url,thumbnail:url,caption:path.basename(url)})),archive:[]};
  }
});

test('no cover required: Learn Online gets video frames while Research gets research imagery',()=>{
  const {data,projects,imageFor}=fixtures();
  const result=collectProjectMedia(data,projects,imageFor);
  assert.equal(result.pages.learnonline.images.length,2);
  assert.ok(result.pages.research.images.length>=2,'Research may contain additional recursively discovered images');
  assert.ok(result.pages.research.images.some(x=>x.sourceEntry==='mlearn'));
  assert.ok(result.pages.research.images.some(x=>x.sourceEntry==='agents'));
  assert.ok(result.pages.research.images.some(x=>x.sourceTitle==='mLearn'));
  assert.ok(!result.pages.learnonline.images.some(x=>x.url.includes('mlearn')));
});

test('project media do not leak into unrelated routes',()=>{
  const {data,projects,imageFor}=fixtures();
  const result=collectProjectMedia(data,projects,imageFor);
  const creepler=result.pages.creeplernetwork.images.map(x=>x.url);
  const datapacks=result.pages.minecraftdatapacks.images.map(x=>x.url);
  assert.deepEqual(creepler,['/assets/img/creepler-spawn.png']);
  assert.deepEqual(datapacks,['/assets/img/datapack-death-swap.png']);
});

test('URLs are normalized consistently with website project routing',()=>{
  assert.equal(projectRouteKey('/project?Learn-Online'),'learnonline');
  assert.equal(projectRouteKey('Learn Online'),'learnonline');
  assert.equal(projectRouteKey('/project?8BIT_js'),'8bitjs');
});

test('render real linked thumbnails without needing hero image and escape captions',()=>{
  const {data,projects,imageFor}=fixtures();
  const manifest=collectProjectMedia(data,projects,imageFor);
  const found=mediaForRoute(manifest,'Learn Online');
  const html=renderProjectMedia(found,{exclude:['/assets/img/video-frames/learn-online/frame-02.png']});
  assert.match(html,/class="project-media-gallery"/);
  assert.match(html,/frame-01\.png/);
  assert.doesNotMatch(html,/frame-02\.png/);
  assert.match(html,/data-src="\/assets\/img\/video-frames\/learn-online\/frame-01\.png"/);
  assert.match(html,/aria-label="Open image/);
  assert.equal(renderProjectMedia(null),'');
  const adversarial={images:[{url:'/assets/img/x.png',thumbnail:'/assets/img/x.png',caption:'<script>&'}]};
  assert.match(renderProjectMedia(adversarial),/&lt;script&gt;&amp;/);
  assert.doesNotMatch(renderProjectMedia({images:[{url:'https://evil.example/a.png',thumbnail:'https://evil.example/a.png'}]}),/<img/);
});

test('existing timeline image discovery feeds the same page catalogue',()=>{
  const result=buildProjectMedia({root,write:false});
  const data=JSON.parse(fs.readFileSync(path.join(root,'src/assets/timeline.json'),'utf8'));
  const learn=data.entries.find(e=>e.id==='learn-online');
  if(learn){
    const sources=mediaFor(learn,data).main;
    const images=result.pages.learnonline?.images||[];
    for(const asset of sources) assert.ok(images.some(image=>image.url===asset.url),asset.url);
  }
  const linkedResearch=data.entries.filter(e=>e.categories?.includes('research'));
  const researchImages=result.pages.research?.images||[];
  // Recursive gallery images are content-deduplicated. If two projects
  // reference the same binary, one visual tile must suffice; provenance does
  // not require both sourceEntry IDs to survive deduplication.
  const mediaFingerprint=url=>{
    const rel=String(url).split(/[?#]/)[0];
    const file=path.resolve(root,'src',rel.replace(/^\//,''));
    if(!file.startsWith(path.resolve(root,'src','assets')+path.sep))return rel;
    try{return createHash('sha256').update(fs.readFileSync(file)).digest('hex');}
    catch{return rel;}
  };
  const shown=new Set(researchImages.map(x=>mediaFingerprint(x.url)));
  for(const entry of linkedResearch){
    const candidates=mediaFor(entry,data).main;
    for(const image of candidates){
      assert.ok(shown.has(mediaFingerprint(image.url)),`Research omitted unique image ${entry.id}: ${image.url}`);
    }
  }
});

test('project page calls gallery independently of the optional hero image',()=>{
  const code=fs.readFileSync(path.join(root,'src/js/modules/projects.js'),'utf8');
  assert.match(code,/import\s*\{\s*insertProjectMedia\s*\}\s*from\s*["']\.\/projectMedia\.mjs["']/);
  assert.match(code,/await\s+insertProjectMedia\(document\.querySelector\(['"]section\.content['"]\),p\.name\)/);
  const css=fs.readFileSync(path.join(root,'src/css/project.css'),'utf8');
  assert.match(css,/\.project-media-grid\s*\{/);
  assert.match(css,/\.project-media-gallery\s*\{/);
});

test('npm timeline and dev lifecycle rebuild shared project image catalogue',()=>{
  const scripts=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8')).scripts;
  assert.ok(scripts['project:media']?.includes('build-project-media.mjs'));
  assert.ok(scripts.timeline?.includes('build-project-media.mjs'));
  assert.ok(scripts.predev?.includes('build-project-media.mjs'));
  assert.ok(scripts.prebuild?.includes('build-project-media.mjs'));
  assert.ok(scripts.postbuild?.includes('build-project-media.mjs --copy-to-dist'));
});
