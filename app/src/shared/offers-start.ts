import type { Offers } from './offers';

// Starting a new project, as an offer. Which engines and languages it can start in comes from whoever knows them now: Cairvio's own
// two and every plugin that says how to start one, so a new engine can be asked for the day its plugin is added.

/** Something a project can be made in. `name`: as it is written, `title`: as people say it. */
export interface StartsIn { name: string; title: string }
export interface Starting { /** What a project can start in at this moment. */ engines: () => StartsIn[]; /** Starts it, as the page for a new project does: its questions come first, and nothing is built yet. */ begin: (idea: string, engine: StartsIn | null) => Promise<unknown> }

export function startOffers({ engines, begin }: Starting): Offers {
  // a name that can't be written as a choice is left out here, and still stands on the page itself
  const all = () => engines().filter((e) => /^[\w.-]{1,40}$/.test(e.name));
  return {
    owner: 'start', about: 'starts a new project',
    list: () => {
      const now = all(), named = now.map((e) => (e.title.toLowerCase() === e.name.toLowerCase() ? e.title : `${e.name} = ${e.title}`)).join(', ');
      return [{
        name: 'project', description: 'Start a new project from an idea. "idea" is all they said about what they want to make. "in" only when they name what to make it in.',
        inputSchema: { type: 'object', properties: { idea: { type: 'string', maxLength: 1500 }, ...(now.length ? { in: { type: 'string', enum: now.map((e) => e.name), ...(named.length <= 120 ? { description: named } : {}) } } : {}) }, required: ['idea'] },
        // it opens another page and can use the person's plan, so it is asked first
        asks: 'first',
      }];
    },
    async run(_name, fields) {
      const engine = all().find((e) => e.name === fields.in) ?? null;
      if (fields.in !== undefined && !engine) throw Error('That can’t be started here any more.');
      await begin(String(fields.idea), engine);
      return { say: `Your new project${engine ? ` in ${engine.title}` : ''} is started. Its first questions are waiting` };
    },
  };
}
