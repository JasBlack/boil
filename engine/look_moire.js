// Moire: two rulings of straight lines and rings, and nothing else. The first is perfectly regular. The second is the same ruling, pushed aside by up to half a step: where the lines lie on each other the sheet shows, where they step aside it closes up. The picture is only in that shift.
// Behind the people both are rings from two centres, so a second, much larger pattern appears that nobody drew; it turns slowly with the clock.
import { MEDIA } from './engine.js'; import { store, S2, prep, kit, inks, code, lumOf, BASE } from './look_printkit.js';
/** paper: the sheet, line: the regular ruling, people: the ruling that is pushed, on people and things, odd: the same ruling behind them */
export const MOIRE_INKS = [
  ['overprint', '#fbf8a8', '#17131f', '#17131f', '#ff3d21'], ['blue film', '#f3f0ff', '#1426b8', '#e81f6f', '#17b7c9'], ['radar', '#0b1512', '#7dffb0', '#fff7cf', '#ff7a2b'], ['cough drop', '#ffc9de', '#5b0f2f', '#0a4a8c', '#ff5a1f'],
  ['brass', '#f1b62c', '#2b1208', '#7a0f2a', '#0f7a6a'], ['ice', '#d8f3f4', '#123047', '#123047', '#ff4fa0'], ['violet hour', '#2a0f58', '#ffd84a', '#ffe9f4', '#ff4a8d'], ['lawn', '#e8f5c8', '#0d4a22', '#c4142c', '#2fa84a'],
].map(([name, paper, line, people, odd]) => ({ name, paper, line, people, odd }));
const MO = {
  // how light the shift has to come out: features of a face are taken as they are in the photo
  moTone: S2(`uniform sampler2D uW; void main(){ int id=idAt(uL,vP); int k=kind(id); vec4 z=Z(id,1),sf=texture(uSf,vP/uR),D=texelFetch(uD,ivec2(vP),0),z5=Z(id,5); float v=mix(sf.r,texture(uB,vP/uR).b,k>=8?0.:.15);
     if(k==8||k==9||k==11){ float w=lum(texture(uW,vP/uR).rgb),l=lum(texture(uPh,vP/uR).rgb),n2=(w-l)/(w+.06); if(z5.x>.5){ v=mix(.42,1.,faceLit(z5,Z(id,0),sf.r)); if(k==9) v=.3; v=mix(v,0.,smoothstep(.15,.5,D.b)); if(D.a>.5) v=1.; } else { v=mix(sf.r,texelFetch(uV,ivec2(vP),0).r,.6); v=k==9?min(v,.36):k==11?.95:.06+v*1.05; v-=smoothstep(.10,.38,n2)*1.1; } }
     else if(k==10||k==12) v=0.; else if(k==7) v=v+(texture(uLic,vP/uR).g-.5)*.8; else if(k==0&&Z(id,4).x>.5) v=dot(texture(uPh,vP/uR).rgb,vec3(.35,.6,.05))*1.05; else if(k!=1&&k!=3) v-=.8*smoothstep(.4,.75,sf.g); o=vec4(clamp(v,0.,1.),z.x,0,1); }`),
  moShow: S2(`uniform sampler2D uTn; uniform vec2 uC; uniform float uPit,uTurn,uNight; uniform vec3 uPaper,uLine,uPeople,uOdd;
   // a bar of the ruling, as wide as w of a step, smoothed over exactly one pixel
   float bar(float ph,float w){ float g=clamp(length(vec2(dFdx(ph),dFdy(ph))),.004,1.); float f=abs(fract(ph)-.5); return clamp((w*.5-f)/g+.5,0.,1.); }
   // a wide ruling would lose a face: there one or more lines stand between two others, and every line of the ruling still runs through
   float nest(int id,int k){ return k<8||uBig<=1.?1.:max(1.,floor(uBig/big(id)+.6)); }
   void main(){ vec2 q=vP/uS,s0=onSheet(q); int id=idAt(uL,vP); int k=kind(id); vec4 D=texelFetch(uD,ivec2(vP),0),tn=texture(uTn,vP/uR); bool man=tn.g>.5; float v=tn.r,a=.10; vec2 d=vec2(sin(a),cos(a)); float ph1,ph2; float t=smoothstep(.16,.74,v); if(uNight>.5) t=1.-t;
     // people and things: straight. The rest: rings, and in the water long waves
     float lay=dot(q,d); vec2 e=q-uC,m=(vec2(cos(uTurn),sin(uTurn))*9.+vec2(24.,9.))*uBig;
     if(man||(k==5&&Z(id,4).y<.5)||k==0){ ph1=lay/uPit*nest(id,k); ph2=ph1+.5*(1.-t); }
     else if(k==2||k==4){ ph1=(q.y*.60+q.x*(k==2?.03:.56))/uPit; ph2=ph1+.40*(1.-t)+.30*sin(q.x*.021+q.y*.09+uTurn); }
     else { ph1=length(e)/uPit; ph2=length(e-m)/uPit+(k==3||k==5?.62*(1.-t):0.); }
     float rim=man&&D.g<2.4*mix(1.,big(id),.5)?1.:0.; if(rim>.5) ph2=ph1+(uNight>.5?0.:.5);
     float wA=.39,wB=.45; float A=bar(ph1,wA),B=bar(ph2,wB);
     vec3 p=uPaper*(1.+.03*(fbm(s0*.02)-.5)+.03*(vn(fresh(q)*.9)-.5)),i2=man?uPeople:uOdd; float m1=.93+.07*vn(q*.8),m2=.90+.10*vn(q*.7+9.); vec3 c=mix(p,i2,B*m2); c=mix(c,uNight>.5?uLine:uLine*mix(vec3(1),i2,.25*B),A*m1); o=vec4(c,1); }`) };
