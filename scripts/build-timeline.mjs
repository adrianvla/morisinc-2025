/**
 * Static chronological views of one small, hand-edited record set.
 * Literal dates are preserved. An explicit school-calendar alignment controls placement.
 * Node 18+, no dependencies. Subject views remain static routes.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {validDate, validatePeriod, periodFor, matches, lanesFor, laneFor, layoutTimeline, alignPeriod, validateSchoolCalendar} from './timeline-layout.mjs';
import {placementPreview} from '../src/js/modules/timelinePlacement.js';
import {renderMedia,mediaFor} from './timeline-media.mjs';
export {layoutTimeline} from './timeline-layout.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const escape = value => String(value).replace(/[&<>"']/g, ch => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
}[ch]));
const hrefFor = route => `/project?${route.replaceAll(' ', '-').replaceAll('.', '_')}`;
const safeURL = value => typeof value === 'string' && (
  /^\/(?!\/)[^\s<>"\\]*$/.test(value) || /^https:\/\/[^\s<>"\\]+$/.test(value)
);
function unique(items, label) {
  const ids = new Set();
  for (const item of items) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(item.id)) throw new Error(`Invalid ${label} id: ${item.id}`);
    if (ids.has(item.id)) throw new Error(`Duplicate ${label} id: ${item.id}`);
    ids.add(item.id);
  }
  return ids;
}

export function validateTimeline(data) {
  if (data.version !== 1) throw new Error('Unsupported timeline version');
  for (const key of ['groups', 'categories', 'views', 'entries']) {
    if (!Array.isArray(data[key])) throw new Error(`Timeline ${key} must be an array`);
  }
  validateSchoolCalendar(data);
  const groups = unique(data.groups, 'group');
  const categories = unique(data.categories, 'category');
  unique(data.views, 'view'); unique(data.entries, 'entry');
  if (data.asOf && !validDate(data.asOf)) throw new Error('Invalid asOf date');
  const lanes = lanesFor(data);
  const laneIds = unique(lanes, 'lane');
  for (const lane of lanes) {
    if (!lane.title || !Array.isArray(lane.categories) || lane.categories.some(tag=>!categories.has(tag))) throw new Error(`Invalid lane: ${lane.id}`);
  }
  const files = new Set();
  for (const view of data.views) {
    if (!/^[a-z0-9-]+\.html$/.test(view.file) || files.has(view.file)) throw new Error(`Invalid or duplicate view file: ${view.file}`);
    files.add(view.file);
    if (!Array.isArray(view.tags) || view.tags.some(tag => !categories.has(tag))) throw new Error(`Unknown category in view ${view.id}`);
  }
  for (const group of data.groups) {
    if (!group.title || [...group.title].length > 20) throw new Error(`Keep sidebar group titles under 21 characters: ${group.id}`);
  }
  for (const entry of data.entries) {
    if (!groups.has(entry.group)) throw new Error(`Unknown group for ${entry.id}`);
    if (!Array.isArray(entry.categories) || !entry.categories.length || entry.categories.some(tag => !categories.has(tag))) throw new Error(`Unknown category for ${entry.id}`);
    if (!entry.title || !entry.when || !entry.summary) throw new Error(`Missing title, date label or description: ${entry.id}`);
    if (!entry.source?.kind || !entry.source.note) throw new Error(`Record the date/source basis for ${entry.id}`);
    if (entry.datetime && ['undated','school','childhood','now'].includes(entry.group)) throw new Error(`Use literal labels, not invented datetime values in undated/grade/age groups: ${entry.id}`);
    if (entry.datetime && !validDate(entry.datetime)) throw new Error(`Invalid date: ${entry.id}`);
    if (!Array.isArray(entry.links) || entry.links.some(link => !link.label || !safeURL(link.href))) throw new Error(`Invalid link URL: ${entry.id}`);
    validatePeriod(entry, data);
    // A remembered multi-day/week build must not silently become a zero-duration
    // month point. Keep genuinely dated milestones as points instead.
    const durationInLabel = /\b(?:\d+(?:[–-]\d+)?|one|two|three|a|about one|about two|about three)\s+(?:days?|weeks?)\b/i;
    const parts=entry.phases?.map(p=>({when:p.when,period:p.period})) || [{when:entry.when,period:entry.period}];
    for(const part of parts) {
      if(part.period?.axis==='calendar' && /^\d{4}-\d{2}$/.test(part.period.at||'')
        && durationInLabel.test(part.when)) {
        throw new Error(`Month-only date marker hides a confirmed duration: ${entry.id}`);
      }
    }
    if (!laneIds.has(laneFor(entry, data))) throw new Error(`Unknown lane: ${entry.id}`);
    if (entry.chartWhen && typeof entry.chartWhen !== 'string') throw new Error(`Invalid chart date label: ${entry.id}`);
    if (entry.chartTitle && typeof entry.chartTitle !== 'string') throw new Error(`Invalid chart title: ${entry.id}`);
    if (entry.image && !/^\/assets\/img\/[a-zA-Z0-9_./-]+\.(?:webp|png|jpg|jpeg)$/.test(entry.image)) throw new Error(`Invalid image path: ${entry.id}`);
  }
  return data;
}

function link(href, label, attributes = '') {
  return `<a href="${escape(href)}" data-pointer${href.startsWith('https:') ? ' target="_blank" rel="noopener noreferrer"' : ''}${attributes}>${escape(label)}</a>`;
}
/** A title is navigable only when this project actually has its own destination.
 * Prefer the author-facing Read route; never choose a tutorial link incidentally. */
