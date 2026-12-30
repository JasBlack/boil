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
  mixAll: F(`uniform sampler2D uPic,uM,uIn,uOut; uniform int uSub,uBack; uniform float uTuck; uniform float uFeather,uCut,uShift; uniform vec3 uEdge;
   float M(vec2 p){ return texture(uM,p/uR).r; }
   void main(){ float m=M(vP); vec2 pI=vP,pO=vP;
    // Two looks meet here and neither cuts exactly along the line. So close to it each one is taken from a little further inside its own side: no rim of the other shows.
    if(uTuck>0.){ vec2 g=vec2(0); float c=0.; for(int i=0;i<16;i++){ float z=float(i)*2.39996,q=sqrt((float(i)+.5)/16.); vec2 d=vec2(cos(z),sin(z))*q; float v=M(vP+d*uTuck*1.4*uS); g+=d*v; c+=v/16.; } float l=length(g); if(l>.05){ g/=l; pI+=g*uTuck*uS*min(1.,2.*(1.-c)); pO-=g*uTuck*uS*min(1.,2.*c); } }
    vec3 pic=texture(uPic,pO/uR).rgb; float e=max(.02,uFeather); float a=smoothstep(.5-e*.5,.5+e*.5,m+uShift);
    vec3 back=uBack==1?texture(uOut,pO/uR).rgb:pic, sub=uSub==1?texture(uIn,pI/uR).rgb:uSub==2?back:pic;
    if(uCut>0.){ float r=(uCut+2.2*vn(vP/uS*.035+uSeed*20.))*uS,g=0.,gn=0.; for(int i=0;i<40;i++){ float z=float(i)*2.39996,q=sqrt((float(i)+.5)/40.); g+=M(vP+vec2(cos(z),sin(z))*r*1.5*q); gn+=1.; } float b=smoothstep(.10,.17,g/gn); float sh=0.; for(int i=0;i<9;i++){ vec2 k=vec2(float(i%3)-1.,float(i/3)-1.)*3.*uS; sh+=M(vP-vec2(7,-0.)*uS-vec2(0,-9.)*uS*-1.+k)/9.; } back*=1.-.45*smoothstep(.1,.9,sh)*(1.-b); back=mix(back,uEdge*(.94+.06*vn(vP/uS*.4)),b); }
    o=vec4(mix(back,sub,a),1); }`),
};
export const FILLS = { static: 0, ink: 1, colour: 2, dots: 3, stripes: 4 };
/* job: { frame, look, select: { layers, flip, show }|null, time, sway, subject:{mode:'keep'|'look'|'fill'|'hide', look, fill}, back:{mode:'keep'|'look'|'fill', look, fill}, feather, cut, edge }
   look: { style|null for the plain picture, opt, key } . 'keep' takes job.look.
   fill: { kind:'static'|'ink'|'colour'|'dots'|'stripes'|'media', c1, c2, media (canvas/bitmap), w, h } . Leaves the finished picture on painter.canvas. */
