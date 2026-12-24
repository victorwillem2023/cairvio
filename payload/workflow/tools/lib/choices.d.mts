export interface BigChoiceOnPage { about: string; chose: string; why: string; instead: string[]; again: string; undo: string; by: string }
export const CHOICES_PAGE: string;
export const BIG: string;
export const SMALL: string;
export const BIG_SAYS: string;
export const CHOICE_SHAPE: string;
export function choicesIn(text: string | null | undefined): BigChoiceOnPage[];
export function smallIn(text: string | null | undefined): { about: string; chose: string }[];
export function choiceText(c: Partial<BigChoiceOnPage>): string;
export function choiceLines(text: string | null | undefined): string[];
