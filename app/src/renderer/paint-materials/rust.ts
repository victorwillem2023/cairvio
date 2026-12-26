import type { PaintMaterial } from '../../shared/paint';

// Rust: paint blisters first, breaks open to orange, then eats into dark scale. It runs down where water would (gRun).
export default {
  name: "Rust",
  description: "Paint blisters, breaks open to orange and eats into dark scale. It runs down where water would.",
  runs: true,
  glsl: `
void lay(inout Surf s, vec3 p, vec3 n, float m, float amount, float age){
  float c=m*amount, r=gRun*amount; if(c+r<.004) return;
  float big=fbm(p*6.), mid=fbm(p*21.+3.), fine=fbm(p*85.), grit=vn(p*420.);
  float edge=clamp((big*.55+mid*.32+fine*.13-.5)*1.7+.5,.04,1.);                         // how easily this spot gives way
  float push=c*.80-.03, open=smoothstep(edge-.012,edge+.018,push), near=smoothstep(edge-.13,edge+.01,push);
  float deep=clamp((push-edge)*2.3+age*.7-.25+(mid-.5)*1.5,0.,1.), scale_=smoothstep(.46,.62,fbm(p*38.+11.));
  vec3 fresh=mix(vec3(.30,.080,.016),vec3(.46,.165,.040),fine*fine*1.6), old=mix(vec3(.105,.030,.012),vec3(.21,.062,.018),fine), black=vec3(.030,.014,.010);
  vec3 rust=mix(fresh,old,smoothstep(.12,.75,deep)); rust=mix(rust,black,scale_*smoothstep(.3,.9,deep)*.85); rust*=.62+.55*fine+.35*(grit-.5);
  float line=fbm(vec3(p.x*30.,p.y*1.6,p.z*8.)), run=smoothstep(.50,.72,line+r*.22)*smoothstep(.0,.35,r)*(1.-open);
  s.col=mix(s.col,s.col*vec3(.80,.46,.26)+vec3(.035,.010,.001),clamp(near*.75,0.,.9)*(1.-open));
  s.col=mix(s.col,mix(vec3(.23,.070,.014),vec3(.10,.034,.012),line),clamp(run*(.55+.5*age),0.,.88));
  s.col=mix(s.col,rust,open);
  s.rough=mix(mix(s.rough,.62,max(near*.7,run*.8)),.74+.24*fine,open); s.metal*=1.-open; s.coat*=(1.-open)*(1.-.8*max(near,run));
  s.h+=near*(1.-open)*.0040*(.5+mid) + open*(-.0022+.0060*scale_*deep+.0034*fine+.0007*grit);
}`,
} satisfies PaintMaterial;
