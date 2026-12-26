import type { PaintMaterial } from '../../shared/paint';

// Moss: grows in cushions, likes what lies flat and holds water, thin and yellow at its edge.
export default {
  name: "Moss",
  description: "Grows in cushions, thickest on what lies flat, thin and yellow at its edge.",
  glsl: `
void lay(inout Surf s, vec3 p, vec3 n, float m, float amount, float age){
  float c=m*amount*(.55+.6*smoothstep(-.2,.8,n.y)); if(c<.004) return;
  float big=fbm(p*7.+20.), mid=fbm(p*24.+4.); vec2 tuft=cell(p*58.); vec2 leaf=cell(p*210.);
  float edge=clamp((big*.62+mid*.38-.5)*1.5+.5,.05,1.), on=smoothstep(edge-.02,edge+.05,c*.92-.03+(.5-tuft.x)*.14), thick=smoothstep(edge,edge+.4,c);
  float film=smoothstep(edge-.22,edge+.02,c*.95-.07);
  vec3 g=mix(vec3(.11,.135,.018),vec3(.035,.075,.012),thick); g=mix(g,vec3(.20,.21,.035),smoothstep(.5,.0,leaf.x)*.55*(1.-tuft.x)); g*=.45+.9*(1.-tuft.x)*(.55+.6*mid);
  g=mix(g,vec3(.16,.10,.035),age*.5*smoothstep(.5,.8,mid));
  s.col=mix(s.col,s.col*.6+vec3(.02,.028,.006),film*.55); s.col=mix(s.col,g,on);
  s.rough=mix(mix(s.rough,.75,film),1.,on); s.metal*=1.-on; s.coat*=1.-max(on,film*.8);
  s.h+=on*(.006+.014*thick*(1.-tuft.x*1.1)+.0042*(1.-leaf.x));
}`,
} satisfies PaintMaterial;
