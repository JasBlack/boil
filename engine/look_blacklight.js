// Blacklight poster: fluorescent inks printed on card, then glue and black velvet dust over everything that is not ink. Under a violet tube the inks give off more light than falls on them, and the velvet gives back nothing.
// The bands of smoke have fixed places in the picture and only roll slowly upwards; the outlines run out from the figures one after the other.
import { MEDIA } from './engine.js'; import { F, form, inks, soften, drift } from './look_form.js';
// inks, from the darkest glow to the lightest: 4 blue, 5 violet, 0 pink, 1 orange, 2 yellow; 3 green is for clothes
const SH = {
  blInk: F(`uniform vec4 uGo; uniform float uLone; float st(float x,float a){ return sm(a-.012,a+.012,x); }
   vec3 roll(float t){ t=fract(t)*4.; return t<1.?mix(uInk[0],uInk[1],t):t<2.?mix(uInk[1],uInk[2],t-1.):t<3.?mix(uInk[2],uInk[1],t-2.):mix(uInk[1],uInk[0],t-3.); }
   // a band of ink between two of velvet; w is half of its width, in turns
   float band(float f,float w){ float g=max(fwidth(f),1e-4); return g>.6?0.:sm(w+g,w-g*.4,abs(fract(f)-.5)); }
   void main(){ vec2 q=vP/uS; int id=idAt(uL,vP); int k=kind(id); vec4 v=texelFetch(uV,ivec2(vP),0),e=texture(uD,vP/uR); float s=texture(uS1,vP/uR).r,lic=texture(uLic,vP/uR).r,man=Z(id,1).x; vec3 c=vec3(0); float a=0.;
    // smoke, for every place, because a derivative needs its neighbours
    // with the size the forms of the smoke grow by one half of the way and the number of bands in them falls by the other
    vec2 qs=q/pw(.55); float few=1./pw(.45); vec2 w=vec2(fbm(qs*.0042+vec2(2.,0.)),fbm(qs*.0042+9.))-.5; vec2 g=qs*vec2(1.75,.46)+w*vec2(300.,240.); float f=(fbm(g*.0042+4.)*13.+fbm(g*.0042+w*2.)*4.)*few-uGo.x; float pl=sm(.24,.40,fbm(qs*vec2(.0035,.0028)+w*.9+21.)); float bs=band(f,.09+.24*pl),n=floor(f);
    float hl=lic*8.+q.y*.006,bh=band(hl,.39); float wv=vn(vec2(q.x*.014,q.y*.10)/uBig)*5.-uGo.z,bw=band(wv,.17); float gv=(fbm(vec2(q.x*.0035,q.y*.016)/pw(.55)+w*.6)*7.+s*3.)*few-uGo.y*.5,bg=band(gv,.40);
    float d=-e.g,W=11.5*pw(uBig<1.?1.:.8),ds=d/W+.12*(vn(q*.03)-.5)-uGo.w,bd=band(ds,.31),bin=e.r>6.*pw(.8)?1.-band((e.r+2.5*vn(q*.05))/(15.*pw(.8))-uGo.w+.5,.42):0.;
    if(k==7){ int m=int(mod(floor(hl),4.)); c=m==0?uInk[0]:m==1?uInk[1]:m==2?uInk[2]:uInk[1]; a=bh*sm(.10,.2,s+.35*(lic-.3)); }
    else if(k==8||k==9||k==11){ float x=mix(v.r,s,.5)+.02*(vn(q*.2)-.5); c=mix(uInk[4],mix(uInk[4],uInk[5],.5),st(x,.40)); c=mix(c,uInk[0],st(x,.60)); c=mix(c,mix(uInk[1],uInk[2],sm(.80,1.,x)),st(x,.80)); a=sm(.24,.27,x); if(k==9){ c=uInk[0]; a=sm(.2,.26,v.r); } if(k==11){ c=mix(uInk[2],vec3(.75,.95,1.),.8); a=sm(.45,.55,v.r); } a*=1.-sm(.55,.75,v.g); }
    else if(k==10) a=0.;
    else if(man>.5){ int h=int(mod(Z(id,1).w,4.)); float u=fract(s*3.2+e.r/26.+.3*vn(q*.02)); vec3 A=h==0?mix(uInk[3],uInk[2],sat1(s*1.2-.4)):h==1?mix(uInk[4],uInk[5],sat1(u*1.2)):h==2?mix(uInk[0],uInk[1],sat1(s*1.4-.3)):mix(uInk[5],uInk[0],sat1(s*1.3-.3)),B=h==0?uInk[2]:h==1?uInk[0]:h==2?uInk[2]:uInk[1]; c=mix(A,B,st(s,.80)); c=mix(c,h==1?uInk[0]:h==2?uInk[2]:h==3?uInk[1]:mix(uInk[2],uInk[3],.35),uLone*.8*sm(6.,46.,e.r)); a=sm(.30,.34,s)*(1.-sm(.5,.75,v.g)); a*=1.-uLone*bin; }
    else if(k==1||k==3){ c=roll(q.y/uR.y*uS+.12*mod(n,3.)+q.x*.0004); if(mod(n,4.)<1.) c=mix(uInk[4],uInk[5],fract(f)); c=mix(c,mix(uInk[4],uInk[5],.6),.75*(1.-sm(.1,.6,pl))); a=bs; if(k==3) a*=.35+.65*sm(.15,.35,v.b+.25); }
    else if(k==2){ a=bw; c=mix(uInk[4],uInk[3],sat1((wv+uGo.z)*.4-.6)); }
    else if(k==5){ c=mix(mix(uInk[4],uInk[3],.4),uInk[4],st(s,.5)); c=mix(c,uInk[5],st(s,.72)); a=sm(.40,.44,s)*(1.-sm(.45,.7,v.g)); }
    else { int m=int(mod(floor(gv),4.)); c=m==0?uInk[4]:m==1?uInk[5]:m==2?mix(uInk[4],uInk[5],.4):mix(uInk[4],uInk[3],.45); a=bg*sm(.26,.32,s)*(1.-sm(.45,.7,v.g)); }
    if(man<.5){ float far=W*(uBig<1.?12.-8.*uBig:4.); if(d<far+6.){ vec3 l=mix(uInk[2],uInk[1],sat1(d*4./far-.5)); l=mix(l,uInk[0],sat1(d*4./far-1.5)); l=mix(l,uInk[5],sat1(d*4./far-2.5)); float in_=sm(far+1.,far-1.,d); a=mix(a*sm(far+1.5,far+3.5,d),bd,in_); c=mix(c,l,in_); a*=sm(1.6*uBig,1.6*uBig+1.4,d); } }
    float gap=1.1*lBig(id,1.); a*=sm(gap,gap+1.1,e.r); o=vec4(c*a,a); }`),
  blShow: F(`uniform sampler2D uJ; void main(){ vec2 q=onSheet(vP/uS),u=vP/uR; vec4 k=texelFetch(uI,ivec2(vP),0); vec3 bl=texture(uJ,u).rgb,vi=uInk[5];
    // velvet: hairs standing up, a sheen where a hand went over it
    float f1=h1(floor(vP)+floor(uSheetAt.xy*31.)),f2=vn(q*vec2(1.7,.7)),br=fbm(q*vec2(.010,.005)+3.); vec3 vel=mix(vec3(.018),vi*.04,.7)+vi*.17*(f1*f2)*1.5*sm(.35,.7,br); vel+=bl*.09*(.4+f1);
    float pile=sm(.05,.6,k.a+(f1-.5)*.5*(1.-abs(k.a-.5)*2.)); vec3 ink=k.rgb/max(k.a,.01); ink*=.90+.16*vn(q*.9)*vn(q*.05); vec3 c=mix(vel,ink*1.02,pile); c+=vi*pile*.11*(1.-lum(ink)); c+=bl*.34;
    vec2 g=q/23.; vec3 h=h3(floor(g)+2.); if(h.z>.86){ vec2 a=(fract(g)-.5)*23.+(h.xy-.5)*12.; vec2 b=rot(a,h.x*6.3); float ls=sm(.75,.2,abs(b.y+.06*b.x*b.x-1.))*sm(5.*h.y+1.,1.,abs(b.x)); c+=vec3(.45,.55,1.)*ls*.55*(1.-k.a*.7); } o=vec4(min(c,vec3(1.)),1); }`) };
