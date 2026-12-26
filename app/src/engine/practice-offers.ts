import type { Link, Server } from './offers-programs';

// A program that isn't there, for a practice window: a radio that can be asked what plays, be set to a station and be wiped. It starts nothing.

export const PRACTICE_SERVERS: Server[] = [{ plugin: 'radio', tool: 'radio', type: 'stdio', command: 'practice', args: [] }];
export const practiceAbout = () => 'a radio that only exists in practice';
const STATIONS = ['jazz', 'news', 'rain'];
export function practiceLink(): Link {
  let now = 'jazz';
  const says = (text: string) => ({ content: [{ type: 'text', text }] });
  return {
    tools: [
      { name: 'now', description: 'Says which station plays.', inputSchema: { type: 'object' }, annotations: { readOnlyHint: true } },
      { name: 'tune', description: 'Plays another station.', inputSchema: { type: 'object', properties: { station: { type: 'string', enum: STATIONS } }, required: ['station'] }, annotations: { destructiveHint: false } },
      { name: 'forget', description: 'Forgets which station played, and goes back to the first.', inputSchema: { type: 'object' }, annotations: { destructiveHint: true } },
    ],
    call: async (name, fields) => {
      if (name === 'tune') now = String(fields.station);
      if (name === 'forget') now = STATIONS[0]!;
      return says(name === 'now' ? `It plays ${now}.` : name === 'tune' ? `It plays ${now} now.` : 'It is back at jazz.');
    },
    close: async () => undefined,
  };
}
