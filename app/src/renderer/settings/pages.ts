/** `rules`: only there when the project uses Cairvio. `saves`: what is changed on it is saved with one button. */
export const PAGES = [
  { id: 'general', name: 'General', saves: true }, { id: 'agents', name: 'Agents' }, { id: 'steps', name: 'Steps', rules: true, saves: true },
  { id: 'checks', name: 'Checks', rules: true, saves: true }, { id: 'places', name: 'Code and cards', rules: true }, { id: 'extras', name: 'Extras', rules: true }, { id: 'plugins', name: 'Plugins' }, { id: 'computers', name: 'Other computers' }, { id: 'backup', name: 'Backup' },
] as const satisfies { id: string; name: string; rules?: true; saves?: true }[];
export type Page = (typeof PAGES)[number]['id'];
