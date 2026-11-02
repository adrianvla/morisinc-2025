import $ from 'jquery';
import yeast from "yeast";
import {turnOffNeon, turnOnNeon} from "./neons";
import barba from "@barba/core";
import {getProjectName} from "./pathDetector";
import {getCurrentLanguage, getTranslation} from "./translator";
import {colors} from "./changeTheme";
import initLazyLoad from "./lazyLoad";
import {initAutoFitText, fitWhenFontsReady} from "./autoFitText";
import {loadProjectMedia, mediaForRoute, renderProjectHeroMedia} from "./projectMedia.mjs";
let index = 0;
function addProject(name, desc, img_src, directURL, url, mediaRecord){
    const myId = yeast().replaceAll('-', '_').replaceAll(".", "_");
    let clickable = $(`<div class="project neon" id="${myId}">${name}</div>`);
    $(".s1 .projects").append(clickable);
    if(name.includes('-')){
        turnOnNeon(document.querySelector(`#${myId}`));
        turnOffNeon(document.querySelector(`#${myId}`));
    }

    // The same recursive media collage used by project-page heroes. The
    // traditional author-selected cover always takes precedence.
    const artwork = img_src
        ? `<img data-src="${img_src}" src="${img_src.replace('img','img-low-res')}" alt="${name}">`
        : renderProjectHeroMedia(mediaRecord);

    let section = $(`<section class="project" id="section-${myId}" style="--border:${colors[index]}" data-change-color-index="${index}">
                <h1>${name}</h1>
                <h2>${desc}</h2>
                ${artwork}
            </section>`);
    $("main.main-content").append(section);
    $(section).on("click", ()=>{
        if(directURL) {
            window.open(url, "_blank");
            return;
        }
        window.redirectType = "home-to-project";
        window.projectSectionID = `section-${myId}`;
        //if url is not localhost
        // if(url.includes("localhost") || url.includes("127.0.0.1")){
            barba.go(`/project?${name.replaceAll(' ', '-').replaceAll('.', '_')}`);
        // }else{
        //     barba.go(`/${name.replaceAll(' ', '-').replaceAll('.', '_')}`);
        // }
    });
    index = (index + 1) % colors.length;
}


function fetchProjects() {
    index = 0;
    $(".s1 .projects").html("");
    $(".s1 h4 span").text(getTranslation("PROJECTS"));
    $("[data-barba-namespace='project']").remove();
    return new Promise((resolve, reject) => {
        $.ajax({
            url: '/assets/desc_translations.json',
            method: 'GET',
            dataType: 'json',
            success: function(translations) {
                $.ajax({
                    url: '/assets/projects.json',
                    method: 'GET',
                    dataType: 'json',
                    success: async function(data) {
                        // console.log(data);
                        try {
                            const mediaManifest = await loadProjectMedia();
                            // Process each category
                            data.forEach(category => {
                                if(category.category === "HIDDEN") return;
                                // Add category header
                                const categoryHeader = $(`<h4 class="pill"><span>${getTranslation(category.category)}</span></h4>`);
                                $(".s1 .projects").append(categoryHeader);

                                const currentLang = getCurrentLanguage();
                                // Add projects for this category
                                category.items.forEach(project => {
                                    let desc = project.desc;
                                    if(project.name in translations)
                                        if(currentLang in translations[project.name])
                                            desc = translations[project.name][currentLang];
                                    addProject(project.name, desc, project.image, project.directURL,
                                        project.url, mediaForRoute(mediaManifest, project.name));
                                });
                            });
                            // Fit in the same task as insertion: the intro
                            // loader exposes cards mid-timeline, before the
                            // intro-end re-fit — that gap was the size "pop".
                            initAutoFitText();
                            fitWhenFontsReady();
                            initLazyLoad();

                            resolve(data);
                        } catch (error) {
                            console.error('Error processing projects data:', error);
                            reject(error);
                        }
                    },
                    error: function(xhr, status, error) {
                        console.error('Error fetching projects:', error);
                        reject(new Error(`Failed to fetch projects: ${error}`));
                    }
                });
            },
            error: function(xhr, status, error) {
                console.error('Error fetching translations:', error);
                reject(new Error(`Failed to fetch translations: ${error}`));
            }
        });
    });
}


export {fetchProjects};