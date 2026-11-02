import {placementPreview} from '../src/js/modules/timelinePlacement.js';

/** Build-time geometry. Calendar alignment is explicit metadata, never inferred from prose. */
export const AXES = new Set(['calendar', 'grade', 'age']);
export const PHASE_KINDS = new Set(['development', 'maintenance', 'use', 'publication']);
// Geometry remains chronological; presentation widths never become dates.
export const GEOMETRY = {
  year: 96, row: 56, phaseHeight: 18, phaseGap: 12, minPlotWidth: 720
};

export function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(value)) return false;
  const [year, month = 1, day = 1] = value.split('-').map(Number);
  if (year < 1 || month < 1 || month > 12 || day < 1) return false;
  return day <= daysInMonth(year, month);
}
function daysInMonth(year, month) {
  return [31, year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28,
    31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
}
export function coordinate(value, axis = 'calendar') {
  if (axis !== 'calendar') return value;
  const [year, month = 1, day = 1] = value.split('-').map(Number);
  return year + (month - 1) / 12 + (day - 1) / (12 * daysInMonth(year, month));
}
export function periodFor(entry) {
  return entry.phases?.[0]?.period || entry.period || (entry.datetime ? {axis:'calendar', at:entry.datetime} : null);
}
/** Phases belong to one project and one scale. Their envelope reserves a track;
 * only the individual periods are drawn, so dormant gaps remain empty. */
export function periodsFor(entry) {
  if (entry.phases) return entry.phases.map(phase => ({phase, period:phase.period}));
  const period = periodFor(entry);
  return period ? [{phase:null, period}] : [];
}
export function validatePeriod(entry, data) {
  if (!Object.hasOwn(entry, 'phases')) return validateSinglePeriod(entry, data);
  if (!Array.isArray(entry.phases) || !entry.phases.length || entry.period || entry.datetime) {
    throw new Error(`Phases replace a single period/datetime: ${entry.id}`);
  }
  const ids = new Set();
  let axis;
  for (const phase of entry.phases) {
    if (!phase || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(phase.id) || ids.has(phase.id)) {
      throw new Error(`Invalid or duplicate phase id: ${entry.id}`);
    }
    ids.add(phase.id);
    if (!PHASE_KINDS.has(phase.kind) || typeof phase.when !== 'string' || !phase.when.trim()
      || !phase.period || (phase.note !== undefined && typeof phase.note !== 'string')) {
      throw new Error(`Invalid phase metadata: ${entry.id}/${phase.id}`);
    }
    axis ??= phase.period.axis;
    if (phase.period.axis !== axis) throw new Error(`Phases must use one axis: ${entry.id}`);
    validateSinglePeriod({id:`${entry.id}/${phase.id}`, period:phase.period}, data);
  }
}
function validateSinglePeriod(entry, data) {
  const period = entry.period;
  if (!period) return;
  if (!AXES.has(period.axis)) throw new Error(`Unknown period axis: ${entry.id}`);
  for (const key of ['current','ongoing','intermittent','approximate']) {
    if (Object.hasOwn(period,key) && typeof period[key] !== 'boolean') throw new Error(`Invalid period flag: ${entry.id}`);
  }
  if (period.current) {
    if (period.axis !== 'calendar' || !validDate(data.asOf) || ['at','from','to','ongoing','kind'].some(key=>Object.hasOwn(period,key))) {
      throw new Error(`A current marker requires only a calendar axis and asOf date: ${entry.id}`);
    }
    return;
  }
  const point = Object.hasOwn(period, 'at');
  const from = Object.hasOwn(period, 'from');
  const to = Object.hasOwn(period, 'to');
  if (point ? from || to || period.ongoing : !from || (to === Boolean(period.ongoing))) {
    throw new Error(`A period needs either at, from/to, or from/ongoing: ${entry.id}`);
  }
  for (const key of point ? ['at'] : ['from', ...(to ? ['to'] : [])]) {
    const value = period[key];
    const valid = period.axis === 'calendar' ? validDate(value)
      : Number.isInteger(value) && value >= (period.axis === 'grade' ? 1 : 0)
        && value <= (period.axis === 'grade' ? 20 : 125);
    if (!valid) throw new Error(`Invalid ${period.axis} period date: ${entry.id}`);
  }
  if (period.kind && period.kind !== 'window') throw new Error(`Unknown period kind: ${entry.id}`);
  if (period.kind === 'window' && (point || period.ongoing)) throw new Error(`Date windows need from/to: ${entry.id}`);
  if (period.activeDuration !== undefined) {
    if (period.axis !== 'calendar' || period.kind !== 'window' || point) {
      throw new Error(`Activity duration requires a calendar placement window: ${entry.id}`);
    }
    if (!period.activeDuration || typeof period.activeDuration !== 'object' ||
        !Object.keys(period.activeDuration).every(key=>['unit','value','maxValue','startWeekday'].includes(key))) {
      throw new Error(`Invalid activity duration metadata: ${entry.id}`);
    }
    try { placementPreview(period); }
    catch (error) { throw new Error(`Invalid activity duration for ${entry.id}: ${error.message}`); }
  }

  if (period.ongoing && (period.axis !== 'calendar' || !validDate(data.asOf))) {
    throw new Error(`Ongoing periods need a calendar asOf date: ${entry.id}`);
  }
  if (!point) {
    const end = coordinate(period.ongoing ? data.asOf : period.to, period.axis);
    if (coordinate(period.from, period.axis) >= end) throw new Error(`Reversed or empty period range: ${entry.id}`);
  }
}
export function matches(entry, view) {
  return (!view.archiveOnly || entry.archived === true)
    && (!view.tags.length || entry.categories.some(tag => view.tags.includes(tag)));
}
export function lanesFor(data) {
  return data.lanes?.length ? data.lanes : [{id:'work', title:'Work', categories:data.categories.map(c => c.id)}];
}
export function laneFor(entry, data) {
  return entry.lane || lanesFor(data).find(lane => entry.categories.some(tag => lane.categories.includes(tag)))?.id;
}

/** School years are an alternate reading of the same axis. Their alignment is
 * editable and explicitly approximate. Age-only records remain unplaced unless
 * a real calendar anchor is supplied elsewhere; birth dates are never inferred. */
export function validateSchoolCalendar(data) {
  const s=data.schoolCalendar;
  if (!s) return;
  if (!Number.isInteger(s.anchorGrade) || !validDate(s.anchorStart) || !/^\d{4}-\d{2}$/.test(s.anchorStart)
    || !Number.isInteger(s.firstGrade) || !Number.isInteger(s.lastGrade)
    || s.firstGrade<1 || s.lastGrade>20 || s.firstGrade>s.lastGrade || !s.note) {
    throw new Error('Invalid school calendar anchor');
  }
  for (const part of [...(s.following||[]),...Object.values(s.placements||{})]) {
    if (!validDate(part.from)||!validDate(part.to)||coordinate(part.from)>=coordinate(part.to)) {
      throw new Error('Invalid school calendar placement');
    }
  }
}
export function alignPeriod(period, entry, data) {
  if (period.axis==='calendar') return {period, projected:false, note:''};
  if (period.axis!=='grade' || !data.schoolCalendar) return null;
  const s=data.schoolCalendar;
  const startOf = grade => {
    const [year,month]=s.anchorStart.split('-').map(Number);
    return `${year+grade-s.anchorGrade}-${String(month).padStart(2,'0')}`;
  };
  const explicit=s.placements?.[entry.id];
  if (explicit) return {period:{axis:'calendar',from:explicit.from,to:explicit.to,kind:'window',approximate:true},projected:true,note:explicit.note};
  if ((period.at ?? period.from)<s.firstGrade || (period.at ?? period.to)>s.lastGrade) return null;
  const from=period.at ?? period.from;
  // A named school grade denotes an academic year, not its first day. The last
  // grade in a range is inclusive. Geometry doesn't replace the literal dates.
  const to=(period.at ?? period.to)+1;
  return {
    period:{axis:'calendar',from:startOf(from),to:startOf(to),
      ...(period.at!==undefined || period.kind==='window'?{kind:'window'}:{}), approximate:true,
      intermittent:Boolean(period.intermittent)},
    projected:true,note:'Approximate calendar placement from school-year anchors; original grade retained.'
  };
}
/** Visible text for short events. Never confuse a month-resolution date with
 * historical uncertainty or represent a click target as elapsed project time. */
const MONTH_NAMES=['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
export function eventDateLabel(period) {
  if (period.current) return 'ONGOING';
  const date = period.at;
  if (date) {
    if (date.length === 4) return date;
    const [year,month,day] = date.split('-').map(Number);
    return day ? `${day} ${MONTH_NAMES[month-1]} ${year}` : `${MONTH_NAMES[month-1]} ${year}`;
  }
  const start=period.from,end=period.to;
  if (!start || !end || period.axis !== 'calendar') return 'EVENT';
  const [sy,sm=1,sd] = start.split('-').map(Number);
  const [ey,em=1,ed] = end.split('-').map(Number);
  if (sd && ed && sy === ey && sm === em) return `${sd}–${ed} ${MONTH_NAMES[sm-1]}`;
  if (sd && !ed) return `${sd} ${MONTH_NAMES[sm-1]}–${MONTH_NAMES[em-1]}`;
  // Exclusive uncertainty windows indicate possible months, not continuous work.
  if (period.kind === 'window' && !sd && !ed) {
    const lastMonth=em===1?12:em-1;
    return `${MONTH_NAMES[sm-1]}/${MONTH_NAMES[lastMonth-1]}`;
  }
  return `${MONTH_NAMES[sm-1]}–${MONTH_NAMES[em-1]}`;
}

/** Assign overlapping phases to small subtracks INSIDE their project row.
 * The additional point clearance is a hit-target reserve, never a duration. */
function phaseTracks(segments) {
  const ends=[];
  const reserve=1.45; // Readable event-label clearance at Fit scale; not a duration.
  const sorted=[...segments].sort((a,b)=>a.left-b.left || b.width-a.width ||
    String(a.phase?.id||'').localeCompare(String(b.phase?.id||''),'en'));
  for(const segment of sorted) {
    const from=segment.start ?? segment.end;
    const end=Math.max(segment.end,from+reserve);
    let track=ends.findIndex(value=>value<from-0.015);
    if(track<0)track=ends.length;
    segment.track=track;ends[track]=end;
  }
  return ends.length;
}

/** One row per project; one shared horizontal calendar across subject views.
 * Phases only draw their own intervals. An envelope is never drawn across a gap. */
export function layoutTimeline(data,view) {
  validateSchoolCalendar(data);
  const sources=data.entries.map(entry=>({entry,
    parts:periodsFor(entry).map(({phase,period})=>{
      const aligned=alignPeriod(period,entry,data);
      return aligned ? {phase,...aligned} : null;
    }).filter(Boolean)
  })).filter(item=>item.parts.length);
  const visible=sources.filter(item=>matches(item.entry,view));
  if(!visible.length)return null;
  const bounds=p=>{
    if(p.current)return {start:null,end:coordinate(data.asOf)};
    if(p.at){
      // A year or month-only date is a precision window, not January 1 or
      // the first day of the month. Centre a zero-duration marker in it.
      const window=p.axis==='calendar'?(p.at.length===4?1:p.at.length===7?1/12:0):0;
      const at=coordinate(p.at)+window/2;
      return {start:at,end:at};
    }
    return {start:coordinate(p.from),end:coordinate(p.ongoing?data.asOf:p.to)};
  };
  // Filters keep the same scale and time window, so comparisons stay meaningful.
  const all=sources.flatMap(item=>item.parts.map(part=>bounds(part.period)));
  const min=Math.floor(Math.min(...all.map(p=>p.start??p.end)));
  const latest=Math.max(...all.map(p=>p.end));
  const max=Math.max(min+1,Math.floor(latest)+1);
  const years=max-min,unit=GEOMETRY.year;
  const x=value=>(value-min)*unit;
  const fraction=value=>(value-min)/years*100;
  const items=visible.map(({entry,parts})=>{
    const segments=parts.map(({phase,period,projected,note})=>{
      const {start,end}=bounds(period);
      // Calendar position and visible interaction size are separate. A two-day
      // project must never disappear as a subpixel stroke at an annual scale.
      const isMoment=period.kind !== 'window' && (period.current || Object.hasOwn(period,'at') || end-start<0.2);
      return {entry,phase,period,start,end,isMoment,momentLabel:eventDateLabel(period),left:x(start??end),
        width:start===null?0:(end-start)*unit,duration:start===null?0:(end-start)*unit,
        offset:fraction(start??end),extent:start===null?0:(end-start)/years*100,
        kind:period.current?'current':Object.hasOwn(period,'at')?'point':period.kind==='window'?'window':'span',
        ongoing:Boolean(period.ongoing||period.current),intermittent:Boolean(period.intermittent),
        approximate:Boolean(period.approximate),projected,note};
    });
    const starts=segments.map(p=>p.start).filter(v=>v!==null);
    const start=starts.length?Math.min(...starts):null,end=Math.max(...segments.map(s=>s.end));
    const trackCount=phaseTracks(segments);
    return {entry,segments,start,end,left:x(start??end),width:start===null?0:(end-start)*unit,
      duration:start===null?0:(end-start)*unit,kind:entry.phases?'phased':segments[0].kind,
      ongoing:segments.some(s=>s.ongoing),projected:segments.some(s=>s.projected),
      lane:laneFor(entry,data),trackCount,
      height:Math.max(GEOMETRY.row,trackCount*(GEOMETRY.phaseHeight+GEOMETRY.phaseGap)+16)};
  });
  const groups=lanesFor(data).map(lane=>({...lane,
    rows:items.filter(row=>row.lane===lane.id).sort((a,b)=>Number(b.ongoing)-Number(a.ongoing)||b.end-a.end||
      b.start-a.start||a.entry.title.localeCompare(b.entry.title,'en'))
  })).filter(group=>group.rows.length);
  const rows=groups.flatMap(group=>group.rows);
  const ticks=[];
  for(let year=min;year<max;year++)ticks.push({value:year,left:x(year),offset:fraction(year),extent:100/years});
  const months=[];
  for(let year=min;year<max;year++)for(let month=0;month<12;month++)
    months.push({year,month,left:x(year+month/12),offset:fraction(year+month/12),extent:100/(years*12)});
  const schoolTicks=[],s=data.schoolCalendar;
  if(s){
    const [ay,am]=s.anchorStart.split('-').map(Number),bands=[];
    for(let g=s.firstGrade;g<=s.lastGrade;g++){
      const year=ay+g-s.anchorGrade,month=String(am).padStart(2,'0');
      bands.push({from:`${year}-${month}`,to:`${year+1}-${month}`,label:g>=9?`${g}S`:`Grade ${g}`,approximate:g!==10&&g!==11});
    }
    bands.push(...(s.following||[]));
    for(const band of bands){
      const lo=Math.max(min,coordinate(band.from)),hi=Math.min(max,coordinate(band.to));
      if(lo>=hi)continue;
      schoolTicks.push({...band,left:x(lo),width:(hi-lo)*unit,offset:fraction(lo),extent:(hi-lo)/years*100});
    }
  }
  const asOf=data.asOf?coordinate(data.asOf):null;
  return {axis:'calendar',orientation:'horizontal',min,max,years,unit,rows,items,groups,ticks,months,schoolTicks,
    nowOffset:asOf!==null&&asOf>=min&&asOf<=max?fraction(asOf):null,
    width:years*unit,geometry:GEOMETRY};
}
