// Route resolution: picks a profile once, applies profile overrides, independence rules, locality and effort/output policy. Pure.
import { chooseProfile, effectiveConfig, resolveProfile, requireValid, isObject, EFFORT_RANK, STAGES } from './modelconfig.mjs';

/** Tool-agnostic agent runtime for a model entry: explicit `agent`, else `codex`, else inferred from model name. */
export function agentOf(entry) {
  if (!entry) return undefined;
  if (entry.agent) return entry.agent;
  if (entry.pi && !entry.opencode) return 'pi';
  if (entry.codex) return 'codex';
  const m = String(entry.model ?? '').toLowerCase();
  if (/^(gpt-|o[134]($|-))/.test(m)) return 'codex';
  if (/^(gemini[- ]|orchestrator\b)/.test(m)) return 'antigravity';
  if (m.startsWith('claude-')) return 'claude';
  if (entry.opencode) return 'opencode';
  return undefined;
}

/** The field path that chose a task or stage role, naming the profile overlay when one supplied it. */
export function fieldPath(config, profileName, section, key) {
  const profile = profileName && isObject(config.profiles?.[profileName]) ? config.profiles[profileName] : null;
  const overlaid = profile && isObject(profile[section]) && Object.hasOwn(profile[section], key);
  return `${overlaid ? `profiles.${profileName}.` : ''}${section}.${key}`;
}

function entryOf(config, models, source) {
  if (Object.hasOwn(models, source)) return { role: source, entry: models[source] };
  for (const [role, entry] of Object.entries(models)) if (entry.model === source || entry.opencode === source || entry.pi === source) return { role, entry };
  requireValid(false, 'Unknown builder ' + source);
}

function writerEntries(config, models, builder, more) {
  const list = [];
  const add = (source) => {
    if (!source) return;
    if (isObject(source)) { list.push({ role: source.role, entry: source }); return; }
    list.push(entryOf(config, models, source));
  };
  if (builder) add(builder);
  for (const w of more ?? []) add(w);
  return list;
}

function conflictsWithWriter(entry, writers) {
  return writers.some(({ entry: w }) => w.model === entry.model || [w.pi, w.opencode].some(id => id && (id === entry.pi || id === entry.opencode)));
}

function isWriterTask(task, stage) {
  return ['build', 'debug'].includes(task) || ['complexBuild', 'repair'].includes(stage);
}

function selectRole({ task, stage, writing, role, models, available, writers, profileName, config, field, opposite }) {
  const preferred = role;
  const preferredEntry = models[preferred];
  const candidates = [preferred, ...(preferredEntry.fallbacks ?? [])];
  const local = preferredEntry.local === true;
  const writerTask = writing || isWriterTask(task, stage);
  const fits = (r, same) => {
    const m = models[r];
    if (!same && writers.length && conflictsWithWriter(m, writers)) return false;
    if (writerTask && local && m.local !== true) return false; // never silently send local work to a paid/remote model
    if (m.available === false) return false;
    if (available && !(available.has(m.model) || (agentOf(m) === 'pi' ? available.has(m.pi) : m.opencode && available.has(m.opencode)))) return false;
    return true;
  };
  // the owner's choice of reviewer counts, also when it is the model that builds: a fresh agent then does it
  const selected = candidates.find((r) => fits(r, false)) ?? (!opposite && fits(preferred, true) ? preferred : undefined);
  if (!selected) {
    const why = writers.length
      ? `Independent reviewer must differ from builder ${writers.map((w) => w.entry.model).join(', ')}. No available alternative.`
      : `No available model for ${preferred} (profile ${profileName ?? 'legacy'}: ${field} -> ${preferred}${models[preferred].available === false ? `; models.${preferred}.available is false` : ''})`;
    requireValid(false, why);
  }
  return { selected, preferred, fallback: selected !== preferred };
}

