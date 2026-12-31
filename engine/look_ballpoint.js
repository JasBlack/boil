// Ballpoint pen: a drawing scribbled on squared paper in the back of a lesson, with the ball going over the dark places until the ink shines.
// Every stroke has its own fixed place on the page and its own tone from which on it is needed; from drawing to drawing the hand only shifts it by a pixel or two.
import { MEDIA } from './engine.js'; import { big, S2, prep, marks, inks, soften, BASE } from './look_printkit.js';
/** paper, squares: the page; people: the pen for people, around: the pen for all the rest; lips: a third pen */
export const BALLPOINT_INKS = [
  ['blue biro', '#f6f4ea', '#9fbcdb', '#1226ac', '#1226ac', '#d8202c'], ['four colour pen', '#fbf7ea', '#b3c4d6', '#c81426', '#0f7a45', '#1a2fb0'], ['yellow pad', '#fbe67a', '#7fb0c4', '#16161c', '#16161c', '#d01f2a'], ['violet and orange', '#fdeee4', '#e6b8c4', '#5a12a4', '#e0560c', '#e0560c'],
  ['pink page', '#f9b9c6', '#e88aa2', '#10207e', '#c40f3c', '#c40f3c'], ['turquoise', '#f3f7ee', '#e2b98f', '#e01470', '#00808c', '#e01470'], ['wrapping paper', '#c99e6c', '#a97c4c', '#141220', '#6e1420', '#8c0c18'], ['green teacher', '#d9ecd0', '#93c79c', '#083c2c', '#1240b8', '#d3380e'],
].map(([name, paper, squares, people, around, lips]) => ({ name, paper, squares, people, around, lips }));
// which pen: r people, b what is around them, g lips
const PEN_OF = `(Z(id,1).x>.5?vec3(1,0,0):vec3(0,0,1))`, TAPER = `float k=clamp(w*(1.-pow(abs(t*2.-1.),4.)*.7)-abs(v)+.5,0.,1.);`;
const ink = `${TAPER} float s=vn(vec2(t*vD.x/uBig*.35+vD.z*90.,v/uBig*1.2+vD.w*70.)); k*=.62+.5*s; if(idAt(uL,vP)!=vI&&(vD.z>.16/max(uBig,1.)||kind(idAt(uL,vP))>=8)) discard; k*=vC.w; o=vec4(vC.rgb*k,k);`;
// the hand hatches in patches a palm wide, each at a slightly other angle, along the thing where it is long and in the slant of the right hand where it is not
const layer = (turn, from, to, cell, len, wid, press) => ({ cell, edge: 5, blend: 'add', ink, pick: `int k=kind(id); if(k==11) return false; float dk=1.-v.r; if(k==8) dk=1.-mix(v.r,v.b,.25); if(Z(id,5).x>.5&&k>=8) dk=mix(dk,.62*(1.-faceLit(Z(id,5),Z(id,0),v.b)),.8); if(r2.z>smoothstep(float(${from})+(k==1?.15:0.),float(${to}),dk)) return false; vec4 q=Z(id,2); vec2 pc=floor((c+22.*uS*uMk*vn(c/uS/uMk*.02))/(66.*uS*uMk)); vec2 lay=normalize(q.z*vec2(q.x*q.x-q.y*q.y,2.*q.x*q.y)+.22*vec2(cos(-1.5),sin(-1.5))+1e-4);
  float base=k==1?-.55:k==2?.04:k==4?-.12:k==3?-1.+1.2*h1(pc+9.):.5*at2(lay.y,lay.x)+1.25; float a=base+(h1(pc+float(k)*7.)-.5)*.6+float(${turn})+(r.z-.5)*.09; d=vec2(cos(a),sin(a)); fol=k==7?1.6:k==8?.08:k==6?.3:k==1?0.:.2; if(k==7){ vec2 f=flow(c); d=normalize(mix(d,dot(f,d)<0.?-f:f,.85)+1e-4); d=rot(d,(r.z-.5)*.35+float(${turn})*.22); }
  len=float(${len})*(.6+.8*r2.x)*(k==8?.62*clamp(q.w/120.,.3,1.):k==1?1.7:k==0||k==5?.6:1.); wid=float(${wid})*(k==8?.82:1.); if(uMk>1.){ len*=pow(uMk,-.2); wid*=pow(uMk,.1); } bow=(r2.y-.5)*.3+(k==8?.3:0.); if(k==3&&r2.x>.35){ bow=(r2.y>.5?1.:-1.)*(5.+6.*r2.y); len*=1.5; } col=vec4(k==9?vec3(.25,1.2,0):${PEN_OF},1)*float(${press})*(.75+.5*r.x); col.w=1.; return true;` });
