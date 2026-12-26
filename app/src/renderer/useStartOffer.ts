import { useEffect, useState } from 'react';
import { startOffers } from '../shared/offers-start';
import type { MadeHow, StartTool } from '../shared/types';
import { madeFrom } from '../shared/ways';
import { useOffers } from './offers';

const { cairvio } = window;
const BUILT_IN = [{ name: 'code', title: 'code' }, { name: 'godot', title: 'Godot' }] as const;

/** Builds the `MadeHow` for a spoken engine pick: code, Godot, or a starter plugin. */
export function startMadeFor(engine: { name: string } | null, starts: readonly StartTool[]): MadeHow | undefined {
  if (!engine) return undefined;
  if (engine.name === 'code') return { with: 'code', add: [] };
  if (engine.name === 'godot') return { with: 'godot', add: [] };
  const plugin = starts.find((t) => t.name === engine.name);
  return plugin ? madeFrom(plugin) : undefined;
}

/** Registers starting a new project (with code, Godot, or any starter plugin) as a voice offer. */
export function useStartOffer(onStarted?: (id: string) => void) {
  const [starts, setStarts] = useState<StartTool[]>([]);
  useEffect(() => {
    let here = true;
    void cairvio.starting.starts().then((list) => { if (here) setStarts(list); }, () => undefined);
    return () => { here = false; };
  }, []);
  useOffers(startOffers({
    engines: () => [...BUILT_IN, ...starts.map((t) => ({ name: t.name, title: t.title }))],
    async begin(idea, engine) {
      const id = await cairvio.starting.begin(idea, undefined, startMadeFor(engine, starts));
      onStarted?.(id);
    },
  }));
}
