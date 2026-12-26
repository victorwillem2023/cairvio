import { useEffect, useState } from 'react';
import type { StudioNow, StudioRule } from '../shared/types';
import { Icon } from './Icon';
import { Toggle } from './settings/rows';

const { cairvio } = window;
const said = (e: unknown) => (e as Error).message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '');

/** The rules of a studio, for everyone who uses its folder. `folder`: another one brings its own rules. */
export function StudioRules({ project, folder }: { project: string; folder: string }) {
  const [now, setNow] = useState<StudioNow>();
  const [why, setWhy] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { let here = true; cairvio.studioRules.now(project).then((n) => { if (here) setNow(n); }, (e) => { if (here) setWhy(said(e)); }); return () => { here = false; }; }, [project, folder]);
  const set = async (rule: StudioRule) => { if (busy) return; setBusy(true); setWhy(''); try { setNow(await cairvio.studioRules.set(project, rule)); } catch (e) { setWhy(said(e)); } setBusy(false); };
  const plugins = [...(now?.plugins ?? [])].sort((a, b) => Number(b.chosen) - Number(a.chosen) || a.title.localeCompare(b.title));
  return (
    <div className="studio-rules">
      <h3>Rules for everyone in your studio</h3>
      {why && <p className="notice" role="alert">{why}</p>}
      {now && <>
        {!now.there && <p className="amber"><Icon name="alert" size={14} />The folder can’t be reached now. These are the rules as they were the last time, and they still count.</p>}
        <div className="suggests"><Toggle label="Keep everything off claude.ai" on={now.offline} onChange={(offline) => void set({ offline })} /><span>Keep everything off claude.ai</span></div>
        <p className="soft">Nobody can put a page of a project there from Cairvio. Your agents still send what they work on to the AI you use, and get no connectors from claude.ai.</p>
        <div className="suggests"><Toggle label="Only plugins we chose" on={now.only} onChange={(only) => void set({ only })} /><span>Only plugins we chose</span></div>
        <p className="soft">{now.only ? 'Every other plugin is off, for everyone. A new version of one of your own waits until you choose it again.' : 'It starts with the plugins you use now, and you add the others.'}</p>
        {now.only && <details><summary>{plugins.filter((p) => p.chosen).length} chosen<Icon name="down" size={14} /></summary><ul>{plugins.map((p) => (
          <li key={p.name}><Toggle label={p.title} on={p.chosen} onChange={(on) => void set({ plugin: p.name, on })} /><span>{p.title}{p.other && <span className="dim"> Your studio chose another version</span>}</span></li>
        ))}</ul></details>}
      </>}
    </div>
  );
}

/** Says why plugins are missing, on the page of the plugins. */
export function StudioChose({ project }: { project: string }) {
  const [only, setOnly] = useState(false);
  useEffect(() => { let here = true; cairvio.studioRules.now(project).then((r) => { if (here) setOnly(r.only); }, () => undefined); return () => { here = false; }; }, [project]);
  return only && <p className="soft">Your studio chose which plugins you can use. You find them in Collection, All my apps.</p>;
}
