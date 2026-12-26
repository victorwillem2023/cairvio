#!/usr/bin/env node
// Checks a baked painted .glb in real Blender (headless) and real Godot (--headless --import).
// Prints every material and the pixel size of Base Color, Roughness, Metallic, and Normal textures.
// Exits with a non-zero error code if Blender or Godot is missing or if any texture is missing.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';

const isFile = (f) => { try { return statSync(f).isFile(); } catch { return false; } };
const envOf = (key) => Object.entries(process.env).find(([k]) => k.toLowerCase() === key.toLowerCase())?.[1]?.trim() || null;

function onPath(names) {
  const raw = envOf('PATH');
  if (!raw) return null;
  const exts = process.platform === 'win32' ? ['.exe', '.cmd', '.bat'] : [''];
  for (const name of names) {
    for (const part of raw.split(delimiter)) {
      const dir = part.trim().replace(/^"+|"+$/g, '');
      if (!dir) continue;
      for (const ext of name.includes('.') ? [''] : exts) {
        const full = join(dir, name + ext);
        if (isFile(full)) return full;
      }
    }
  }
  return null;
}

function newestExe(base, exeName) {
  if (!existsSync(base)) return null;
  if (isFile(join(base, exeName))) return join(base, exeName);
  let dirs;
  try { dirs = readdirSync(base, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name); } catch { return null; }
  dirs.sort((a, b) => b.localeCompare(a, 'en', { numeric: true }));
  for (const d of dirs) if (isFile(join(base, d, exeName))) return join(base, d, exeName);
  return null;
}

function findBlender() {
  const via = onPath(['blender']);
  if (via) return via;
  if (process.platform === 'win32') {
    for (const key of ['ProgramFiles', 'ProgramFiles(x86)']) {
      const root = envOf(key), found = root ? newestExe(join(root, 'Blender Foundation'), 'blender.exe') : null;
      if (found) return found;
    }
    const local = envOf('LOCALAPPDATA');
    return local ? newestExe(join(local, 'Programs', 'Blender Foundation'), 'blender.exe') : null;
  }
  if (process.platform === 'darwin') return isFile('/Applications/Blender.app/Contents/MacOS/Blender') ? '/Applications/Blender.app/Contents/MacOS/Blender' : null;
  return ['/usr/bin/blender', '/usr/local/bin/blender', '/snap/bin/blender'].find(isFile) ?? null;
}

function findGodot() {
  const via = onPath(process.platform === 'win32' ? ['godot_console', 'godot4', 'godot'] : ['godot4', 'godot']);
  if (via) return via;
  if (process.platform === 'win32') {
    const places = [
      envOf('LOCALAPPDATA') && join(envOf('LOCALAPPDATA'), 'Microsoft', 'WinGet', 'Links', 'godot_console.exe'),
      envOf('LOCALAPPDATA') && join(envOf('LOCALAPPDATA'), 'Microsoft', 'WinGet', 'Links', 'godot.exe'),
      envOf('ProgramFiles') && join(envOf('ProgramFiles'), 'Godot', 'Godot_console.exe'),
      envOf('ProgramFiles') && join(envOf('ProgramFiles'), 'Godot', 'Godot.exe'),
      envOf('USERPROFILE') && join(envOf('USERPROFILE'), 'Godot', 'Godot.exe'),
    ].filter(Boolean);
    return places.find(isFile) ?? null;
  }
  if (process.platform === 'darwin') return isFile('/Applications/Godot.app/Contents/MacOS/Godot') ? '/Applications/Godot.app/Contents/MacOS/Godot' : null;
  return ['/usr/bin/godot4', '/usr/bin/godot', '/usr/local/bin/godot'].find(isFile) ?? null;
}

const BLENDER_PY = `
import sys, bpy

def find_image(socket, seen=None):
    if seen is None: seen = set()
    if not socket or not socket.is_linked: return None
    for link in socket.links:
        node = link.from_node
        if node in seen: continue
        seen.add(node)
        if node.type == 'TEX_IMAGE' and node.image:
            return node.image
        for inp in node.inputs:
            img = find_image(inp, seen)
            if img: return img
    return None

args = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=args[0])

mats = []
for obj in bpy.context.scene.objects:
    if obj.type == 'MESH':
        for slot in obj.material_slots:
            if slot.material and slot.material not in mats:
                mats.append(slot.material)

if not mats:
    print('BLENDER_ERROR: no materials found')
    sys.exit(2)

missing = 0
for mat in mats:
    print(f'Material: {mat.name}')
    bsdf = next((n for n in (mat.node_tree.nodes if mat.node_tree else []) if n.type == 'BSDF_PRINCIPLED'), None)
    if not bsdf:
        print('  Principled BSDF: MISSING')
        missing += 4
        continue
    for sock_name in ['Base Color', 'Roughness', 'Metallic', 'Normal']:
        img = find_image(bsdf.inputs.get(sock_name))
        if img and img.size[0] > 0 and img.size[1] > 0:
            print(f'  {sock_name}: {img.name} ({img.size[0]}x{img.size[1]})')
        else:
            print(f'  {sock_name}: MISSING')
            missing += 1

sys.exit(1 if missing else 0)
`;