function policyFields(entry, localCoding, difficultRetry) {
  const isLocal = entry.local === true;
  let outputCap, outputCapReason = null;
  if (isLocal && localCoding) {
    outputCap = localCoding.maxOutputTokens;
    outputCapReason = 'base';
    if (difficultRetry && localCoding.difficultRetry) {
      outputCap = localCoding.difficultRetry.maxOutputTokens;
      outputCapReason = 'difficultRetry';
    }
  }
  return {
    local: isLocal,
    effort: entry.effort,
    requestedEffort: entry.effort,
    effectiveEffort: entry.effort === 'providerDefault' ? 'unknown' : entry.effort,
    effortCeiling: isLocal && localCoding ? localCoding.maxEffort : undefined,
    outputCap,
    outputCapReason,
    contextTokens: entry.contextTokens,
    timeoutSeconds: entry.timeoutSeconds,
    hostVariant: (() => {
      const v = entry.effort !== 'providerDefault' && entry.variants ? entry.variants[entry.effort] : undefined;
      return typeof v === 'string' ? v : isObject(v) ? v.base : undefined;
    })(),
  };
}

/** The rich route decision used by previews, harness generation, reviewer and the build loop. */
export function resolveRoute(config, request = {}) {
  const { task, stage, builder, available, profile: explicit, writers: moreWriters, difficultRetry = false, writing = false } = request;
  const profile = resolveProfile(config, explicit);
  const { effective: eff, name: profileName, source: profileSource, digest, retry, localCoding } = profile;
  const { models, overrides } = eff;
  // nobody was picked to review, so a fresh agent with the model that builds does it
  const assignments = task === 'review' && !stage && !Object.hasOwn(eff.assignments, 'review') && eff.assignments.build ? { ...eff.assignments, review: eff.assignments.build } : eff.assignments;
  const hasOverride = stage && Object.hasOwn(overrides, stage);
  const inheritedRepair = stage === 'repair' && !hasOverride;
  const noEscalation = stage === 'escalation' && !hasOverride;
  if (!Object.hasOwn(assignments, task)) throw new Error(`Unknown task ${task} (profile ${profileName ?? 'legacy'}: missing assignment at ${fieldPath(config, profileName, 'assignments', task)})`);
  if (stage) {
    const valid = Object.hasOwn(STAGES, stage) && STAGES[stage] === task && (hasOverride || inheritedRepair || noEscalation);
    requireValid(valid, `Invalid stage for ${task} - ${stage}`);
    if (noEscalation) throw new Error(`No escalation route configured (profile ${profileName ?? 'legacy'}: ${fieldPath(config, profileName, 'overrides', 'escalation')}); hand off to the owner`);
  }
  let role = inheritedRepair ? assignments.build : stage ? overrides[stage] : assignments[task];
  let reason = inheritedRepair ? 'repair (inherits build)' : stage || 'default';
  if (builder) requireValid(task === 'review', 'Only reviews take a builder');
  const writerIds = moreWriters?.length ? writerEntries(config, models, undefined, moreWriters) : [];
  if (stage === 'independentReview') requireValid(builder || writerIds.length, 'Independent review requires builder=<actual model or role>');
  const field = inheritedRepair ? fieldPath(config, profileName, 'assignments', 'build') : fieldPath(config, profileName, stage ? 'overrides' : 'assignments', stage || task);
  let writers = [];
  if (builder || role === 'opposite' || (task === 'review' && (stage === 'independentReview' || builder))) {
    const source = builder || assignments.build;
    const actual = entryOf(config, models, source);
    if (role === 'opposite') {
      role = actual.entry.model === models.primary.model ? 'secondary' : 'primary';
      reason = 'opposite ' + (builder ? '' : 'assumed ') + 'builder ' + actual.entry.model;
    }
    if (stage === 'independentReview' || reason.startsWith('opposite') || builder || moreWriters?.length) writers = writerEntries(config, models, builder || (reason.startsWith('opposite') ? source : undefined), moreWriters);
  } else if (moreWriters?.length && task === 'review') {
    writers = writerEntries(config, models, undefined, moreWriters);
  }
  const picked = selectRole({ task, stage, writing, role, models, available, writers, profileName, config, field, opposite: reason.startsWith('opposite') });
  const entry = models[picked.selected];
  const p = policyFields(entry, localCoding, difficultRetry);
  const result = {
    role: picked.selected,
    ...entry,
    agent: agentOf(entry),
    reason: picked.fallback ? `${reason}, fallback from ${picked.preferred}` : reason,
    profile: profileName,
    profileSource,
    configDigest: digest,
    task,
    stage: stage ?? null,
    roleField: field,
    preferredRole: picked.preferred,
    fallbackFrom: picked.fallback ? picked.preferred : null,
    ...(writers.length && conflictsWithWriter(entry, writers) ? { sameAsBuilder: true } : {}),
    modelIdentity: entry.model,
    provider: (agentOf(entry) === 'pi' ? entry.pi : entry.opencode)?.split('/')[0],
    available: entry.available !== false,
    availabilityEvidence: available ? 'allowlist' : entry.available === false ? 'available=false' : 'configured',
    effectiveEffort: p.effectiveEffort,
    requestedEffort: p.requestedEffort,
    effortCeiling: p.effortCeiling,
    outputCap: p.outputCap,
    outputCapReason: p.outputCapReason,
    contextTokens: p.contextTokens,
    timeoutSeconds: p.timeoutSeconds,
    hostVariant: agentOf(entry) === 'pi' ? (entry.effort === 'providerDefault' ? null : entry.effort) : p.hostVariant,
    effort: entry.effort,
    local: p.local,
    policy: { retry, localCoding },
  };
  if (retry) result.retry = retry;
  if (localCoding) result.localCoding = localCoding;
  return result;
}

