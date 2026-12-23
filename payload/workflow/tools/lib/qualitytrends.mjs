// Compare landed work. Flags are leads for investigation, never a reason to block or start a refactor.
import { SOURCE, comingBack } from './shipped.mjs';
import { inMode } from './standalone.mjs';

export const PILOT = 25;
const measures = {
  copies:'copied functions', long:'long functions', optional:'optional fields', seams:'checks outside their module',
  cycles:'baseline cycles', boundaries:'baseline layer exceptions'
};
const median = xs => {
  const values = xs.filter(Number.isFinite).sort((a,b) => a-b);
  const mid = Math.floor(values.length/2);
  return values.length ? (values[mid] + values[values.length-1-mid])/2 : null;
};
const sum = (rs,key) => rs.reduce((s,r) => s+(r.quality[key] ?? 0),0);
const areas = r => r.areas?.[0] ?? r.files.find(SOURCE)?.split('/').slice(0,2).join('/');
const width = r => r.files.filter(SOURCE).length;
const landed = records => records.filter(r => r.quality?.landed).sort((a,b) => Date.parse(a.quality.landed)-Date.parse(b.quality.landed));

export function cohort(records) {
  const ids = new Set(), ships = [];
  for (const r of landed(records)) {
    const fresh = r.cards.filter(n => Number.isInteger(n) && n > 0 && !ids.has(n));
    if (!fresh.length) continue;
    fresh.forEach(n => ids.add(n));
    ships.push(r);
    if (ids.size >= PILOT) break;
  }
  return {count:ids.size, ships};
}

// Three consecutive groups smooth a single unusual shipment. Compare only like-sized work in the same area.
export function architectureLines(records) {
  const rs = landed(records);
  const lines = [];
  if (rs.length >= 9) {
    const groups = [-9,-6,-3].map(i => rs.slice(i,i+3 || undefined));
    for (const [k,label] of Object.entries(measures)) {
      const vs = groups.map(group => median(group.map(r => r.quality.snapshot?.[k])));
      if (vs.every(Number.isFinite) && vs[0] < vs[1] && vs[1] < vs[2])
        lines.push(label + ' rising over three groups of 3 ships: ' + vs.join(' -> '));
    }
  }
  const recent = rs.slice(-20);
  for (const area of new Set(recent.map(areas).filter(Boolean))) {
    const mine = recent.filter(r => areas(r) === area);
    const repeated = mine.filter(r => r.quality.architecture > 0);
    if (repeated.length >= 2) lines.push(area + ': architecture findings on ' + repeated.length + ' ships (' +
      repeated.slice(-3).map(r => r.topic).join(', ') + ')');
    for (const effort of new Set(mine.map(r => r.effort).filter(Boolean))) {
      const same = mine.filter(r => r.effort === effort && width(r)).slice(-10);
      if (same.length < 10) continue;
      const before = median(same.slice(0,5).map(width)), now = median(same.slice(5).map(width));
      if (now >= 2*before) lines.push(area + ': median files outside tests/docs per ' + effort + ' ship ' + before + ' -> ' + now);
    }
  }
  return lines;
}

export function qualityLines(records) {
  const lines = architectureLines(records);
  const {count} = cohort(records);
  return ['Quality pilot: ' + (count >= PILOT ? inMode`report available (node workflow/tools/pilot.mjs)` : count + '/' + PILOT + ' distinct cards landed') +
    (landed(records).length < 9 ? '. Too little history for structural trends.' : ''),
    ...lines.slice(0,4).map(s => 'Investigate: ' + s)];
}

function match(before, ships) {
  const pool = before.slice(-100);
  const pairs = [];
  for (const r of ships) {
    const i = pool.findLastIndex(p => p.type === r.type && p.effort === r.effort && p.cards.length);
    if (i !== -1) pairs.push([pool.splice(i,1)[0], r]);
  }
  return pairs;
}

export function pilotReport(records) {
  const {ships,count} = cohort(records);
  if (count < PILOT) return null;
  const before = records.filter(r => !r.quality && Date.parse(r.at) < Date.parse(ships[0].quality.landed));
  const pairs = match(before,ships);
  const reviewed = ships.filter(r => r.quality.reviews);
  const lines = ['Quality pilot at ' + count + ' distinct completed cards in ' + ships.length + ' shipments.',
    reviewed.length + ' reviewed shipments. ' + sum(ships,'blocks') + ' blocking findings across passes, ' +
    sum(ships,'architecture') + ' architectural, ' + sum(ships,'repairs') + ' repair rounds, ' + sum(ships,'owners') + ' owner findings.',
    sum(ships,'seconds') + ' seconds reviewing. ' + (reviewed.length && reviewed.every(r => Number.isFinite(r.quality.cost)) ?
      '$' + sum(reviewed,'cost').toFixed(2) + ' reported review cost.' : 'Review cost incomplete.'),
    'Matched ' + pairs.length + ' earlier shipments by type and effort (including missing labels).'];
  for (const [name,get] of [['files outside tests/docs',width],['owner rounds',r => r.rounds],['chat tokens',r => r.tokens]]) {
    const known = pairs.filter(pair => pair.every(r => Number.isFinite(get(r))));
    if (known.length) lines.push('Median ' + name + ' (' + known.length + ' pairs): ' +
      [0,1].map(i => median(known.map(p => get(p[i])))).join(' -> '));
  }
  // Equal observation windows. An overlapping repair is a proxy, not attribution.
  const prior = before.slice(-ships.length);
  const comparable = prior.length === ships.length && [prior,ships].every(group =>
    group.filter(r => r.type).length >= 0.8*group.length && group.some(r => ['feature','ui'].includes(r.type)));
  const [a,b] = [prior,ships].map(rs => comingBack(rs,{recent:rs.length}).cameBack.n);
  lines.push(comparable ? 'Bug shipments touching a feature file within 7 days, in equal batches of ' + ships.length + ': ' +
    a + ' -> ' + b + '. ' + (a > b ? 'Fewer follow-up fixes observed.' : a < b ? 'More follow-up fixes observed.' : 'No change observed.')
    : 'Insufficient comparable labelled history to assess follow-up fixes.');
  lines.push(...architectureLines(ships).map(s => 'Investigate: ' + s),
    'Small observational sample. File overlap does not establish cause. Check owner-reported misses and false alarms separately before changing policy.');
  return lines.join('\n');
}
