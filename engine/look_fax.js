// Burnt fax: a picture that came out of a till printer. One sheet of thermal paper, larger than the picture on every side, and the ink that heat brings out of it: small dots in rows, bands of a weak motor, rows that slipped, dead needles, and places the sun has bleached.
// The print stays where it is; the sheet under it, with its curl, its creases and the receipt that shows through from the back, lies a little differently for every drawing.
import { MEDIA } from './engine.js'; import { S2, prep, kit, inks, code, pixel, BASE } from './look_printkit.js';
/** paper: the roll, ink: a fresh print, faded: a print that saw the sun, back: the receipt on the other side, shade: where the sheet curls away and in its creases */
export const FAX_INKS = [
  ['thermal', '#f4f2ea', '#1d232c', '#8f877b', '#6f8aa6', '#b7b1a2'], ['blueing', '#eef2f0', '#10246b', '#6189d2', '#e0764e', '#a3b9cf'], ['carbon red', '#faebd9', '#6a0d14', '#da6a3e', '#3f8f86', '#e2aa88'], ['green roll', '#dcf0d2', '#0b2f1f', '#579a5e', '#c9546f', '#94c493'],
  ['pink copy', '#facdd5', '#43103d', '#c24c88', '#2c78a8', '#e58ba8'], ['yellow copy', '#f8df76', '#2a1a0e', '#b8641c', '#237c86', '#e0a92e'], ['sepia', '#e9d8b6', '#2a1810', '#936c43', '#a8402a', '#c09c69'], ['cyan head', '#e4f5f3', '#06343f', '#2a9ba2', '#dd6a3c', '#8fcaca'],
].map(([name, paper, ink, faded, back, shade]) => ({ name, paper, ink, faded, back, shade }));
const FX = { fxShow: S2(`uniform sampler2D uW,uWide; uniform float uPx; uniform int uFat; uniform vec3 uPaper,uInk,uFaded,uBack,uShade;
   float bar(vec2 p,vec2 a,vec2 b){ return smoothstep(1.15,.35,seg(p,a,b)); }
   // the receipt on the other side, seen from behind: rows of letters on the left, sums on the right, a dashed line now and then. No letter is a real one
   float receipt(vec2 q){ q.x=-q.x; float W=342.,col=floor(q.x/W),u=q.x-col*W-14.,row=floor(q.y/19.),y=q.y-row*19.-3.; vec3 a=h3(vec2(row+3.,col*17.+5.)); if(a.x<.24||u<0.) return 0.; if(a.x>.93) return bar(vec2(mod(u,9.),y-5.),vec2(1.5,0),vec2(5.5,0))*step(u,306.);
     float big=a.x>.86?1.7:1.; u/=big; y=(y-2.)/big+2.; float ci=floor(u/9.5),n=floor(306./9.5/big); bool left=ci<3.+a.y*15.,right=ci>n-6.&&ci<n&&a.z>.3; if(!(left||right)) return 0.; vec3 g=h3(vec2(ci+col*41.,row+9.)),g2=h3(vec2(row+77.,ci+col*13.)); if(left&&g2.z>.84) return 0.; vec2 p=vec2(u-ci*9.5,y); if(y<-2.||y>13.) return 0.;
     float k=0.; if(g.x>.22) k=max(k,bar(p,vec2(1.2,0),vec2(1.2,10.))); if(g.y>.42) k=max(k,bar(p,vec2(6.2,g.y>.7?0.:5.),vec2(6.2,g.x>.6?10.:5.))); if(g.z>.3) k=max(k,bar(p,vec2(1.2,0),vec2(6.2,0))); if(g2.x>.35) k=max(k,bar(p,vec2(1.2,5),vec2(6.2,5))); if(g2.y>.45) k=max(k,bar(p,vec2(1.2,10),vec2(6.2,10))); return k; }
   // creases: long and nearly straight, as paper folds in a pocket, each strong for a part of its way. x the line itself, y its lit (+) and its shaded (-) side
   vec2 creases(vec2 p,vec2 Q){ vec2 o=vec2(0); for(int i=0;i<7;i++){ vec3 r=h3(vec2(float(i)*3.+1.,8.)); float a=i<3?(r.z-.5)*.22:(r.z-.5)*2.6+(i<5?.5:-.6); vec2 u=rot(p-Q*(.06+.88*vec2(r.x,(float(i)+r.y)/7.)),-a); float d=u.y+3.*(vn(vec2(u.x*.016,float(i)*7.))-.5)+1.2*(vn(vec2(u.x*.09,float(i)*3.))-.5),k=smoothstep(.34,.72,vn(vec2(u.x*.0042+r.y*9.,float(i)*5.)))*(i<3?1.:.75); o+=k*vec2(exp(-d*d*1.1),(d>0.?1.:-1.)*smoothstep(0.,.8,abs(d))*exp(-abs(d)*.30)); } return o; }
   void main(){ vec2 q=vP/uS,s0=onSheet(q),fq=fresh(q); float near=smoothstep(.02,.35,texture(uWide,vP/uR).g),calm=1.-.8*near,B=sqrt(uBig);
     // rows that slipped, all but those that cross a face
     float sl=floor(q.y/29./B),slip=h1(vec2(sl,31.))>.8?(h1(vec2(sl,3.))-.5)*8.*B*(1.-near):0.; vec2 s=vec2(q.x+slip,q.y)*uS; float X=uPx*float(uFat); vec2 cell=floor(s/X),p=clamp((cell+.5)*X,vec2(0),uR-1.); int id=idAt(uL,p); int k=kind(id);
     if(uFat>1&&k>=8){ X=uPx; cell=floor(s/X); p=clamp((cell+.5)*X,vec2(0),uR-1.); id=idAt(uL,p); k=kind(id); } // skin is made of the small dots
     vec4 z=Z(id,1),D=texelFetch(uD,ivec2(p),0),z5=Z(id,5),sf=texture(uSf,p/uR); float v=mix(sf.r,texture(uV,p/uR).r,.75),E=mix(1.,big(id),.5); bool face=k==8||k==9||k==11;
     if(face){ if(z5.x>.5){ v=mix(.66,1.,faceLit(z5,Z(id,0),sf.r)); if(k==9) v=.5; v=mix(v,-.1,smoothstep(.12,.5,D.b)); if(D.a>.5) v=1.; } else { float w=lum(texture(uW,p/uR).rgb),l=lum(texture(uPh,p/uR).rgb),n2=(w-l)/(w+.06); v=k==11?.97:k==9?min(v,.62):.10+v*1.02; v+=smoothstep(.02,.16,-n2)*.12; v-=smoothstep(.09,.34,n2)*.95; } }
     if(k==10||k==12) v=0.; if(k==1) v=.955; if(k==7) v+=(texture(uLic,p/uR).r-.5)*.62; if(k==3) v=v*.8+(texture(uLic,p/uR).g-.5)*.3; if(k==0&&Z(id,4).x>.5) v=dot(texture(uPh,p/uR).rgb,vec3(.35,.6,.05))*1.1; if(z.x<.5) v+=.34*smoothstep(15.,3.,-D.g)*smoothstep(.85,.2,v); if(sf.g>.6&&k!=1&&k!=3&&!face) v-=.4; if(face&&D.r<1.3*E) v-=.5; if(z.x>.5&&k<8&&D.g<1.7*E) v-=.5;
     // the motor and the head: darker and lighter bands, along the rows and across them
     float row=cell.y,ry=q.y/B,dk=pow(clamp(1.02-v*1.03,0.,1.),1.12),band=calm*(.07*sin(ry*.23+1.)+.11*(h1(vec2(row,31.))-.5)+.15*(vn(vec2(ry*.03,4.))-.5)),ex=1.04+calm*.26*(vn(vec2(q.x*.011,7.))-.5);
     int bx=int(cell.x)&3,by=int(cell.y)&3,a=(bx^by)&1,b=by&1,dd=((bx>>1)^(by>>1))&1,e=(by>>1)&1; float th=(float(a*8+b*4+dd*2+e)+.5)/16.; float on=smoothstep(-.07,.07,dk*ex+band*step(.05,dk)-mix(th,h1(cell+3.),.16)-.012);
     // each dot is a small hot square: rounded, darkest in its middle, no two equally hot
     vec2 f=abs(fract(s/X)-.5); float r=length(max(f-.29,vec2(0)))-.215,own=smoothstep(1.4,3.5,X),shape=mix(1.-.14*smoothstep(.2,.5,f.y),clamp(.5-r*X,0.,1.),own),core=smoothstep(.1,-.2,r); on*=shape*(.86+.14*h1(cell+11.));
     // needles that no longer heat, and stretches where the head lifted off the sheet
     float cx=floor(s.x/max(X,uS*2.)),dead=step(.986,h1(vec2(cx,77.)))+.75*step(.945,h1(vec2(floor(cx/3.),17.)))*step(.52,vn(vec2(cx*.3,q.y*.007))); on*=1.-min(1.,dead)*(face?.12:.9*calm);
     float lr=floor(row/2.),lh=h1(vec2(lr,53.)),lift=step(.90,lh)*smoothstep(.42,.62,vn(vec2(q.x*.0055+lh*70.,9.)))+.8*step(.62,vn(vec2(row*.21,61.)))*smoothstep(.60,.74,vn(vec2(q.x*.007,floor(row/9.)*3.+2.)))*step(.35,h1(vec2(row,5.))); on*=1.-min(.85,lift*.85)*(1.-near)*(k>=6?.4:1.);
     // the sheet: fibres, the fine lines of the rollers that polished it, the curl of the roll, creases where it was crushed in a pocket
     float fib=vn(fq*vec2(1.1,.35))*.5+vn(rot(fq,1.1)*vec2(1.3,.3))*.5,cal=vn(vec2(s0.x*.8,s0.y*.004))*.6+vn(vec2(s0.x*.17,s0.y*.002+5.))*.4,cy=s0.y+10.*sin(s0.x*.004+.6),curl=.5+.5*sin(cy*.0125+.9),roll=curl*curl*.55+.45*smoothstep(.35,.75,fbm(s0*vec2(.0016,.004)+2.));
     vec2 cr=creases(s0,uR/uS)*(1.-.6*near); float line=cr.x,side=cr.y;
     vec3 pap=uPaper*(1.+.05*(fib-.5)+.045*(cal-.5)); pap=mix(pap,uShade,.34*roll+.34*max(0.,-side)); pap+=(1.-pap)*(.40*max(0.,side)+.18*pow(1.-curl,6.)); pap*=1.-.05*line;
     vec2 bq=s0+2.*vec2(vn(s0*.02),vn(s0*.02+9.)); pap=mix(pap,uBack,.27*receipt(bq)*(1.-.9*near)*(.55+.45*vn(s0*.05+4.)));
     // the sun: broad pale places. Where the coating cracked in a crease there is no ink
     float fade=smoothstep(.42,.76,fbm(s0*.0032+vec2(8.,3.)))*.85+.15*vn(vec2(q.x*.03,2.)); vec3 ik=mix(uInk,uFaded,fade*(.74-.40*near)); ik=mix(mix(ik,uFaded,.35),ik,mix(1.,core,own)); on*=1.-.75*clamp(line*1.2-.25,0.,1.)*vn(fq*.7);
     vec3 c=mix(pap,ik*(1.+.10*(fib-.5)),on*(.97-.16*fade)); o=vec4(c*1.02,1); }`),
  fxWho: S2(`void main(){ int id=idAt(uL,vP); o=vec4(Z(id,1).x,kind(id)>=8?1.:0.,0,1); }`) };