/** Backwards-compatible resolver signature (adds an optional options object with profile/writers/difficultRetry). */
export function resolve(config, task, stage, builder, available, options = {}) {
  return resolveRoute(config, { ...options, task, stage, builder, available });
}

/** Host-native model reference for a picked route; never invents a variant suffix. */
export function hostModelRef(pick, { difficult = false } = {}) {
  if (pick.agent === 'pi') {
    if (!pick.pi) return { ok: false, field: 'model', reason: 'Missing Pi provider/model' };
    return { ok: true, host: 'pi', modelId: pick.pi, ref: pick.pi, variant: pick.effort === 'providerDefault' ? null : pick.effort };
  }
  if (pick.agent && pick.agent !== 'opencode' && !pick.opencode) return { ok: true, host: pick.agent, modelId: pick.model, variant: null, ref: pick.model };
  if (!pick.opencode || !pick.opencode.includes('/')) return { ok: false, field: 'model', reason: `role ${pick.role} has no opencode provider/model binding` };
  if (pick.effort === 'providerDefault') return { ok: true, host: 'opencode', modelId: pick.opencode, variant: null, ref: pick.opencode };
  const configured = pick.variants?.[pick.effort];
  const variant = difficult
    ? (isObject(configured) ? configured.raised : undefined)
    : (typeof configured === 'string' ? configured : isObject(configured) ? configured.base : undefined);
  if (!variant) {
    const field = difficult ? 'outputCap' : 'effort';
    const reason = difficult
      ? `role ${pick.role} has no configured raised host variant for effort ${pick.effort}; add variants.${pick.effort}.raised so the larger output budget is sent explicitly`
      : `role ${pick.role} has no configured host variant for effort ${pick.effort}; add variants.${pick.effort}`;
    return { ok: false, field, reason };
  }
  return { ok: true, host: 'opencode', modelId: pick.opencode, variant, ref: `${pick.opencode}#${variant}` };
}

/** Rough token estimate with message/tool overhead; used only for the context preflight. */
export function estimateTokens(text) {
  const chars = String(text ?? '').length;
  return Math.ceil(chars / 4) + 256;
}

