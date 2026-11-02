import {placementPreview} from './timelinePlacement.js';

/** Small timeline preview/controller. Dates and layout remain build-time data.
 * Native buttons cover mouse, keyboard and touch. No dependency or animation.
 * The pinned inspector is positioned at its selection point; images spawn in a
 * separate non-interactive layer and never track the pointer after spawning.
 */
// Retain the visible time window when following a subject link in this session.
// This is viewport state only; dates, phases and school alignment stay in JSON.
let previousViewport = null;

/** Discovery cues: a phase must be COMPLETELY outside the visible time range.
 * A partially visible bar needs no arrow. Multiple disjoint phases on the
 * same project row are tested independently. Points (start===end) count, as
 * do dated placement windows; a window cue indicates a record, not known work.
 * Return the closest hidden phase on each side for track-aligned arrows. */
export function offscreenPhases(phases, left, right) {
    let earlier = -1;
    let later = -1;
    if (!Number.isFinite(left) || !Number.isFinite(right) || right <= left) return {left:earlier,right:later};
    for (let i = 0; i < phases.length; i++) {
        const part = phases[i];
        if (!Number.isFinite(part.start) || !Number.isFinite(part.end)) continue;
        const start = Math.min(part.start,part.end);
        const end = Math.max(part.start,part.end);
        if (end < left - 0.5 && (earlier < 0 || end > Math.max(phases[earlier].start,phases[earlier].end))) earlier=i;
        if (start > right + 0.5 && (later < 0 || start < Math.min(phases[later].start,phases[later].end))) later=i;
    }
    return {left:earlier,right:later};
}

/** Choose an on-screen side at the time of selection. The chosen *offset*
 * is subsequently carried in the timeline coordinate space so panning or
 * scrolling never re-docks a selected inspector to the viewport. */
export function inspectorPosition(point, size, viewport) {
    const margin=12, gap=16;
    const width=Math.max(0,Number(size.width)||0);
    const height=Math.max(0,Number(size.height)||0);
    const vw=Math.max(0,Number(viewport.width)||0);
    const vh=Math.max(0,Number(viewport.height)||0);
    const x=Number(point.x)||0, y=Number(point.y)||0;
    const clamp=(value,min,max)=>Math.max(min,Math.min(Math.max(min,max),value));
    const right=x+gap, left=x-width-gap;
    const px=right+width<=vw-margin ? right : left>=margin ? left : clamp(right,margin,vw-margin-width);
    const below=y+gap, above=y-height-gap;
    const py=below+height<=vh-margin ? below : above>=margin ? above : clamp(y-28,margin,vh-margin-height);
    return {x:Math.round(px),y:Math.round(py)};
}

/** Convert a viewport anchor to the timeline's own coordinate system.
 * The inspector is a child of .timeline-view rather than a fixed body portal.
 * A document scroll shifts the element and root rect equally, so its position
 * remains stable within the page. Horizontal timeline panning shifts only the
 * clicked bar, moving the inspector with that bar rather than pinning to view.
 */
export function timelineAnchorToRoot(point,rootRect,offset) {
    return {x:Math.round(point.x-rootRect.left+offset.dx),
        y:Math.round(point.y-rootRect.top+offset.dy)};
}

/** In detached mode the inspector is a viewport-local floating window.
 * Constrain the entire window, not just its drag grip, to the visible viewport. */
export function clampDetachedPanel(x,y,width,height,viewportWidth,viewportHeight) {
    const margin=8;
    const bound=(value,length,space)=>Math.max(margin,Math.min(Math.max(margin,space-length-margin),value));
    return {x:Math.round(bound(x,width,viewportWidth)),
        y:Math.round(bound(y,height,viewportHeight))};
}

/** The already-rendered record owns its own images. No separate hover catalogue,
 * remote image guesses or duplicate media payload are necessary. */
export function trailImageList(record) {
    if(!record)return [];
    const seen=new Set(),images=[];
    for(const image of record.querySelectorAll('.timeline-card-media .timeline-media-tile img')) {
        const src=image.getAttribute('src');
        if(!src || seen.has(src))continue;
        seen.add(src);
        images.push({src,alt:image.getAttribute('alt')||''});
    }
    return images;
}