MEDIA.fax = (P, c) => { P.add(FX); const M = P.mark, flat = !c.regions.some((r) => code(r) >= 6), x = prep(P, c, { pen: 1.2, tone: (i) => i.cd === 0 ? { extra: [flat ? 1 : 0, 0, 0, 0] } : i.skin ? { mid: .84, spread: 1.25 } : i.cd === 7 ? { mid: .30, spread: 1.15 } : i.cd === 6 ? { mid: .25 + .6 * i.k, spread: 1 } : i.cd === 3 ? { mid: .36 + .25 * i.k, spread: 1.3, loc: 2.4 } : i.cd === 5 ? { mid: .6, spread: 1.2 } : null }), un = kit(P, x, .7 * Math.max(1, Math.sqrt(M)), 1.8 * Math.max(1, Math.sqrt(M))), { px, fat } = pixel(Math.max(2, Math.round(2.1 * P.S)), M, un.has[2] ? 1.5 : 1),
    k = inks(P, 'fax', c, FAX_INKS, (a, b, at) => ({ paper: at(a.map((v) => v * .12 + 210), 238), ink: at(b.map((v) => v * .6), 26), faded: at(b, 122), back: at(a, 120), shade: at(a.map((v) => v * .4 + 120), 176) }));
  P.pass('fxWho', P.target('fxW', true), un); const wide = x.bl(x.bl(P.T.fxW, 'fw0', 3), 'fw', 7); P.pass('fxShow', P.target('out'), { ...un, uWide: wide, uPx: px, uFat: fat, uPaper: k.paper, uInk: k.ink, uFaded: k.faded, uBack: k.back, uShade: k.shade }); };
export const FAX = { ...BASE, engine: 'fax', simplify: .5, wobble: .15, spray: true, inkSets: FAX_INKS };
