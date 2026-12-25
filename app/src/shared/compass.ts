/** The same three lines as a brief of new work, for the whole project. */
interface Lines { for: string; good: string; not: string }
/** What a project is, in the three lines on its product page. `ready`: there is something to read them from. */
export interface Compass { lines: Lines | null; ready: boolean }
export interface CompassApi {
  get(project: string): Promise<Compass>;
  /** Reads the project and proposes the lines. Nothing is kept. It uses a little of the person's plan. */
  guess(project: string): Promise<Lines>;
  /** `was`: the lines the person looked at, so a change that came in meanwhile isn't written over. */
  save(project: string, lines: Lines, was: Lines | null): Promise<Compass>;
}
