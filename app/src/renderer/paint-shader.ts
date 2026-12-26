import { MeshPhysicalMaterial, type IUniform, type MeshStandardMaterial } from 'three';
import type { PaintMaterial } from '../shared/paint';
import { PLACES, RUN } from '../shared/paint-mask';
import { NOISE } from './paint-noise';

/** What all painted surfaces of one model share: how much of each material shows, how old it looks, and how big the grain is. */
export interface PaintUniforms { uAmount: IUniform<number[]>; uAge: IUniform<number[]>; uGrain: IUniform<number> }

const SURF = 'struct Surf{vec3 col;float rough;float metal;float coat;float h;float pool;float soak;};';
const BUMPED = 'vec3 bumped(vec3 pos,vec3 N,float h0,float hx,float hy,float f){ vec3 a=dFdx(pos),b=dFdy(pos),r1=cross(b,N),r2=cross(N,a); float d=dot(a,r1)*f; vec3 g=sign(d)*((hx-h0)*r1+(hy-h0)*r2); return normalize(abs(d)*N-g); }';

/** The code of all materials together, each under its own name, and the one function that lays them over a surface in order. */
export function paintLayers(paints: PaintMaterial[]) {
  const each = paints.map((m, i) => m.glsl.replace('void lay(', `void lay${i}(`)).join('\n'), n = Math.max(1, paints.length);
  const all = paints.map((_, i) => `lay${i}(s,p,n,M[${i}],uAmount[${i}],uAge[${i}]);`).join(' ');
  return `#define GROUND 0.\n${SURF}\nvarying vec4 vPaintA,vPaintB; varying vec3 vO,vON; uniform float uAmount[${n}],uAge[${n}],uGrain; float gRun=0.;\n${NOISE}\n${each}
Surf surf(vec3 p,vec3 n,float M[${PLACES}],vec3 col,float rough,float metal,float coat){ Surf s; s.col=col;s.rough=rough;s.metal=metal;s.coat=coat;s.h=0.;s.pool=0.;s.soak=0.; ${all} return s; }`;
}
function layers(paints: PaintMaterial[]) { return `${paintLayers(paints)}\n${BUMPED}`; }
const READ = `vec3 oN=normalize(vON), pO=vO*uGrain, px=dFdx(pO), py=dFdy(pO); float Mk[${PLACES}]; Mk[0]=vPaintA.x;Mk[1]=vPaintA.y;Mk[2]=vPaintA.z;Mk[3]=vPaintA.w;Mk[4]=vPaintB.x;Mk[5]=vPaintB.y;Mk[6]=vPaintB.z;Mk[7]=vPaintB.w; gRun=Mk[${RUN}];
float any=Mk[0]+Mk[1]+Mk[2]+Mk[3]+Mk[4]+Mk[5]+Mk[6]+Mk[7];
Surf S=surf(pO,oN,Mk,diffuseColor.rgb,roughnessFactor,metalnessFactor,PAINT_COAT); float hx=S.h,hy=S.h;
if(any>.002){ hx=surf(pO+px,oN,Mk,diffuseColor.rgb,roughnessFactor,metalnessFactor,PAINT_COAT).h; hy=surf(pO+py,oN,Mk,diffuseColor.rgb,roughnessFactor,metalnessFactor,PAINT_COAT).h; }
diffuseColor.rgb=S.col; roughnessFactor=clamp(S.rough,.015,1.);`;

/**
 * The material of a model with the paint laid over it. What the model was made of stays underneath: its colour, its pictures, how rough
 * and how much metal it is. Nothing of the model's own file changes.
 */
export function paintedMaterial(from: MeshStandardMaterial, paints: PaintMaterial[], uniforms: PaintUniforms): MeshPhysicalMaterial {
  const was = from as Partial<MeshPhysicalMaterial>, coat = typeof was.clearcoat === 'number' ? was.clearcoat : 0;
  const m = new MeshPhysicalMaterial({ color: from.color, map: from.map, roughness: from.roughness, metalness: from.metalness, roughnessMap: from.roughnessMap, metalnessMap: from.metalnessMap, normalMap: from.normalMap, emissive: from.emissive, emissiveMap: from.emissiveMap, emissiveIntensity: from.emissiveIntensity, transparent: from.transparent, opacity: from.opacity, side: from.side, clearcoat: 1, clearcoatRoughness: .03 });
  m.name = from.name;
  m.customProgramCacheKey = () => `paint ${paints.map((p) => p.name).join()} ${coat}`;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aPaintA,aPaintB; varying vec4 vPaintA,vPaintB; varying vec3 vO,vON;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vO=(modelMatrix*vec4(position,1.)).xyz; vON=normalize(mat3(modelMatrix)*normal); vPaintA=aPaintA; vPaintB=aPaintB;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n#define PAINT_COAT ${coat.toFixed(3)}\n${layers(paints)}`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${READ}\n metalnessFactor=S.metal;`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal=bumped(-vViewPosition,normal,S.h/uGrain,hx/uGrain,hy/uGrain,faceDirection);')
      .replace('#include <clearcoat_normal_fragment_maps>', `clearcoatNormal=normalize(mix(clearcoatNormal,normal,smoothstep(0.,.05,any)));`)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n material.clearcoat=S.coat; material.clearcoatRoughness=.03;');
  };
  return m;
}
