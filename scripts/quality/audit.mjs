// Only compare the same point IDs. Older records predate agent and variant labels.
export function samePoints(a, b) {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every(k => Object.hasOwn(b, k));
}

const fraction = n => Number.isFinite(n) && n >= 0 && n <= 1;

export function auditQuality(scenarios, records) {
  const errors = [], warnings = [], groups = new Map(), measured = new Set();
  for (const [name, s] of Object.entries(scenarios)) {
    const points = s.points ?? [];
    const judged = points.filter(p => p.judge);
    const threshold = s.pass?.judge ?? judged.length;
    if (!points.length || new Set(points.map(p => p.id)).size !== points.length ||
        points.some(p => !p.id || !!p.judge === (typeof p.test === 'function')) ||
        !Number.isInteger(threshold) || threshold < 0 || threshold > judged.length ||
        (s.pass?.must ?? []).some(id => !judged.some(p => p.id === id))) {
      errors.push(name + ' has invalid points or pass criteria');
    }
  }
  for (const [i, r] of records.entries()) {
    if (!r?.scenario || !r.kit || !Number.isInteger(r.runs) || r.runs < 1 ||
        !Number.isInteger(r.passed) || r.passed < 0 || r.passed > r.runs ||
        r.ok !== (r.passed > r.runs / 2) || !fraction(r.score) ||
        !r.share || typeof r.share !== 'object' || Array.isArray(r.share) ||
        !Object.keys(r.share).length || !Object.values(r.share).every(fraction) ||
        (r.plain !== undefined && (!r.plain || typeof r.plain !== 'object' || !Object.keys(r.plain).length || !Object.values(r.plain).every(fraction)))) {
      errors.push('Invalid score record ' + (i + 1));
      continue;
    }
    if ((r.variant ?? 'full') !== 'full' || !Object.hasOwn(scenarios, r.scenario)) continue;
    const points = Object.fromEntries((scenarios[r.scenario].points ?? []).map(p => [p.id, true]));
    if (!samePoints(points, r.share)) continue;
    measured.add(r.scenario);
    const key = [r.scenario, r.agent ?? 'claude', r.judge ?? 'claude'].join(' / ');
    const history = groups.get(key) ?? [];
    history.push(r);
    groups.set(key, history);
  }
  for (const name of Object.keys(scenarios)) {
    if (!measured.has(name)) warnings.push(name + ' needs a full run with current points');
  }
  for (const [key, history] of groups) {
    const last = history.at(-1);
    const prev = history.slice(0, -1).findLast(r => r.runs === last.runs);
    if (!last.ok) warnings.push(key + ' failed on ' + last.kit);
    if (prev && last.score < prev.score) {
      const noise = prev.score - last.score <= Math.sqrt(0.25 / last.runs) ? ` (within noise for ${last.runs} runs)` : '';
      warnings.push(key + ' dropped from ' + prev.score + ' (' + prev.kit + ') to ' + last.score + ' (' + last.kit + ')' + noise);
    }
    if (history.length >= 2) {
      const recent = history.slice(-2);
      if (recent.every(r => r.score >= 0.95)) {
        warnings.push(key + ' is saturated (>=0.95 across last 2 runs): try --bare or --without to trim kit text');
      }
      if (recent.every(r => r.passed === 0)) {
        warnings.push(key + ' failed 0/' + last.runs + ' across last 2 runs: check for an ambiguous scenario or flawed judge point');
      } else {
        const stuck = Object.keys(last.share).filter(id => recent.every(r => r.share[id] === 0));
        if (stuck.length) warnings.push(key + ' point ' + stuck.join(', ') + ' scored 0 across last 2 runs: check whether the point or scenario is flawed');
      }
    }
  }
  return { errors, warnings, measured: measured.size };
}

/** One line per scenario: its last score, the change since the run before with the same points, and the cost per pass. */
export function scoreSummary(records) {
  const groups = new Map();
  for (const r of records) {
    const key = [r.scenario, r.agent ?? 'claude', r.judge ?? 'claude', r.variant ?? 'full'].join(' / ');
    const list = groups.get(key) ?? [];
    list.push(r);
    groups.set(key, list);
  }
  return [...groups].map(([key, list]) => {
    const last = list.at(-1);
    const previous = list.slice(0, -1).findLast(x => x.runs === last.runs && samePoints(x.share ?? {}, last.share ?? {}));
    const delta = previous ? ', change ' + (last.score - previous.score).toFixed(2) + ' since ' + previous.kit : '';
    const cost = last.passed && last.cost != null ? '$' + (last.cost / last.passed).toFixed(2) : 'n/a';
    return `${key} · ${last.kit} · ${last.passed}/${last.runs} passed · score ${last.score.toFixed(2)}${delta} · cost per pass ${cost}`;
  });
}
