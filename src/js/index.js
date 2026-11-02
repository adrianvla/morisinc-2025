import 'normalize.css';
import $ from 'jquery';
import barba from '@barba/core';
import '../css/imports.js';
import inject from "./modules/inject";
import './modules/signature'
import {initLenises, initProjects, lenis} from "./modules/smoothScrolling";
import initCursor from "./modules/cursor";
import {translateEverything} from "./modules/translator";
import './modules/barcodes';
import './modules/changeTheme';
import {initIntro} from "./moments/intro";
import {syncAwardBalls, dropAwardBalls} from "./moments/awardBalls";
import {initTextEffects} from "./modules/textEffects";
import './modules/languageSelector';
import leave from "./transitions/leave";
import enter from "./transitions/enter";
import './modules/neons';
import {destroyAllNeonsExceptSign, turnOnNeon} from "./modules/neons";
import {initSign, initSignFalloff} from "./modules/sign";
import initScrollZoom from "./modules/scrollZoom";
import './modules/clock';
import { initAutoFitText, fitWhenFontsReady } from './modules/autoFitText.js';
import { initSterionHyphenFix } from './modules/sterionHyphenFix.js';
import {getProjectName, isOtherPage, isProjectPage} from "./modules/pathDetector";
import {fetchProjects} from "./modules/fetchProjects";
import {generateProject, setupTextRevealEffects, refitLockedMeasurements} from "./modules/projects";
import {onJapaneseFontsReady} from "./modules/fontSync";
import {snapToSections} from "./modules/smoothScrolling";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import {isMobileDevice, testForMobile} from "./utils/isMobileDevice";
import leaveBecauseOfLang from "./transitions/leave/lang";
// console.log("%cLOADED index.js", "color: #0f0; font-weight: bold; font-size: 20px; text-decoration: underline;");
// Initialize BarbaJS with enhanced transitions
/* v43: inspector exit shares the GSAP leave timeline. */
barba.init({
    debug: false,
    preventRunning: true,
    // Treat 404s as SPA fallbacks: fetch the root page HTML so Barba can proceed
    // even when the server returns 404 for deep links (e.g., project pages).
    request(url, options) {
        const stripScripts = (html) => html.replace(/<script[\s\S]*?<\/script>/gi, '');
        return fetch(url, options).then(async (res) => {
            if (!res.ok && res.status === 404) {
                // Fetch the project shell explicitly for unknown routes
                try {
                    const fb = await fetch('/project/index.html', options);
                    const txt = await fb.text();
                    return stripScripts(txt);
                } catch (e) {
                    // Last resort: reuse current document HTML (without scripts) to avoid hard fail
                    return stripScripts(document.documentElement.outerHTML);
                }
            }
            const txt = await res.text();
            return stripScripts(txt);
        });
    },

    transitions: [
        {
            name: 'default-transition',
            leave() {
                if(window.redirectType==="lang-button")
                    return new Promise(r=>r());
            },
            enter() {
                if(window.redirectType==="lang-button")
                    return new Promise(r=>{
                        $(".sign-c").trigger("click");
                        leaveBecauseOfLang().call(()=>{
                            r();
                            window.location.reload();
                        });
                    });
                window.location.reload();
            }
        },
        {
            name: 'from-home-to-project',
            from: { namespace: 'home' },
            to: { namespace: 'project' },
            leave(data) {
                if(window.redirectType==="lang-button")
                    return new Promise(r=>r());
                // Custom transition for leaving home
                destroyAllNeonsExceptSign();
                dropAwardBalls();
                return leave(data.current.container);
            },
            enter(data) {
                if(window.redirectType==="lang-button")
                    return new Promise(r=>{
                        $(".sign-c").trigger("click");
                        leaveBecauseOfLang().call(()=>{
                            r();
                            window.location.reload();
                        });
                    });
                lenis.scrollTo(0);
                $(".projects").html("");
                $(data.current.container).remove();

                return enter(new Promise(r=>{generateProject(data.current.container).then(()=> {
                    $(".transition-overlay").remove();
                    setupTextRevealEffects();
                    syncAwardBalls();
                    initSignFalloff();
                    r();
                })}));

            }
        },
        {
            name: 'from-project-to-home',
            from: { namespace: 'project' },
            to: { namespace: 'home' },
            leave(data) {
                if(window.redirectType==="lang-button")
                    return new Promise(r=>r());
                // Custom transition for leaving home
                destroyAllNeonsExceptSign();
                dropAwardBalls();
                window.redirectType = 'home-to-project';
                return leave(data.current.container);
            },
            enter(data) {
                if(window.redirectType==="lang-button")
                    return new Promise(r=>{
                        $(".sign-c").trigger("click");
                        leaveBecauseOfLang().call(()=>{
                            r();
                            window.location.reload();
                        });
                    });
                lenis.scrollTo(0);
                $(data.current.container).remove();

                return enter(new Promise(r=>{fetchProjects().then(()=>{
                    initProjects();
                    turnOnNeon(document.querySelector(".s1 .projects .project.neon"));
                    initAutoFitText();
                    fitWhenFontsReady();
                    initSterionHyphenFix();
                    initScrollZoom();
                    initSignFalloff();
                    syncAwardBalls();
                    $(".transition-overlay").remove();
                    r();
                })}));
            }
        },
        {
            name: 'from-project-to-project',
            from: { namespace: 'project' },
            to: { namespace: 'project' },
            leave(data) {
                // Custom transition for leaving home
                if(window.redirectType==="lang-button")
                    return new Promise(r=>r());

                destroyAllNeonsExceptSign();
                dropAwardBalls();
                window.redirectType = 'home-to-project';
                return leave(data.current.container);
            },
            enter(data) {
                if(window.redirectType==="lang-button")
                    return new Promise(r=>{
                        $(".sign-c").trigger("click");
                        leaveBecauseOfLang().call(()=>{
                            r();
                            window.location.reload();
                        });
                    });
                $(data.current.container).remove();
                lenis.scrollTo(0);
                $(".projects").html("");

                return enter(new Promise(r=>{generateProject(data.current.container).then(()=> {
                    setupTextRevealEffects();
                    syncAwardBalls();
                    initSignFalloff();
                    $(".transition-overlay").remove();
                    r();
                })}));
            }
        },
    ],

    hooks: {
        beforeEnter(data) {
            // Ensure the new container is properly reset

        },
        afterEnter(data) {
            // Additional cleanup and initialization after page enter

        }
    },

    views: [
        {
            namespace: 'home',
            afterEnter() {

                // Any home-specific initialization
            }
        },
    ]
});


