// What an effect or a material for Godot may hold: only what is seen. Godot runs a script in a scene as soon as it opens it, so a copy that
// came from somewhere else is read here first, as text. This starts nothing.
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, extname, join, posix } from 'node:path';

const TEXT = /\.(?:tscn|tres|gdshader|gdshaderinc)$/i, SHADER = /\.gdshader(?:inc)?$/i;
/** The kinds of file that can come along. The last ones are words for a person, like a licence. */
const MAY = /\.(?:tscn|tres|gdshader|gdshaderinc|png|jpe?g|webp|svg|exr|hdr|glb|md|txt)$/i;
/** What an effect is made of. Nothing here opens a window, reaches the web or calls code of a game. */
const NODES = /^(?:Node|Node[23]D|Marker[23]D|[GC]PUParticles[23]D|GPUParticles(?:Attractor|Collision)\w+3D|(?:Omni|Spot|Directional)Light3D|(?:Point|Directional)Light2D|LightOccluder2D|(?:Multi)?MeshInstance[23]D|(?:Animated)?Sprite[23]D|AnimationPlayer|Decal|FogVolume|Line2D|Polygon2D|Path[23]D|PathFollow[23]D|CanvasGroup|BackBufferCopy|ColorRect|TextureRect|CSG\w+3D|VisibleOnScreenNotifier[23]D)$/;
/** What stands in a file by itself: colours, shapes, pictures and movement. No script, and no scene packed into a scene. */
const THINGS = /^(?:\w*Material(?:3D)?|(?!Camera|External|Viewport)\w*Texture(?:[123]D|2DArray|[23]DRD|Layered)?|Cubemap|\w*Mesh|Shader|ShaderInclude|VisualShader|VisualShaderNode(?!Custom)\w*|Curve(?:2D|3D)?|Gradient|Noise|FastNoiseLite|Animation|AnimationLibrary|SpriteFrames|Image|OccluderPolygon2D)$/;
const TAGS = ['gd_scene', 'gd_resource', 'ext_resource', 'sub_resource', 'resource', 'node', 'editable'];
const ON_NODE = ['name', 'type', 'parent', 'parent_id_path', 'owner', 'owner_uid_path', 'index', 'groups', 'instance', 'unique_id', 'node_paths'];
const MADE = /^(?:SubResource|ExtResource|Vector[234]i?|Color|Transform[23]D|Basis|Quaternion|Rect2i?|AABB|Plane|Projection|NodePath|StringName|Packed\w+Array|RID)$/;
/** What a movement can change. The kind that is left out calls code. */
const TRACKS = ['value', 'position_3d', 'rotation_3d', 'scale_3d', 'blend_shape', 'bezier', 'animation'];
/** More dots than this at once, and a game stands still. */
const MOST_DOTS = 100_000;

/** Where a file of the copy points to from inside another one. Null when that is outside the copy. */
const beside = (file, path) => { const to = posix.normalize(posix.join(posix.dirname(file), path)); return path.includes('\\') || /^(?:\/|\w+:)/.test(path) || to.startsWith('../') || to === '..' ? null : to; };
const bare = code => code.replace(/\/\*[^]*?\*\/|\/\/[^\n]*/g, ' ');

/** This keeps a mistake from standing a computer still. It is no lock: a heavy shader is always possible. */
const endless = code => /\b(?:while|do)\b|\bfor\s*\([^;)]*;\s*;/.test(bare(code)) || bare(code).includes('##');

class Unread extends Error {}
/**
 * Reads the text form of a scene or a resource the way Godot does, and only the part of it that Godot writes itself. Whatever is spelled in
 * another way is refused: a looser look would pass what Godot then reads as something else. `tag` and `set` hear what is in it.
 */