const STILL = { uWob: 0, uNB: 0, uBump: [0, 0, 1, 0], uMove: [0, 0], uRound: 0 };
export function compose(P, job) {
  const gl = P.gl, { frame } = job, { w, h } = frame; P.add(SH); SH.matteWarp = SH.matteWarp.replace('WARP', P.warpSource); P.add(SH);
  P.sway = job.sway || null; const sub = job.subject || { mode: 'keep' }, back = job.back || { mode: 'keep' };
  /** The whole picture in one look. With two looks in a frame each one gets a slot, because they share the painter's textures. */
  const paint = (L, slot) => {
    if (!L.style) { P.size(w, h); P.sd = ((L.opt?.seed ?? 1) * .6180339) % 1; const t = P.tex(w, h, { data: frame.image }), pic = P.sway ? P.pass('warpPhoto', P.target('plain'), { ...STILL, uA: t }) : P.pass('copy', P.target('plain'), { uA: t }); gl.deleteTexture(t); return { pic, info: null, warp: null }; }
    const had = slot && P.slots?.[slot]; if (had && L.key && had.key === L.key && had.T === P.T && P.w === w && P.h === h) return had;
    const same = L.key && P.drawn?.key === L.key && P.w === w && P.h === h, info = same ? P.drawn.info : P.draw(frame, L.style, { ...L.opt, quiet: true }); P.drawn = { key: L.key, info }; if (!slot) return { pic: P.T.out, info, warp: P.lastWarp };
    return (P.slots ||= {})[slot] = { key: L.key, T: P.T, info, warp: P.lastWarp, pic: P.pass('copy', P.target(slot), { uA: P.T.out }) };
  };
  const plain = sub.mode === 'keep' && back.mode === 'keep' && !job.cut; P.mask = null; if (!job.select || (plain && !job.select.show)) { const a = paint(job.look); P.present(a.pic); return a.info; }
  const behind = back.mode === 'look' ? back.look : job.look; let inside = sub.mode === 'look' ? sub.look : job.look; if (inside.style && (inside !== behind || back.mode === 'fill')) inside = { ...inside, key: inside.key && inside.key + ' bare', opt: { ...inside.opt, bare: true } }; // a look on the person only leaves out its border, curtains or footlights
  const two = sub.mode !== 'fill' && sub.mode !== 'hide' && back.mode !== 'fill' && inside !== behind;
  const B = back.mode === 'fill' && (sub.mode === 'fill' || sub.mode === 'hide') ? null : back.mode === 'fill' ? null : paint(behind, two ? 'lookB' : null), A = sub.mode === 'fill' || sub.mode === 'hide' ? null : inside === behind && B ? B : paint(inside, two ? 'lookA' : null);
  const lead = A || B, info = lead?.info || null; if (!lead) { P.size(w, h); P.sd = ((job.look.opt?.seed ?? 1) * .6180339) % 1; }
  const fill = (f, name) => { const u = { uKind: FILLS[f.kind] ?? 9, uT: job.time || 0, uC1: (f.c1 || [240, 80, 60]).map(v => v / 255), uC2: (f.c2 || [20, 20, 24]).map(v => v / 255), uFit: [1, 1, 0, 0] }; const t = f.kind === 'media' && f.media ? P.tex(f.w, f.h, { data: f.media }) : P.tex(1, 1, { data: new Uint8Array(4) }); if (f.kind === 'media' && f.media) { const r = (w / h) / (f.w / f.h), z = 1 / (f.zoom || 1); u.uFit = r > 1 ? [z, z / r, 0, 0] : [z * r, z, 0, 0]; } u.uA = t; const out = P.pass('fillGen', P.target(name), u); gl.deleteTexture(t); return out; };
  // The outline follows the drawing inside it. Around plain video it stays where the camera saw it.
  const src = P.tex(w, h, { data: frame.image }), tm = buildMask(P, job.select.layers, job.select.flip, src); gl.deleteTexture(src);
  const m = P.pass('matteWarp', P.target('matte'), { ...(lead?.warp || STILL), uA: tm, uRough: A?.info || B?.info ? 1.6 : 0 }); P.mask = m; if (job.select.show) { P.present(P.pass('selShow', P.target('final'), { uA: lead.pic, uM: m })); return info; }
  const O = B ? B.pic : fill(back.fill, 'fillB'), I = A ? A.pic : sub.mode === 'fill' ? fill(sub.fill, 'fillA') : O;
  P.present(P.pass('mixAll', P.target('final'), { uPic: O, uM: m, uIn: I, uOut: O, uSub: 1, uBack: 1, uTuck: two && A.info && B.info ? 5 : 0, uFeather: job.feather ?? .5, uCut: job.cut || 0, uShift: job.shift || 0, uEdge: (job.edge || [250, 246, 236]).map(v => v / 255) })); return info;
}
