import leaveBecauseOfLang from "./leave/lang";
import leaveHomeToProject from "./leave/homeToProject";
import defaultLeave from "./leave/default";
import {lenis, lenis2} from "../modules/smoothScrolling";
import $ from "jquery";

export default function leave(container){
    try{
        lenis.destroy();
    }catch(e){} // Lenis may not be initialized yet
    try{
        lenis2.destroy();
    }catch(e){} // Lenis2 may not be initialized yet
    if(window.redirectType === 'lang-button') {
        return leaveBecauseOfLang();
    }
    let returnable = null;
    if(window.redirectType === 'home-to-project') {
        returnable = leaveHomeToProject();
    }else{
        returnable = defaultLeave();
    }


    /* v43: inspector is part of the existing GSAP page swipe */
    // No async hook or independent 460ms delay. Positions start at t=0.
    // Root is from the current container, not a newly inserted Barba page.
    const timelineRoot=container?.querySelector('.timeline-view') ||
        document.querySelector('.timeline-view');
    timelineRoot?._timelineAddExitToTransition?.(returnable);

    $("body").append("<div class='transition-overlay'></div>");
    let bounds = $(".main").get(0).getBoundingClientRect();
    $(".transition-overlay").css("opacity",0)
        .css("background","var(--background)")
        .css("pointer-events","none")
        .css("z-index","99")
        .css("position","fixed")
        .css("top",bounds.top)
        .css("left",bounds.left)
        .css("width",bounds.width)
        .css("height",bounds.height);

    returnable.eventCallback("onComplete",()=>{
        $(".transition-overlay").css("opacity",1);
    });

    return returnable;
};