function setHeightValueOfMain(){
    //set css var
    const mainElement = document.querySelector('.main');
    if (mainElement) {
        const height = mainElement.getBoundingClientRect().height;
        document.documentElement.style.setProperty('--main-height', `${height}px`);
    } else {
        console.warn('Main element not found');
    }
}

window.addEventListener('resize', setHeightValueOfMain);

// Initialize on first load
document.addEventListener('DOMContentLoaded', () => {
    $(".wait-for-data").remove();
    testForMobile();

    // Reload when crossing the mobile breakpoint to ensure correct DOM adaptation
    let wasMobile = window.innerWidth < 600;
    window.addEventListener('resize', () => {
        const isMobile = window.innerWidth < 600;
        if (isMobile !== wasMobile) {
            wasMobile = isMobile;
            window.location.reload();
        }
    });

    // Hide loading screen initially
    initLenises();
    translateEverything();
    onJapaneseFontsReady(() => {
        const s1 = $(".s1");
        if (s1.length) {
            s1.css("height", "");
            s1.css("height", `${s1.height()}px`);
        }
        refitLockedMeasurements();
        initAutoFitText();
        if(!(isProjectPage() || isOtherPage())) snapToSections();
        setHeightValueOfMain();
        ScrollTrigger.refresh();
    });
    inject();
    initCursor();
    initTextEffects();
    initScrollZoom();
    $(".s1").css("height",`${$(".s1").height()}px`);

    initIntro((isProjectPage() || isOtherPage()) ? generateProject() : fetchProjects()).then(r => {
        initSign();
        if(!(isProjectPage() || isOtherPage())){
            turnOnNeon(document.querySelector(".s1 .projects .project.neon"));
            initProjects();
            fitWhenFontsReady();
            syncAwardBalls();
        }else{
            setupTextRevealEffects();
            syncAwardBalls();
        }
    });
    setTimeout(() => {
        // initPage();
        lenis.scrollTo(0, {duration:0, immediate:true});
    }, 100); // Small delay to ensure fonts are loaded
    setHeightValueOfMain();
    initAutoFitText();
    initSterionHyphenFix();
    if(document.cookie.includes("sign-seen") && isMobileDevice()) $(".sign-c").css("opacity",0);
});