const BP = {
  bpZero: S2(`void main(){ int id=idAt(uL,vP); int k=kind(id); vec4 v=texelFetch(uV,ivec2(vP),0),d=texelFetch(uD,ivec2(vP),0),z5=Z(id,5); float a=0.; if(k==10&&z5.x<.5) a=.55+1.5*smoothstep(.42,.1,v.a); a+=smoothstep(.35,.9,v.g)*(k==8||k==11?1.:.7)*1.1*(z5.x>.5&&k>=8?.25:1.);
     if(k==8){ vec2 q=vP/uS; float w=(q.x*.62+q.y*.78+2.5*vn(q*.05))/2.7/big(id),ds=smoothstep(.5,.2,v.r)*(z5.x>.5?.4:1.); a+=ds*.95*smoothstep(.5-.42*ds,.62-.3*ds,abs(fract(w)-.5)*2.)*(.6+.6*vn(q*.3)); }
     a=mix(a,2.,d.b)*(1.-d.a); vec3 p=${PEN_OF}*a; if(k==9) p=vec3(.05,.35+.5*smoothstep(.5,.2,v.r),0)+vec3(1.6*d.b,0,0); o=vec4(p,1); }`),
  bpPage: S2(`uniform sampler2D uI; uniform vec3 uPaper,uSq,uPeople,uAround,uLips; float H(vec2 p){ vec4 i=texture(uI,p/uR); return -(i.r+i.g+i.b)*.5; } float ruled(float x,float s){ float m=abs(fract(x/s+.5)-.5)*s; return smoothstep(1.1,.35,m/uS); }
   vec3 take(vec3 c){ return -log(clamp(c*.96,vec3(.03),vec3(.93)))*1.04; }
   void main(){ vec2 q=vP/uS; vec4 i=texelFetch(uI,ivec2(vP),0); vec2 sh0=onSheet(q),fq=fresh(q),g=rot(sh0-vec2(640,360),.012); float fib=vn(fq*vec2(.9,.35))*.5+vn(fq*vec2(.4,1.1)+9.)*.5; vec3 pap=uPaper*(1.+.035*(fib-.5)-.05*(fbm(sh0*.004+3.)-.5));
     float gr=max(ruled(g.x,25.),ruled(g.y,25.)); pap=mix(pap,uSq*(pap/max(uPaper,vec3(.05))),gr*.62*(.7+.5*vn(fq*.5)));
     float e=1.3*uS*sqrt(uBig); vec2 n=vec2(H(vP+vec2(e,0))-H(vP-vec2(e,0)),H(vP+vec2(0,e))-H(vP-vec2(0,e))); float lit=dot(n,vec2(-.55,-.8)); // the ball presses a groove
     float tot=i.r+i.g+i.b; vec3 T=exp(-i.r*take(uPeople)-i.b*take(uAround)-i.g*take(uLips)); vec3 c=pap*T,own=(i.r*uPeople+i.b*uAround+i.g*uLips)/max(tot,.001);
     c=mix(c,own*.42+vec3(.012,.012,.03),.75*smoothstep(1.6,4.,i.r+i.b)); c*=1.+lit*.16; 
     // where much ink lies it dries to a skin with a coppery shine
     float sh=smoothstep(1.7,4.2,tot),spec=sat1(.45+lit*1.4)*sh*(.55+.45*vn(q/uBig*vec2(.22,.6)))*(.45+.55*smoothstep(.3,.7,fbm(q*.005+8.))); c+=mix(vec3(.40,.27,.36),vec3(1.)-own,.18)*spec*.42; o=vec4(c*1.0,1); }`),
};
MEDIA.ballpoint = (P, c) => { P.add(BP); const M = P.mark, x = prep(P, c, { pen: 1.1, tone: (i) => i.cd === 1 ? { mid: .86, spread: .35 } : i.cd === 3 ? { mid: .2 + .4 * i.k, spread: 1 } : i.skin ? { mid: .84 } : i.cd === 7 ? { mid: .42, spread: 1.1 } : null }), I = P.target('bI', true), un = x.un; P.pass('bpZero', I, un);
  const k = inks(P, 'ballpoint', c, BALLPOINT_INKS, (a, b, at) => ({ paper: at(b.map((v) => v * .16 + 200), 240), squares: at(b.map((v) => v * .6 + 90), 184), people: at(a, 44), around: at(b, 52), lips: at(a.map((v, j) => v * .3 + [190, 20, 40][j]), 70) }));
  [layer(0, .08, .6, 6.4, 46, .55, .62), layer(.8, .32, .9, 6.6, 40, .55, .6), layer(-.55, .52, 1., 6.6, 36, .6, .66), layer(1.6, .78, 1.04, 6, 26, .75, .9)].forEach((y, i) => marks(P, 'bp' + i, I, un, { ...y, salt: i + 1, live: 1.8 }));
  // the outline, gone over two or three times
  marks(P, 'bpOut', I, un, { cell: 4.2, salt: 9, fix: [M > 1 ? Math.pow(M, .7) : M, big(M, 2), big(M, 3)], blend: 'add', live: 1.6, pick: `vec4 e=texelFetch(uD,ivec2(c),0); float wide=max(1.,uMk),m=abs(e.g)/wide; int k=kind(id); if(e.r>1.8*wide||r.z>(m<2.?.9:.4)||k==1||(k>=8&&m>2.&&Z(id,2).w<40.)) return false; c=hug(c,uMk); d=flow(c); if(r2.x>.5) d=-d; fol=1.6; len=34.+40.*r2.y; if(Z(id,5).x>.5&&k>=8) len*=.5; wid=.75; if(uMk>1.&&k<8) wid*=uBig/uMk; bow=(r2.z-.5)*.25; col=vec4(${PEN_OF}*(m<2.?1.05:.7),1); return true;`, ink: `${TAPER} int at=idAt(uL,vP); if(uBig>1.&&at!=vI&&kind(at)>=8) discard; k*=.7+.4*vn(vec2(t*vD.x/uBig*.3,vD.z*50.)); o=vec4(vC.rgb*k,k);` });
  // small blobs where the ball had gathered ink
  marks(P, 'bpBlob', I, un, { cell: 46, salt: 12, blend: 'add', live: 0, pick: `if(r.z>.3||v.r>.8||kind(id)>=8) return false; len=2.4+2.*r2.x; wid=1.1+.9*r2.y; col=vec4(${PEN_OF}*2.6,1); return true;`, ink: `float k=clamp(1.-length(vec2((t-.5)*2.,v/(w+.01))),0.,1.); k=smoothstep(0.,.35,k); o=vec4(vC.rgb*k,k);` });
  P.pass('bpPage', P.target('out'), { ...un, uI: I, uPaper: k.paper, uSq: k.squares, uPeople: k.people, uAround: k.around, uLips: k.lips }); soften(P); };
export const BALLPOINT = { ...BASE, engine: 'ballpoint', dogSigma: 1.1, lineGain: 30, simplify: .5, wobble: .45, inkSets: BALLPOINT_INKS };
