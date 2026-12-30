// Liquid light: oil and dye between two glass dishes on an overhead projector. Every cell of oil in the people swells where the picture is light, until it touches its neighbours, and shrinks to a drop where it is dark.
// Round them big slow bubbles float in marbled dye. All of it turns very slowly round fixed places, so nothing ever jumps.
import { MEDIA } from './engine.js'; import { F, prep, blur, clock, clamp, inks, strong, remember, manBorder, PEOPLE, lin3, mix3 } from './look_matter.js';
const SH = {
  // r where in the colours the cell lies, g its dark wall, b how far inside, a cell or not
  lqCell: F(`uniform sampler2D uM; uniform float uPh;
   void main(){ vec2 u=vP/uS; int id=idAt(uLab,vP); vec4 y=Z(id,1),z=Z(id,2); float t=tone(vP);
    if(y.w>.5&&z.w!=1.){ o=vec4(t,0.,z.w>1.5&&z.w<2.5?.8:.35,1.); return; } // eyes and brows are drops of their own
    if(y.y>.5&&(z.w!=4.||t>.29)){ float s=z.z; vec2 q=u+(vec2(vn(u/s*.35),vn(u/s*.35+9.))-.5)*s*.9; vec4 k=cellsAt(q/s,.92,uPh,.07); vec3 r=h3(k.zw+3.); float big=smoothstep(3.,7.,s); float R0=mix(mix(.22,.05,big),.56,smoothstep(.12,.60,t+(r.x-.5)*.08))*(1.+.06*sin(uPh*2.+r.z*6.2832)); float e=min(k.y-.018-.028*r.y,R0-k.x); o=vec4(t,exp(-pow(abs(e-.035)/.045,2.))*mix(.55,1.,big),smoothstep(0.,.42,e),smoothstep(-.025,.05,e)); return; }
    float d=length(texelFetch(uM,ivec2(vP),0).xy)/uS; vec2 w=u+(vec2(fbm(u*.008),fbm(u*.008+40.))-.5)*60.; float best=-9.,sh=0.,big=.6;
    for(int l=0;l<4;l++){ float s=l==0?150.:l==1?64.:l==2?27.:12.,f=float(l); vec2 dr=vec2(cos(uPh+f*1.7),sin(uPh+f*1.7))*s*.15; vec4 k=cellsAt((w+dr)/s+f*13.,.85,uPh+f,.10); vec3 r=h3(k.zw+f*5.+1.); float keep=(l==0?.55:l==1?.50:.44)+(t-.45)*.5; if(l>1) keep+=.40*smoothstep(60.,8.,d); float R0=(.22+.26*r.y)*smoothstep(0.,.16,keep-r.x)*(1.+.08*sin(uPh+r.z*6.2832)); float e=min((R0-k.x)*s,(k.y-.01)*s); if(R0>.02&&e>best){ best=e; sh=e/(R0*s); big=r.z; } }
    o=vec4(big*.6+.4*t,exp(-pow(abs(best-.6)/1.5,2.)),max(0.,sh),smoothstep(-.6,.8,best)); }`),
  // r the dye under the cells, g fine veins, b people, a hair (.5), lips (.75) or another drop of the face (1)
  lqDye: F(`uniform float uPh; void main(){ vec2 u=vP/uS; int id=idAt(uLab,vP); vec4 y=Z(id,1); float t=tone(vP),lone=Z(id,2).w==4.?smoothstep(.20,.38,t):1.; if(y.y>.5&&(lone>=1.||t>.29)){ o=vec4(y.w>.5?t:y.x==6.?.10+.90*t:y.x==7.?.04+.66*t:.06+.86*t,0.,lone,y.w>.5?(Z(id,2).w==1.?.75:1.):y.x==7.?.5:0.); return; }
    vec2 a=vec2(cos(uPh),sin(uPh)),w=u+(vec2(fbm(u*.008),fbm(u*.008+40.))-.5)*60.+a*10.; float mb=fbm(w*.013+vec2(a.y*.12,2.*fbm(w*.009+a*.10))),ve=abs(fract(mb*7.)-.5); float solid=y.x==4.||y.x==2.?1.:0.; o=vec4(mix(.12+.55*smoothstep(.25,.75,mb)+.25*(t-.5)+(y.x<1.2?.05:0.),.06+.62*t+.28*(mb-.5),solid*.75),smoothstep(.10,.0,ve),y.y>.5?lone:0.,0.); }`),
  lqShow: F(`uniform sampler2D uA,uB; uniform vec3 uDeep,uCool,uGlow,uShade,uHair,uWarm,uLight; uniform vec4 uD;
   vec3 cold(float x){ x=clamp(x,0.,1.)*5.; return x<1.?mix(uDeep*.12,uDeep,x):x<2.5?mix(uDeep,uCool,(x-1.)/1.5):x<4.?mix(uCool,uGlow,(x-2.5)/1.5)+max(uCool,uGlow)*.9*(x-2.5)*(4.-x)/2.25:mix(uGlow,uGlow*1.12+.10,x-4.); }
   vec3 hot(float x){ x=clamp(x,0.,1.)*5.; return x<1.?mix(uShade*.45,uShade,x):x<2.7?mix(uShade,uWarm,(x-1.)/1.7):x<4.2?mix(uWarm,uLight,(x-2.7)/1.5):mix(uLight,mix(uLight,vec3(1.,1.,.92),.7),(x-4.2)/.8); }
   vec3 at(vec2 p){ vec4 f=texture(uA,p/uR),b=texture(uB,p/uR); vec3 c=vec3(0); float hair=smoothstep(.2,.45,b.a)*(1.-smoothstep(.55,.7,b.a)),fe=smoothstep(.6,.72,b.a);
     if(b.b>.002){ float x=b.r; vec3 k=mix(hot(x),mix(hot(x*.75),mix(uShade*.7,uHair,smoothstep(.10,.55,x)),.62),hair),fl=hot(max(0.,x-.34))*.45; vec3 q=mix(fl,k*(.80+.45*f.b),f.a); q*=1.-.72*f.g*(1.-fe); q+=k*f.b*f.b*f.b*.25; if(fe>0.){ vec3 lip=mix(hot(.24+.30*x),uHair,.38)*(.85+.9*x); q=mix(q,b.a<.86?lip*(.45+.75*f.a*(.7+.5*f.b))*(1.-.5*f.g):hot(x*1.05)*(.75+.5*x),fe); } c+=q*b.b; }
     if(b.b<.998){ vec3 g=cold(b.r),k=cold(clamp(b.r+.10+.38*f.r,0.,1.)),q=mix(g,k*(.55+.75*f.b),f.a*.92); q*=1.-.85*f.g; q+=cold(b.r+.35)*b.g*.28*(1.-f.a); c+=q*(1.-b.b); } return c; }
   void main(){ vec2 u=vP/uS,q=vP/uR-.5,off=uRim1>.5?q*3.2*uS:vec2(0); vec3 c=vec3(at(vP-off).r,at(vP).g,at(vP+off).b);
     if(uRim1<.5){ o=vec4(c*1.12,1); return; }
     vec2 v=(u-uD.xy)*(uR.x>uR.y?vec2(1.,1.08):vec2(1.08,1.)); float r=length(v)/uD.z,in_=smoothstep(1.,.985,r); c*=in_*(1.-.55*exp(-pow(abs(r-.965)/.012,2.))); c+=mix(uWarm,uLight,.5)*exp(-pow(abs(r-.992)/.004,2.))*.8*(.4+.6*fbm(vec2(at2(v.y,v.x)*9.,1.)))+uDeep*.35*exp(-max(0.,r-1.)*22.)*(1.-in_); c*=1.25-1.44*dot(q,q); o=vec4(c,1); }`),
  lqEnd: F(`uniform sampler2D uA,uB; void main(){ vec3 c=texture(uA,vP/uR).rgb*.92+texture(uB,vP/uR).rgb*.42; c=c*1.05/(1.+.16*c); o=vec4(fin(c,uRim1>.5?.25:0.),1); }`),
};
/** deep, cool, glow: the dye round the people from dark to light; shade, warm, light: the people. The first is the one the look was made for. */
export const LIQUID_INKS = [
  ['ballroom', '#3a0a9c', '#0f5ae6', '#5ce668', '#6a0a3c', '#ff5a14', '#ffd34a'], ['lime ghost', '#4a0650', '#d8127c', '#ff9a3c', '#04363a', '#0fae72', '#e6ff5c'], ['blood orange', '#04323c', '#0a8c84', '#d8f08a', '#3a0418', '#e01438', '#ffa83e'], ['ultra', '#5c1000', '#e8480a', '#ffc81e', '#1c0668', '#3a62f0', '#8cf4ff'],
  ['swamp', '#1c2604', '#6c8a0c', '#e2d830', '#48044e', '#e03c9c', '#ffd0c0'], ['ice cream', '#0c2a66', '#5a86e8', '#ffb4d2', '#5a1a08', '#e88a2c', '#fff2a8'], ['radio', '#0a0a14', '#4a30a8', '#e85ac8', '#0a3a1c', '#2cc83c', '#f4ff6e'],
].map(([name, deep, cool, glow, shade, warm, light]) => ({ name, deep, cool, glow, shade, warm, light }));
const own = (a, b, v) => { const k = 1.9 + 1.2 * v; return { deep: strong(a, 34, k + .4), cool: strong(a, 92, k), glow: mix3(strong(a, 180, k), [250, 246, 200], .18), shade: strong(b, 32, k + .3), warm: strong(b, 122, k), light: mix3(strong(b, 205, k * .8), [255, 240, 190], .35) }; };
const SIZE = [2.5, 3.3, 4.4, 5.9, 7.9, 10.5, 14, 18.5, 25]; // sizes of cells. A thing keeps its size until it no longer fits, because another size means other cells
MEDIA.liquid = (P, c) => { P.add(SH); const set = inks(P, c, LIQUID_INKS, 'liquid', own), M = c.style.markScale ?? 1, want = (r) => clamp(r.fv / 27, 2.5, 10) * (r.grp === 'hair' ? 1.4 : r.grp === 'cloth' ? 1.8 : 1) * M, near = (v) => SIZE.reduce((a, b) => Math.abs(Math.log(b / v)) < Math.abs(Math.log(a / v)) ? b : a);
  // without people the things in the picture are the warm ones: houses, cars, the street. The choice waits a little before it turns
  const men = c.regions.reduce((a, r) => a + (PEOPLE.has(r.kind) ? r.area : 0), 0), st = P.lqLone ||= {}; if (men < .018) st.on = true; else if (men > .04) st.on = false; st.on ??= false;
  const G = prep(P, c, { reach: 1, local: .95, regs: (G) => { if (st.on) for (const r of G.regs) if (!r.man && r.cls >= 2 && r.cls !== 3 && r.cls !== 4.5) { r.man = true; r.fv = r.area > .1 ? 250 : 150; r.grp = 'cloth'; G.Zt[1024 + r.id * 4 + 1] = 1; G.Zt[1024 + r.id * 4] = 5; G.Zt[2048 + r.id * 4 + 3] = 4; } const s = remember(P, 'liquid', c, (r) => near(want(r)), (r, v) => Math.abs(Math.log(v / clamp(want(r), 2.5, 25))) < .34); for (const r of G.regs) G.Zt[2048 + r.id * 4 + 2] = s[r.id]; } }), { W, H, un } = G, ph = clock(c, 150), D = [W / 2, H / 2, Math.max(W, H) * .535, 0], l3 = lin3;
  P.pass('lqCell', P.target('mxa', true), { ...un, uM: manBorder(P, G, 60), uPh: ph }); P.pass('lqDye', P.target('mxb', true), { ...un, uPh: ph });
  P.pass('lqShow', P.target('mxc', true), { ...un, uA: P.T.mxa, uB: P.T.mxb, uD: D, uDeep: l3(set.deep), uCool: l3(set.cool), uGlow: l3(set.glow), uShade: l3(set.shade), uHair: l3(strong(set.shade, 88, 1.25)), uWarm: l3(set.warm), uLight: l3(set.light) });
  const soft = blur(P, blur(P, P.T.mxc, 'mxa', 2.2), 'mxb', 5); P.pass('lqEnd', P.target('mxo'), { ...un, uA: P.T.mxc, uB: soft }); P.pass('mxAA', P.target('out'), { uA: P.T.mxo }); };
export const LIQUID = { engine: 'liquid', inkSets: LIQUID_INKS, finish: false, paper: [20, 8, 60], ink: [10, 4, 30], round: 3.4, wobble: .35, simplify: 1.3, shuffle: 0, border: 0, lineGain: 0, lineEps: .02, dogSigma: 1.3, trueSkin: true };
