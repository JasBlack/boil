// Selections: every layer (a colour, a brightness, a painted area, a person, a followed thing) becomes a soft mask, and the layers are added, cut out or kept only where they overlap.
// The maths of the colour key, the edge and the way layers combine are Mosh's.
import { HEAD } from './glsl.js';
const F = (b) => HEAD + `in vec2 vP; out vec4 o;\n` + b;
export const SELECT = {
  selKey: F(`uniform sampler2D uC,uT; uniform int uKind,uN; uniform float uTol,uFade,uLo,uHi,uSat; uniform vec3 uP0,uP1,uP2,uP3,uP4,uP5;
   vec3 lab(vec3 c){ c=pow(max(c,0.),vec3(2.2)); vec3 l=mat3(.4122,.2119,.0883,.5363,.6807,.2817,.0514,.1074,.6300)*c; l=pow(max(l,0.),vec3(1./3.)); return mat3(.2105,1.9780,.0259,.7936,-2.4286,.7828,-.0041,.4506,-.8087)*l; }
   void main(){ vec2 u=vP/uR,e=1.4*uS/uR; float m=0.; vec3 c=(texture(uC,u).rgb*2.+texture(uC,u+e).rgb+texture(uC,u-e).rgb+texture(uC,u+vec2(e.x,-e.y)).rgb+texture(uC,u+vec2(-e.x,e.y)).rgb)/6.;
    if(uKind==0){ vec3 a=lab(c); vec3 P[6]; P[0]=uP0; P[1]=uP1; P[2]=uP2; P[3]=uP3; P[4]=uP4; P[5]=uP5; float d=9.; for(int i=0;i<6;i++){ if(i>=uN) break; vec3 k=a-lab(P[i]); k.x*=uSat; d=min(d,length(k)); } m=uN>0?1.-smoothstep(uTol,uTol+uFade+.004,d):0.; }
    else if(uKind==1){ float y=lum(c),s=uFade+.004; m=(uLo<=0.?1.:smoothstep(uLo-s,uLo,y))*(uHi>=1.?1.:1.-smoothstep(uHi,uHi+s,y)); }
    else m=texture(uT,u).r;
    o=vec4(m,0,0,1); }`),
  selBlur: F(`uniform sampler2D uA; uniform vec2 uD; void main(){ float a=0.,w=0.; for(int i=-8;i<=8;i++){ float t=float(i)/8.,g=exp(-t*t*2.5); a+=texture(uA,(vP+uD*t)/uR).r*g; w+=g; } o=vec4(a/w,0,0,1); }`),
  selAdd: F(`uniform sampler2D uA,uAcc; uniform int uOp; uniform float uGrow,uWide,uInv; void main(){  float a=texture(uAcc,vP/uR).r,m=texture(uA,vP/uR).r,t=.5-uGrow*.47; if(uGrow!=0.||uWide<.5) m=smoothstep(t-uWide,t+uWide,m); if(uInv>.5) m=1.-m; o=vec4(uOp==0?max(a,m):uOp==1?a*(1.-m):a*m,0,0,1); }`),
  selFill: F(`uniform float uV; void main(){ o=vec4(uV,0,0,1); }`),
  selFlip: F(`uniform sampler2D uA; void main(){ o=vec4(1.-texture(uA,vP/uR).r,0,0,1); }`),
  // on screen only: what is selected keeps its picture and gets a green edge
  selShow: F(`uniform sampler2D uA,uM; void main(){ vec2 u=vP/uR,e=1.6*uS/uR; vec3 c=texture(uA,u).rgb; float m=texture(uM,u).r; c=mix(vec3(lum(c)*.34+.02),mix(c,vec3(.224,1.,.533),.16),m);
    float g=abs(texture(uM,u+vec2(e.x,0)).r-texture(uM,u-vec2(e.x,0)).r)+abs(texture(uM,u+vec2(0,e.y)).r-texture(uM,u-vec2(0,e.y)).r); o=vec4(mix(c,vec3(.224,1.,.533),clamp(g*1.4,0.,1.)),1); }`),
};
/** layers: [{ kind: 'colour'|'light'|'map', op: 0 add|1 cut out|2 keep only, inv, soft, grow, tidy, picks, tol, fade, shade, lo, hi, map: {data: Uint8Array, w, h} }]; image: texture of the video frame. */
export function buildMask(P, layers, flip, image) {
  const gl = P.gl; P.add(SELECT); let a = 'selA', b = 'selB'; const t = (k) => P.target(k); P.pass('selFill', t(a), { uV: !layers.length || layers[0].op ? 1 : 0 });
  for (const p of layers) {
    let tx = null; if (p.kind === 'map') { const n = p.map ? p.map.w * p.map.h : 1, g = new Uint8Array(n * 4); if (p.map) for (let i = 0; i < n; i++) g[i * 4] = p.map.data[i]; tx = P.tex(p.map?.w || 1, p.map?.h || 1, { data: g }); }
    const q = p.picks || [], c = (i) => q[i] || [0, 0, 0]; P.pass('selKey', t('selC'), { uC: image, uT: tx || image, uKind: p.kind === 'colour' ? 0 : p.kind === 'light' ? 1 : 2, uN: Math.min(6, q.length), uTol: p.tol ?? .1, uFade: p.fade ?? .05, uLo: p.lo ?? 0, uHi: p.hi ?? 1, uSat: 1 - (p.shade ?? .5), uP0: c(0), uP1: c(1), uP2: c(2), uP3: c(3), uP4: c(4), uP5: c(5) }); if (tx) gl.deleteTexture(tx);
    // a ready-made edge (hair, fingers) stays as it is until feather or grow asks for more
    const r = (Math.max(p.kind === 'map' ? Math.max(0, (p.soft || 0) - .12) : p.soft || 0, Math.abs(p.grow || 0) * .75) * 43 + (p.kind === 'map' ? p.rough || .6 : 2 + (p.tidy || 0) * 18)) * P.S;
    P.pass('selBlur', t('selD'), { uA: t('selC'), uD: [r, 0] }); P.pass('selBlur', t('selC'), { uA: t('selD'), uD: [0, r] });
    P.pass('selAdd', t(b), { uA: t('selC'), uAcc: t(a), uOp: p.op || 0, uGrow: p.grow || 0, uWide: p.raw ? .5 : .04 + .46 * Math.min(1, (p.soft || 0) * 2.2 + .08), uInv: p.inv ? 1 : 0 }); [a, b] = [b, a];
  }
  if (flip) { P.pass('selFlip', t(b), { uA: t(a) }); [a, b] = [b, a]; } return t(a);
}
export function coverage(P, m) { const gl = P.gl, d = new Uint8Array(P.w * P.h * 4); gl.bindFramebuffer(gl.FRAMEBUFFER, m.f); gl.readPixels(0, 0, P.w, P.h, gl.RGBA, gl.UNSIGNED_BYTE, d); let s = 0, n = 0; for (let i = 0; i < d.length; i += 28) { s += d[i]; n++; } return s / (n * 255); }
