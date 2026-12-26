import type { Answer } from './types/studio';

/** The exact safety actions the owner may trigger by hand from How it goes → Safety. */
export const SAFETY_ACTIONS = ['protect', 'signoff-init', 'signoff', 'access-create', 'access-done', 'sync'] as const;
export type SafetyAction = (typeof SAFETY_ACTIONS)[number];

/** True when a value is one of Cairvio's fixed, allowlisted safety actions. */
export function isSafetyAction(value: unknown): value is SafetyAction {
  return typeof value === 'string' && (SAFETY_ACTIONS as readonly string[]).includes(value);
}

/** What the project currently holds for the Safety cards that offer owner actions. */
export interface SafetyStatus {
  /** True when the project has at least one signer and this computer has a signing key. */
  signersReady: boolean;
  /** True when docs/company/ACCESS.md exists in the project. */
  accessExists: boolean;
  /** The recorded Last review date in ACCESS.md, when one is set. */
  accessLastReview?: string;
  /** True when ACCESS.md exists and has no review date yet or is over 90 days old. */
  accessReviewDue?: boolean;
}

/** Plain-English outcome of an owner-triggered safety action. */
export interface SafetyResult {
  ok: boolean;
  message: string;
  /** True when Cairvio opened the person's own terminal so they can type their passphrase. */
  openedTerminal?: boolean;
}

/** Confirmation details shown before an action that needs an extra explicit click. */
export interface SafetyConfirm {
  title: string;
  files: string[];
  note: string;
  go: string;
}

/** One owner-only button offered on a Safety card. */
export interface SafetyButton {
  action: SafetyAction;
  label: string;
  confirm?: SafetyConfirm;
}

/** The owner actions offered for a Safety card, based on its live answer and project status. */
export interface SafetyOffer {
  buttons: SafetyButton[];
  note?: string;
}

/** Output from doctor that points to out-of-sync or drifted Cairvio files. */
export const DOCTOR_DRIFT = /sync --check failed|out of date|tampered managed|missing managed|invalid JSON in managed|glue\.json|Refresh Cairvio’s own files|harness.*(?:missing|out of date|drift|mismatch)/i;

/** Sensitive file paths listed as changed in `signoff --list` output. */
export function pendingSignoffFiles(raw: string): string[] {
  const line = /^This change touches \d+:\s*(.+)$/m.exec(raw)?.[1];
  return line ? line.split(',').map((f) => f.trim()).filter(Boolean) : [];
}

/** Whether `protect --check` output shows that main is not fully guarded yet. */
function mainUnprotected(answer: Answer): boolean {
  const rows = answer.blocks.flatMap((b) => (b.kind === 'list' ? b.rows : []));
  if (rows.length) return rows.some((r) => r.tone === 'warn' || r.tone === 'bad');
  return /no guard|not protected|not set|Turn on branch protection/i.test(answer.raw);
}

/** Plain-English buttons and notes for a Safety card, derived from live output and project state. */
export function safetyOffer(id: string, answer: Answer, status: SafetyStatus | null): SafetyOffer {
  if (id === 'main' && mainUnprotected(answer)) {
    return { buttons: [{ action: 'protect', label: 'Guard main branch' }] };
  }
  if (id === 'signoff') {
    const buttons: SafetyButton[] = [];
    const needsInit = (status !== null && !status.signersReady) || /no signer yet|no key yet/i.test(answer.raw);
    if (needsInit) buttons.push({ action: 'signoff-init', label: 'Set up signing' });
    if (/This version is not signed/i.test(answer.raw)) {
      const files = pendingSignoffFiles(answer.raw);
      buttons.push({
        action: 'signoff',
        label: 'Sign off change',
        confirm: {
          title: 'Sign off this sensitive change?',
          files,
          note: 'This opens your own terminal so you can check the diff and enter your passphrase.',
          go: 'Open terminal to sign',
        },
      });
    }
    return { buttons };
  }
  if (id === 'access') {
    const missing = status?.accessExists === false || /ACCESS\.md is missing/i.test(answer.raw);
    if (missing) {
      return {
        buttons: [{ action: 'access-create', label: 'Create access list' }],
        note: 'Adds a starter access list to this project without touching anything else.',
      };
    }
    if (status?.accessExists) {
      const note = !status.accessLastReview
        ? 'No access review has been marked done yet.'
        : status.accessReviewDue
          ? `Last reviewed on ${status.accessLastReview} (a new 90-day review is due).`
          : `Last reviewed on ${status.accessLastReview}.`;
      return { buttons: [{ action: 'access-done', label: 'Mark reviewed today' }], note };
    }
  }
  if (id === 'doctor' && !/Doctor checks passed\./i.test(answer.raw) && DOCTOR_DRIFT.test(answer.raw)) {
    return { buttons: [{ action: 'sync', label: 'Refresh Cairvio files' }] };
  }
  return { buttons: [] };
}
