import type { Decided } from './types';

/** Deleting, money, people's data, or something that goes out, in English and Dutch. An agent can call that a small choice, and then it isn't shown as one. Rather one too many: it only stands open. */
const HEAVY = new RegExp(`(?<![\\p{L}\\p{N}])(?:${[
  'delet\\p{L}*|remov\\p{L}*|eras\\p{L}*|wip(?:e|ed|es|ing)|dropp?(?:ed|ing|s)?|overwr\\p{L}*|reset\\p{L}*|purg\\p{L}*|truncat\\p{L}*|discard\\p{L}*|clear(?:ed|s|ing)?|destroy\\p{L}*|(?:ver)?wijder\\p{L}*|gewist?|wis(?:t|sen)?|weggegooid|overschr\\p{L}*|leeggemaakt',
  'pa(?:y|ys|id|ying|yments?)|b(?:uy|ought|uying)|purchas\\p{L}*|pric\\p{L}*|costs?|money|subscri\\p{L}*|invoic\\p{L}*|refund\\p{L}*|charg\\p{L}*|bill(?:ed|ing|s)?|betaa?l\\p{L}*|kopen|koop|gekocht|prij[sz]\\p{L}*|kosten?|geld|abonnement\\p{L}*|factu\\p{L}*',
  'customers?|users?|clients?|people|persons?|personal|privacy|private|e-?mails?|address\\p{L}*|phone numbers?|passwords?|accounts?|secrets?|(?:api |access )?keys?|tokens?|database|klant\\p{L}*|gebruikers?|mensen|personen|persoon\\p{L}*|adres\\p{L}*|telefoonnummers?|wachtwoord\\p{L}*',
  'push\\p{L}*|publi[sc]\\p{L}*|gepubliceerd|deploy\\p{L}*|releas\\p{L}*|ship(?:s|ped|ping)?|merg\\p{L}*|commit\\p{L}*|upload\\p{L}*|geüpload|sen[dt]\\p{L}*|(?:ver)?stu(?:ur|urt|ren)|(?:ver)?stuurde|(?:ge|ver)stuurd|verzonden|online|live|github',
].join('|')})(?![\\p{L}\\p{N}])|[$€£]\\s?\\d|\\d\\s?(?:[$€£]|euros?|dollars?)(?!\\p{L})`, 'iu');
export const isHeavy = (d: Decided): boolean => HEAVY.test([d.about, d.chose, d.why ?? ''].join('\n'));
