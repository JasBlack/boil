// Oil pastel: thick wax. The strokes are laid as in the plain stroke medium, and once more as a relief, so that the light catches the ridges every stroke leaves behind.
import { HEAD } from './glsl.js'; import { MEDIA } from './engine.js';
const F = (b) => HEAD + `in vec2 vP; out vec4 o;\n` + b;
const RELIEF = { name: 'waxRelief', fs: HEAD + `in vec2 vP; in vec2 vQ; flat in vec4 vC; flat in ivec2 vI; flat in vec4 vD; flat in float vO; flat in float vL; out vec4 o; uniform sampler2D uL; uniform int uMode; uniform float uGrain,uAlpha,uHard,uWid;
 float tooth(vec2 p){ return .6*vn(p*.62+uSeed*90.)+.4*vn(p*1.31+uSeed*50.); }
 void main(){ if(uMode!=2){ vec2 back=vP-vD.xy*sign(vQ.x)*vO; vec4 t=texelFetch(uL,ivec2(clamp(back,vec2(0),uR-1.)),0); if(int(t.r*255.+.5)!=vI.x||(uMode!=3&&int(t.g*3.+.5)!=vI.y)) discard; }
 float ends=1.-smoothstep(.72,1.,abs(vQ.x)+.16*(vn(vec2(vQ.y*2.+vD.z*70.,vD.w*90.))-.5)),across=1.-smoothstep(.45,1.,abs(vQ.y)),hair=.75+.5*vn(vec2(vQ.y*3.5+vD.z*50.,vQ.x*vL*.05+vD.w*40.));
 float pr=vC.a*ends*across*hair,a=smoothstep(-uHard,uHard,pr-mix(.35,tooth(vP/uS),uGrain))*uAlpha*min(1.,ends*across*3.);
 float edge=smoothstep(.35,.8,abs(vQ.y))*(1.-smoothstep(.86,1.,abs(vQ.y))),comb=vn(vec2(vQ.y*uWid*.8+vD.z*90.,vQ.x*vL*.035+vD.w*70.)),h=.3+.22*vD.w+.26*edge+.34*comb; o=vec4(vec3(h)*a,a); }` };
const PASS = {
  waxLight: F(`uniform sampler2D uA,uH; uniform float uDeep,uSheen; float H(vec2 p){ return texture(uH,p/uR).r; }
   void main(){ vec3 c=texture(uA,vP/uR).rgb; vec2 e=vec2(1.1*uS,0); vec2 g=vec2(H(vP+e)-H(vP-e),H(vP+e.yx)-H(vP-e.yx)); vec2 e2=e*2.6; g+=.5*vec2(H(vP+e2)-H(vP-e2),H(vP+e2.yx)-H(vP-e2.yx));
    float l=dot(g,vec2(.62,.78)); float lu=lum(c); c*=1.-clamp(l,-.5,.5)*uDeep*(1.12-.66*lu); float s=smoothstep(.10,.42,-l); c+=uSheen*s*(vec3(1.,.97,.92)*.75+c*.6)*(.35+.65*vn(vP/uS*.7)); o=vec4(clamp(c,0.,1.),1); }`),
};
MEDIA.wax = (P, c) => { P.add(PASS); const gl = P.gl, { style, tone: T, flow: E } = c, paper = style.paper.map((v) => v / 255), H = P.target('waxH');
  P.pass('base', P.target('art'), { uE: E, uL: T, uT: P.tab, uPaper: paper, uCoat: style.coat }); gl.bindFramebuffer(gl.FRAMEBUFFER, H.f); gl.viewport(0, 0, P.w, P.h); gl.clearColor(.3, .3, .3, 1); gl.clear(gl.COLOR_BUFFER_BIT);
  const lay = (y, i) => { P.strokes(P.T.art, c, y, i); P.strokes(H, c, y, i, RELIEF); };
  style.layers.forEach((y, i) => { if (y.mode !== 2) lay(y, i); });
  if (style.smear) { P.pass('smear', P.target('art2'), { uA: P.T.art, uL: T, uT: P.tab, uE: E, uAmt: style.smear }); P.swap('art', 'art2'); }
  if (style.fleck) { P.pass('fleck', P.target('art2'), { uA: P.T.art, uL: T, uT: P.tab, uE: E, uPaper: paper, uAmt: style.fleck }); P.swap('art', 'art2'); }
  style.layers.forEach((y, i) => { if (y.mode === 2) lay(y, i); });
  P.pass('waxLight', P.target('art2'), { uA: P.T.art, uH: H, uDeep: style.deep, uSheen: style.sheen }); P.swap('art', 'art2'); };
const BASE = { engine: 'wax', paper: [247, 232, 200], round: 1.5, wobble: 1, coat: 1.12, border: .45, lineGain: 34, lineEps: .012, dogSigma: 1.5, soft: .35, paperTex: .05, ink: [38, 29, 35], hold: 12 };
const LINE = { mode: 2, cell: 1.9, len: 17, wid: 2.3, press: .95, var: 0, over: 0, skip: .35, grain: .8, hard: .15, alpha: .9 };
/** Rich and thick: the sheet is covered, strokes lie on top of each other. */
export const PASTEL_THICK = { ...BASE, smear: .22, fleck: .3, deep: 1.15, sheen: .17, layers: [{ mode: 0, cell: 6.4, len: 46, wid: 8.4, press: 1.14, var: .3, over: 2.6, skip: 0, grain: .55, hard: .16, alpha: .96 }, { mode: 1, cell: 10, len: 40, wid: 5.2, press: .95, var: .36, over: 2, skip: .45, grain: .8, hard: .12, alpha: .82 }, { mode: 0, cell: 12, len: 42, wid: 7, press: 1, var: .42, over: 1.8, skip: .2, grain: .75, hard: .12, alpha: .94 }, LINE] };
/** Loose: single strokes with the warm paper between them. */
export const PASTEL_LOOSE = { ...BASE, coat: .12, smear: 0, fleck: 0, deep: 1.2, sheen: .12, layers: [{ mode: 0, cell: 8.6, len: 60, wid: 6.4, press: .86, var: .3, over: 2.6, skip: 0, grain: 1, hard: .07, alpha: .96 }, { mode: 1, cell: 12, len: 50, wid: 3.6, press: .84, var: .34, over: 2.2, skip: .4, grain: 1, hard: .07, alpha: .9 }, { mode: 0, cell: 13, len: 52, wid: 5, press: .92, var: .44, over: 2, skip: .25, grain: 1, hard: .07, alpha: .95 }, LINE] };
/** On black paper: the gaps are dark, so the colours glow. */
export const PASTEL_BLACK = { ...BASE, paper: [22, 19, 25], coat: 0, border: .15, smear: 0, fleck: 0, deep: 1.3, sheen: .2, layers: [{ mode: 0, cell: 8.2, len: 56, wid: 6.8, press: .9, var: .28, over: 1.4, skip: 0, grain: 1, hard: .07, alpha: .96 }, { mode: 1, cell: 12, len: 46, wid: 3.6, press: .86, var: .34, over: 1.2, skip: .45, grain: 1, hard: .07, alpha: .9 }, { mode: 0, cell: 13, len: 48, wid: 5, press: .94, var: .44, over: 1.2, skip: .25, grain: 1, hard: .07, alpha: .95 }, LINE] };
