/** A possible placement for known-length work inside a dated window.
 * Browser interaction never writes the chosen date to source data.
 * "value" is a fixed duration or the minimum of a reported range;
 * "maxValue" (when present) denotes its maximum, not a guessed actual length.
 * Endpoints are exclusive, matching the timeline's from/to convention. */
const DAY = 86400000;
const SUPPORTED = new Set(['days', 'weeks', 'months']);

function dateAt(value) {
    if (typeof value !== 'string' || !/^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(value)) throw new Error('Invalid placement date');
    const [y, m = 1, d = 1] = value.split('-').map(Number);
    const date = new Date(Date.UTC(y, m - 1, d));
    if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) throw new Error('Invalid placement date');
    return date;
}

function addDuration(date, unit, value) {
    if (unit !== 'months') return new Date(date.getTime() + (unit === 'weeks' ? 7 : 1) * value * DAY);
    const first = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + value, 1));
    const lastDay = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
    first.setUTCDate(Math.min(date.getUTCDate(), lastDay));
    return first;
}

function calendarCoordinate(date) {
    const year = date.getUTCFullYear();
    const month = date.getUTCMonth();
    const day = date.getUTCDate();
    const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    return year + month / 12 + (day - 1) / (12 * days);
}

function formatDate(date) {
    return date.toLocaleDateString('en-GB', {timeZone:'UTC', day:'numeric', month:'short', year:'numeric'});
}

function durationUnit(unit, value) {
    return value === 1 ? unit.replace(/s$/, '') : unit;
}

export function placementDurationText(activeDuration) {
    const {value, unit, maxValue} = activeDuration;
    return maxValue === undefined || maxValue === value
        ? `${value} ${durationUnit(unit,value)}`
        : `${value}–${maxValue} ${unit}`;
}

/** Returns a speculative placement and its measured bar geometry.
 * Optional startWeekday is a *known* starting weekday, 0=Sunday..6=Saturday.
 * This prevents a Friday–Sunday event being previewed as a Monday–Wednesday one.
 * A ranged duration draws its minimum solid length and optional hatched tail. */
export function placementPreview(period, offsetDays) {
    if (period?.axis !== 'calendar' || period.kind !== 'window' || !period.activeDuration) {
        throw new Error('Placement needs a dated calendar window and an active duration');
    }
    const {unit, value, maxValue, startWeekday} = period.activeDuration;
    if (!SUPPORTED.has(unit) || !Number.isInteger(value) || value < 1 || value > 366
        || (maxValue !== undefined && (!Number.isInteger(maxValue) || maxValue < value || maxValue > 366))
        || (startWeekday !== undefined && (!Number.isInteger(startWeekday) || startWeekday < 0 || startWeekday > 6))) {
        throw new Error('Invalid active duration');
    }
    const from = dateAt(period.from);
    const to = dateAt(period.to);
    const latest = addDuration(to, unit, -(maxValue ?? value));
    if (!(to > from) || latest < from || addDuration(from,unit,(maxValue ?? value)) > to) {
        throw new Error('Activity duration exceeds available window');
    }
    const maximumDays = Math.floor((latest.getTime() - from.getTime()) / DAY);
    const requested = offsetDays === undefined ? Math.floor(maximumDays / 2)
        : Math.max(0, Math.min(maximumDays, Math.round(offsetDays)));
    let offset = requested;
    if (startWeekday !== undefined) {
        const possible=[];
        for (let day=0;day<=maximumDays;day++) {
            if (new Date(from.getTime()+day*DAY).getUTCDay() === startWeekday) possible.push(day);
        }
        if (!possible.length) throw new Error('No possible activity dates match the recorded weekday');
        offset = possible.find(day=>day>=requested) ?? possible[possible.length-1];
    }
    const start = new Date(from.getTime() + offset * DAY);
    const end = addDuration(start, unit, value);
    const latestEnd = addDuration(start, unit, maxValue ?? value);
    const lower = calendarCoordinate(from), upper = calendarCoordinate(to);
    const fraction = (v) => (calendarCoordinate(v) - lower) / (upper - lower);
    const endInclusive = new Date(end.getTime() - DAY);
    const latestInclusive = new Date(latestEnd.getTime() - DAY);
    const range = maxValue !== undefined && maxValue !== value;
    const duration = placementDurationText(period.activeDuration);
    return {
        offsetDays:offset, maximumDays, windowDays:Math.round((to.getTime()-from.getTime())/DAY),
        start:start.toISOString().slice(0,10), endExclusive:end.toISOString().slice(0,10),
        latestEndExclusive:latestEnd.toISOString().slice(0,10),
        leftPercent:fraction(start)*100,
        widthPercent:(fraction(end)-fraction(start))*100,
        rangeExtraPercent:(fraction(latestEnd)-fraction(end))*100,
        text:range
            ? `Possible placement: ${formatDate(start)} – ${formatDate(endInclusive)} to ${formatDate(latestInclusive)} (${duration})`
            : `Possible placement: ${formatDate(start)} – ${formatDate(endInclusive)} (${duration})`,
        duration
    };
}
