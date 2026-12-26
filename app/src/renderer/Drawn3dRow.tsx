import type { Drawn } from '../shared/drawn';
import { modelNote, type BlenderState } from './useDrawn3d';

interface Props {
  blender: BlenderState | null;
  busy: boolean;
  thing: Drawn | null;
  onRaise: () => void;
  onBuild: () => void;
}

/** The 3D buttons and saved 3D models for a drawing. Shown only when Blender was found; otherwise one line says Blender is needed. */
export function Drawn3dRow({ blender, busy, thing, onRaise, onBuild }: Props) {
  return <>
    {blender?.here && (
      <div className="drawn3d" role="group" aria-label="Make this drawing 3D">
        <button className="button" disabled={busy} title={`About ${blender.seconds} seconds, without AI`} onClick={onRaise}>Raise it into 3D (a flat shape with depth)</button>
        <button className="button" disabled={busy} title="Starts the maker in the background with Blender. Uses your plan." onClick={onBuild}>Build a 3D model</button>
        <small className="soft">Raising takes about {blender.seconds} seconds. Building with the maker uses your plan.</small>
      </div>
    )}
    {blender && !blender.here && <p className="soft">Blender is needed to make a 3D model from this drawing.</p>}
    {thing?.models?.length ? (
      <ul className="drawnmodels">
        {thing.models.map((mod) => (
          <li key={`${mod.file}-${mod.step}-${mod.how}`}>
            <span>{mod.file}</span>
            <small className="soft">{modelNote(thing, mod)}</small>
          </li>
        ))}
      </ul>
    ) : null}
  </>;
}