/**
 * Preflight one host request: checks locality, explicit host binding, variant/effort mapping, cap, context fit and timeout.
 * Returns { ok, request, unsupported, unverified }; never contacts a provider.
 */
export function preflightDispatch(pick, policy, { inputText = '', inputTokens, difficultRetry = false, timeoutMs, readOnly = false } = {}) {
  const unsupported = [], unverified = [];
  const hostOk = pick.agent === 'pi' ? pick.pi : (!pick.agent || pick.agent === 'opencode') && pick.opencode;
  if (!hostOk) return { ok: false, unsupported: [{ field: 'host', reason: `role ${pick.role} has no OpenCode binding or Pi binding for automatic dispatch; hand off to its configured host` }], unverified };
  const local = pick.local === true;
  let outputCap = pick.outputCap;
  let difficultActive = false;
  if (local && policy?.localCoding) {
    const lc = policy.localCoding;
    if (pick.effort === 'providerDefault') return { ok: false, unsupported: [{ field: 'effort', reason: `local role ${pick.role} needs an explicit effort within localCoding.maxEffort` }], unverified };
    if (EFFORT_RANK[pick.effort] > EFFORT_RANK[lc.maxEffort]) return { ok: false, unsupported: [{ field: 'effort', reason: `local role ${pick.role} effort ${pick.effort} is above the ceiling ${lc.maxEffort}` }], unverified };
    difficultActive = Boolean(difficultRetry && lc.difficultRetry);
    outputCap = difficultActive ? lc.difficultRetry.maxOutputTokens : lc.maxOutputTokens;
    if (pick.contextTokens) {
      const input = inputTokens ?? estimateTokens(inputText);
      if (input + outputCap > pick.contextTokens) return { ok: false, unsupported: [{ field: 'context', reason: `request needs about ${input + outputCap} tokens (input ${input} + output ${outputCap}) but contextTokens is ${pick.contextTokens}` }], unverified };
    } else return { ok: false, unsupported: [{ field: 'contextTokens', reason: `local role ${pick.role} needs contextTokens so the request can be preflighted against the provider limit` }], unverified };
  } else if (pick.contextTokens) {
    const input = inputTokens ?? estimateTokens(inputText);
    if (input + (outputCap ?? 0) > pick.contextTokens) return { ok: false, unsupported: [{ field: 'context', reason: `request does not fit contextTokens ${pick.contextTokens}` }], unverified };
  }
  const host = hostModelRef(pick, { difficult: difficultActive });
  if (!host.ok) return { ok: false, unsupported: [{ field: host.field, reason: host.reason }], unverified };
  if (local && policy?.localCoding && !outputCap) return { ok: false, unsupported: [{ field: 'outputCap', reason: `role ${pick.role} has no usable output cap` }], unverified };
  const limitMs = timeoutMs ?? (pick.timeoutSeconds ? pick.timeoutSeconds * 1000 : undefined);
  if (limitMs !== undefined && !(Number.isFinite(limitMs) && limitMs > 0)) return { ok: false, unsupported: [{ field: 'timeout', reason: 'timeout must be positive' }], unverified };
  return {
    ok: true,
    request: {
      host: host.host, provider: pick.provider, providerId: host.modelId, modelId: host.modelId, modelRef: host.ref, variant: host.variant,
      effort: pick.effort, effectiveEffort: pick.effectiveEffort, outputCap, outputCapReason: local && policy?.localCoding ? (difficultActive ? 'difficultRetry' : 'base') : pick.outputCapReason ?? null,
      contextTokens: pick.contextTokens ?? null, timeoutMs: limitMs ?? null, local, agent: readOnly ? 'plan' : 'build', role: pick.role, readOnly,
    },
    unsupported, unverified,
  };
}

/** Profile names in declaration order. */
export function profileList(config) {
  return isObject(config.profiles) ? Object.keys(config.profiles) : [];
}
export { chooseProfile, effectiveConfig };