MEDIA.moire = (P, c) => { P.add(MO); const F = c.opt.drift || (() => 0), flat = !c.regions.some((r) => code(r) >= 6), x = prep(P, c, { pen: 1.35, tone: (i) => i.cd === 0 ? { extra: [flat ? 1 : 0, 0, 0, 0] } : i.skin ? { mid: .82, spread: 1.25 } : i.cd === 7 ? { mid: .32, spread: 1.2 } : i.cd === 6 ? { mid: .24 + .6 * i.k, spread: 1.1 } : i.cd === 5 ? { mid: .58, spread: 1.3, extra: [0, i.r.kind === 'wall' ? 1 : 0, 0, 0] } : i.cd === 3 ? { mid: .4, spread: 1.2 } : null }), un = kit(P, x, 1.1 * Math.sqrt(P.mark), 2.8 * Math.sqrt(P.mark)), m = store(P, 'moire', c),
    k = inks(P, 'moire', c, MOIRE_INKS, (a, b, at) => ({ paper: at(a.map((v) => v * .3 + 175), 232), line: at(b.map((v) => v * .5), 22), people: at(b.map((v) => v * .5), 22), odd: at(b, 112) }));
  // the middle of the rings is where the largest face was first seen, and does not follow it. The step is as wide as the faces allow: under five units a step it would not live through a small screen or a compressed film
  if (!m.at) { const f = Object.values(x.info).filter((i) => i.r.kind === 'face').sort((a, b) => b.size - a.size)[0]; m.at = f ? [f.cx / P.w, f.cy / P.h] : [.5, .42]; m.pit = f && f.size / .42 / P.S < 190 ? 5.3 : 6; }
  P.pass('moTone', P.target('moT', true), un); P.pass('moShow', P.target('out'), { ...un, uTn: P.T.moT, uPit: m.pit * P.mark, uTurn: F(120), uNight: lumOf(k.paper) < lumOf(k.line) ? 1 : 0, uC: [m.at[0] * P.w / P.S, m.at[1] * P.h / P.S], uPaper: k.paper, uLine: k.line, uPeople: k.people, uOdd: k.odd }); };
export const MOIRE = { ...BASE, engine: 'moire', simplify: .8, lineGain: 36, lineEps: .016, wobble: .15, spray: true, inkSets: MOIRE_INKS };
