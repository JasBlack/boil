// The last step of every frame: drawn or plain picture + person matte + what goes inside the person / behind them.
import { HEAD } from './glsl.js'; import { buildMask } from './select.js';
const F = b => HEAD + `in vec2 vP; out vec4 o;\n` + b;
const SH = {
  // fills made on the spot (no upload needed)
  fillGen: F(`uniform int uKind; uniform float uT; uniform vec3 uC1,uC2; uniform sampler2D uA; uniform vec4 uFit;
   vec3 rampInk(float x){ return x<.33?mix(vec3(.02,.03,.12),vec3(.05,.2,.62),x/.33):x<.62?mix(vec3(.05,.2,.62),vec3(.93,.25,.42),(x-.33)/.29):x<.85?mix(vec3(.93,.25,.42),vec3(.99,.72,.25),(x-.62)/.23):mix(vec3(.99,.72,.25),vec3(1.,.96,.88),(x-.85)/.15); }
   void main(){ vec2 p=vP/uS; vec3 c=vec3(0);
    if(uKind==0){ vec2 q=floor(p/2.2); float n=h1(q+floor(uT*24.)*17.31); float line=.82+.18*sin(p.y*1.6+uT*9.); float band=smoothstep(.0,.12,abs(fract(p.y/720.-uT*.23)-.5)-.05)*.25+.78; n=pow(n,1.35); c=vec3(n)*line*band*vec3(.95,1.,1.05); }           // television static
    else if(uKind==1){ vec2 q=p*.0042; float t=uT*.16; vec2 a=vec2(fbm(q*2.+t),fbm(q*2.-t+5.2)); vec2 b=vec2(fbm(q*2.+3.4*a+vec2(1.7,9.2)+t*1.3),fbm(q*2.+3.4*a+vec2(8.3,2.8)-t)); float f=fbm(q*2.4+3.6*b); c=rampInk(clamp(f*1.9-.42+.25*(b.x-.5),0.,1.)); float v=abs(fbm(q*9.+6.*b)-.5); c=mix(c,vec3(1.,.97,.9),smoothstep(.02,.0,v)*.55); } // ink in water
    else if(uKind==2) c=uC1;
    else if(uKind==3){ vec2 q=(p-vec2(0,0))/26.; float d=length(fract(q)-.5); c=mix(uC2,uC1,smoothstep(.34,.31,d)); }                                                                                                                                      // dots
    else if(uKind==4){ float s=fract((p.x+p.y)/44.); c=mix(uC1,uC2,step(.5,s)); }                                                                                                                                                                      // stripes
    else { c=texture(uA,(vP/uR-.5)*uFit.xy+.5+uFit.zw).rgb; }
    o=vec4(c,1); }`),
  // rough the matte a little so that a drawn person does not keep a camera-sharp outline
  matteWarp: F(`WARPuniform sampler2D uA; uniform float uRough; void main(){ vec2 q=warp(vP)+(vec2(vn(vP/uS*.35+uSeed*60.),vn(vP/uS*.35+uSeed*33.+9.))-.5)*uRough*uS; o=vec4(texture(uA,q/uR).r); }`),
  mixAll: F(`uniform sampler2D uPic,uM,uIn,uOut; uniform int uSub,uBack; uniform float uFeather,uCut,uShift; uniform vec3 uEdge;
   float M(vec2 p){ return texture(uM,p/uR).r; }
   void main(){ vec3 pic=texture(uPic,vP/uR).rgb; float m=M(vP); float e=max(.02,uFeather); float a=smoothstep(.5-e*.5,.5+e*.5,m+uShift);
    vec3 back=uBack==1?texture(uOut,vP/uR).rgb:pic, sub=uSub==1?texture(uIn,vP/uR).rgb:uSub==2?back:pic;
    if(uCut>0.){ float r=(uCut+2.2*vn(vP/uS*.035+uSeed*20.))*uS,g=0.,gn=0.; for(int i=0;i<40;i++){ float z=float(i)*2.39996,q=sqrt((float(i)+.5)/40.); g+=M(vP+vec2(cos(z),sin(z))*r*1.5*q); gn+=1.; } float b=smoothstep(.10,.17,g/gn); float sh=0.; for(int i=0;i<9;i++){ vec2 k=vec2(float(i%3)-1.,float(i/3)-1.)*3.*uS; sh+=M(vP-vec2(7,-0.)*uS-vec2(0,-9.)*uS*-1.+k)/9.; } back*=1.-.45*smoothstep(.1,.9,sh)*(1.-b); back=mix(back,uEdge*(.94+.06*vn(vP/uS*.4)),b); }
    o=vec4(mix(back,sub,a),1); }`),
};
export const FILLS = { static: 0, ink: 1, colour: 2, dots: 3, stripes: 4 };
/* job: { frame, style|null, opt, select: { layers, flip, show }|null, time, subject:{mode:'keep'|'fill'|'hide', fill}, back:{mode:'keep'|'fill', fill}, feather, cut, edge }
   fill: { kind:'static'|'ink'|'colour'|'dots'|'stripes'|'media', c1, c2, media (canvas/bitmap), w, h } . Leaves the finished picture on painter.canvas. */