const GODOT_GD = `extends SceneTree

func _init():
	var packed = ResourceLoader.load("res://model.glb")
	if packed == null:
		printerr("GODOT_ERROR: could not load res://model.glb")
		quit(2)
		return
	var root = packed.instantiate()
	var mats = []
	_collect(root, mats)
	if mats.is_empty():
		printerr("GODOT_ERROR: no materials found")
		root.free()
		quit(2)
		return
	var missing = 0
	for m in mats:
		print("Material: " + (m.resource_name if m.resource_name != "" else "(unnamed)"))
		if not (m is BaseMaterial3D):
			print("  Non-BaseMaterial3D: " + m.get_class())
			missing += 4
			continue
		missing += _slot("Base Color (albedo_texture)", m.albedo_texture)
		missing += _slot("Roughness (roughness_texture)", m.roughness_texture)
		missing += _slot("Metallic (metallic_texture)", m.metallic_texture)
		missing += _slot("Normal (normal_texture)", m.normal_texture if m.normal_enabled else null)
	root.free()
	quit(1 if missing > 0 else 0)

func _collect(node, out):
	if node is MeshInstance3D and node.mesh != null:
		for i in range(node.mesh.get_surface_count()):
			var m = node.get_active_material(i)
			if m != null and not out.has(m):
				out.append(m)
	for child in node.get_children():
		_collect(child, out)

func _slot(label, tex):
	if tex != null and tex.get_width() > 0 and tex.get_height() > 0:
		print("  " + label + ": " + str(tex.get_width()) + "x" + str(tex.get_height()))
		return 0
	print("  " + label + ": MISSING")
	return 1
`;

function main() {
  const input = process.argv[2];
  if (!input) { console.error('Usage: node app/beside/painted-check.mjs <path-to-painted.glb>'); process.exit(2); }
  const glb = resolve(input);
  if (!existsSync(glb)) { console.error(`File not found: ${glb}`); process.exit(2); }

  const blender = findBlender();
  const godot = findGodot();
  let failed = false;
  const stage = mkdtempSync(join(tmpdir(), 'cairvio-painted-check-'));

  try {
    console.log(`Checking: ${glb}`);
    if (!blender) {
      console.error('Blender: NOT FOUND on this computer.');
      failed = true;
    } else {
      console.log(`\n[Blender] ${blender}`);
      const py = join(stage, 'inspect.py');
      writeFileSync(py, BLENDER_PY);
      try {
        const out = execFileSync(blender, ['-b', '--factory-startup', '--python-exit-code', '1', '--python', py, '--', glb], { encoding: 'utf8', windowsHide: true, timeout: 120_000, maxBuffer: 16 << 20, stdio: ['ignore', 'pipe', 'pipe'] });
        const lines = out.split(/\r?\n/).filter((line) => /^(Material:|  [A-Z]|BLENDER_ERROR:)/.test(line));
        for (const line of lines) console.log(line);
        if (!lines.some((line) => line.startsWith('Material:'))) {
          console.error('Blender check failed: no materials were inspected.');
          failed = true;
        }
      } catch (e) {
        const out = String(e.stdout ?? '');
        for (const line of out.split(/\r?\n/)) if (/^(Material:|  [A-Z]|BLENDER_ERROR:)/.test(line)) console.log(line);
        console.error(`Blender check failed (exit ${e.status ?? 1}).`);
        failed = true;
      }
    }

    if (!godot) {
      console.error('\nGodot: NOT FOUND on this computer.');
      failed = true;
    } else {
      console.log(`\n[Godot] ${godot}`);
      const proj = join(stage, 'godot-proj'), home = join(stage, 'godot-home');
      mkdirSync(proj, { recursive: true });
      mkdirSync(home, { recursive: true });
      const godotEnv = { ...process.env, APPDATA: home, LOCALAPPDATA: home, XDG_DATA_HOME: home, XDG_CONFIG_HOME: home };
      writeFileSync(join(proj, 'project.godot'), 'config_version=5\n\n[application]\nconfig/name="painted-check"\n');
      writeFileSync(join(proj, 'check.gd'), GODOT_GD);
      copyFileSync(glb, join(proj, 'model.glb'));
      try {
        execFileSync(godot, ['--headless', '--path', proj, '--import'], { encoding: 'utf8', env: godotEnv, windowsHide: true, timeout: 120_000, maxBuffer: 16 << 20, stdio: ['ignore', 'pipe', 'pipe'] });
      } catch (e) {
        console.error('Godot --import output:', String(e.stderr ?? e.stdout ?? e.message).trim().slice(0, 600));
        failed = true;
      }
      try {
        const out = execFileSync(godot, ['--headless', '--path', proj, '--script', 'res://check.gd'], { encoding: 'utf8', env: godotEnv, windowsHide: true, timeout: 120_000, maxBuffer: 16 << 20, stdio: ['ignore', 'pipe', 'pipe'] });
        const lines = out.split(/\r?\n/).filter((line) => /^(Material:|  [A-Z]|GODOT_ERROR:)/.test(line));
        for (const line of lines) console.log(line);
        if (!lines.some((line) => line.startsWith('Material:'))) {
          console.error('Godot check failed: no materials were inspected.');
          failed = true;
        }
      } catch (e) {
        const out = `${String(e.stdout ?? '')}\n${String(e.stderr ?? '')}`;
        for (const line of out.split(/\r?\n/)) if (/^(Material:|  [A-Z]|GODOT_ERROR:)/.test(line)) console.log(line);
        console.error(`Godot check failed (exit ${e.status ?? 1}).`);
        failed = true;
      }
    }
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }

  if (failed) process.exit(1);
  console.log('\nOK: every material has base colour, roughness, metallic, and normal textures in both Blender and Godot.');
}

main();