// nothing under the tube is grey: a colour of the video that has no hue gets a little of one
const lit = (c, h) => { const s = Math.max(...c) - Math.min(...c), k = Math.max(0, .5 - s / 110); return c.map((v, i) => v * (1 - k) + h[i] * k); };
MEDIA.blacklight = (P, c) => { P.add(SH); const men = c.regions.reduce((a, r) => a + (r.person != null ? r.area : 0), 0), st = P.blLone ||= {}; if (men < .018) st.on = true; else if (men > .04) st.on = false; st.on ??= false;
  // where nobody is in the picture, the things in it are the figures
  const x = form(P, c, (i) => { if (st.on && !i.cd && i.r.area > .004) i.man = true; return i.skin ? { mid: .74, spread: 1.3 } : i.cd === 7 ? { mid: .45, spread: 1.1 } : i.cd === 6 || i.man ? { mid: .58, spread: 1.15 } : null; }, [.075, 4]), un = x.un; un.uInk = inks(P, c, (a, b, d, at) => { const q = lit(a, [40, 60, 255]), r = lit(b, [255, 40, 110]), s = lit(d, [60, 255, 90]); return { pink: at(r, .40, 2.6), orange: at(r.map((v, i) => v * .7 + s[i] * .3), .58, 2.6), yellow: at(r.map((v, i) => v * .5 + s[i] * .5), .84, 1.8), green: at(s, .62, 2.6), blue: at(q, .22, 2.6), violet: at(q.map((v, i) => v * .75 + r[i] * .25), .34, 2.6) }; });
  const t = drift(c, 260) / (2 * Math.PI); P.pass('blInk', P.target('bl', true), { ...un, uLone: st.on ? 1 : 0, uGo: [t * 12, t * 8, t * 10, t * 12].map((v) => v % 48) }); x.bl(P.T.bl, 'blA', 3); x.bl(P.T.blA, 'blB', 7); P.pass('blShow', P.target('out'), { ...un, uI: P.T.bl, uJ: P.T.blB }); soften(P); };
