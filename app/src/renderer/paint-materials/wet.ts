import type { PaintMaterial } from '../../shared/paint';

// Wet: dark and shiny. A slope keeps drops and runs. On flat ground it can fill up to a puddle.
export default {
  name: "Wet",
  description: "Dark and shiny, with drops that stay and runs on what stands upright.",
  glsl: `
void lay(inout Surf s, vec3 p, vec3 n, float m, float amount, float age){
  float c=m*amount; if(c<.004) return;
  float flat_=smoothstep(.86,.98,n.y), soak=smoothstep(.02,.45,c+.25*(fbm(p*9.)-.5));
  float pool=smoothstep(.0,.16,c*1.1-.34-(fbm(p*3.3)-.35)*.9)*flat_*GROUND;
  s.col*=mix(1.,mix(.72,.42,GROUND),soak); s.col=mix(s.col,s.col*.5,pool);
  s.rough=mix(s.rough,mix(.22,.34,GROUND),soak); s.rough=mix(s.rough,.015,pool); s.h*=1.-pool; s.pool=max(s.pool,pool); s.soak=max(s.soak,soak*GROUND);
  if(GROUND<.5){ vec2 a=cell(p*52.), b=cell(p*24.+7.); vec3 q=vec3(p.x*30.,p.y*3.,p.z*30.); vec2 r=cell(q);
    float da=smoothstep(.36,.05,a.x)*step(.35,a.y), db=smoothstep(.30,.04,b.x)*step(.55,b.y), dr=smoothstep(.22,.02,r.x)*step(.72,r.y)*(1.-abs(n.y));
    float d=clamp(max(max(da,db),dr),0.,1.)*soak; s.h+=(da*.0030+db*.0070+dr*.0050)*soak; s.rough=mix(s.rough,.03,smoothstep(.02,.2,d)); s.coat=mix(s.coat,1.,soak); s.col*=1.-.22*d; }
}`,
} satisfies PaintMaterial;