export default function initTimeline(root) {
    if (!root) return () => {};
    root._timelineCleanup?.();
    const doc = root.ownerDocument;
    const win = doc.defaultView;
    const controller = new win.AbortController();
    const signal = controller.signal;
    let trigger = null;
    let pinned = false;
    let closeTimer = null;
    let closingTimer = null;
    let routeExitScheduled = false;
    let suppressed = null;
    let anchorPoint = null;
    let anchorDisplacement = null;
    let detached = false;
    let floatingPoint = null;
    let drag = null;
    let suppressedPlacementClick = null;
    const panel = doc.createElement('section');
    panel.className = 'timeline-flyout';
    panel.id = 'timeline-preview';
    panel.hidden = true;
    panel.setAttribute('data-lenis-prevent','');
    // Anchored to this timeline's layout, not the viewport/document body.
    root.appendChild(panel);
    const listen = (target,type,fn,opts={}) => target?.addEventListener(type,fn,{...opts,signal});
    const records = new Map([...root.querySelectorAll('[data-record-body]')].map(el=>[el.dataset.recordBody,el]));
    // One portal for every short-lived image; it cannot change hit testing,
    // intercept clicks, become the focus target, or get clipped by the scroller.
    const trailLayer=doc.createElement('div');
    trailLayer.className='timeline-image-trail';
    trailLayer.setAttribute('aria-hidden','true');
    doc.body.appendChild(trailLayer);
    const trailAssets=new Map([...records].map(([id,record])=>[id,trailImageList(record)]));
    const trailIndexes=new Map();
    const trailFrames=new Set();
    const prefersReducedMotion=win.matchMedia('(prefers-reduced-motion: reduce)');
    const supportsHover=win.matchMedia('(hover: hover)');
    const TRAIL_STEP=62,TRAIL_INTERVAL=95,TRAIL_LIMIT=6;
    let trailCurrent=null,trailLast=null,trailTime=-Infinity;
    function departTrail() {
        trailCurrent=null;trailLast=null;
        for(const frame of trailFrames)frame.classList.add('is-leaving');
    }
    function spawnTrail(projectId,x,y) {
        const images=trailAssets.get(projectId)||[];
        if(!images.length)return;
        const index=trailIndexes.get(projectId)||0;
        trailIndexes.set(projectId,(index+1)%images.length);
        const image=doc.createElement('img');
        image.src=images[index].src;
        image.alt='';image.decoding='async';image.draggable=false;
        const frame=doc.createElement('div');
        frame.className='timeline-trail-frame';
        frame.append(image);
        // Spawn once at the current point. Never modify these coordinates on
        // subsequent pointer events; only the opacity animation changes.
        const width=Math.min(190,Math.max(120,win.innerWidth*.17));
        const height=Math.min(135,Math.max(90,win.innerWidth*.12));
        frame.style.left=`${Math.round(Math.max(8,Math.min(win.innerWidth-width-8,x-width*.3)))}px`;
        frame.style.top=`${Math.round(Math.max(8,Math.min(win.innerHeight-height-8,y+18)))}px`;
        const release=()=>{trailFrames.delete(frame);frame.remove();};
        frame.addEventListener('animationend',release,{once:true});
        image.addEventListener('error',release,{once:true});
        trailFrames.add(frame);trailLayer.append(frame);
        if(trailFrames.size>TRAIL_LIMIT){
            const oldest=trailFrames.values().next().value;
            trailFrames.delete(oldest);oldest.remove();
        }
    }
    function moveTrail(e) {
        if(prefersReducedMotion.matches || !supportsHover.matches ||
            !['mouse','pen'].includes(e.pointerType) || e.buttons!==0) {
            departTrail();return;
        }
        const target=e.target.closest?.('.timeline-phase[data-timeline-entry], .timeline-placement-slider[data-timeline-entry], .timeline-row-label[data-timeline-entry], .timeline-row-label[data-timeline-project]');
        if(!target || !root.contains(target)){departTrail();return;}
        const projectId=target.dataset.timelineEntry||target.dataset.timelineProject;
        if(!trailAssets.get(projectId)?.length){departTrail();return;}
        const now=win.performance?.now?.()??Date.now();
        if(projectId!==trailCurrent) {
            departTrail();trailCurrent=projectId;
        } else if(trailLast && (now-trailTime<TRAIL_INTERVAL ||
            Math.hypot(e.clientX-trailLast.x,e.clientY-trailLast.y)<TRAIL_STEP))return;
        spawnTrail(projectId,e.clientX,e.clientY);
        trailLast={x:e.clientX,y:e.clientY};trailTime=now;
    }
    listen(root,'pointermove',moveTrail,{passive:true});
    listen(root,'pointerleave',departTrail,{passive:true});
    listen(win,'blur',departTrail);
    // A linked row contains both an inert layout wrapper and a real date
    // inspector button. Never install click handlers on that wrapper: doing so
    // would intercept navigation from the project's name link.
    const buttons = [...root.querySelectorAll('button[data-timeline-entry]')];
    for (const button of buttons) {
        button.setAttribute('aria-expanded','false');
        button.setAttribute('aria-controls',panel.id);
    }
    const observer = new win.MutationObserver(() => { if (!root.isConnected) cleanup(); });
    // One lifecycle observer is disconnected on teardown, including when a closed
    // timeline leaves the page. It observes node changes, not style animations.
    function watch() { observer.observe(doc.body,{childList:true,subtree:true}); }
    function cancelClose() { win.clearTimeout(closeTimer); }
    function closeImmediately(restoreFocus=false) {
        if(closingTimer!==null){win.clearTimeout(closingTimer);closingTimer=null;}
        panel.classList.remove('is-closing');
        cancelClose();
        // Escape/Close must always terminate a drag, even with pointer capture.
        if (drag?.header.hasPointerCapture?.(drag.id))
            drag.header.releasePointerCapture(drag.id);
        const previous = trigger;
        if (trigger) {
            trigger.removeAttribute('aria-describedby');
            trigger.setAttribute('aria-expanded','false');
        }
        panel.hidden = true; panel.classList.remove('is-pinned','is-detached');
        pinned = false; detached=false; drag=null; floatingPoint=null;
        trigger = null; anchorPoint=null; anchorDisplacement=null;
        panel.style.left='';panel.style.top='';
        root.querySelectorAll('.timeline-row.is-previewed').forEach(row=>row.classList.remove('is-previewed'));
        if (restoreFocus && previous?.isConnected) { suppressed=previous;previous.focus({preventScroll:true}); }
        // The panel was already fully clipped before navigation removes it.
        // Clear inline properties before the next inspector open (or forced cleanup).
        routeExitScheduled=false;
        panel.style.removeProperty('clip-path');
        panel.style.removeProperty('--timeline-exit-black');
        panel.style.removeProperty('--timeline-exit-background');
        panel.classList.remove('is-route-exiting');
    }
    /* v39 inspector exit wipe */
    function close(restoreFocus=false,immediate=false) {
        // Barba already owns this transition; no independent close timer.
        if (routeExitScheduled && !immediate) return;
        if (closingTimer!==null) {
            if (immediate) closeImmediately(restoreFocus);
            return;
        }
        // Even an unpinned preview must close through the same two-layer wipe.
        // Keep the SAME inspector in the DOM until the background finishes.
        if (!immediate && !panel.hidden &&
            !win.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            cancelClose();
            panel.classList.add('is-closing');
            closingTimer=win.setTimeout(()=>closeImmediately(restoreFocus),460);
            return;
        }
        closeImmediately(restoreFocus);
    }
    /* v43: synced inspector page-exit tween */
    // GSAP knobs. These are seconds BEFORE the duration budget is applied.
    // Background follows black; the clip removes the actual inspector frame.
    const INSPECTOR_ROUTE_EXIT = {
        blackDuration: 0.28,
        backgroundDelay: 0.045,
        backgroundDuration: 0.28,
        clipDelay: 0.075,
        clipDuration: 0.28,
        ease: 'power3.inOut',
        endGap: 0.03
    };
    function addInspectorToPageLeave(tl) {
        if (!tl || panel.hidden || !root.isConnected || routeExitScheduled) return;
        routeExitScheduled=true;
        cancelClose();
        // Reduced motion uses the page's existing reduced-motion path.
        if (win.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            tl.call(()=>closeImmediately(false),null,0);
            return;
        }
        const t=INSPECTOR_ROUTE_EXIT;
        const end=Math.max(t.blackDuration,
            t.backgroundDelay+t.backgroundDuration,
            t.clipDelay+t.clipDuration);
        // Never extend the existing GSAP/Barba leave timeline, even if it is short.
        const budget=Math.max(0,tl.duration()-t.endGap);
        if (budget<=0) {tl.call(()=>closeImmediately(false),null,0);return;}
        const scale=Math.min(1,budget/end);
        const at=seconds=>seconds*scale;
        tl.call(()=>{
            if(panel.hidden || !panel.isConnected) return;
            if(closingTimer!==null) {
                win.clearTimeout(closingTimer);
                closingTimer=null;
            }
            // Prevent old v39 CSS keyframes from racing the GSAP progression.
            panel.classList.remove('is-closing');
            panel.classList.add('is-route-exiting');
        },null,0);
        tl.set(panel,{
            clipPath:'inset(0% 0% 0% 0%)',
            '--timeline-exit-black':'0%',
            '--timeline-exit-background':'0%'
        },0);
        tl.to(panel,{
            '--timeline-exit-black':'100%',
            ease:t.ease,
            duration:at(t.blackDuration)
        },0);
        tl.to(panel,{
            '--timeline-exit-background':'100%',
            ease:t.ease,
            duration:at(t.backgroundDuration)
        },at(t.backgroundDelay));
        tl.to(panel,{
            clipPath:'inset(0% 0% 0% 100%)',
            ease:t.ease,
            duration:at(t.clipDuration),
            onComplete:()=>closeImmediately(false)
        },at(t.clipDelay));
    }
    function scheduleClose() { if(routeExitScheduled)return;cancelClose();if(!pinned) closeTimer=win.setTimeout(()=>close(),120); }
    function el(tag,cls,text) { const n=doc.createElement(tag);n.className=cls;if(text!==undefined)n.textContent=text;return n; }
    function position() {
        if (panel.hidden) return;
        panel.style.maxWidth=`${Math.max(180,win.innerWidth-24)}px`;
        panel.style.maxHeight=`${Math.min(520,Math.max(170,win.innerHeight*.62),win.innerHeight-24)}px`;
        if (detached && floatingPoint) {
            // Keep the SAME element in the SAME theme subtree. Recompute only
            // its coordinates, counteracting document scroll without a body portal.
            floatingPoint=clampDetachedPanel(floatingPoint.x,floatingPoint.y,
                panel.offsetWidth,panel.offsetHeight,win.innerWidth,win.innerHeight);
            const local=timelineAnchorToRoot(floatingPoint,root.getBoundingClientRect(),{dx:0,dy:0});
            panel.style.left=`${local.x}px`;panel.style.top=`${local.y}px`;
            return;
        }
        if (!trigger) return;
        const r=trigger.getBoundingClientRect();
        // Preserve the click's fractional location within a long bar. Changing
        // Years/Months can resize it, but the inspector still follows the same
        // approximate historical position rather than its bar's left edge.
        const point=anchorPoint ?
            {x:r.left+r.width*anchorPoint.fx,y:r.top+r.height*anchorPoint.fy} :
            {x:r.left+r.width/2,y:r.top+r.height/2};
        const box=panel.getBoundingClientRect();
        if(!anchorDisplacement){
            const place=inspectorPosition(point,{width:box.width,height:box.height},
                {width:win.innerWidth,height:win.innerHeight});
            // Choose the side once when opening. From here on never clamp to
            // the current viewport: that would make it look position:fixed.
            anchorDisplacement={dx:place.x-point.x,dy:place.y-point.y};
        }
        const local=timelineAnchorToRoot(point,root.getBoundingClientRect(),anchorDisplacement);
        panel.style.left=`${local.x}px`;
        panel.style.top=`${local.y}px`;
    }
    function show(button,asDialog=false) {
        // Once dragged, the panel is locked to its current record until its
        // Close button or Escape is used; another timeline click cannot replace it.
        if (detached && panel.hidden === false) return;
        const record=records.get(button.dataset.timelineEntry);
        if(!record || (!asDialog && (pinned || suppressed===button))) return;
        cancelClose();
        if(closingTimer!==null){win.clearTimeout(closingTimer);closingTimer=null;panel.classList.remove('is-closing');}
        if(trigger && trigger!==button) {trigger.removeAttribute('aria-describedby');trigger.setAttribute('aria-expanded','false');}
        trigger=button;pinned=asDialog;
        root.querySelectorAll('.timeline-row.is-previewed').forEach(row=>row.classList.remove('is-previewed'));
        button.closest('.timeline-row')?.classList.add('is-previewed');
        panel.replaceChildren();panel.classList.toggle('is-pinned',pinned);
        panel.setAttribute('role',pinned?'dialog':'tooltip');
        panel.setAttribute('aria-label',record.querySelector('.timeline-card-heading')?.textContent||'Project details');
        const header=el('div','timeline-flyout-header');
        const heading=el('div','timeline-flyout-heading');
        // The heading is an ordinary link to the *same* project destination as
        // the timeline row. This avoids scrolling down to a generic Read link.
        const sourceLink=record.querySelector('.timeline-card-heading a');
        if(sourceLink){
            const titleLink=sourceLink.cloneNode(true);
            titleLink.classList.add('timeline-flyout-title-link');
            heading.append(titleLink);
        }else heading.textContent=record.querySelector('.timeline-card-heading')?.textContent||'';
        header.append(heading);
        const body=el('div','timeline-flyout-body');
        const selected=[...record.querySelectorAll('[data-record-phase]')].find(p=>p.dataset.recordPhase===button.dataset.timelinePhase);
        // Both hover and click have identical heading, date, tags and summary.
        // Pinning only reveals the full phase history and the article links.
        for (const klass of ['timeline-card-date','timeline-card-tags','timeline-card-description']) {
            const part=record.querySelector('.'+klass);
            if(part)body.append(part.cloneNode(true));
        }
        if(button.hasAttribute('data-timeline-placement')) {
            body.append(el('div','timeline-placement-preview',button.getAttribute('aria-valuetext')));
        }
        // The unpinned preview displays a single image; clicking the record
        // reveals its full, source-backed mosaic without extra hover loading.
        if(!pinned) {
            const first=record.querySelector('.timeline-card-media img');
            if(first) {
                const peek=el('div','timeline-media-peek');
                peek.append(first.cloneNode(true));
                body.append(peek);
            }
        }
        if(selected) {
            const selectedDate=selected.querySelector('.timeline-phase-date')?.textContent || '';
            const selectedName=selected.querySelector('strong')?.textContent || '';
            body.append(el('div','timeline-selected-phase',`${selectedName} · ${selectedDate}`));
        }
        if(pinned) {
            const grip=el('span','timeline-drag-grip','DRAG');
            grip.setAttribute('aria-hidden','true');
            header.append(grip);
            listen(header,'pointerdown',startDrag);
            const closeButton=el('button','timeline-close','×');
            closeButton.type='button';
            closeButton.setAttribute('aria-label','Close details');
            closeButton.setAttribute('data-pointer','');
            closeButton.addEventListener('click',()=>close(true));
            header.append(closeButton);
            for(const child of record.children) {
                if(['timeline-phases','timeline-card-links','timeline-placement-note','timeline-card-media'].some(cls=>child.classList.contains(cls))) {
                    const copy=child.cloneNode(true);
                    for(const phase of copy.querySelectorAll('[data-record-phase]')) {
                        if(phase.dataset.recordPhase===button.dataset.timelinePhase)phase.classList.add('is-selected');
                    }
                    body.append(copy);
                }
            }
        }
        panel.append(header,body);
        panel.hidden=false;
        button.setAttribute('aria-expanded',pinned?'true':'false');
        if(pinned)button.removeAttribute('aria-describedby');else button.setAttribute('aria-describedby',panel.id);
        position();watch();
        if(pinned)panel.querySelector('.timeline-close')?.focus({preventScroll:true});
    }
    function startDrag(event) {
        if(!pinned || !event.isPrimary || event.button!==0 || event.target.closest('a,button'))return;
        const header=event.currentTarget;
        const box=panel.getBoundingClientRect();
        drag={id:event.pointerId, header, x:event.clientX, y:event.clientY,
            startLeft:box.left, startTop:box.top, moved:false};
        header.setPointerCapture?.(event.pointerId);
        event.preventDefault();
    }
    function dragMove(event) {
        if(!drag || event.pointerId!==drag.id)return;
        const dx=event.clientX-drag.x,dy=event.clientY-drag.y;
        if(!drag.moved && Math.hypot(dx,dy)<5)return;
        if(!drag.moved) {
            drag.moved=true;
            detached=true;
            panel.classList.add('is-detached');
        }
        floatingPoint={x:drag.startLeft+dx,y:drag.startTop+dy};
        position();
        event.preventDefault();
    }
    function dragEnd(event) {
        if(!drag || event.pointerId!==drag.id)return;
        const header=drag.header;
        drag=null;
        if(header.hasPointerCapture?.(event.pointerId))header.releasePointerCapture(event.pointerId);
    }
    // Header pointer capture stays valid because dragging does not reparent
    // or reconstruct the inspector; window listeners cover capture cancellation.
    listen(win,'pointermove',dragMove);
    listen(win,'pointerup',dragEnd);
    listen(win,'pointercancel',dragEnd);
    for(const button of buttons) {
        // Pointer hover paints images only. Click opens the inspector; keyboard
        // focus still exposes the accessible short preview.
        listen(button,'pointerleave',()=>{if(suppressed===button)suppressed=null;scheduleClose();});
        listen(button,'focus',()=>{if(!pinned&&button.matches(':focus-visible')){anchorPoint=null;anchorDisplacement=null;show(button);}});
        listen(button,'blur',()=>{if(suppressed===button)suppressed=null;scheduleClose();});
        listen(button,'click',e=>{
            if(detached && panel.hidden === false)return;
            if(suppressedPlacementClick===button){suppressedPlacementClick=null;return;}
            suppressed=null;
            const r=button.getBoundingClientRect();
            const fraction=(value,start,length)=>Math.max(0,Math.min(1,(value-start)/Math.max(1,length)));
            anchorPoint=e.detail?{
                fx:fraction(e.clientX,r.left,r.width),fy:fraction(e.clientY,r.top,r.height)
            }:null;
            anchorDisplacement=null;
            show(button,true);
        });
    }
    listen(panel,'pointerenter',cancelClose);
    listen(panel,'pointerleave',scheduleClose);
    listen(doc,'keydown',e=>{if(e.key==='Escape'&&!panel.hidden){e.preventDefault();suppressed=trigger;close(pinned);}});
    listen(doc,'scroll',e=>{
        if(panel.contains(e.target))return;
        // A browser may scroll the horizontal canvas a few pixels while a
        // sticky row label is hovered. That must not dismiss its preview.
        if(e.target===scroller) {if(trigger)position();return;}
        if(pinned || trigger?.matches(':focus-visible'))position();else close();
    },{capture:true,passive:true});
    listen(win,'resize',()=>{if(pinned)position();else close();},{passive:true});
    const scroller=root.querySelector('.timeline-scroll');
    const rail=root.querySelector('[data-timeline-rail-track]');
    const railThumb=root.querySelector('[data-timeline-rail-thumb]');
    const scaleButtons=[...root.querySelectorAll('button[data-timeline-scale]')];

    // These are speculative placements within an author-confirmed date window.
    // The known amount of work never changes; choices stay local to this view.
    const placementControls=[...root.querySelectorAll('[data-timeline-placement]')].map(button=>{
        const period={axis:'calendar',kind:'window',from:button.dataset.placementFrom,
            to:button.dataset.placementTo,
            activeDuration:{unit:button.dataset.placementUnit,value:Number(button.dataset.placementValue),
                ...(button.dataset.placementMaxValue?{maxValue:Number(button.dataset.placementMaxValue)}:{}),
                ...(button.dataset.placementStartWeekday?{startWeekday:Number(button.dataset.placementStartWeekday)}:{})}};
        return {button, parent:button.closest('.timeline-phase'),period,
            offset:Number(button.getAttribute('aria-valuenow')),
            windowDays:placementPreview(period).windowDays,pointer:null};
    });
    function updatePlacement(control,dayOffset=control.offset) {
        const preview=placementPreview(control.period,dayOffset);
        control.offset=preview.offsetDays;
        const surface=control.parent?.querySelector('.timeline-phase-surface');
        if(!surface)return;
        const width=surface.getBoundingClientRect().width;
        const position=(preview.leftPercent+preview.widthPercent/2)/100*width;
        const workWidth=preview.widthPercent/100*width;
        control.button.style.left=`${Math.round(8+position)}px`;
        control.button.style.width=`${Math.max(24,workWidth)}px`;
        control.button.style.setProperty('--placement-work-width',`${Math.max(3,workWidth)}px`);
        control.button.style.setProperty('--placement-uncertain-width',`${Math.max(0,preview.rangeExtraPercent/100*width)}px`);
        control.button.setAttribute('aria-valuenow',String(preview.offsetDays));
        control.button.setAttribute('aria-valuetext',preview.text);
        const live=trigger===control.button&&!panel.hidden?panel.querySelector('.timeline-placement-preview'):null;
        if(live)live.textContent=preview.text;
    }
    function updatePlacements() { for(const control of placementControls)updatePlacement(control); }
    for(const control of placementControls) {
        const {button,period}=control;
        const max=placementPreview(period).maximumDays;
        listen(button,'pointerdown',event=>{
            if(event.button!==0)return;
            suppressedPlacementClick=null;
            control.pointer={id:event.pointerId,x:event.clientX,offset:control.offset,moved:false};
            button.setPointerCapture(event.pointerId);
            event.preventDefault();event.stopPropagation();
        });
        listen(button,'pointermove',event=>{
            if(control.pointer?.id!==event.pointerId)return;
            const surface=control.parent.querySelector('.timeline-phase-surface');
            const width=surface.getBoundingClientRect().width;
            const next=control.pointer.offset + Math.round((event.clientX-control.pointer.x)/Math.max(1,width)*control.windowDays);
            if(next!==control.offset) {
                control.pointer.moved=true;
                updatePlacement(control,next);
            }
        });
        const release=event=>{
            if(control.pointer?.id!==event.pointerId)return;
            if(control.pointer.moved)suppressedPlacementClick=button;
            control.pointer=null;
            if(button.hasPointerCapture(event.pointerId))button.releasePointerCapture(event.pointerId);
        };
        listen(button,'pointerup',release);
        listen(button,'pointercancel',release);
        listen(button,'keydown',event=>{
            if(!['ArrowLeft','ArrowRight','Home','End','PageUp','PageDown'].includes(event.key))return;
            event.preventDefault();event.stopPropagation();
            const steps=(event.key==='Home'?-max:event.key==='End'?max:
                ['PageUp','PageDown'].includes(event.key)||period.activeDuration.startWeekday!==undefined?7:1);
            const signed=['ArrowLeft','PageUp'].includes(event.key)?-steps:steps;
            updatePlacement(control,['Home','End'].includes(event.key)?event.key==='Home'?0:max:control.offset+signed);
        });
    }
    // Discovery arrows are project-local, not global pan buttons. Track the
    // recorded temporal bounds, not expanded CSS hit-target or date labels.
    const continuationRows = [...root.querySelectorAll('[data-timeline-row]')].map(row => ({
        earlier:row.querySelector('[data-timeline-overflow="-1"]'),
        later:row.querySelector('[data-timeline-overflow="1"]'),
        phases:[...row.querySelectorAll('.timeline-phase')].map(element => ({
            centerY:element.offsetTop + element.offsetHeight / 2,
            start:Number.parseFloat(element.style.getPropertyValue('--start')) / 100,
            end:(Number.parseFloat(element.style.getPropertyValue('--start')) + Number.parseFloat(element.style.getPropertyValue('--duration'))) / 100
        }))
    }));
    const years=Number(root.dataset.yearCount)||1;
    const min=Number(root.dataset.minYear)||0;
    let scale='fit',plotWidth=0,lastAvailable=0,disposed=false;
    const labelWidth=()=>parseFloat(win.getComputedStyle(root).getPropertyValue('--timeline-label-width'))||252;
    const available=()=>Math.max(1,(scroller?.clientWidth||0)-labelWidth());
    const center=()=>plotWidth ? (scroller.scrollLeft+(lastAvailable||available())/2)/plotWidth : 0.5;
    const anchor=()=>plotWidth&&scroller.scrollLeft>=plotWidth-lastAvailable-1 ? 1 : center();
    function updateRail() {
        if(!scroller || !rail || !railThumb || !plotWidth)return;
        const width=rail.clientWidth;
        const space=available();
        const travel=Math.max(0,plotWidth-space);
        const thumbWidth=Math.min(width,Math.max(30,width*Math.min(1,space/plotWidth)));
        const distance=Math.max(0,width-thumbWidth);
        const fraction=travel?Math.max(0,Math.min(1,scroller.scrollLeft/travel)):0;
        railThumb.style.width=`${thumbWidth}px`;
        railThumb.style.transform=`translateX(${Math.round(fraction*distance)}px)`;
        railThumb.setAttribute('aria-valuenow',String(Math.round(fraction*100)));
        railThumb.setAttribute('aria-valuetext',`${Math.floor(min+years*scroller.scrollLeft/plotWidth)} to ${Math.ceil(min+years*(scroller.scrollLeft+space)/plotWidth)}`);
        railThumb.setAttribute('aria-disabled',String(travel<=1));
    }
    function updateContinuations() {
        if (!scroller || !plotWidth) return;
        const viewStart = scroller.scrollLeft;
        const viewEnd = Math.min(plotWidth, viewStart + available());
        for (const row of continuationRows) {
            const phases = row.phases.map(part => ({
                start:part.start * plotWidth,
                end:part.end * plotWidth
            }));
            const hidden = offscreenPhases(phases, viewStart, viewEnd);
            for (const [side, indicator] of [['left', row.earlier], ['right', row.later]]) {
                if (!indicator) continue;
                const index = hidden[side];
                indicator.hidden = index < 0;
                if (index < 0) continue;
                // The plot begins after the sticky label. X hugs the visible
                // edge; Y follows the nearest completely hidden phase track.
                indicator.style.left = `${Math.round(side === 'left' ? viewStart + 7 : viewEnd - indicator.offsetWidth - 7)}px`;
                indicator.style.top = `${Math.round(row.phases[index].centerY)}px`;
            }
        }
    }
    function updatePan() {
        if(trailFrames.size)departTrail();
        if(scroller)root.style.setProperty('--timeline-scroll-x',`${-scroller.scrollLeft}px`);
        updateRail();
        updateContinuations();
        if(pinned)position();
    }
    function changeScale(next,positionAnchor=anchor()) {
        if(!scroller || !['fit','year','month'].includes(next))return;
        if(!pinned)close();scale=next;
        const space=available();
        // Fit the overview where it remains legible. Phones keep a horizontal
        // canvas rather than shrinking years and interactions below usable sizes.
        plotWidth=Math.max(space,next==='fit'?(Number(root.dataset.minPlotWidth)||720):years*(next==='year'?192:576));
        root.style.setProperty('--timeline-width',`${plotWidth}px`);
        root.style.setProperty('--timeline-year-width',`${plotWidth/years}px`);
        root.style.setProperty('--timeline-month-width',`${plotWidth/(years*12)}px`);
        root.dataset.timelineScale=next;
        for(const b of scaleButtons)b.setAttribute('aria-pressed',String(b.dataset.timelineScale===next));
        scroller.scrollLeft=Math.max(0,Math.min(plotWidth-space,positionAnchor*plotWidth-space/2));
        lastAvailable=space;updatePlacements();updatePan();if(pinned)position();
    }
    // Rail geometry represents the visible calendar window. The thumb moves the
    // actual scroll position; it does not modify any project or date metadata.
    let railPointer=null;
    const seekRail=(clientX,grabOffset)=>{
        if(!scroller || !rail || !railThumb)return;
        const r=rail.getBoundingClientRect();
        const distance=Math.max(0,r.width-railThumb.offsetWidth);
        const fraction=distance?Math.max(0,Math.min(1,(clientX-r.left-grabOffset)/distance)):0;
        scroller.scrollLeft=fraction*Math.max(0,plotWidth-available());
        updatePan();
    };
    listen(railThumb,'pointerdown',e=>{
        if(e.button!==0 || railThumb.getAttribute('aria-disabled')==='true')return;
        if(!pinned)close();railPointer={id:e.pointerId,grab:e.clientX-railThumb.getBoundingClientRect().left};
        railThumb.setPointerCapture(e.pointerId);e.preventDefault();
    });
    listen(railThumb,'pointermove',e=>{
        if(railPointer?.id===e.pointerId)seekRail(e.clientX,railPointer.grab);
    });
    const stopRail=e=>{
        if(railPointer?.id===e.pointerId){
            railPointer=null;
            if(railThumb.hasPointerCapture(e.pointerId))railThumb.releasePointerCapture(e.pointerId);
        }
    };
    listen(railThumb,'pointerup',stopRail);
    listen(railThumb,'pointercancel',stopRail);
    listen(rail,'pointerdown',e=>{
        if(railThumb?.contains(e.target) || e.button!==0)return;
        if(!pinned)close();seekRail(e.clientX,railThumb.offsetWidth/2);
    });
    listen(railThumb,'keydown',e=>{
        if(!['ArrowLeft','ArrowRight','Home','End','PageUp','PageDown'].includes(e.key))return;
        e.preventDefault();if(!pinned)close();
        if(e.key==='Home')scroller.scrollLeft=0;
        else if(e.key==='End')scroller.scrollLeft=scroller.scrollWidth;
        else scroller.scrollLeft+=(['ArrowLeft','PageUp'].includes(e.key)?-1:1)*(plotWidth/years)*(e.key.startsWith('Page')?1:.25);
        updatePan();
    });
    for(const b of scaleButtons)listen(b,'click',()=>changeScale(b.dataset.timelineScale));
    listen(root.querySelector('[data-timeline-recent]'),'click',()=>{
        if(!scroller)return;if(!pinned)close();scroller.scrollLeft=scroller.scrollWidth;updatePan();
    });
    listen(scroller,'scroll',updatePan,{passive:true});
    listen(scroller,'keydown',e=>{
        if(e.target!==scroller)return;
        if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){
            e.preventDefault();if(!pinned)close();
            if(e.key==='Home')scroller.scrollLeft=0;
            else if(e.key==='End')scroller.scrollLeft=scroller.scrollWidth;
            else scroller.scrollLeft+=(e.key==='ArrowLeft'?-1:1)*(plotWidth/years)*(e.shiftKey?1:0.25);
            updatePan();
        }
    });
    const resize=()=>{
        if(scroller && scroller.clientWidth>0 && Math.abs(available()-lastAvailable)>1)changeScale(scale);
    };
    const resizeObserver=win.ResizeObserver ? new win.ResizeObserver(resize) : null;
    if(scroller)resizeObserver?.observe(scroller);
    listen(win,'resize',resize,{passive:true});
    if(scroller){
        const saved=previousViewport?.min===min&&previousViewport?.years===years?previousViewport:null;
        changeScale(saved?.scale||(available()>500?'year':'fit'),saved?.center??1);
    }
    watch();
    function cleanup(){
        if(disposed)return;
        disposed=true;
        if(scroller&&plotWidth)previousViewport={min,years,scale,center:center()};
        close(false,true);resizeObserver?.disconnect();observer.disconnect();controller.abort();panel.remove();trailLayer.remove();trailFrames.clear();delete root._timelineCleanup;delete root._timelineCloseForRoute;delete root._timelineAddExitToTransition;
    }
    root._timelineAddExitToTransition=addInspectorToPageLeave;
    root._timelineCleanup=cleanup;
    return cleanup;
}