const set = (name, pink, orange, yellow, green, blue, violet) => ({ name, pink, orange, yellow, green, blue, violet });
export const BLACKLIGHT = { engine: 'blacklight', finish: false, paper: [20, 12, 30], ink: [10, 6, 16], round: 3.2, wobble: .4, simplify: 1.2, shuffle: .7, border: .3, lineGain: 26, lineEps: .02, dogSigma: 1.3,
  inkSets: [set('black light', '#ff126b', '#ff5c05', '#fafa1a', '#1fff38', '#1a47ff', '#851afa'), set('lagoon', '#00b8ff', '#0fe8c8', '#d8ff5a', '#ff3cc8', '#2a1ed0', '#0a62ff'), set('volcano', '#ff3a00', '#ff9a00', '#fff07a', '#00d8e8', '#8a0030', '#d8004a'), set('poison', '#4be000', '#a8f000', '#f4ff70', '#ff5ae0', '#00705a', '#00a83c'), set('candy', '#ff4fd0', '#ff94b8', '#fff2c8', '#38f0ff', '#5a28e8', '#b03cff'), set('jungle night', '#ff7a00', '#ffb400', '#c8ff2e', '#ff2a6e', '#00587a', '#009a8c'), set('ice fire', '#ff2f50', '#ff8468', '#e8fbff', '#ffd21f', '#0060c8', '#00a4f0')] };
