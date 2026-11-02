import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read=relative=>fs.readFileSync(new URL('../'+relative,import.meta.url),'utf8');

test('v42 blocking await is replaced with the existing GSAP leave timeline',()=>{
    const index=read('src/js/index.js');
    const leave=read('src/js/transitions/leave.js');
    assert.doesNotMatch(index,/\/\* v42: await timeline inspector wipe on page exit \*\//);
    assert.doesNotMatch(index,/_timelineCloseForRoute\?\.\(\)/);
    assert.match(leave,/function leave\(container\)/);
    assert.match(leave,/timelineRoot\?\._timelineAddExitToTransition\?\.\(returnable\)/);
    assert.match(leave,/document\.querySelector\('\.timeline-view'\)/);
    assert.doesNotMatch(leave,/await\s+.*_timelineAddExitToTransition/);
});

test('inspector gets independent GSAP black/background/clip tracks at fixed positions',()=>{
    const js=read('src/js/modules/timeline.js');
    assert.match(js,/\/\* v43: synced inspector page-exit tween \*\//);
    assert.match(js,/function addInspectorToPageLeave\(tl\)/);
    assert.match(js,/tl\.duration\(\)-t\.endGap/);
    assert.match(js,/const scale=Math\.min\(1,budget\/end\)/);
    assert.match(js,/tl\.to\(panel,\{\s*'--timeline-exit-black':'100%'/);
    assert.match(js,/tl\.to\(panel,\{\s*'--timeline-exit-background':'100%'/);
    assert.match(js,/clipPath:'inset\(0% 0% 0% 100%\)'/);
    assert.match(js,/onComplete:\(\)=>closeImmediately\(false\)/);
    assert.doesNotMatch(js,/let navigationDismissPromise/);
    assert.doesNotMatch(js,/function closeForNavigation\(/);
});

test('the whole frame is clipped and all temporary styles cleared before next open',()=>{
    const js=read('src/js/modules/timeline.js');
    const css=read('src/css/timeline.css');
    assert.match(js,/panel\.style\.removeProperty\('clip-path'\)/);
    assert.match(js,/panel\.classList\.remove\('is-route-exiting'\)/);
    assert.match(css,/\.timeline-flyout\.is-route-exiting::after \{/);
    assert.match(css,/\.timeline-flyout\.is-route-exiting::before \{/);
    assert.match(css,/width:var\(--timeline-exit-black,0%\)/);
    assert.match(css,/width:var\(--timeline-exit-background,0%\)/);
    assert.match(css,/\/\* v39 two-layer inspector wipe \*\//);
});

test('forced cleanup and reduced motion remain handled without wait promises',()=>{
    const js=read('src/js/modules/timeline.js');
    assert.match(js,/if \(win\.matchMedia\('\(prefers-reduced-motion: reduce\)'\)\.matches\)/);
    assert.match(js,/tl\.call\(\(\)=>closeImmediately\(false\),null,0\)/);
    assert.match(js,/close\(false,true\);resizeObserver\?\.disconnect\(\)/);
    assert.match(js,/delete root\._timelineAddExitToTransition/);
    assert.match(js,/if \(routeExitScheduled && !immediate\) return/);
});


test('inspector tracks do not lengthen a 320ms existing leave timeline',()=>{
    const source=read('src/js/modules/timeline.js');
    const block=source.match(/const INSPECTOR_ROUTE_EXIT = \{[\s\S]*?\};\n    function addInspectorToPageLeave\(tl\) \{[\s\S]*?\n    \}/)?.[0];
    assert.ok(block,'Route tween block exists');
    const panel={hidden:false,isConnected:true,classList:{add(){},remove(){}},style:{}};
    const root={isConnected:true};
    const win={matchMedia:()=>({matches:false}),clearTimeout(){}};
    const fn=new Function('panel','root','win','cancelClose','closeImmediately',
        `let closingTimer=null;let routeExitScheduled=false;${block};return addInspectorToPageLeave;`)
        (panel,root,win,()=>{},()=>{});
    const events=[];
    const tl={duration:()=>0.32,
        call:(callback,args,at)=>events.push({kind:'call',at}),
        set:(target,vars,at)=>events.push({kind:'set',at}),
        to:(target,vars,at)=>events.push({kind:'to',at,duration:vars.duration,vars})};
    fn(tl);
    assert.equal(events.filter(e=>e.kind==='to').length,3);
    for(const {at,duration} of events.filter(e=>e.kind==='to')) {
        assert.ok(at+duration<=0.32-0.03+1e-8,`Inspector tween extends timeline: ${at+duration}`);
    }
    assert.equal(Math.max(...events.filter(e=>e.kind==='to').map(e=>e.at+e.duration))<=0.29+1e-8,true);
    const count=events.length;
    fn(tl);
    assert.equal(events.length,count,'No duplicate inspector timeline track');
});