function readText(text, { tag, set, string }) {
  let at = 0;
  const no = () => { throw new Unread('has something in it that can’t be read here'); };
  const eat = re => { re.lastIndex = at; const m = re.exec(text); if (m) at = re.lastIndex; return m; };
  const space = () => eat(/[ \t\r\n]*/y), need = re => eat(re) ?? no();
  const quoted = () => {
    const [raw] = need(/"(?:[^"\\]+|\\[^])*"/y);
    if (/\\[uU]/.test(raw.replaceAll('\\\\', ''))) throw new Unread('has letters written as numbers in it');
    // Godot takes a letter it doesn't know after a \ as that letter itself
    const said = raw.slice(1, -1).replace(/\\([^])/g, (_, c) => ({ n: '\n', t: '\t', r: '\r', b: '\b', f: '\f' })[c] ?? c);
    string(said);
    return said;
  };
  const list = (end, one) => { for (space(); !eat(end); space()) { one(); space(); if (!eat(/,/y)) { need(end); return; } } };
  const value = (deep = 0) => {
    if (deep > 40) no();
    space();
    if (text[at] === '"') return quoted();
    if (eat(/&(?=")/y)) return quoted();
    if (eat(/\[/y)) { list(/\]/y, () => value(deep + 1)); return null; }
    if (eat(/\{/y)) { list(/\}/y, () => { value(deep + 1); space(); need(/:/y); value(deep + 1); }); return null; }
    const number = eat(/-?(?:inf|nan|\d+(?:\.\d*)?(?:e[-+]?\d+)?)(?![\w.])/y);
    if (number) return Number(number[0].replace('inf', 'Infinity'));
    const [word] = need(/[A-Za-z_]\w*/y);
    if (['true', 'false', 'null', 'inf', 'inf_neg', 'nan'].includes(word)) return null;
    if (/^(?:Object|Resource)$/.test(word)) throw new Unread(ADDRESS);
    if (/^(?:Array|Dictionary)$/.test(word)) {
      if (eat(/\[/y)) list(/\]/y, () => { if (!eat(/\w+(?=[ ,\]])/y)) value(deep + 1); });
    } else if (!MADE.test(word)) no();
    need(/\(/y);
    list(/\)/y, () => value(deep + 1));
    return null;
  };
  for (;;) {
    while (eat(/[ \t\r\n]+|;[^\n]*/y));
    if (at >= text.length) return;
    if (eat(/\[/y)) {
      const [name] = need(/[a-z_]+/y), has = new Map();
      while (!eat(/[ \t]*\]/y)) {
        const [, key] = need(/[ \t]+([a-z_]+)=/y);
        if (has.has(key)) no();
        const start = at, v = value();
        has.set(key, { v, raw: text.slice(start, at) });
      }
      tag(name, has);
    } else {
      const key = text[at] === '"' ? quoted() : need(/[\w/:.-]+/y)[0];
      need(/[ \t]*=/y);
      set(key, value());
    }
  }
}
const ADDRESS = 'names a file by its whole address, and that is not there in another game. Copy it with film.mjs copy';
const SCRIPT = 'has a script. An effect or a material can only hold what is seen', CALLS = 'calls code of a game. An effect or a material can only hold what is seen';
const ENDLESS = 'has a shader with while, do or a for without an end, and that can keep a computer busy. Use for, with a fixed number of rounds';

/** What is wrong with one text file of a copy, in words that say how to repair it, or null. `files`: all there are. */
export function wrongIn(file, text, files) {
  const no = why => `${file} ${why}`, named = to => files.includes(to), stop = why => { throw new Unread(why); };
  if (text.includes('\0')) return no('is not saved as text');
  if (SHADER.test(file)) {
    if (endless(text)) return no(ENDLESS);
    for (const [line, path] of text.matchAll(/^[^\S\n]*#\s*include\b[^\S\n]*"?([^"\n]*)"?.*$/gm)) if (!path || !named(beside(file, path) ?? '')) return no(`takes in a file that is not in the copy: ${line.trim()}`);
    return null;
  }
  const thing = type => { if (/script/i.test(type)) stop(SCRIPT); if (!THINGS.test(type)) stop(`has a ${type || 'thing without a name'} in it, and that can’t come along`); };
  try {
    readText(text, {
      string: s => { if (/script\b/i.test(s)) stop(SCRIPT); if (/\w:\/\//.test(s)) stop(ADDRESS); },
      tag: (name, has) => {
        const type = has.get('type')?.v;
        if (name === 'connection') stop(CALLS);
        if (!TAGS.includes(name) || (has.has('type') && typeof type !== 'string')) stop('has something in it that can’t be read here');
        if (name === 'gd_resource' || name === 'sub_resource') thing(type ?? '');
        if (name === 'ext_resource') {
          const path = has.get('path')?.v;
          if (typeof path !== 'string' || !named(beside(file, path) ?? '')) stop(`names a file that is not in the copy: ${path ?? 'without a path'}`);
          if (type !== 'PackedScene') thing(type ?? '');
        }
        if (name === 'node') {
          const odd = [...has.keys()].find(k => !ON_NODE.includes(k));
          if (odd || (has.has('instance') && !/^ExtResource\(/.test(has.get('instance').raw))) stop('has something in it that can’t be read here');
          if (type !== undefined && !NODES.test(type)) stop(`has a ${type}. An effect can only hold what is seen: particles, lights, shapes, pictures and what moves them`);
        }
      },
      set: (key, v) => {
        if (/script/i.test(key)) stop(SCRIPT);
        if (/^tracks\/\d+\/type$/.test(key) && !TRACKS.includes(v)) stop(CALLS);
        if (/(?:^|\/)(?:code|expression)$/.test(key) && typeof v === 'string') {
          if (endless(v)) stop(ENDLESS);
          if (/#\s*include\b/.test(v)) stop('has a shader that takes in another file. Put that shader in a .gdshader file of its own');
        }
        if ((key === 'amount' || key === 'instance_count') && !(v <= MOST_DOTS)) stop(`has ${v} dots at once. At most ${MOST_DOTS}, and a phone wants far fewer`);
      },
    });
  } catch (e) { if (e instanceof Unread) return no(e.message); throw e; }
  return null;
}

/** What is wrong with a copy as a whole, or null. `main`: the file that is the effect (.tscn) or the material (.tres). */
export function wrongWith(folder, files, main, kind) {
  if (!files.includes(main) || !(kind === 'effect' ? /\.tscn$/i : /\.tres$/i).test(main)) return `"main" has to name ${kind === 'effect' ? 'the scene (.tscn) that is the effect' : 'the material (.tres)'}`;
  const odd = files.find(f => !MAY.test(f));
  if (odd) return `${odd} can’t come along with an effect or a material`;
  for (const f of files.filter(x => TEXT.test(x))) {
    const wrong = wrongIn(f, readFileSync(join(folder, f), 'utf8'), files);
    if (wrong) return wrong;
  }
  if (kind === 'material' && !/^\[gd_resource type="\w*Material(?:3D)?"/.test(readFileSync(join(folder, main), 'utf8'))) return `${main} is not a material`;
  return null;
}

/**
 * Takes an effect or a material out of a game, with every file it needs, so that it works in another one. Godot remembers the whole address
 * of each file, and that address isn't there in the next game: here they all come to stand beside each other. Gives back the names.
 */
export function copyOut(game, from, to) {
  const names = new Map(), out = [], queue = [];
  const place = path => {
    const at = posix.normalize(path.replace(/^res:\/\//, ''));
    if (at.startsWith('../') || /^(?:\/|\w+:)/.test(at)) throw Error(`${path} is outside the game.`);
    if (!names.has(at)) {
      if (!existsSync(join(game, at)) || !statSync(join(game, at)).isFile()) throw Error(`${path} is not there.`);
      if (!MAY.test(at)) throw Error(`It needs ${path}, and that can’t come along. ${/\.(?:gd|cs)$/i.test(at) ? 'An effect or a material can only hold what is seen, so take the script off first, in a copy.' : /\.(?:res|scn)$/i.test(at) ? 'Have Godot save it as text first (.tres or .tscn), in a copy.' : ''}`.trim());
      const end = extname(at).toLowerCase(), base = basename(at, extname(at)).replace(/[^\w.-]+/g, '-').replace(/^[.-]+/, '') || 'file';
      let name = base + end;
      for (let i = 2; out.some(n => n.toLowerCase() === name.toLowerCase()); i++) name = `${base}-${i}${end}`;
      names.set(at, name); out.push(name); queue.push(at);
    }
    return names.get(at);
  };
  const main = place(from), texts = new Map();
  for (let at; (at = queue.shift());) {
    if (!TEXT.test(at)) continue;
    const text = readFileSync(join(game, at), 'utf8'), near = path => place(/^\w+:\/\//.test(path) ? path : posix.join(posix.dirname(at), path));
    texts.set(at, SHADER.test(at) ? text.replace(/^([^\S\n]*#\s*include\s*")([^"\n]+)"/gm, (_, a, path) => `${a}${near(path)}"`)
      : text.replace(/^\[ext_resource\b[^\n]*\]/gm, line => line.replace(/ uid="[^"]*"/, '').replace(/ path="([^"]*)"/, (_, path) => ` path="${near(path)}"`)).replace(/^(\[gd_(?:scene|resource)\b[^\n]*?) uid="[^"]*"/, '$1'));
  }
  mkdirSync(to, { recursive: true });
  for (const [at, name] of names) if (texts.has(at)) writeFileSync(join(to, name), texts.get(at)); else copyFileSync(join(game, at), join(to, name));
  return { main, files: out };
}