export function primaryProjectHref(entry) {
  const destinations=entry?.links||[];
  return (destinations.find(item=>item.label==='Read') ||
    destinations.find(item=>['Website','Visit the archive','Archive','Source','Profile','View the render'].includes(item.label)))?.href||null;
}
function projectTitle(entry,cls) {
  const href=primaryProjectHref(entry);
  return href?link(href,entry.title,` class="${cls}"`):escape(entry.title);
}
const number = value => Number(value.toFixed(3));
const PHASE = {development:'Development',maintenance:'Fixes / additions',use:'Continued use',publication:'Publication'};
const CATEGORY = {study:'Study',software:'Software',hardware:'Hardware',research:'Research',games:'Games',life:'Art / languages'};
function dateLabel(entry) {
  return entry.datetime?`<time datetime="${escape(entry.datetime)}">${escape(entry.when)}</time>`:escape(entry.when);
}
function recordDetails(entry,data) {
  const tags=entry.categories.map(id=>escape(data.categories.find(x=>x.id===id).title)).join(' · ');
  const parts=entry.phases?entry.phases.map(p=>`<div class="timeline-phase-row" data-record-phase="${escape(p.id)}"><strong>${escape(PHASE[p.kind])}</strong><div class="timeline-phase-date">${escape(p.when)}</div>${p.note?`<div>${escape(p.note)}</div>`:''}</div>`).join(''):'';
  return `<div class="timeline-card-heading">${projectTitle(entry,'timeline-card-heading-link')}</div>
    <div class="timeline-card-date">${dateLabel(entry)}</div>
    <div class="timeline-card-tags">${tags}</div>
    <div class="timeline-card-description">${escape(entry.summary)}</div>
    ${renderMedia(entry,data)}
    ${parts?`<div class="timeline-phases">${parts}</div>`:''}
    <div class="timeline-card-links">${entry.links.map(x=>link(x.href,x.label)).join(' · ')}</div>`;
}
function entryRecords(entries,data) {
  return entries.map(e=>`<details id="event-${e.id}" class="timeline-record" data-kind="${e.phases?'phased':periodFor(e)?.current?'current':periodFor(e)?.at!==undefined||e.datetime?'point':'span'}"><summary data-pointer>${escape(e.title)} — ${dateLabel(e)}</summary><div data-record-body="${e.id}">${recordDetails(e,data)}</div></details>`).join('\n');
}
function phaseButton(part,data) {
  const e=part.entry,kind=part.phase?.kind||'development';
  const when=part.phase?.when||e.when;
  const classes=['timeline-phase',`is-${part.kind}`,
    ...(part.projected?['is-projected']:[]),...(part.approximate?['is-approximate']:[]),
    ...(part.intermittent?['is-intermittent']:[]),...(part.ongoing?['is-ongoing']:[]),...(part.isMoment?['is-moment']:[]),...(part.isMoment&&part.offset>95?['is-reversed']:[])].join(' ');
  const phaseId=part.phase?` data-timeline-phase="${escape(part.phase.id)}"`:'';
  const phaseName=part.phase?PHASE[kind]+' — ':'';
  const timelineStyle=`--start:${number(part.offset)}%;--duration:${number(part.extent)}%;--phase-track:${part.track}`;
  // A slider only exists when the author supplied BOTH a possible calendar window
  // and the work duration. It previews placements in the browser, never saves dates.
  if(part.period.kind==='window' && part.period.activeDuration) {
    const preview=placementPreview(part.period);
    return `<div class="${classes} has-placement" style="${timelineStyle}">
      <span class="timeline-phase-surface" aria-hidden="true"></span>
      <button type="button" class="timeline-placement-slider" data-timeline-placement="${escape(e.id)}" data-timeline-entry="${escape(e.id)}"${phaseId} data-pointer
        data-placement-from="${escape(part.period.from)}" data-placement-to="${escape(part.period.to)}"
        data-placement-unit="${escape(part.period.activeDuration.unit)}" data-placement-value="${part.period.activeDuration.value}"${part.period.activeDuration.maxValue!==undefined?` data-placement-max-value="${part.period.activeDuration.maxValue}"`:''}${part.period.activeDuration.startWeekday!==undefined?` data-placement-start-weekday="${part.period.activeDuration.startWeekday}"`:''}
        role="slider" aria-orientation="horizontal" aria-valuemin="0" aria-valuemax="${preview.maximumDays}"
        aria-valuenow="${preview.offsetDays}" aria-valuetext="${escape(preview.text)}"
        aria-label="${escape('Move '+preview.duration+' of '+e.title+' within '+when)}" title="${escape(preview.duration+' · move within the recorded window')}">
        <span class="timeline-placement-work${part.period.activeDuration.maxValue!==undefined?' has-range':''}" aria-hidden="true"></span>
      </button>
    </div>`;
  }
  return `<button type="button" class="${classes}" data-timeline-entry="${e.id}"${phaseId} data-phase-kind="${kind}" data-pointer aria-haspopup="dialog" aria-label="${escape(e.title+' — '+phaseName+when+'. Details')}" style="${timelineStyle}">
    <span class="timeline-phase-surface" aria-hidden="true">${part.isMoment?`<span class="timeline-moment-label">${escape(part.momentLabel)}</span>`:`<span class="timeline-phase-caption">${escape(part.phase?PHASE[kind]:part.ongoing?'Ongoing':e.chartTitle||e.title)}</span>`}</span>
  </button>`;
}
function renderRuler(c,data) {
  const months=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const ticks=c.ticks.map(t=>`<span class="timeline-year" style="left:${number(t.offset)}%;width:${number(t.extent)}%">${t.value}</span>`).join('');
  const minor=c.months.map(t=>`<span class="timeline-month${t.month%3===0?' is-quarter':''}" style="left:${number(t.offset)}%;width:${number(t.extent)}%" aria-hidden="true">${months[t.month]}</span>`).join('');
  const school=c.schoolTicks.map(t=>`<span class="timeline-school-year" style="left:${number(t.offset)}%;width:${number(t.extent)}%" title="${escape(t.label+' · '+t.from+' to '+t.to+(t.approximate?' · approximate':'') )}">${escape(t.label.replace('Grade ',''))}${t.approximate?' ≈':''}</span>`).join('');
  return `<div class="timeline-ruler" data-timeline-ruler>
    <div class="timeline-ruler-corner"><span>Year</span>${data.schoolCalendar?'<span>School ≈</span>':''}</div>
    <div class="timeline-ruler-window"><div class="timeline-ruler-track">
      <div class="timeline-calendar-scale" aria-label="Calendar years, left to right">${ticks}${minor}</div>
      ${data.schoolCalendar?`<div class="timeline-school-scale" aria-label="School years on the same time axis">${school}</div>`:''}
      ${c.nowOffset!==null?`<span class="timeline-cutoff-label" style="left:${number(c.nowOffset)}%">${escape(data.asOf)}</span>`:''}
    </div></div>
  </div>`;
}
function pixelChevron() {
  // Low-key 3px pixel steps, mirrored in CSS for the right edge.
  return '<svg viewBox="0 0 16 18" aria-hidden="true" focusable="false"><path fill="currentColor" d="M11 1h3v3h-3zM8 4h3v3H8zM5 7h3v4H5zM8 11h3v3H8zM11 14h3v3h-3z"/></svg>';
}
/** Keep a link separate from the inspector button (no nested interactive controls).
 * Only the project's NAME navigates; date and historical bars open details. */
