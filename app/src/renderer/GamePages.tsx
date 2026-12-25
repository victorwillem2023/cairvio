import { useEffect, useState } from 'react';
import type { FreeTool, Project } from '../shared/types';
import { GAME_PAGES, type GamePage } from '../shared/gamepages';
import { Icon } from './Icon';
import { said } from './Notes';

const { cairvio } = window;

/** The pages a game can have, each one press away: the plugin that brings it comes along. Nothing stands here for another kind of project. */
export function GamePages({ project, places, can, folded = false, onPlace, onOpen, onPlugins }: { /** One line until it is opened: a project without parts starts almost empty. */ folded?: boolean; project: Project; places: readonly string[]; /** The game opens from here. */ can: boolean; onPlace: (to: 'characters' | 'sounds' | 'balance' | 'story') => void; onOpen: (id: string) => void; onPlugins: () => void }) {
  const [game, setGame] = useState(false), [free, setFree] = useState<FreeTool[]>([]), [busy, setBusy] = useState(''), [why, setWhy] = useState('');
  useEffect(() => {
    let here = true;
    setGame(false); setWhy('');
    void cairvio.studio.game(project.path).then(async (is) => {
      if (here) setGame(is);
      if (!is) return;
      const { tools } = await cairvio.plugins.free(project.path);
      if (here) setFree(tools);
    }).catch(() => undefined);
    return () => { here = false; };
  }, [project.path]);
  if (!game) return null;
  const all = GAME_PAGES.filter((g) => g.opens !== 'game' || can), toolOf = (g: GamePage) => free.find((t) => t.name === g.plugin);
  const isOn = (g: GamePage) => !g.plugin || (typeof g.opens === 'object' && 'page' in g.opens && places.includes(g.opens.page));
  const open = async (g: GamePage) => {
    setBusy(g.id); setWhy('');
    try {
      if (!isOn(g) && g.plugin) {
        const now = (await cairvio.plugins.free(project.path)).tools.find((t) => t.name === g.plugin), was = (await cairvio.plugins.list(project.path)).find((p) => p.name === g.plugin);
        if (was?.state !== 'on') {
          // another version, or a plugin of their own with this name: that choice is made where all of it stands
          if (!now?.print || now.added === 'older' || now.added === 'other') { onPlugins(); return; }
          if (now.added === 'no') await cairvio.plugins.addFree(project.path, g.plugin);
          await cairvio.plugins.on(project.path, g.plugin, now.print, 'here');
        }
      }
      if (g.opens === 'game') onOpen(await cairvio.live.begin(project.path));
      else if ('page' in g.opens) onPlace(g.opens.page);
      else onOpen(await cairvio.begin({ project: project.path, title: g.opens.title, text: g.opens.talk }));
    } catch (e) { setWhy(said(e)); } finally { setBusy(''); }
  };
  const pages = <>
      <ul>{all.map((g) => (
        <li key={g.id}><button disabled={Boolean(busy)} title={toolOf(g)?.untried ? `Not tried yet: ${toolOf(g)!.untried}` : undefined} onClick={() => void open(g)}>
          {busy === g.id ? <span className="spin" /> : <Icon name={g.icon} />}<span><strong>{g.name}</strong><span className="soft">{g.says}</span></span>
        </button></li>
      ))}</ul>
      {all.some((g) => !isOn(g)) && <p className="soft">A press opens it. When it needs one of Cairvio’s own plugins, that is switched on for this project. <button className="link" onClick={onPlugins}>What the plugins can do</button></p>}
      {why && <p className="notice" role="alert">{why}</p>}
  </>;
  return folded ? <details className="gamepages"><summary>For your game <span className="soft">{all.map((g) => g.name).join(' · ')}</span></summary>{pages}</details>
    : <section className="gamepages" aria-label="For your game"><h2>For your game</h2>{pages}</section>;
}
