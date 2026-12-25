// What an effect or a material for Godot may hold: only what is seen. Godot runs a script in a scene as soon as it opens it, so a copy that
// came from somewhere else is read here first, as text. This starts nothing. Everything goes by lists of what is allowed: what isn't on one is
// refused, because what Godot does with an unknown word is not known here either.
import { existsSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { basename, extname, isAbsolute, join, posix, relative, sep } from 'node:path';
import { NAMES } from './names.mjs';

const TEXT = /\.(?:tscn|tres|gdshader|gdshaderinc)$/i, SHADER = /\.gdshader(?:inc)?$/i;
/** The kinds of file that can come along. The last ones are words for a person, like a licence. */
const MAY = /\.(?:tscn|tres|gdshader|gdshaderinc|png|jpe?g|webp|exr|hdr|glb|md|txt)$/i;
/** What an effect is made of. Nothing here opens a window, reaches the web or calls code of a game. */
const NODES = /^(?:Node|Node[23]D|Marker[23]D|[GC]PUParticles[23]D|GPUParticles(?:Attractor|Collision)\w+3D|(?:Omni|Spot|Directional)Light3D|(?:Point|Directional)Light2D|LightOccluder2D|(?:Multi)?MeshInstance[23]D|(?:Animated)?Sprite[23]D|AnimationPlayer|Decal|FogVolume|Line2D|Polygon2D|Path[23]D|PathFollow[23]D|CanvasGroup|BackBufferCopy|ColorRect|TextureRect|CSG\w+3D|VisibleOnScreenNotifier[23]D)$/;
/** What stands in a file by itself: colours, shapes, pictures and movement. No script, no scene packed into a scene, and nothing that reads another file. */
const THINGS = ('StandardMaterial3D ORMMaterial3D ShaderMaterial CanvasItemMaterial FogMaterial ParticleProcessMaterial GradientTexture1D GradientTexture2D NoiseTexture2D NoiseTexture3D CurveTexture '
  + 'CurveXYZTexture ImageTexture ImageTexture3D AtlasTexture CanvasTexture AnimatedTexture PortableCompressedTexture2D Texture2DArray Cubemap ArrayMesh MultiMesh BoxMesh CapsuleMesh CylinderMesh PlaneMesh '
  + 'PointMesh PrismMesh QuadMesh RibbonTrailMesh SphereMesh TorusMesh TubeTrailMesh Shader Curve Curve2D Curve3D Gradient FastNoiseLite Animation AnimationLibrary SpriteFrames Image Skin OccluderPolygon2D').split(' ');
/** What can come from another file of the copy. */
const FROM_FILE = [...THINGS, 'PackedScene', 'Texture', 'Texture2D', 'CompressedTexture2D', 'Texture3D', 'Material', 'Mesh', 'ShaderInclude'];
/** What each kind of line can say about itself. */
const TAGS = {
  gd_scene: ['load_steps', 'format'], gd_resource: ['type', 'load_steps', 'format'], ext_resource: ['type', 'path', 'id'], sub_resource: ['type', 'id'], resource: [], editable: ['path'],
  node: ['name', 'type', 'parent', 'parent_id_path', 'owner', 'owner_uid_path', 'index', 'instance', 'unique_id'],
};
/** Names with a number or a word of the person's own in them. */
const NUMBERED = /^(?:shader_parameter\/\w+|instance_shader_parameters\/\w+|surface_material_override\/\d+|surface_\d+\/(?:name|material)|blend_shapes\/[\w .-]+|frame_\d+\/(?:texture|duration)|point_\d+\/(?:position|in|out|tilt|left_tangent|right_tangent|left_mode|right_mode)|libraries(?:\/[\w .-]*)?|next\/[\w .-]+|bind\/\d+\/(?:name|bone|pose)|metadata\/_edit_\w+)$/;
const TRACK = /^tracks\/\d+\/(type|imported|enabled|path|interp|loop_wrap|keys)$/;
/** Values that are the way to another node. */
const WAYS = ['root_node', 'root_motion_track', 'skeleton', 'sub_emitter', 'path_node', 'visibility_parent'];
/** A movement can't change how many dots there are, or what moves. */
const STILL = [...WAYS, 'amount', 'instance_count', 'code', 'libraries', 'autoplay', '_data'], PIECES = /^(?:[xyzwrgbahsv]|r8|g8|b8|a8|position|size|end|origin|basis)$/;
const MADE = /^(?:SubResource|ExtResource|Vector[234]i?|Color|Transform[23]D|Basis|Quaternion|Rect2i?|AABB|Plane|Projection|NodePath|StringName|Packed\w+Array|RID)$/;
/** What a movement can change. The kind that is left out calls code. */
const TRACKS = ['value', 'position_3d', 'rotation_3d', 'scale_3d', 'blend_shape', 'bezier', 'animation'];
/** More dots than this at once, and a game stands still. */
const MOST_DOTS = 100_000;

/** Where a file of the copy points to from inside another one. Null when that is outside the copy. */
const beside = (file, path) => { const to = posix.normalize(posix.join(posix.dirname(file), path)); return path.includes('\\') || /^(?:\/|\w+:)/.test(path) || to.startsWith('../') || to === '..' ? null : to; };
const bare = code => code.replace(/\/\*[^]*?\*\/|\/\/[^\n]*/g, ' ');

/** This keeps a mistake from standing a computer still. It is no lock: a heavy shader is always possible. */
const endless = code => /\b(?:while|do)\b|\bfor\s*\([^;)]*;\s*;/.test(bare(code));
const ORDER = /^[ \t]*#(?:include[ \t]+"([^"\n]*)"|(?:define|undef|ifdef|ifndef|if|elif|else|endif)\b[^#\n]*)[ \t\r]*$/;
/**
 * What is wrong with the code of a shader, or null. Godot opens whatever #include names, also a script, and then runs it. So every # has to be one
 * of the orders above on a line of its own, or a colour in a note. That holds in notes too: nobody has to know here where Godot thinks one ends.
 */
function wrongCode(code, named) {
  if (endless(code)) return ENDLESS;
  for (const line of code.split('\n')) {
    if (!line.includes('#')) continue;
    const order = ORDER.exec(line);
    if (!order) { if (/#(?![\da-f]{3,8}(?![\w/]))/i.test(line)) return `has a # in a shader that can’t be read here: ${line.trim().slice(0, 80)}`; continue; }
    if (order[1] === undefined) continue;
    if (!named) return 'has a shader that takes in another file. Put that shader in a .gdshader file of its own';
    if (!/\.gdshaderinc$/.test(order[1]) || !named(order[1])) return `takes in a file that is not in the copy: ${line.trim()}`;
  }
  return null;
}

/** What else a 3D model may use. Others can bring in a body that pushes things, or a movement of something else. */
const MODEL_USES = /^(?:KHR_(?:materials_\w+|texture_\w+|lights_punctual|mesh_quantization)|EXT_(?:texture_webp|mesh_gpu_instancing))$/;
/** Godot makes something that pushes, drives or guides out of a shape whose name ends like this. */
const MADE_INTO = /\$(?:col|convcol|rigid|navmesh|vehicle|wheel|occ)|[-_](?:col|convcol|colonly|convcolonly|rigid|navmesh|vehicle|wheel|occ|occonly)$/i;
/** What is wrong with a 3D model, or null. It can name pictures anywhere on the computer, and Godot then copies those into the game. */
function wrongModel(bytes) {
  const no = 'is a 3D model that can’t be read here', size = bytes.length > 20 ? bytes.readUInt32LE(12) : 0;
  if (!size || bytes.toString('latin1', 0, 4) !== 'glTF' || bytes.readUInt32LE(4) !== 2 || bytes.toString('latin1', 16, 20) !== 'JSON' || 20 + size > bytes.length) return no;
  const text = bytes.toString('utf8', 20, 20 + size).replace(/[\0 ]+$/, '');
  let all;
  try { all = JSON.parse(text); } catch { return no; }
  if (/\\u/i.test(text)) return no;
  // looked for in the text itself: of two with the same name JSON shows only the last
  for (const [, uri] of text.matchAll(/"uri"\s*:\s*("(?:[^"\\]|\\.)*"|)/g)) if (!/^"data:(?:image\/(?:png|jpeg|webp)|application\/(?:octet-stream|gltf-buffer));base64,[\w+/=]*"$/.test(uri)) return 'is a 3D model that names a file outside itself. Save it with its pictures in it';
  for (const { name } of Array.isArray(all?.images) ? all.images.map(i => i ?? {}) : []) if (name !== undefined && (typeof name !== 'string' || /[\\/:]|\.\./.test(name))) return 'is a 3D model with a picture whose name is an address';
  const uses = v => (v && typeof v === 'object' ? Object.entries(v).flatMap(([k, x]) => [...(k === 'extensions' && x && typeof x === 'object' ? Object.keys(x) : []), ...uses(x)]) : []);
  const other = [...uses(all), ...[all?.extensionsUsed ?? []].flat()].find(x => !MODEL_USES.test(x));
  if (other !== undefined) return `is a 3D model that uses ${String(other).slice(0, 40)}, and that isn’t known to be only something seen. Save it without`;
  if (/"cameras?"\s*:/.test(text)) return 'is a 3D model with a camera in it, and that could take over the view of a game. Save it without';
  for (const { name } of [all?.nodes ?? [], all?.meshes ?? []].flat().map(x => x ?? {})) if (MADE_INTO.test(String(name ?? '').replace(/[.:@/"%]/g, '_').replace(/[\d_\0- ]+$/, ''))) return `is a 3D model with a part named ${String(name).slice(0, 40)}, and Godot makes something out of that name that pushes or guides. Give it another name`;
  return null;
}

class Unread extends Error {}
/**
 * Reads the text form of a scene or a resource the way Godot does, and only the part of it that Godot writes itself. Whatever is spelled in
 * another way is refused: a looser look would pass what Godot then reads as something else. `tag` and `set` hear what is in it, with the plain
 * `strings` and the `paths` to a node that stand in that value.
 */
function readText(text, { tag, set }) {
  let at = 0, strings = [], paths = [];
  const no = () => { throw new Unread('has something in it that can’t be read here'); };
  const eat = re => { re.lastIndex = at; const m = re.exec(text); if (m) at = re.lastIndex; return m; };
  const space = () => eat(/[ \t\r\n]*/y), need = re => eat(re) ?? no();
  const quoted = () => {
    const [raw] = need(/"(?:[^"\\]+|\\[^])*"/y);
    if (/\\[uU]/.test(raw.replaceAll('\\\\', ''))) throw new Unread('has letters written as numbers in it');
    // Godot takes a letter it doesn't know after a \ as that letter itself
    const said = raw.slice(1, -1).replace(/\\([^])/g, (_, c) => ({ n: '\n', t: '\t', r: '\r', b: '\b', f: '\f' })[c] ?? c);
    strings.push(said);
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
    if (word === 'NodePath') { space(); if (text[at] === '"') { quoted(); paths.push(strings.pop()); space(); } need(/\)/y); return null; }
    list(/\)/y, () => value(deep + 1));
    return null;
  };
  for (;;) {
    while (eat(/[ \t\r\n]+|;[^\n]*/y));
    if (at >= text.length) return;
    if (eat(/\[/y)) {
      const [name] = need(/[a-z_]+/y), has = new Map();
      strings = []; paths = [];
      while (!eat(/[ \t]*\]/y)) {
        const [, key] = need(/[ \t]+([a-z_]+)=/y);
        if (has.has(key)) no();
        const start = at, v = value();
        has.set(key, { v, raw: text.slice(start, at) });
      }
      tag(name, has, strings, paths);
    } else {
      const key = text[at] === '"' ? quoted() : need(/[\w/:.-]+/y)[0];
      need(/[ \t]*=/y);
      strings = []; paths = [];
      const start = at, v = value();
      set(key, { v, raw: text.slice(start, at).trim() }, strings, paths);
    }
  }
}
const ADDRESS = 'names a file by its whole address, and that is not there in another game. Copy it with film.mjs copy';
const SCRIPT = 'has a script. An effect or a material can only hold what is seen', CALLS = 'calls code of a game. An effect or a material can only hold what is seen';
const ENDLESS = 'has a shader with while, do or a for without an end, and that can keep a computer busy. Use for, with a fixed number of rounds';

const OUTSIDE = 'names something outside itself, and an effect can only reach its own parts';

/** What is wrong with one text file of a copy, in words that say how to repair it, or null. `files`: all there are. */
export function wrongIn(file, text, files) {
  const no = why => `${file} ${why}`, stop = why => { throw new Unread(why); }, odd = () => stop('has something in it that can’t be read here');
  const named = path => files.includes(beside(file, path) ?? '');
  // Godot drops the mark U+FEFF at the start of a text and it stays here, so what stands behind it would be read in two ways
  if (/[\0\uFEFF]/.test(text)) return no('is not saved as plain text');
  if (SHADER.test(file)) { const wrong = wrongCode(text, named); return wrong && no(wrong); }
  const thing = (type, from) => { if (/script/i.test(type)) stop(SCRIPT); if (!from.includes(type)) stop(`has a ${type || 'thing without a name'} in it, and that can’t come along`); };
  const plain = all => {
    for (const s of all) {
      if (/script\b/i.test(s)) stop(SCRIPT);
      if (/\w:\/\//.test(s)) stop(ADDRESS);
      if (/^[\s]*[\\/]|^[\s]*[a-z]:|(?:^|[\\/])\.\.(?:[\\/:]|$)/i.test(s)) stop(OUTSIDE);
    }
  };
  /** `up`: how many steps a way may climb from here. Only one, below the first node: Godot can put a node higher than its file says. */
  let of = '', up = 0, first = true, dots = 0;
  const inside = path => {
    const [way, ...values] = path.split(':'), steps = way.split('/');
    let climbs = 0;
    while (steps[climbs] === '..') climbs++;
    // %Name is looked for in the scene around an effect too
    if (way.startsWith('/') || way.includes('%') || steps.slice(climbs).includes('..') || climbs > up) stop(OUTSIDE);
    return values;
  };
  try {
    readText(text, {
      tag: (name, has, strings, paths) => {
        if (name === 'connection') stop(CALLS);
        if (name === 'node' && has.has('groups')) stop('puts a node in a group, and a game can take it for one of its own. Take it out of the group');
        if (!Object.hasOwn(TAGS, name) || [...has.keys()].some(k => !TAGS[name].includes(k)) || paths.length || (has.has('type') && typeof has.get('type').v !== 'string')) odd();
        const type = has.get('type')?.v, path = has.get('path')?.v;
        if (name === 'ext_resource') {
          if (typeof path !== 'string' || !named(path)) stop(`names a file that is not in the copy: ${path ?? 'without a path'}`);
          thing(type ?? '', FROM_FILE);
        }
        plain(strings);
        if (name !== 'node') up = 0;
        if (name === 'gd_resource' || name === 'sub_resource') { of = type ?? ''; thing(of, THINGS); }
        if (name === 'node') {
          of = 'node';
          const its = has.get('name')?.v, above = has.get('parent')?.v;
          if (typeof its !== 'string' || !its || /[/:@%"]|^\.+$/.test(its) || (has.has('instance') && !/^ExtResource\(/.test(has.get('instance').raw))) odd();
          if (type !== undefined && !NODES.test(type)) stop(`has a ${type}. An effect can only hold what is seen: particles, lights, shapes, pictures and what moves them`);
          up = first ? 0 : 1;
          if (first !== !has.has('parent')) odd();
          if (!first && (typeof above !== 'string' || (above !== '.' && above.split('/').some(x => !x || x === '.' || x === '..')))) odd();
          // it moves what stands beside it, and beside the first node that is the game
          if (first && type === 'AnimationPlayer') stop('has an AnimationPlayer as its first node, and that one moves what stands around the effect. Put it under a Node2D or Node3D');
          first = false;
        }
      },
      set: (key, { v, raw }, strings, paths) => {
        const track = of === 'Animation' && TRACK.exec(key)?.[1];
        if (/(?:^|[/_])script(?:$|[/_])/i.test(key)) stop(SCRIPT);
        if (/^tracks\//.test(key) && !track) stop(CALLS);
        if (!track && !NAMES.has(key) && !NUMBERED.test(key)) stop(`sets "${key.slice(0, 60)}", and that isn’t known to be only something seen`);
        if (key === 'code') {
          const wrong = typeof v === 'string' ? wrongCode(v, null) : odd();
          if (wrong) stop(wrong);
          return;
        }
        plain(strings);
        if (track === 'type' && !TRACKS.includes(v)) stop(CALLS);
        if ((track === 'path' || WAYS.includes(key)) && !(raw.startsWith('NodePath(') && paths.length === 1)) odd();
        for (const p of paths) {
          const values = inside(p);
          if (track === 'path' && values.some(x => STILL.includes(x) || !(NAMES.has(x) || PIECES.test(x) || /^(?:shader_parameter|instance_shader_parameters|blend_shapes)\/[\w .-]+$/.test(x)))) stop(`moves "${values.join(':').slice(0, 60)}", and that isn’t known to be only something seen`);
        }
        if (key === 'amount' || key === 'instance_count') { dots += v; if (!(dots <= MOST_DOTS)) stop(`has ${dots} dots at once. At most ${MOST_DOTS}, and a phone wants far fewer`); }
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
  for (const f of files.filter(x => /\.glb$/i.test(x))) {
    const wrong = wrongModel(readFileSync(join(folder, f)));
    if (wrong) return `${f} ${wrong}`;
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
    if (at.includes('\\') || at === '..' || at.startsWith('../') || /^(?:\/|\w+:)/.test(at)) throw Error(`${path} is outside the game.`);
    if (!names.has(at)) {
      if (!existsSync(join(game, at)) || !statSync(join(game, at)).isFile()) throw Error(`${path} is not there.`);
      // a link can lead to a file from anywhere on the computer
      const real = relative(realpathSync(game), realpathSync(join(game, at)));
      if (real === '..' || real.startsWith(`..${sep}`) || isAbsolute(real)) throw Error(`${path} is outside the game.`);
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
  const all = [...names].map(([at, name]) => [join(to, name), texts.has(at) ? Buffer.from(texts.get(at)) : readFileSync(join(game, at))]);
  const other = all.find(([path, bytes]) => existsSync(path) && !(statSync(path).isFile() && readFileSync(path).equals(bytes)));
  if (other) throw Error(`${other[0]} is there already, and is something else. Choose an empty folder.`);
  mkdirSync(to, { recursive: true });
  for (const [path, bytes] of all) writeFileSync(path, bytes);
  return { main, files: out };
}