export function compose(P, job) {
  const gl = P.gl, { frame } = job, { w, h } = frame; P.add(SH); const warpSrc = P.warpSource; SH.matteWarp = SH.matteWarp.replace('WARP', warpSrc); P.add(SH);
  let pic; const seed = job.opt?.seed ?? 1; let info = null;
  if (job.style) { const same = job.key && P.drawn?.key === job.key && P.w === w && P.h === h; info = same ? P.drawn.info : P.draw(frame, job.style, { ...job.opt, quiet: true }); P.drawn = { key: job.key, info }; pic = P.T.out; } else { P.size(w, h); P.sd = (seed * .6180339) % 1; const t = P.tex(w, h, { data: frame.image }); pic = P.pass('copy', P.target('plain'), { uA: t }); gl.deleteTexture(t); }
  const sub = job.subject || { mode: 'keep' }, back = job.back || { mode: 'keep' };
  const plain = sub.mode === 'keep' && back.mode === 'keep' && !job.cut; P.mask = null; if (!job.select || (plain && !job.select.show)) { P.present(pic); return info; }
  const fill = (f, name) => { const u = { uKind: FILLS[f.kind] ?? 9, uT: job.time || 0, uC1: (f.c1 || [240, 80, 60]).map(v => v / 255), uC2: (f.c2 || [20, 20, 24]).map(v => v / 255), uFit: [1, 1, 0, 0], uA: P.T.plain || pic }; let t = null; if (f.kind === 'media' && f.media) { t = P.tex(f.w, f.h, { data: f.media }); const r = (w / h) / (f.w / f.h), z = 1 / (f.zoom || 1); u.uFit = r > 1 ? [z, z / r, 0, 0] : [z * r, z, 0, 0]; u.uA = t; } const out = P.pass('fillGen', P.target(name), u); if (t) gl.deleteTexture(t); return out; };
  const src = P.tex(w, h, { data: frame.image }), tm = buildMask(P, job.select.layers, job.select.flip, src); gl.deleteTexture(src); const wu = info ? P.lastWarp : { uWob: 0, uNB: 0, uBump: [0, 0, 1, 0] };
  const m = P.pass('matteWarp', P.target('matte'), { ...wu, uA: tm, uRough: info ? 1.6 : 0 }); P.mask = m; if (job.select.show) { P.present(P.pass('selShow', P.target('final'), { uA: pic, uM: m })); return info; } const I = sub.mode === 'fill' ? fill(sub.fill, 'fillA') : pic, O = back.mode === 'fill' ? fill(back.fill, 'fillB') : pic;
  P.present(P.pass('mixAll', P.target('final'), { uPic: pic, uM: m, uIn: I, uOut: O, uSub: sub.mode === 'fill' ? 1 : sub.mode === 'hide' ? 2 : 0, uBack: back.mode === 'fill' ? 1 : 0, uFeather: job.feather ?? .5, uCut: job.cut || 0, uShift: job.shift || 0, uEdge: (job.edge || [250, 246, 236]).map(v => v / 255) })); return info;
}