function rowLabel(entry) {
  const title=projectTitle(entry,'timeline-row-title timeline-row-title-link');
  const when=escape(entry.chartWhen||entry.when);
  const details=escape(entry.title+' — '+entry.when+'. Details');
  const id=escape(entry.id);
  if (!primaryProjectHref(entry)) return `<button type="button" class="timeline-row-label" data-timeline-entry="${id}" data-pointer aria-haspopup="dialog" aria-label="${details}"><span class="timeline-row-title">${title}</span><span class="timeline-row-date">${when}</span></button>`;
  return `<div class="timeline-row-label" data-timeline-project="${id}">
    ${title}
    <button type="button" class="timeline-row-inspect timeline-row-date" data-timeline-entry="${id}" data-pointer aria-haspopup="dialog" aria-label="${details}">${when}</button>
  </div>`;
}

function renderChart(c,data) {
  const groups=c.groups.map(group=>`<section class="timeline-rowgroup" aria-labelledby="timeline-group-${group.id}">
    <div class="timeline-group-band"><h1 class="timeline-group-heading" id="timeline-group-${group.id}" data-toc="${escape(group.title)}">${escape(group.title)}</h1><div aria-hidden="true"></div></div>
    ${group.rows.map(row=>`<div class="timeline-row" data-timeline-row="${row.entry.id}" style="--row-height:${row.height}px;--phase-offset:${number((row.height-(row.trackCount*(c.geometry.phaseHeight+c.geometry.phaseGap)-c.geometry.phaseGap))/2-3)}px">
      ${rowLabel(row.entry)}
      <div class="timeline-row-plot" aria-label="${escape(row.entry.title+' phases')}">${row.segments.map(part=>phaseButton(part,data)).join('')}${c.nowOffset!==null?'<span class="timeline-cutoff" aria-hidden="true"></span>':''}
        <span class="timeline-row-continuation timeline-row-continuation--left" data-timeline-overflow="-1" aria-hidden="true" hidden>${pixelChevron()}</span>
        <span class="timeline-row-continuation timeline-row-continuation--right" data-timeline-overflow="1" aria-hidden="true" hidden>${pixelChevron()}</span>
      </div>
    </div>`).join('')}
  </section>`).join('');
  return `<div class="timeline-chart" data-axis="calendar" data-orientation="horizontal">
    <div class="timeline-scroll" tabindex="0" aria-label="Projects over time. Scroll sideways for earlier or later dates." data-lenis-prevent-horizontal>
      <div class="timeline-sheet">${groups}</div>
    </div>
  </div>`;
}
function renderVisualArchive(entries,data) {
  const records=entries.map(entry=>({...mediaFor(entry,data),entry})).filter(item=>item.main.length||item.archive.length);
  if(!records.length)return '';
  const cards=records.map(({entry,main,archive})=>{
    const pictures=main.length?main.slice(0,3):archive.slice(0,3);
    return `<button type="button" class="timeline-visual-card" data-timeline-entry="${escape(entry.id)}" data-pointer aria-haspopup="dialog" aria-label="Open ${escape(entry.title)} image collection, ${main.length+archive.length} images">
      <span class="timeline-visual-mosaic" aria-hidden="true">${pictures.map(x=>`<img src="${escape(x.thumbnail)}" alt="" loading="lazy" decoding="async">`).join('')}</span>
      <span class="timeline-visual-label">${escape(entry.title)}<small>${main.length+archive.length} images</small></span>
    </button>`;
  }).join('');
  return `<section class="timeline-visual-archive" aria-labelledby="timeline-visual-heading">
    <div class="timeline-visual-head"><h2 id="timeline-visual-heading">Visual archive</h2></div>
    <div class="timeline-visual-grid">${cards}</div>
  </section>`;
}

