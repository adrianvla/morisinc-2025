import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const sourceURL=new URL('../src/js/modules/lazyLoad.js',import.meta.url);
function run({width=900,height=260,fit='cover'}={}) {
  const script=fs.readFileSync(sourceURL,'utf8')
    .replace('import $ from "jquery";','const $=()=>({is:()=>false});')
    .replace('export default function initLazyLoad()', 'function initLazyLoad()')+'\ninitLazyLoad();';
  const draws=[];
  const wrapper={canvas:null,querySelector(){return this.canvas;},appendChild(x){this.canvas=x;}};
  const img={dataset:{src:'/assets/img/generated-heroes/research.webp'},
    naturalWidth:303,naturalHeight:144,complete:true,attrs:{},
    getBoundingClientRect(){return {width,height};},
    closest(selector){return selector==='.pixelation-wrapper'?wrapper:selector==='.project-hero-mosaic'?{}:null;},
    setAttribute(k,v){this.attrs[k]=v;},hasAttribute(k){return k in this.attrs;},
    removeAttribute(k){delete this.attrs[k];},addEventListener(){}
  };
  Object.defineProperty(img,'src',{set(s){this.url=s;if(s.includes('/img/generated-heroes/')){this.naturalWidth=1600;this.naturalHeight=760;}},get(){return this.url;}});
  const document={getElementById(){return {};},querySelectorAll(){return [img];},
    createElement(tag){assert.equal(tag,'canvas');return {
      width:0,height:0,style:{},remove(){},getContext(){return {
        drawImage(...args){draws.push({args,kind:'canvas',sourceWidth:args[0]?.naturalWidth});},clearRect(){},setTransform(){},scale(){}
      };}
    };}
  };
  class Image {naturalWidth=1600;naturalHeight=760;set src(s){this.url=s;this.onload?.();}}
  vm.runInNewContext(script,{document,Image,window:{devicePixelRatio:1},
    setInterval(){return 1;},clearInterval(){},getComputedStyle(){return {objectFit:fit,objectPosition:'50% 50%'};}});
  return {canvas:wrapper.canvas,draws};
}
test('canvas equals rendered hero box, not source aspect ratio',()=>{
  const {canvas}=run();
  assert.equal(canvas.style.width,'900px');
  assert.equal(canvas.style.height,'260px');
});
test('object-fit cover uses same cropped region for preview and full hero',()=>{
  const {draws}=run();
  const c=draws.find(x=>x.sourceWidth===303);
  assert.ok(c,'must sample low-res preview');
  assert.equal(c.args.length,9,'expected nine argument drawImage crop overload');
  const [,sx,sy,sw,sh]=c.args;
  assert.ok(Math.abs(sx)<1e-7&&sy>0);
  assert.ok(Math.abs(sw/sh-900/260)<0.01);
});
test('non-cover images keep uncropped drawing',()=>{
  const {draws}=run({fit:'fill'});
  const c=draws.find(x=>x.sourceWidth===303);
  assert.equal(c.args.length,5);
});

test('portrait-leaning hero crops horizontal edges rather than stretching',()=>{
  const {draws}=run({width:390,height:300});
  const c=draws.find(x=>x.sourceWidth===303);
  assert.ok(c);
  const [,sx,sy,sw,sh]=c.args;
  assert.ok(sx>0 && Math.abs(sy)<1e-7);
  assert.ok(Math.abs(sw/sh-390/300)<0.01);
});
test('compiled hero pixelation canvas has no inherited 2px margin',()=>{
  const {canvas}=run();
  assert.equal(canvas.style.margin,'0');
});
