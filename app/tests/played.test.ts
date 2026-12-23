import { describe, expect, it } from 'vitest';
import { Player } from '../src/engine/played';
import { metres, readGpx, readSpot, type Spot } from '../src/shared/played';

const NORTH: Spot[] = [[51, 3], [51.01, 3], [51.01, 3.02]];
function player() { let now = 1000, told = 0; const p = new Player(() => { told++; }, () => now); return { p, wait: (s: number) => { now += s * 1000; }, told: () => told, at: () => p.fix() as Exclude<ReturnType<Player['fix']>, { lost: true } | null> }; }

describe('a played location', () => {
  it('plays nothing until asked, and nothing after it is off', () => {
    const { p } = player();
    p.play({ do: 'go' });
    expect([p.fix(), p.state()]).toEqual([null, null]);
    p.play({ do: 'point', spot: [51.2, 3.2] });
    expect(p.fix()).toMatchObject({ lat: 51.2, lon: 3.2, heading: null, speed: 0 });
    p.play({ do: 'off' });
    expect(p.fix()).toBeNull();
  });
  it('travels at its speed, the right way, and stops at the end', () => {
    const t = player();
    t.p.play({ do: 'route', name: 'r', line: NORTH });
    t.p.play({ do: 'speed', kmh: 36 });
    t.wait(60);
    expect(metres([51, 3], [t.at().lat, t.at().lon])).toBeCloseTo(600, 0);
    expect(t.at().heading).toBeCloseTo(0);
    expect(t.at().speed).toBeCloseTo(10);
    t.wait(60);
    expect(t.at().heading).toBeCloseTo(90, 0);
    t.wait(1e5);
    expect(t.at()).toMatchObject({ lat: 51.01, lon: 3.02, speed: 0, heading: null });
    t.p.play({ do: 'go' });
    expect(t.at()).toMatchObject({ lat: 51, lon: 3 });
  });
  it('holds its place when it pauses, changes speed or loses signal', () => {
    const t = player();
    t.p.play({ do: 'route', name: 'r', line: NORTH });
    t.p.play({ do: 'speed', kmh: 36 });
    t.wait(10); t.p.play({ do: 'pause' }); t.wait(500);
    expect(t.p.state()!.at).toBeCloseTo(100);
    expect(t.at().speed).toBe(0);
    t.p.play({ do: 'go' }); t.wait(10); t.p.play({ do: 'speed', kmh: 72 }); t.wait(10);
    expect(metres([51, 3], [t.at().lat, t.at().lon])).toBeCloseTo(400, 0);
    t.p.play({ do: 'signal', on: false });
    expect(t.p.fix()).toEqual({ lost: true });
    t.p.play({ do: 'signal', on: true }); t.p.play({ do: 'jump', to: 1e9 });
    expect(t.at()).toMatchObject({ lat: 51.01, lon: 3.02 });
  });
  it('takes no nonsense', () => {
    const { p } = player();
    for (const line of [[], [[51, 3]], [[51, 3], [99, 3]], [[51, 3], [NaN, 3]], [[51, 3], [51, 3]]] as Spot[][]) expect(() => p.play({ do: 'route', name: 'x', line })).toThrow();
    expect(p.fix()).toBeNull();
  });
  it('reads the track of a GPX file, else its route', () => {
    expect(readGpx('<gpx><trk><name>Gent &amp; back</name><!-- <trkpt lat="1" lon="1"/> --><trkseg><trkpt lat="51.0" lon="3.7"><ele>4</ele></trkpt><trkpt lon=\'3.8\' lat=\'51.1\'/></trkseg></trk></gpx>')?.line).toEqual([[51, 3.7], [51.1, 3.8]]);
    expect(readGpx('<rte><rtept lat="1" lon="2"/><rtept lat="1" lon="3"/></rte>')?.line).toHaveLength(2);
    expect([readGpx('<gpx><wpt lat="1" lon="2"/></gpx>'), readGpx('hello')]).toEqual([null, null]);
  });
  it('reads a point as a map gives it', () => {
    expect([readSpot('51.2093, 3.2247'), readSpot('(-33.8 151.2)'), readSpot('95, 3'), readSpot('Brugge')]).toEqual([[51.2093, 3.2247], [-33.8, 151.2], null, null]);
  });
});