export function renderTimeline(data,view) {
  validateTimeline(data);
  const visible=data.entries.filter(e=>matches(e,view)),chart=layoutTimeline(data,view);
  const placed=new Set(chart?.rows.map(x=>x.entry.id)||[]);
  const unplaced=visible.filter(e=>!placed.has(e.id));
  const nav=data.views.filter(v=>!v.archiveOnly).map(v=>link(hrefFor(v.route),v.id==='all'?'All':v.title,v.id===view.id?' aria-current="page"':'')).join('');
  const geometry=chart?` data-min-year="${chart.min}" data-year-count="${chart.years}" data-min-plot-width="${chart.geometry.minPlotWidth}" data-as-of="${escape(data.asOf||'')}" style="--timeline-width:${chart.width}px;--timeline-year-width:${chart.unit}px;--timeline-month-width:${number(chart.unit/12)}px;--timeline-now:${number(chart.nowOffset??100)}%;--timeline-phase-height:${chart.geometry.phaseHeight}px;--timeline-phase-gap:${chart.geometry.phaseGap}px"`:'';
  return `<!-- Generated from src/assets/timeline.json by npm run timeline. -->
<div class="timeline-view" data-timeline data-timeline-scale="fit"${geometry}>
  <nav class="timeline-nav" aria-label="Timeline subjects">${nav}</nav>
  <div class="timeline-chrome">
    <div class="timeline-console">
      <div class="timeline-console-title">${escape(view.id==='all'?'Life / work':view.title)}</div>
      <div class="timeline-controls">
        <div class="timeline-scale-controls" role="group" aria-label="Time scale"><button type="button" data-timeline-scale="fit" data-pointer aria-pressed="true">Fit</button><button type="button" data-timeline-scale="year" data-pointer aria-pressed="false">Years</button><button type="button" data-timeline-scale="month" data-pointer aria-pressed="false">Months</button></div>
        <div class="timeline-pan-controls"><button type="button" data-timeline-recent data-pointer>Recent</button></div>
      </div>
    </div>
    ${chart?`<div class="timeline-transport" aria-label="Navigate time">
      <div class="timeline-transport-label">PAN / TIME</div>
      <div class="timeline-rail-track" data-timeline-rail-track style="--timeline-year-count:${chart.years}">
        <button type="button" class="timeline-rail-thumb" data-timeline-rail-thumb data-pointer role="slider" aria-orientation="horizontal" aria-label="Pan timeline horizontally" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" aria-valuetext="${chart.min} to ${chart.max}"><span class="timeline-rail-grip" aria-hidden="true"></span></button>
      </div>
    </div>`:''}
    <div class="timeline-key"><span data-key="development">Work</span><span data-key="maintenance">Later fixes</span><span data-key="use">Use</span><span data-key="publication">Release</span><span data-key="window">Possible dates</span><span data-key="moment">Dated events</span><span class="timeline-key-note">Drag the top rail to move through time. Hover over a bar for images; click for details.</span></div>
    ${chart?renderRuler(chart,data):''}
  </div>
  ${chart?renderChart(chart,data):''}
  ${renderVisualArchive(visible,data)}
  <details class="timeline-record-list"><summary data-pointer>Text view</summary>${entryRecords(visible,data)}</details>
  <div class="timeline-footer">${link('/project?Research','Research')} · ${link('/publications','Writing')} · ${link('https://github.com/adrianvla','GitHub')}</div>
</div>
`.split('\n').map(line=>line.trimEnd()).join('\n');
}

