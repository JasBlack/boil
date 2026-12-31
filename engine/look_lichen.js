// Lichen on slate: nobody drew this, it grew. Pale crusts make the light of a face, a thinner green one its half shade, the bare wet stone its darks; hair is golden shield lichen with its fruit discs, clothes are map lichen with black cracks.
// The rock itself never changes: its layers, cracks and the loose crusts on it have fixed places, and the people grow over them. The rest of the picture is only a grey bloom and a worn groove in the stone.
import { MEDIA } from './engine.js'; import { F, prep, blur, clamp, inks, strong, remember, PEOPLE, lin3, mix3 } from './look_matter.js';
const SH = {
  // r height, g which crust (0 bare stone, 1 gold, 2 map lichen, 3 pale, 4 green), b place in the crust from its rim, a one more random number: above 1.5 a fruit disc, above 2.5 a crack
  lcGrow: F(`vec2 areo(vec2 u,float s){ vec4 k=cells(u/s+vn(u*.12)*.5,.95); return vec2(k.y*s,h1(k.zw)); }
   // a loose crust: x how far inside, y which kind, z how far from its middle
   vec3 loose(vec2 u,float s,float at,float keep,float n){ vec2 a=u*.02/uBig; vec4 th=cells(u/s+at+(vec2(fbm(a),fbm(a+30.))-.5)*.35,.9); vec3 r=h3(th.zw+at+2.); vec2 v=u/s+at-th.zw-.5; float lob=(vn(vec2(at2(v.y,v.x)*7.,r.x*30.))-.5)*.10; float R0=(.20+.26*r.x)*step(r.y,keep),q=min(R0-th.x,th.y*.9-.02)+lob+n*.30; if(R0<.01) q=-1.; float x=fract(r.y*37.); if(x>.45&&R0>.01) q=min(q,.10-abs(th.x-R0*.70)*.9+n*.12); return vec3(q*sqrt(s/uBig/58.),r.z<.34?1.:r.z<.62?4.:r.z<.80?2.:3.,th.x/max(R0,.05)); }
   void main(){ vec2 u=vP/uS; int id=idAt(uLab,vP); vec4 y=Z(id,1),z=Z(id,2); float cl=y.x,t=tone(vP),d=edge(vP),fs=y.y>.5?clamp(z.x/210.,.3,1.):1.,sz=max(.3,z.z);
    // the slab lies a little differently each time, what grows on it does not. m: size of the crusts here, hm: how thick they get
    vec2 b=onSheet(u); float m=mBig(id),hm=m==1.?1.:pow(m,.7); float st=floor(fbm(vec2(b.x*.010+b.y*.004,b.y*.017))*13.+.16*vn(b*.09)); float h=st*2.0+fbm(b*vec2(.05,.12))*1.8+fbm(b*.5)*.8; float ck=abs(fbm(b*.011+20.)-.47)/.012; h-=3.*exp(-ck*ck*8.);
    float n=(fbm(u*.055/m+3.)-.42)*.42+(vn(u*.33/m)-.5)*.11,nf=n*mix(.55,1.,fs); float k=0.,cov=-1.,heart=.5;
    if(y.w>.5){ cov=z.w==2.?t+nf*.08-.10:z.w==1.?.3:t+nf*.08-.36; k=z.w==1.?5.:t>.40?3.:4.; }
    else if(cl==6.){ float q=t+nf*.42; cov=q-mix(.25,.29,fs); k=q>.57?3.:4.; }
    else if(cl==7.){ float q=t+n*.8+.10; cov=q-.13; k=1.; heart=q*1.1; }
    else if(y.y>.5){ float q=t+n*.7; cov=q-.30; k=z.w>5.?z.w-6.:2.; }
    else { float cl2=smoothstep(.36,.62,fbm(u*.0045/pw(.5)+11.)); vec3 a=loose(u,142.*pw(.85),0.,.16+.36*cl2,n),a2=loose(u,56.*uBig,31.,.10+.27*cl2,n); if(a.x<=0.) a=a2; if(a.x<=0.&&uBig>1.) a=loose(u,30.*uBig,57.,(.06+.26*cl2)*clamp((uBig-1.)*1.5,0.,1.),n); cov=a.x; k=a.y; heart=1.-a.z; }
    float age=smoothstep(.0,.07,cov),fr=0.; if(cov>0.){ if(k==1.){ vec2 a=areo(u+(fbm(u*.1/m)-.5)*8.*m,5.2*m); h+=hm*(age*(2.2+1.9*smoothstep(0.,1.6*m,a.x)+a.y*1.2)+1.3*exp(-cov*cov/.0009)); fr=a.y; if(a.y>.70&&heart>.35){ vec4 c=cells(u/(6.5*m)+4.,.8); h+=hm*(smoothstep(.42,.30,c.x)*1.8-smoothstep(.27,.12,c.x)*1.2); if(c.x<.36) fr=2.; } }
      else if(k==2.){ vec2 a=areo(u,4.6*sz); h+=hm*age*(.4+2.2*smoothstep(.15*m,1.3*m,a.x)); fr=a.x<.42*(m>1.?pow(m,.6):m)?3.:a.y; } else { float w=(k==3.?6.8:4.)*sz; vec2 a=areo(u*1.02+9.,w); float cr=smoothstep(.0,1.1*m,a.x); h+=hm*(age*(1.6+(k==3.?1.3:1.7)*cr*smoothstep(.02,.16,cov)+.7*a.y)+.9*exp(-(cov-.05)*(cov-.05)/.0009)); fr=a.y*.9; if(a.x<.3*sz&&cov>.08) fr=3.; } h+=fbm(u*.9)*.9; } else k=0.;
    if(y.y>.5){ if(cl!=7.&&d<2.*m&&y.w<.5) h-=1.6*hm*(1.-d/(2.*m)); } else { float g=max(0.,1.-d/2.6); h-=2.2*g*(.4+.6*vn(u*.2)); if(d<1.2) k=min(k,k*step(.4,vn(u*.35+2.))); }
    o=vec4(h*.1,k,clamp(cov*4.,0.,1.),fr); }`),
  lcLight: F(`uniform sampler2D uH,uB; uniform vec3 uStone,uGold,uMap,uPale,uHalf,uRed; float H(vec2 p){ return texture(uH,p/uR).r*10.; }
   void main(){ vec2 u=vP/uS,e=vec2(.8*uS,0); vec4 m=texelFetch(uH,ivec2(vP),0); float h=H(vP),t=tone(vP),cov=m.b,fr=m.a; int k=int(m.g+.5),id=idAt(uLab,vP); vec4 y=Z(id,1); vec2 bo=onSheet(u); vec2 g=vec2(H(vP+e)-H(vP-e),H(vP+e.yx)-H(vP-e.yx))/1.6; vec3 n=normalize(vec3(-g*.52,1.)),K=normalize(vec3(-.60,-.58,.50)); float sh=0.; for(int i=1;i<12;i++){ float s=float(i)*1.5; sh=max(sh,smoothstep(0.,2.4,H(vP+K.xy*s*uS)-h-s*.42)); } float ao=clamp(1.-.16*max(0.,texture(uB,vP/uR).r*10.-h),.25,1.);
    float f=fbm(u*.3)*.6+vn(u*1.3)*.4; if(y.y<.5) t=.55+.25*(vn(u*.05)-.5); float fb=fbm(bo*.3)*.6+vn(bo*1.3)*.4; vec3 c=uStone*mix(.50,1.32,fb*.7+.5*fbm(bo*vec2(.01,.03)+2.)); c=mix(c,uStone*vec3(1.55,1.,.62),smoothstep(.55,.75,fbm(bo*.013+30.))*.5); float wet=smoothstep(.50,.58,fbm(bo*vec2(.006,.004)+8.)+.12*(vP.y/uR.y-.5));
    if(k==0&&y.y<.5){ float b=tone(vP); c*=mix(.55,1.25,b); c=mix(c,mix(uStone,uHalf,.45),.62*smoothstep(.42,1.,b)*smoothstep(.12,.62,fb+.25*b)); }
    if(k==1){ c=mix(uGold*.74,uGold*1.08,fr>1.5?0.:fr); c=mix(uGold*vec3(.38,.42,.6),c,smoothstep(.02,.6,t)*.9+.1*f); if(fr>1.5) c=mix(uGold,uRed,.62)*.80; c=mix(c,uPale*vec3(.98,.9,.42),(1.-smoothstep(0.,.5,cov))*.45); }
    else if(k==2){ c=mix(uMap*.76,uMap*1.12,fr); c*=.35+.85*smoothstep(.1,.8,t); if(fr>2.5) c=uStone*.2; }
    else if(k==3){ c=mix(uPale*.84,uPale*1.08,fr); c=mix(c,mix(uPale,uHalf,.35),.4*f); if(fr>2.5) c*=.45; c*=.62+.5*smoothstep(.3,.95,t); }
    else if(k==4){ c=mix(uHalf*.70,uHalf*1.14,fr); if(fr>2.5) c*=.42; c*=y.y>.5?.45+.95*t:.9; } else if(k==5) c=uRed*(.55+.9*t)*(fr>2.5?.55:.85+.3*fr);
    float nl=max(0.,dot(n,K)); c*=k==0?1.-.42*wet:1.; vec3 col=c*(nl*(1.-.75*sh)*vec3(2.2,2.02,1.72)+ao*vec3(.24,.29,.36)); if(k==0) col+=wet*pow(max(0.,dot(n,normalize(K+vec3(0,0,1)))),40.)*.22*(1.-sh);
    vec2 q=vP/uR-.5; float leaf=smoothstep(.45,.62,fbm(u*.007+vec2(3.,0.))); if(uRim1>.5) col*=mix(1.,.66,leaf)*(1.12-.35*q.x-.2*q.y); else col*=1.04; o=vec4(fin(col*1.12,uRim1>.5?.6:0.),1); }`),
};
/** stone: the rock, hair: golden crust, cloth: map lichen, skin: pale crust, half: the thin crust of the half shades, mouth: red caps. The first is the one the look was made for. */
export const LICHEN_INKS = [
  ['old slate', '#474a53', '#e6ba3e', '#c3ca72', '#dcddd3', '#9cbdac', '#e0502a'], ['red sandstone', '#7a3422', '#e4e8dc', '#4c9a94', '#f6dc74', '#dc9438', '#30203c'], ['plum basalt', '#33223c', '#f0683c', '#8cbca4', '#f4dccc', '#b48cc0', '#ecc824'], ['copper roof', '#14564c', '#e0506c', '#f0b088', '#e4f4cc', '#78c89c', '#f48818'],
  ['wet moss', '#3a4416', '#c8a0e0', '#ec7838', '#f6eeb4', '#a4bc48', '#c42058'], ['night rock', '#16244c', '#a4d82c', '#f07ca4', '#cce8f4', '#6094cc', '#f8542c'], ['iron', '#54180e', '#54b0ac', '#f0a428', '#f6e0c8', '#dc8470', '#241018'],
].map(([name, stone, hair, cloth, skin, half, mouth]) => ({ name, stone, hair, cloth, skin, half, mouth }));
const own = (a, b, v) => { const k = 1.6 + 1.2 * v; return { stone: strong(a, 66, k), hair: strong(b, 172, k + .8), cloth: strong([a[1], a[2], a[0]], 178, k), skin: mix3(strong(b, 214, 1.1), [236, 234, 220], .5), half: mix3(strong(a, 168, k), [170, 180, 165], .25), mouth: strong([b[0] + 40, b[1] * .6, b[2] * .5], 112, 2) }; };
const SIZE = [.36, .48, .64, .82, 1];
MEDIA.lichen = (P, c) => { P.add(SH); const set = inks(P, c, LICHEN_INKS, 'lichen', own), M = c.style.markScale ?? 1, l3 = lin3; let turn = 0;
  // without people the things in the picture have grown instead
  const men = c.regions.reduce((a, r) => a + (PEOPLE.has(r.kind) ? r.area : 0), 0), st = P.lcLone ||= {}; if (men < .018) st.on = true; else if (men > .04) st.on = false; st.on ??= false; const lum = (r) => r.rgb[0] * .3 + r.rgb[1] * .59 + r.rgb[2] * .11;
  const G = prep(P, c, { reach: 6, local: .6, regs: (G) => { const want = (r) => clamp(r.fv / 210, .36, 1), kind = remember(P, 'lichen', c, (r) => ({ s: SIZE.reduce((a, b) => Math.abs(b - want(r)) < Math.abs(a - want(r)) ? b : a), k: PEOPLE.has(r.kind) ? (lum(r) > 165 ? 3 : turn++ % 3 === 1 ? 4 : 2) : r.kind === 'veg' ? 4 : r.kind === 'ground' || r.kind === 'road' ? 3 : [2, 3, 1, 4][turn++ % 4] }), (r, v) => Math.abs(Math.log(v.s / want(r))) < .3);
    for (const r of G.regs) { const i = 2048 + r.id * 4, v = kind[r.id]; G.Zt[i + 2] = r.cls === 6 ? v.s * r.big : M * v.s ** (M > 1 ? 1 - .5 * Math.log(M) : 1); if (st.on && !r.man && r.cls >= 2 && r.cls !== 4.5) { G.Zt[1024 + r.id * 4] = 5; G.Zt[1024 + r.id * 4 + 1] = 1; G.Zt[i + 3] = 6 + v.k; } else if (r.grp === 'cloth') G.Zt[i + 3] = 6 + v.k; } } });
  P.pass('lcGrow', P.target('mxa', true), { ...G.un }); const soft = blur(P, P.T.mxa, 'mxb', .9); P.pass('lcLight', P.target('out'), { ...G.un, uH: P.T.mxa, uB: soft, uStone: l3(set.stone), uGold: l3(set.hair), uMap: l3(set.cloth), uPale: l3(set.skin), uHalf: l3(set.half), uRed: l3(set.mouth) }); };
export const LICHEN = { engine: 'lichen', inkSets: LICHEN_INKS, finish: false, paper: [70, 74, 83], ink: [24, 26, 32], round: 3, wobble: .3, simplify: 1.2, shuffle: 0, border: 0, lineGain: 0, lineEps: .02, dogSigma: 1.3, trueSkin: true };
