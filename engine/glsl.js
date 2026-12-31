export const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform vec2 uR; uniform float uS; uniform float uSeed; uniform float uBig; uniform vec4 uSheetAt;
// Where a point of the picture lies on the paper (units of 720). Every drawing is made on a fresh sheet, never laid down in quite the same place: ruled lines, weave, stains and grain that belong to the paper are looked up here.
vec2 onSheet(vec2 q){ vec2 c=uR/uS*.5; q-=c; return vec2(q.x-uSheetAt.w*q.y,q.y+uSheetAt.w*q.x)+c+uSheetAt.xy; }
float h1(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x); }
vec3 h3(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yxz+33.33); return fract((q.xxy+q.yzz)*q.zyx); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ return .5*vn(p)+.27*vn(p*2.03+7.1)+.15*vn(p*4.1+3.7)+.08*vn(p*8.3+1.3); }
// The direction of a slope. Where the picture is completely flat there is none, and some graphics cards (Macs) answer atan(0,0) with 'not a number', which then spreads as black blots.
float at2(float y,float x){ return abs(x)+abs(y)<1e-12?0.:atan(y,x); }
float lum(vec3 c){ return dot(c,vec3(.299,.587,.114)); }
int idAt(sampler2D t, vec2 p){ return int(texelFetch(t,ivec2(clamp(p,vec2(0),uR-1.)),0).r*255.+.5); }
`;
export const VS = HEAD + `out vec2 vP; void main(){ vec2 q=vec2((gl_VertexID<<1)&2,gl_VertexID&2); vP=q*uR; gl_Position=vec4(q*2.-1.,0,1); }`;
const F = b => HEAD + `in vec2 vP; out vec4 o;\n` + b;
// The wobble of one drawing. Where the noise starts, how it is turned, how coarse and how strong it is are new random numbers for every drawing
// (uWA start of the two noises, uWB turn and coarseness, uWC strengths, uSheet how the paper lay), so no two drawings share a pattern. uMove: each part is also put down a little off.
export const WARP = `uniform float uWob; uniform int uNB; uniform vec4 uBump[16]; uniform vec2 uMove[16]; uniform vec4 uWA,uWB; uniform vec2 uWC; uniform vec3 uSheet; uniform vec4 uSway;
// the slow movement of a still picture: uSway = cos and sin of the place in the loop, how far, which field. It comes back to where it began.
vec2 sway(vec2 p){ if(uSway.z<=0.) return p; vec2 c=(p-uR*.5)/uS,q=c*.0046+uSway.w; vec2 a=vec2(vn(q),vn(q+31.7))-.5,b=vec2(vn(q+77.1),vn(q+11.9))-.5,e=vec2(vn(q*1.9+5.3),vn(q*1.9+49.))-.5; float tw=2.*uSway.x*uSway.y,t=uSway.z; vec2 d=(a*uSway.x+b*uSway.y)*44.+e*tw*20.+vec2(-c.y,c.x)*.012*uSway.y; return p+(d*t-c*.055*t)*uS; }
vec2 warp(vec2 p){ p=sway(p); vec2 q=p/uS; q=vec2(q.x*uWB.x-q.y*uWB.y,q.x*uWB.y+q.y*uWB.x); vec2 a=vec2(fbm(q*uWB.z+uWA.xy),fbm(q*uWB.z+uWA.zw))-.5, b=vec2(vn(q*uWB.w+uWA.zy),vn(q*uWB.w+uWA.xw))-.5;
 vec2 c=(p-uR*.5)/uS; vec2 d=(a*uWC.x+b*uWC.y+uSheet.xy+vec2(-c.y,c.x)*uSheet.z)*uWob*uS; for(int i=0;i<uNB;i++){ vec2 v=p-uBump[i].xy; float k=exp(-dot(v,v)/(uBump[i].z*uBump[i].z)); d-=v*k*uBump[i].w+uMove[i]*k; } return p+d; }`;
export const warpPhoto = F(WARP + `uniform sampler2D uA; void main(){ o=texture(uA,warp(vP)/uR); }`);
// region ids with a small majority vote, which rounds off jagged corners the way a hand does
export const warpLabel = F(WARP + `uniform sampler2D uA; uniform float uRound; void main(){ vec2 c=warp(vP); int ids[13]; vec2 k[13]; k[0]=vec2(0); k[1]=vec2(1,0); k[2]=vec2(-1,0); k[3]=vec2(0,1); k[4]=vec2(0,-1); k[5]=vec2(.7,.7); k[6]=vec2(-.7,.7); k[7]=vec2(.7,-.7); k[8]=vec2(-.7,-.7); k[9]=vec2(.45,0); k[10]=vec2(-.45,0); k[11]=vec2(0,.45); k[12]=vec2(0,-.45);
 for(int i=0;i<13;i++) ids[i]=idAt(uA,c+k[i]*uRound*uS); int best=ids[0],bn=0; for(int i=0;i<13;i++){ int n=0; for(int j=0;j<13;j++) if(ids[j]==ids[i]) n++; if(n>bn){bn=n;best=ids[i];} }
 o=vec4(float(best)/255.,0,0,1); }`);
// blur that never leaves its own region and respects strong tone steps
export const smooth_ = F(`uniform sampler2D uA,uL; uniform vec2 uD; uniform float uRange,uTol; void main(){ int id=idAt(uL,vP); vec4 c=texture(uA,vP/uR); vec4 s=vec4(0); float w=0.;
 for(int i=-6;i<=6;i++){ vec2 q=vP+uD*float(i); vec4 t=texture(uA,q/uR); float g=exp(-float(i*i)/14.); if(idAt(uL,q)!=id) g*=uTol; vec3 d=t.rgb-c.rgb; g*=exp(-dot(d,d)/uRange); s+=t*g; w+=g; } o=s/w; }`);
// tone per pixel: 0 deep, 1 shadow, 2 base, 3 light. uT row 5 = thresholds (shadow, deep, light, detail) 
export const tone = F(`uniform sampler2D uA,uB,uL,uT; void main(){ int id=idAt(uL,vP); vec4 t=texelFetch(uT,ivec2(id,5),0),k=texelFetch(uT,ivec2(id,6),0); float l=lum(texture(uA,vP/uR).rgb),m=lum(texture(uB,vP/uR).rgb);
 float n=(vn(vP/uS*.09+uSeed*11.)-.5)*.035; l+=n; float T=2.; if(l>t.z||(l-m)>k.y) T=3.; if(l<t.x||(l-m)<-k.x) T=1.; if(l<t.y||(l-m)<-k.x*(t.w>.5?3.4:2.1)) T=0.; o=vec4(float(id)/255.,T/3.,l,1); }`);
export const tensor = F(`uniform sampler2D uA; float L(vec2 d){ return lum(texture(uA,(vP+d*uS)/uR).rgb); } void main(){ float a=L(vec2(-1,-1)),b=L(vec2(0,-1)),c=L(vec2(1,-1)),d=L(vec2(-1,0)),e=L(vec2(1,0)),f=L(vec2(-1,1)),g=L(vec2(0,1)),h=L(vec2(1,1));
 float x=(c+2.*e+h-a-2.*d-f)*.25,y=(f+2.*g+h-a-2.*b-c)*.25; o=vec4(x*x,y*y,x*y,sqrt(x*x+y*y)); }`);
export const blur = F(`uniform sampler2D uA; uniform vec2 uD; void main(){ vec4 s=vec4(0); float w=0.; for(int i=-7;i<=7;i++){ float g=exp(-float(i*i)/18.); s+=texture(uA,(vP+uD*float(i))/uR)*g; w+=g; } o=s/w; }`);
const FLOW = `uniform sampler2D uE; vec2 flow(vec2 p){ vec4 j=texture(uE,p/uR); float a=.5*at2(2.*j.z,j.x-j.y)+1.5707963; return vec2(cos(a),sin(a)); } float coh(vec2 p){ vec4 j=texture(uE,p/uR); return sqrt((j.x-j.y)*(j.x-j.y)+4.*j.z*j.z)/(j.x+j.y+2e-4); }`;
export const dog = F(FLOW + `uniform sampler2D uA; uniform float uSig; void main(){ vec2 t=flow(vP),n=vec2(-t.y,t.x); float a=0.,b=0.,wa=0.,wb=0.; for(int i=-8;i<=8;i++){ float x=float(i)*uSig*.45; float l=lum(texture(uA,(vP+n*x)/uR).rgb); float g=exp(-x*x/(2.*uSig*uSig)),h=exp(-x*x/(2.*uSig*uSig*2.56)); a+=l*g;wa+=g;b+=l*h;wb+=h; } o=vec4(b/wb-a/wa+.5,0,0,1); }`);
// lines: dark ridges in the photo followed along the form, plus some of the borders between regions
export const lines = F(FLOW + `uniform sampler2D uA,uL,uT; uniform float uGain,uBorder,uEps; void main(){ float s=0.,w=0.; for(float dir=-1.;dir<2.;dir+=2.){ vec2 p=vP,t=flow(p)*dir; for(int i=0;i<9;i++){ float g=exp(-float(i*i)/22.); s+=(texture(uA,p/uR).r-.5)*g; w+=g; vec2 q=flow(p); if(dot(q,t)<0.) q=-q; t=q; p+=t*1.2*uS; } }
 int id=idAt(uL,vP); float det=texelFetch(uT,ivec2(id,6),0).z; float l=clamp((s/w-uEps)*uGain*det,0.,1.); l*=.35+.95*smoothstep(.3,.62,fbm(vP/uS*.012+uSeed*17.)); float e=0.; int other=id; vec2 k[4]; k[0]=vec2(1,0); k[1]=vec2(-1,0); k[2]=vec2(0,1); k[3]=vec2(0,-1); for(int i=0;i<4;i++){ int q=idAt(uL,vP+k[i]*uS); if(q!=id) other=q; }
 if(other!=id){ float lo=float(min(id,other)),hi=float(max(id,other)); float keep=h1(vec2(lo*7.+uSeed*31.,hi*3.+1.)); float n=vn(vP/uS*.018+uSeed*9.); float wa=texelFetch(uT,ivec2(id,6),0).w,wb=texelFetch(uT,ivec2(other,6),0).w,wt=min(wa,wb)<0.?0.:max(wa,wb); e=step(1.-uBorder*wt,keep*.62+n*.5); } o=vec4(l,e,0,1); }`);
// paper and base coat
export const base = F(FLOW + `uniform sampler2D uL,uT; uniform vec3 uPaper; uniform float uCoat; float tooth(vec2 p){ return .6*vn(p*.62+uSeed*90.)+.4*vn(p*1.31+uSeed*50.); }
 void main(){ vec4 t=texelFetch(uL,ivec2(vP),0); int id=int(t.r*255.+.5),tn=int(t.g*3.+.5); vec4 c=texelFetch(uT,ivec2(id,tn==2?0:tn==1?1:tn==0?2:3),0); vec4 k=texelFetch(uT,ivec2(id,7),0); float e=0.; for(int i=0;i<8;i++){ float a=float(i)*.785; if(idAt(uL,vP+vec2(cos(a),sin(a))*2.2*uS)!=id) e+=.125; }
 float pr=uCoat*k.z*(1.-.55*e)+.13*(fbm(vP/uS*.02+uSeed*4.)-.5); float a=smoothstep(-.16,.16,pr-tooth(vP/uS)); vec3 col=c.rgb*(1.+.05*(fbm(vP/uS*.03+uSeed*6.)-.5)); o=vec4(mix(uPaper,col,a),1); }`);
// one instance = one stroke of the crayon
export const strokeVS = HEAD + FLOW + `uniform sampler2D uL,uT,uK; uniform vec2 uGrid; uniform float uCell,uLen,uWid,uPress,uVar,uOver,uSalt,uSkip; uniform int uMode; uniform vec3 uInk; uniform float uAng,uFol,uTint; uniform vec2 uRange;
 out vec2 vP; out vec2 vQ; flat out vec4 vC; flat out ivec2 vI; flat out vec4 vD; flat out float vO; flat out float vL;
 void main(){ vec2 g=vec2(float(gl_InstanceID%int(uGrid.x)),float(gl_InstanceID/int(uGrid.x))); vec3 r=h3(g+vec2(uSeed*173.+uSalt*31.,uSalt*7.)),r2=h3(g.yx+vec2(uSalt*13.+5.,uSeed*97.)); vec2 c=(g+r.xy)*uCell; gl_Position=vec4(3,3,0,1); vQ=vec2(0);vP=c;vC=vec4(0);vI=ivec2(0);vD=vec4(0);vO=0.;vL=1.;
 if(c.x>=uR.x||c.y>=uR.y) return; vec4 t=texelFetch(uL,ivec2(c),0); int id=int(t.r*255.+.5),tn=int(t.g*3.+.5); vec4 k=texelFetch(uT,ivec2(id,7),0),m=texelFetch(uT,ivec2(id,6),0); vec3 col; float press=uPress,len=uLen,wid=uWid; vec2 d;
 if(uMode==2){ vec4 kk=texelFetch(uK,ivec2(c),0); d=flow(c); float s=max(kk.r,kk.g*.9); if(s<.25+.35*r.z||r2.x<uSkip) return; col=mix(uInk,texelFetch(uT,ivec2(id,2),0).rgb,.35*r2.y); press*=.55+.6*s; len*=.55+.8*r2.z; wid*=.6+.55*s+.35*r2.y; float j=(r2.x-.5)*.22; d=vec2(d.x-j*d.y,d.y+j*d.x); len*=1.-k.w; wid*=1.-.75*k.w; c+=(r.yz-.5)*.9*uS*(1.-k.w); }
 else { if(r2.x<uSkip) return; float dk=clamp(((1.-t.b)-uRange.x)/(uRange.y-uRange.x),0.,1.); if(uMode==3&&r2.z>dk*1.15) return; float a=(uAng>=0.?uAng:k.x)*6.2831853+(r.z-.5)*.34; vec2 f=flow(c); vec2 b=vec2(cos(a),sin(a)); if(dot(f,b)<0.) f=-f; float w=clamp((uFol>=0.?uFol:k.y)*smoothstep(.05,.45,coh(c)),0.,1.); d=normalize(mix(b,f,w)); int row=tn==2?0:tn==1?1:tn==0?2:3; col=texelFetch(uT,ivec2(id,row),0).rgb;
  if(uMode==1){ float q=r2.y; int alt=tn==0?(q<.55?4:1):tn==1?(q<.5?2:0):tn==3?0:(q<.45?3:q<.8?1:4); col=mix(col,texelFetch(uT,ivec2(id,alt),0).rgb,tn==0?.55:.5); press*=.8; }
  if(uMode==3){ col=mix(uInk,col,uTint); press*=.45+.75*dk; } if(uMode==1&&(lum(col)>.7||texelFetch(uT,ivec2(id,5),0).w>.5)&&r2.y>.3) return; col*=1.+uVar*(r2.z-.5)*(tn==0?1.6:lum(col)>.72?.35:1.); len*=.45+.95*r.x; wid*=.65+.7*r2.z; press*=k.z*.5+.5; }
 vec2 n=vec2(-d.y,d.x); vec2 q=vec2(float(gl_VertexID&1)*2.-1.,float(gl_VertexID>>1)*2.-1.); vec2 p=c+d*q.x*len*.5*uS+n*q.y*(wid*.5*uS+.7); vQ=q; vP=p; vC=vec4(col,press); vI=ivec2(id,tn); vD=vec4(d,r2.xy); vO=uOver*r2.z*uS; vL=len; gl_Position=vec4(p/uR*2.-1.,0,1); }`;
export const strokeFS = HEAD + `in vec2 vP; in vec2 vQ; flat in vec4 vC; flat in ivec2 vI; flat in vec4 vD; flat in float vO; flat in float vL; out vec4 o; uniform sampler2D uL; uniform int uMode; uniform float uGrain,uAlpha,uHard;
 float tooth(vec2 p){ return .6*vn(p*.62+uSeed*90.)+.4*vn(p*1.31+uSeed*50.); }
 void main(){ if(uMode!=2){ vec2 back=vP-vD.xy*sign(vQ.x)*vO; vec4 t=texelFetch(uL,ivec2(clamp(back,vec2(0),uR-1.)),0); if(int(t.r*255.+.5)!=vI.x||(uMode!=3&&int(t.g*3.+.5)!=vI.y)) discard; }
 float ends=1.-smoothstep(.72,1.,abs(vQ.x)+.16*(vn(vec2(vQ.y*2.+vD.z*70.,vD.w*90.))-.5)); float across=1.-smoothstep(.45,1.,abs(vQ.y)); float hair=.75+.5*vn(vec2(vQ.y*3.5+vD.z*50.,vQ.x*vL*.05+vD.w*40.));
 float pr=vC.a*ends*across*hair; float a=smoothstep(-uHard,uHard,pr-mix(.35,tooth(vP/uS),uGrain))*uAlpha*min(1.,ends*across*3.); o=vec4(vC.rgb*a,a); }`;
// bare paper flecks, stretched along the direction of the strokes; more of them at borders and in darks
export const fleck = F(FLOW + `uniform sampler2D uA,uL,uT; uniform vec3 uPaper; uniform float uAmt; void main(){ vec4 c=texelFetch(uA,ivec2(vP),0); vec4 t=texelFetch(uL,ivec2(vP),0); int id=int(t.r*255.+.5); vec4 k=texelFetch(uT,ivec2(id,7),0); float a=k.x*6.2831853; vec2 b=vec2(cos(a),sin(a)),f=flow(vP); if(dot(f,b)<0.) f=-f; vec2 d=normalize(mix(b,f,clamp(k.y*smoothstep(.05,.45,coh(vP)),0.,1.))); vec2 g=normalize(floor(d*6.+.5)+1e-3);
 vec2 q=vec2(dot(vP,g),dot(vP,vec2(-g.y,g.x)))/uS+uSeed*300.; float n=.62*vn(q*vec2(.13,.62))+.38*vn(q*vec2(.3,1.15)+9.); float e=0.; for(int i=0;i<8;i++){ float z=float(i)*.785; if(idAt(uL,vP+vec2(cos(z),sin(z))*3.5*uS)!=id) e+=.125; }
 float l=lum(c.rgb); float cl=fbm(vP/uS*.017+uSeed*21.); float den=uAmt*(l<.32?.05:l<.68?.04:.008)*(.3+2.4*smoothstep(.45,.72,cl))+uAmt*.075*e; float m=smoothstep(0.,.05,n-(1.-(.115+den*1.75)))*(.55+.45*vn(q*.9)); o=vec4(mix(c.rgb,mix(uPaper,c.rgb*1.5+.12,.25),m),1); }`);
export const smear = F(FLOW + `uniform sampler2D uA,uL,uT; uniform float uAmt; void main(){ vec4 t=texelFetch(uL,ivec2(vP),0); int id=int(t.r*255.+.5); vec4 k=texelFetch(uT,ivec2(id,7),0); float a=k.x*6.2831853; vec2 b=vec2(cos(a),sin(a)),f=flow(vP); if(dot(f,b)<0.) f=-f; vec2 d=normalize(mix(b,f,clamp(k.y*smoothstep(.05,.45,coh(vP)),0.,1.))); vec4 s=vec4(0); for(int i=-5;i<=5;i++){ float x=float(i); vec2 q=vP+d*x*1.1*uS+(vn(vP/uS*.25)-.5)*1.2*uS; float g=exp(-x*x/14.); vec4 u=texelFetch(uL,ivec2(clamp(q,vec2(0),uR-1.)),0); if(abs(u.r-t.r)>.001) g*=.12; else if(abs(u.g-t.g)>.1) g*=.3; s+=vec4(texture(uA,q/uR).rgb,1)*g; } vec3 c=texelFetch(uA,ivec2(vP),0).rgb; o=vec4(mix(c,s.rgb/s.w,uAmt),1); }`);
export const finish = F(`uniform sampler2D uA; uniform float uPaperTex,uSoft; void main(){ vec3 c=texture(uA,vP/uR).rgb*.4; for(int i=0;i<4;i++){ float a=float(i)*1.5708+.785; c+=.15*texture(uA,(vP+vec2(cos(a),sin(a))*uSoft*uS)/uR).rgb; } float g=vn(vP/uS*.9)*.5+vn(vP/uS*.37+4.)*.5-.5; c*=1.+g*uPaperTex; c=mix(vec3(.045,.03,.04),vec3(.985,.955,.88),pow(c,vec3(.97))); o=vec4(c,1); }`);
export const copy = F(`uniform sampler2D uA; void main(){ o=texture(uA,vP/uR); }`);