function projectKey(name) { return name.replaceAll(' ', '-').replaceAll('.', '_'); }
function upsert(items, record) {
  const found = items.find(item => item.name === record.name);
  if (found) Object.assign(found, record); else items.push(record);
}

export function buildTimeline(root = ROOT) {
  const assets = path.join(root, 'src/assets');
  const pages = path.join(assets, 'site-content');
  const data = validateTimeline(JSON.parse(fs.readFileSync(path.join(assets, 'timeline.json'), 'utf8')));
  const projectsFile = path.join(assets, 'projects.json');
  const projects = JSON.parse(fs.readFileSync(projectsFile, 'utf8'));
  let hidden = projects.find(category => category.category === 'HIDDEN');
  if (!hidden) { hidden = {category:'HIDDEN', items:[]}; projects.push(hidden); }
  let explore = projects.find(category => category.category === 'Explore');
  if (!explore) { explore = {category:'Explore', items:[]}; projects.push(explore); }
  const existing = projects.flatMap(category => category.items);
  const record = (name, file, desc, displayName) => ({
    name, url:file, image:'', directURL:false, desc,
    ...(displayName && displayName !== name ? {displayName} : {})
  });
  const viewRecord = view => record(view.route, view.file, view.intro, view.title);
  // Timeline is the main entrance. The subject routes remain ordinary content pages.
  const primaryViews = ['all','software','hardware','games','libraries'];
  const visible = primaryViews.map(id => data.views.find(view => view.id === id)).map(viewRecord);
  const research = existing.find(item => item.name === 'Research');
  if (research) visible.splice(1, 0, research);
  explore.items = visible;
  const visibleNames = new Set(visible.map(item => item.name));
  hidden.items = hidden.items.filter(item => !visibleNames.has(item.name));
  for (const view of data.views.filter(item => !primaryViews.includes(item.id))) upsert(hidden.items, viewRecord(view));
  for (const alias of ['Browse','All-Work','Project Index','Explore']) {
    upsert(hidden.items, record(alias, 'all-work.html', ['All-Work','Project Index'].includes(alias)?'':'Timeline of projects, studies and other work.', 'Timeline'));
  }
  const knownRoutes = new Set(projects.flatMap(category => category.items).map(item => projectKey(item.name)));
  // Validate all outputs before touching generated files.
  for (const entry of data.entries) {
    if (entry.source.file && !fs.existsSync(path.join(root, entry.source.file))) throw new Error(`Missing source file: ${entry.source.file}`);
    if (entry.image && !fs.existsSync(path.join(root, 'src', entry.image))) throw new Error(`Missing image: ${entry.image}`);
    for (const item of entry.links) {
      if (item.href.startsWith('/project?')) {
        const route = new URL(item.href, 'https://morisinc.net').searchParams.keys().next().value;
        if (!knownRoutes.has(route)) throw new Error(`Unknown route in ${entry.id}: ${route}`);
      } else if (item.href.startsWith('/assets/') && !fs.existsSync(path.join(root, 'src', item.href))) {
        throw new Error(`Missing asset in ${entry.id}: ${item.href}`);
      }
    }
  }
  fs.mkdirSync(pages, {recursive:true});
  for (const view of data.views) fs.writeFileSync(path.join(pages, view.file), renderTimeline(data, view));
  fs.writeFileSync(path.join(pages, 'explore.html'), renderTimeline(data, data.views[0]));
  fs.writeFileSync(projectsFile, JSON.stringify(projects, null, 2) + '\n');
  return {entries:data.entries.length, views:data.views.length};
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = buildTimeline();
    console.log(`Timeline: ${result.entries} records -> ${result.views} static views.`);
  } catch (error) {
    console.error(`Timeline: ${error.message}`); process.exitCode = 1;
  }
}
