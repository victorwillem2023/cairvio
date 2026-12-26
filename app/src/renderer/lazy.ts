import { lazy } from 'react';

/** Heavy secondary screens split out of the initial renderer bundle so startup stays fast as features grow. */
export const Architecture = lazy(() => import('./Architecture').then((m) => ({ default: m.Architecture })));
export const Balance = lazy(() => import('./Balance').then((m) => ({ default: m.Balance })));
export const Brand = lazy(() => import('./Brand').then((m) => ({ default: m.Brand })));
export const Cast = lazy(() => import('./Cast').then((m) => ({ default: m.Cast })));
export const Docs = lazy(() => import('./Docs').then((m) => ({ default: m.Docs })));
export const GameMap = lazy(() => import('./GameMap').then((m) => ({ default: m.GameMap })));
export const Goes = lazy(() => import('./Goes').then((m) => ({ default: m.Goes })));
export const Ideas = lazy(() => import('./Ideas').then((m) => ({ default: m.Ideas })));
export const Paint = lazy(() => import('./Paint').then((m) => ({ default: m.Paint })));
export const Settings = lazy(() => import('./Settings').then((m) => ({ default: m.Settings })));
export const Sounds = lazy(() => import('./Sounds').then((m) => ({ default: m.Sounds })));
export const Start = lazy(() => import('./Start').then((m) => ({ default: m.Start })));
export const Storm = lazy(() => import('./Storm').then((m) => ({ default: m.Storm })));
export const Studio = lazy(() => import('./Studio').then((m) => ({ default: m.Studio })));
export const Tale = lazy(() => import('./Tale').then((m) => ({ default: m.Tale })));
