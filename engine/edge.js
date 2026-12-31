// How the selected part was cut out: torn by hand, cut with scissors, a die-cut sticker, a perforated stamp.
// Everything starts from a small distance field of the mask (jump flood, 360 lines), in units of 720 and positive outside. `margin` moves the cut out from the figure or into it.
// Torn and sticker are made from that field in the shader. Straight cuts and rows of holes need to know the way round, so for scissors and stamp the outline is read back once and walked in JavaScript.
import { HEAD } from './glsl.js'; import { makeCanvas } from '../js/util.js';
const F = (b) => HEAD + 'in vec2 vP; flat in vec2 vA; out vec4 o;\n' + b;
// vA: the middle of the figure. Tears and paper grain are looked up from there, so they move along with a person who walks through the picture.
const VS = HEAD + `uniform sampler2D uK; uniform vec2 uOver; out vec2 vP; flat out vec2 vA; void main(){ vec2 s=vec2(0); float n=1e-3; for(int y=0;y<9;y++) for(int x=0;x<16;x++){ vec2 u=(vec2(x,y)+.5)/vec2(16,9); float m=textureLod(uK,u,0.).r; s+=u*m; n+=m; } vA=(s/n*(1.+2.*uOver)-uOver)*uR/uS;
  vec2 q=vec2((gl_VertexID<<1)&2,gl_VertexID&2); vP=q*uR; gl_Position=vec4(q*2.-1.,0,1); }`;
// Where the paper tore. x: the printed top layer ends here, y: the bare white core under it ends here (both below 0 inside), z: how wide the core is.
const TEAR = `uniform vec2 uOver; uniform sampler2D uF; uniform float uRough,uSpare,uCrumb; vec2 ff_(vec2 p){ return textureLod(uF,(p/uR+uOver)/(1.+2.*uOver),0.).rg; } float f_(vec2 p){ return ff_(p).x; }
 vec2 up_(vec2 p){ vec2 e=vec2(5.*uS,0),g=vec2(f_(p+e)-f_(p-e),f_(p+e.yx)-f_(p-e.yx)); return g/max(length(g),1e-3); }
 float rid(vec2 p){ return 1.-abs(2.*vn(p)-1.); }
 vec3 tear(vec2 p, float f, vec2 A){ vec2 a=p/uS-A, b=vec2(uSeed*97.,uSeed*53.), g=up_(p); a+=(vec2(vn(a/31.),vn(a/31.+40.))-.5)*16.;
  float thin=mix(clamp(ff_(p).y/46.,.3,1.),1.,uSpare); // small heads, arms and hands are torn round more carefully
  float big=(vn(a/83.+3.)-.5)*.85+(vn(a/70.+b)-.5)*.25, mid=(rid(a/33.+9.)-.5)*.6+(vn(a/21.+b.yx)-.5)*.5, sm=(rid(a/10.5+b*.3)-.5), fi=vn(p/uS/3.6+b)-.5, tn=vn(p/uS/1.5+b)-.5;
  float e=f-(2.+19.*big+8.5*mid+4.2*sm+2.6*fi+1.4*tn)*(.12+.88*uRough)*thin;
  // on the side that was pulled towards you a broad strip of the core shows, elsewhere hardly any
  float w=(8.+22.*uRough)*(.4+.6*thin)*clamp(.06+.5*dot(g,vec2(.6,-.8))+2.6*(vn(a/88.+61.)-.5)+.9*(vn(a/29.+17.)-.5)+.3*(vn(a/40.+b)-.5),0.,1.2), wide=smoothstep(3.,14.,w), bit=vn(p/uS/5.2+b.yx)*.65+vn(p/uS/2.1+b)*.35;
  float pr=e+wide*(3.2*(rid(p/uS/7.+b)-.4)+2.2*fi)+smoothstep(.67,.73,bit)*smoothstep(-11.,-3.,e)*(1.+13.*wide)*uCrumb; if(e>0.) pr=min(pr,9.*(.72-bit+.028*e+2.-wide-uCrumb)); // pits in the top layer, and crumbs of it left on the core
  return vec3(pr,e-w-.8*uRough-.4-(1.+wide)*(2.*(vn(p/uS/6.5+b+30.)-.5)+1.5*(vn(p/uS/2.4+b)-.5)),w); }
`;
const SH = {
  egDown: F(`uniform sampler2D uA; uniform vec2 uPx,uOver; void main(){ vec2 u=vP/uR*(1.+2.*uOver)-uOver; o=vec4((texture(uA,u+uPx*vec2(.5,.5)).r+texture(uA,u+uPx*vec2(-.5,.5)).r+texture(uA,u+uPx*vec2(.5,-.5)).r+texture(uA,u-uPx*.5).r)*.25,0,0,1); }`),
  egBlur: F(`uniform sampler2D uA; uniform vec2 uD; uniform float uTight; void main(){ bool one=uD.y==0.; vec2 a=vec2(0),w=vec2(0); for(int i=-8;i<=8;i++){ float t=float(i)/8.; vec2 v=texture(uA,(vP+uD*t)/uR).rg; if(one) v=v.rr; vec2 g=vec2(exp(-t*t*2.5/(uTight*uTight)),exp(-t*t*2.5)); a+=v*g; w+=g; } o=vec4(a/w,0,1); }`),
  // specks lose their mask, pinholes are filled; whatever is a finger wide stays
  egClean: F(`uniform sampler2D uA,uW; void main(){ vec2 u=vP/uR; float m=texture(uA,u).r,w=texture(uW,u).g; o=vec4(max(m*smoothstep(.1,.19,w),smoothstep(.8,.9,w)),0,0,1); }`),
  // the outline of a field, as the way from each pixel to it: x y the way, z which side
  egSeed: F(`uniform sampler2D uA; uniform float uIso,uSign; void main(){ ivec2 i=ivec2(vP),n=ivec2(uR)-1; float v=(texelFetch(uA,i,0).r-uIso)*uSign,b=1e4; vec2 q=vec2(1e4); for(int k=0;k<4;k++){ ivec2 d=k==0?ivec2(1,0):k==1?ivec2(-1,0):k==2?ivec2(0,1):ivec2(0,-1); float t=(texelFetch(uA,clamp(i+d,ivec2(0),n),0).r-uIso)*uSign; if((v>0.)!=(t>0.)){ float s=v/(v-t); if(s<b){ b=s; q=vec2(d)*s; } } } o=vec4(q,v>0.?1.:-1.,1); }`),
  egJump: F(`uniform sampler2D uA; uniform int uStep; void main(){ ivec2 i=ivec2(vP),n=ivec2(uR); vec4 c=texelFetch(uA,i,0); vec2 q=c.xy; float b=dot(q,q); for(int y=-1;y<2;y++) for(int x=-1;x<2;x++){ ivec2 d=ivec2(x,y)*uStep,j=i+d; if(j.x<0||j.y<0||j.x>=n.x||j.y>=n.y) continue; vec2 t=texelFetch(uA,j,0).xy; if(t.x>5e3) continue; t+=vec2(d); float l=dot(t,t); if(l<b){ b=l; q=t; } } o=vec4(q,c.zw); }`),
  egDist: F(`uniform sampler2D uA; uniform float uAdd; void main(){ vec4 c=texelFetch(uA,ivec2(vP),0); o=vec4(clamp(min(length(c.xy),1e3)/uS*c.z+uAdd,-120.,120.),0,0,1); }`),
  // how thick the figure is here, measured from the outline straight in to the middle: a neck or an arm is thin, so a cut into the figure takes less off it
  egDeep: F(`uniform sampler2D uA; float D(vec2 p){ return -texture(uA,p/uR).r; } void main(){ vec2 e=vec2(4.*uS,0),g=vec2(D(vP+e)-D(vP-e),D(vP+e.yx)-D(vP-e.yx)); g/=max(length(g),1e-3); float m=D(vP); for(int i=1;i<16;i++){ float v=D(vP+g*float(i)*3.6*uS); if(v<m-1.5) break; m=max(m,v); } o=vec4(max(m,0.),0,0,1); }`),
  egMargin: F(`uniform sampler2D uA,uDeep; uniform float uM,uClose; void main(){ vec2 u=vP/uR; float m=uM; if(uM<0.){ float r=0.; for(int i=0;i<9;i++) r+=texture(uDeep,(vP+vec2(i%3-1,i/3-1)*5.*uS)/uR).r/9.; m=-min(-uM,r*mix(.26,.6,smoothstep(12.,50.,r))); } o=vec4(texture(uA,u).r-m-uClose,0,0,1); }`),
  egSoft: F(`uniform sampler2D uA,uDeep; uniform float uAdd; void main(){ float s=0.,w=0.; for(int i=0;i<9;i++){ vec2 d=vec2(i%3-1,i/3-1); float g=exp(-dot(d,d)*.6); s+=texture(uA,(vP+d*1.3)/uR).r*g; w+=g; } o=vec4(s/w+uAdd,texture(uDeep,vP/uR).r,0,1); }`),
  egRead: F(`uniform sampler2D uA; void main(){ float v=clamp(texture(uA,vP/uR).r/128.+.5,0.,.9999)*255.; o=vec4(floor(v)/255.,fract(v),0,1); }`),
  // the shape of the piece at full size. x: paper, y: height, z: printed top layer (or, for stamps, torn bits), w: loose fibre at the very edge
  egTorn: F(TEAR + `void main(){ float f=f_(vP); if(f>64.){ o=vec4(0); return; } if(f<-44.){ o=vec4(1,.6,1,0); return; } vec3 t=tear(vP,f,vA); vec2 q=vP/uS; float w=max(1.,.8*uS);
    float pa=smoothstep(.5,-.5,t.y*uS/1.2), pr=smoothstep(.5,-.5,t.x*uS/1.2)*pa; vec2 g=q+uSeed*vec2(41,77); g+=(vec2(vn(q/5.),vn(q/5.+9.))-.5)*4.;
    float pulp=.4*vn(g/6.5)+.3*vn(g/2.6)+.25*vn(g/1.3)+.2*vn(vec2(g.x*.9+g.y*.4,g.y*.9-g.x*.4)/vec2(5.,1.)), hi=mix(.1+.32*pulp+.3*smoothstep(0.,9.,-t.y),.8,pr);
    float ha=smoothstep(3.6,.0,t.y)*(1.-pa)*smoothstep(.36,.7,vn(q/2.1+uSeed*70.)*.6+vn(q/7.+uSeed*20.)*.5); o=vec4(pa,hi,pr,ha); }`),
  egSticker: F(TEAR + `uniform float uLine; void main(){ float f=f_(vP)-.35*(vn(vP/uS/38.+uSeed*30.)-.5); o=vec4(smoothstep(.5,-.5,f*uS/1.1),smoothstep(.4,-3.4,f),uLine>0.?smoothstep(.5,-.5,(f+uLine)*uS/1.1):1.,0); }`),
  // drawn on a canvas: red the piece (for a stamp the holes), blue scraps to leave out, green bits of paper left hanging in and between the holes
  egDrawn: F(TEAR + `uniform sampler2D uC; uniform float uLine,uFibre; void main(){ vec2 u=vP/uR; vec4 c=texture(uC,u); vec2 q=vP/uS; float f=f_(vP),pa=c.r,lo=c.g; float pr=1.;
    if(uFibre>0.){ float n=vn(q/2.2+uSeed*60.)*.6+vn(q/5.5+uSeed*31.)*.6-.6; pa=smoothstep(.6,-.6,f-1.6-n*4.5)*(1.-c.r)*(1.-c.b); lo*=.55+.45*smoothstep(-.35,.1,n); if(uLine>0.) pr=smoothstep(.5,-.5,(f+uLine)*uS/1.2); }
    else if(uLine>0.){ float k=1.; for(int i=0;i<8;i++){ float z=float(i)*.7854; k=min(k,texture(uC,(vP+vec2(cos(z),sin(z))*uLine*uS)/uR).r); } pr=k; }
    o=vec4(max(pa,lo),mix(.3+.5*vn(q/2.4+uSeed*9.),.72,pa),mix(0.,pr,pa),lo*(1.-pa)); }`),
  egMix: F(TEAR + `uniform sampler2D uM,uIn,uOut,uPic,uG,uB; uniform int uKind,uRim; uniform vec3 uPaper; uniform float uShade,uFeather,uTuck; vec4 G(vec2 p){ return texture(uG,p/uR); } float grain(vec2 q){ return .5*vn(q/2.7)+.3*vn(q/1.35+7.)+.45*vn(q/7.); }
   void main(){ vec2 u=vP/uR,q=vP/uS; vec3 c=texture(uOut,u).rgb; vec4 g=G(vP); const vec2 L=vec2(-.6,-.8);
    // shadow: tight where the piece lies flat, further away and softer where it curls up
    float up=vn((q-vA)/120.+uSeed*.7), out_=1.-g.r; if(out_>.0){ float k=uKind==1?.35+.95*up:uKind==3?.6+.5*up:.3+.55*up; vec2 d=-L*uS*(2.+11.*k); float s1=texture(uB,(vP-d*.35)/uR).r,s2=texture(uB,(vP-d*1.25)/uR).g; c*=1.-uShade*(1.-(1.-.62*smoothstep(.1,.9,s1))*(1.-.8*smoothstep(.04,.95,s2))); }
    if(g.r+g.a>.002){
     vec2 pI=vP; if(uTuck>0.){ vec2 h=vec2(0); float n=0.; for(int i=0;i<16;i++){ float z=float(i)*2.39996,r=sqrt((float(i)+.5)/16.); vec2 d=vec2(cos(z),sin(z))*r; float v=texture(uM,(vP+d*uTuck*1.4*uS)/uR).r; h+=d*v; n+=v/16.; } float l=length(h); if(l>.05) pI+=h/l*uTuck*uS*min(1.,2.*(1.-n)); }
     float m=texture(uM,u).r,e=max(.02,uFeather),a=smoothstep(.5-e*.5,.5+e*.5,m); vec2 z=q-vA+uSeed*vec2(13,29); vec3 white=vec3(.955,.945,.915), core=mix(uPaper,white,.8), rim;
     float gr=grain(z)-grain(z-L*.9); if(uRim==1) rim=texture(uPic,u).rgb; else { rim=uPaper*(.97+.05*vn(z/60.)); if(uKind!=3){ rim*=1.+gr*.34; } }
     vec3 top=mix(rim,texture(uIn,(uRim==1?vP:pI)/uR).rgb,a);
     vec2 px=L*uS; float rel=g.g-G(vP-px*1.1).g, pr=g.b;
     // the bare core: rough pulp, a little grey, darker right under the step where the printed layer lifts
     vec3 pulp=core*(.8+.32*g.g)*(1.+clamp(rel*1.05,-.22,.13)); float step_=G(vP+px*2.2).b-pr; pulp*=1.-(uRim==1?.2:.1)*clamp(step_,0.,1.); if(uKind==4) pulp=mix(pulp,core*vec3(.74,.75,.75)*(1.+rel),g.a);
     if(uKind==3||uKind==2) pulp=core;
     float lit=g.r-G(vP+px*(uKind==3?2.4:1.3)).r, dk=g.r-G(vP-px*(uKind==3?2.4:1.3)).r;
     top*=1.+.1*clamp(pr-G(vP+px*1.2).b,0.,1.)-.12*clamp(pr-G(vP-px*1.2).b,0.,1.)*float(uKind==1);
     vec3 pc=mix(pulp,top,pr);
     if(uKind==2||uKind==4){ pc=mix(pc,min(pc*1.12+.1,vec3(1)),clamp(lit,0.,1.)*.7); pc*=1.-.3*clamp(dk,0.,1.); }                       // the thickness of the paper catches the light on one side
     if(uKind==3){ float b=1.-g.g; pc=mix(pc,vec3(1),clamp(lit,0.,1.)*.75*b); pc*=1.-.2*clamp(dk,0.,1.)*b; float s=fract(dot(q-vA,vec2(.9,.43))/520.+.62+.02*uSeed); pc+=(.07*smoothstep(.3,.42,s)*smoothstep(.56,.5,s)+.045*smoothstep(.6,.62,s)*smoothstep(.66,.64,s))*(1.-.6*pc)*(.35+.65*(1.-a)); }
     c=mix(c,pc,g.r); if(uKind==1){ c=mix(c,core*(.68+.2*g.g),g.a*.6); }
    }
    o=vec4(c,1); }`),
};
// single hairs of paper fibre that stand out from a torn edge: one thin, bent ribbon each
const HV = HEAD + TEAR + `uniform sampler2D uK; uniform float uCell,uMany; uniform int uTorn; uniform vec2 uGrid; out float vX; out float vY; flat out float vL;
 void main(){ gl_Position=vec4(3,3,0,1); vX=vY=0.; vL=0.; vec2 c=vec2(gl_InstanceID%int(uGrid.x),gl_InstanceID/int(uGrid.x)); vec3 r=h3(c+vec2(uSeed*61.,uSeed*17.)),r2=h3(c.yx+vec2(uSeed*23.,uSeed*39.+4.)); vec2 p=(c+r.xy)*uCell*uS; if(r.z>uMany) return; float f=f_(p); if(f>50.||f<-30.) return;
  vec2 s=vec2(0); float n=1e-3; for(int y=0;y<9;y++) for(int x=0;x<16;x++){ vec2 u=(vec2(x,y)+.5)/vec2(16,9); float m=textureLod(uK,u,0.).r; s+=u*m; n+=m; } vec2 A=(s/n*(1.+2.*uOver)-uOver)*uR/uS;
  float e=uTorn==1?tear(p,f,A).y:f; if(abs(e)>uCell*.5) return; vec2 g=up_(p); p-=g*(e+1.5)*uS; float a=at2(g.y,g.x)+(r2.x-.5)*2.6,len=(5.+34.*r2.y*r2.y*r2.y+8.*r2.x)*uS,bend=(r2.z-.5)*2.6; int k=gl_VertexID>>1; float side=float(gl_VertexID&1)*2.-1.,t=float(k)/9.; vec2 q=p,d=vec2(0);
  for(int i=0;i<=k;i++){ float h=a+bend*float(i)/9.*(1.+.6*r.x*float(i)/9.); d=vec2(cos(h),sin(h)); if(i<k) q+=d*len/9.; } float w=max(.9,.62*uS); q+=vec2(-d.y,d.x)*side*w; vX=side*w; vY=t; vL=.3+.5*r.y; vec2 z=q/uR*2.-1.; gl_Position=vec4(z,0,1); }`;
const HFS = HEAD + `in float vX; in float vY; flat in float vL; uniform vec3 uPaper; out vec4 o; void main(){ float a=smoothstep(max(.9,.62*uS),.05,abs(vX))*vL*(1.-.75*vY)*.8; vec3 c=mix(uPaper,vec3(.93,.92,.89),.75)*.9; o=vec4(c*a,a); }`;

export const EDGES = { torn: 1, scissors: 2, sticker: 3, stamp: 4 };
const OVER = 32;
/** Where each edge starts. margin in units of 720, rough: 0 to 1, for a stamp the distance from hole to hole in units. */
export const EDGE_START = { torn: { margin: 20, rough: .6, rim: 'picture' }, scissors: { margin: 16, rough: .45, rim: 'paper' }, sticker: { margin: 10, rough: 0, rim: 'paper' }, stamp: { margin: 20, rough: 17, rim: 'paper' } };

function small(P, name, w, h, half) { const b = P.T[name]; if (b) return b; const gl = P.gl, t = P.tex(w, h, { half }), f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return P.T[name] = { t, f, w, h }; }
function run(P, name, out, un) { const gl = P.gl, w = out.w || P.w, h = out.h || P.h; gl.bindVertexArray(P.vao); P.use(P.prog(name, VS, SH[name]), { uR: [w, h], uS: Math.min(w, h) / 720, ...un }); gl.bindFramebuffer(gl.FRAMEBUFFER, out.f); gl.viewport(0, 0, w, h); gl.disable(gl.BLEND); gl.drawArrays(gl.TRIANGLES, 0, 3); return out; }

/** The distance to the cut line in units of 720, below 0 inside the piece. close: gaps narrower than twice this are covered by the paper, inner corners get rounder. */
function field(P, m, { margin, close, reach }) {
  // it reaches OVER units past the picture on every side, where the figure goes on as it was at the edge: a cut that leaves the picture must not bend there
  const s = P.S * Math.min(1, 360 / Math.min(P.w, P.h)), over = [OVER * P.S / P.w, OVER * P.S / P.h], w = Math.round((P.w / P.S + 2 * OVER) * s), h = Math.round((P.h / P.S + 2 * OVER) * s), t = (n, half = true) => small(P, n, w, h, half), K = { uK: m, uS: s, uOver: over };
  const blur = (src, out, r, tight) => { run(P, 'egBlur', t('egT', false), { ...K, uA: src, uD: [r * s, 0], uTight: tight }); return run(P, 'egBlur', t(out, false), { ...K, uA: P.T.egT, uD: [0, r * s], uTight: tight }); };
  const flood = (src, iso, sign, add, out, far) => { let a = 'egA', b = 'egB'; // far: how many units from the outline the distance has to be right; beyond that only the side counts
    run(P, 'egSeed', t(a), { ...K, uA: src, uIso: iso, uSign: sign }); const steps = [1]; for (let n = 1; n * 2 - 1 < far * s; n *= 2) steps.unshift(n * 2); steps.push(1); for (const n of steps) { run(P, 'egJump', t(b), { ...K, uA: P.T[a], uStep: n }); [a, b] = [b, a]; } return run(P, 'egDist', t(out), { ...K, uA: P.T[a], uAdd: add }); };
  const small0 = run(P, 'egDown', t('egM', false), { ...K, uA: m, uPx: [.5 / (P.w / P.S * s), .5 / (P.h / P.S * s)] }), wide = blur(small0, 'egW', 17, .4), clean = run(P, 'egClean', t('egC', false), { ...K, uA: small0, uW: wide }); K.uK = wide; let d = flood(clean, .5, -1, 0, 'egD', Math.max(margin + close + 6, margin < 0 ? 50 : margin < 36 && reach > 40 ? 48 : 0));
  const deep = run(P, 'egDeep', t('egT1'), { ...K, uA: d });
  d = flood(run(P, 'egMargin', t('egO'), { ...K, uA: d, uDeep: deep, uM: margin, uClose: close }), 0, 1, 0, 'egD2', reach + close); return { w, h, s, blur, K, wide, over, F: run(P, 'egSoft', t('egF'), { ...K, uA: d, uDeep: deep, uAdd: close }) };
}

/** The outlines of the piece as closed loops of [x, y] in units of 720, the piece on the right hand. They run on a little way outside the picture. */
function loops(P, q, least) {
  const gl = P.gl, w = q.w >> 1, h = q.h >> 1, t = small(P, 'egR', w, h, false), px = new Uint8Array(w * h * 4); run(P, 'egRead', t, { ...q.K, uA: q.F }); gl.bindFramebuffer(gl.FRAMEBUFFER, t.f); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const W = w + 2, H = h + 2, V = new Float32Array(W * H).fill(60), ux = q.w / w / q.s, uy = q.h / h / q.s, next = new Int32Array(W * H * 2).fill(-1), out = [];
  for (let y = 0, j = 0; y < h; y++) for (let x = 0; x < w; x++, j += 4) V[(y + 1) * W + x + 1] = (px[j] + px[j + 1] / 255 - 127.5) * 128 / 255 || 1e-4; // a ring of 'outside' round it closes every loop
  const T = 0, R = 1, B = 2, L = 3, WAY = [[], [L, B], [B, R], [L, R], [R, T], [R, T, L, B], [B, T], [L, T], [T, L], [T, B], [T, L, B, R], [T, R], [R, L], [R, B], [B, L], []];
  for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) { const i = y * W + x, c = (V[i] < 0) * 8 + (V[i + 1] < 0) * 4 + (V[i + W + 1] < 0) * 2 + (V[i + W] < 0), e = [i * 2, (i + 1) * 2 + 1, (i + W) * 2, i * 2 + 1], g = WAY[c]; for (let k = 0; k < g.length; k += 2) next[e[g[k]]] = e[g[k + 1]]; }
  for (let s = 0; s < next.length; s++) if (next[s] >= 0) { const l = []; let e = s; while (next[e] >= 0) { const n = next[e], i = e >> 1, j = e & 1 ? i + W : i + 1, f = V[i] / (V[i] - V[j]), x = i % W, y = (i / W) | 0; l.push([(x - .5 + (e & 1 ? 0 : f)) * ux - OVER, (y - .5 + (e & 1 ? f : 0)) * uy - OVER]); next[e] = -1; e = n; } let a = 0, X = 0, Y = 0; for (let i = 0, j = l.length - 1; i < l.length; j = i++) { const c = l[j][0] * l[i][1] - l[i][0] * l[j][1]; a += c; X += (l[j][0] + l[i][0]) * c; Y += (l[j][1] + l[i][1]) * c; } a /= 2; if (a > least || a < -1400) { l.area = a; l.mid = [X / 6 / a, Y / 6 / a]; out.push(l); } else if (a > 0) (out.scraps ||= []).push(l); }
  return out;
}
const noise = (seed) => (a, b = 0) => { const x = Math.sin(a * 127.1 + b * 311.7 + seed * 74.7) * 43758.5453; return x - Math.floor(x); };

/** Scissors: as few straight cuts as will go round the figure, each a little off, and where two of them meet in an inner corner the blades went a bit too far. */
function scissors(g, all, rough, sd) {
  const R = noise(sd), tol = 1.2 + 9 * rough;
  for (const [n, l] of all.entries()) {
    const cut = (a, b, o) => { const [x, y] = l[a % l.length], [X, Y] = l[b % l.length], L = Math.hypot(X - x, Y - y) || 1; let best = tol * (.8 + .4 * R(Math.round(x / 9), Math.round(y / 9))), at = -1; for (let i = a + 1; i < b; i++) { const p = l[i % l.length], d = Math.abs((X - x) * (p[1] - y) - (Y - y) * (p[0] - x)) / L; if (d > best) { best = d; at = i; } } if (at < 0) o.push(l[a % l.length]); else { cut(a, at, o); cut(at, b, o); } };
    let a = 0, b = 0; l.forEach((p, i) => { if (p[1] - p[0] * .2 < l[a][1] - l[a][0] * .2) a = i; }); l.forEach((p, i) => { if (Math.hypot(p[0] - l[a][0], p[1] - l[a][1]) > Math.hypot(l[b][0] - l[a][0], l[b][1] - l[a][1])) b = i; }); if (a > b) [a, b] = [b, a]; const o = []; cut(a, b, o); cut(b, a + l.length, o); if (o.length < 3) continue;
    const j = .5 + 2.2 * rough, q = o.map(([x, y], i) => [x + (R(n * 50 + i, 1) - .5) * j, y + (R(n * 50 + i, 2) - .5) * j]); g.moveTo(...q[0]); for (const p of q.slice(1)) g.lineTo(...p); g.closePath();
    q.forEach((p, i) => { const a = q[(i + q.length - 1) % q.length], b = q[(i + 1) % q.length], u = Math.hypot(p[0] - a[0], p[1] - a[1]) || 1, v = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1, s = ((p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0])) / u / v; if (s < -.35 && p[0] > 9 && p[1] > 9 && p[0] < g.size[0] - 9 && p[1] < g.size[1] - 9 && R(n * 50 + i, 3) < .3 + .5 * rough) { const k = (5 + 12 * R(i, 4)) * (.4 + rough); g.slits.push(R(i, 5) < .5 ? [p, [p[0] + (p[0] - a[0]) / u * k, p[1] + (p[1] - a[1]) / u * k]] : [p, [p[0] - (b[0] - p[0]) / v * k, p[1] - (b[1] - p[1]) / v * k]]); } });
  }
}

/** Stamp: holes at one distance all the way round. They sit where the outline crosses the lines of a lattice that hangs on the middle of the piece, so they stay where they were from one drawing to the next; then the spaces are evened out. */
function perforate(l, step) {
  const n = l.length, at = new Float32Array(n + 1); for (let i = 0; i < n; i++) at[i + 1] = at[i] + Math.hypot(l[(i + 1) % n][0] - l[i][0], l[(i + 1) % n][1] - l[i][1]); const len = at[n], N = Math.round(len / step); if (N < 6) return []; const [cx, cy] = l.mid, k = Math.max(2, Math.round(step * .8 / (len / n)));
  const spot = (t) => { t = ((t % len) + len) % len; let a = 0, b = n; while (b - a > 1) { const m = (a + b) >> 1; if (at[m] <= t) a = m; else b = m; } const f = (t - at[a]) / (at[a + 1] - at[a] || 1), p = l[a], q = l[(a + 1) % n]; return [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f]; };
  let c = []; for (let i = 0; i < n; i++) { const p = l[i], q = l[(i + 1) % n], a = l[(i + n - k) % n], b = l[(i + k) % n], d = Math.round(Math.atan2(b[1] - a[1], b[0] - a[0] || 1e-9) / Math.PI * 4), dx = Math.cos(d * Math.PI / 4), dy = Math.sin(d * Math.PI / 4), u = ((p[0] - cx) * dx + (p[1] - cy) * dy) / step, v = ((q[0] - cx) * dx + (q[1] - cy) * dy) / step; if (Math.floor(u) !== Math.floor(v)) c.push(at[i] + (at[i + 1] - at[i]) * Math.min(1, Math.max(0, (Math.max(Math.floor(u), Math.floor(v)) - u) / (v - u)))); }
  if (!c.length) c = [0]; const o = []; for (const t of c) { if (o.length && t - o[o.length - 1] < step * .6) o[o.length - 1] = (o[o.length - 1] + t) / 2; else o.push(t); } if (o.length > 2 && o[0] + len - o[o.length - 1] < step * .6) o.pop();
  const full = []; o.forEach((t, i) => { full.push(t); const g = (i + 1 < o.length ? o[i + 1] : o[0] + len) - t, m = Math.round(g / step); for (let j = 1; j < m; j++) full.push(t + g * j / m); });
  let t = full, home = full.slice(); for (let r = 0; r < 24; r++) t = t.map((x, i) => { const a = i ? t[i - 1] : t[t.length - 1] - len, b = i + 1 < t.length ? t[i + 1] : t[0] + len; return x + .7 * ((a + b) / 2 - x) + .06 * (home[i] - x); }); return t.map((x) => { const p = spot(x), a = spot(x - 3), b = spot(x + 3), m = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [...p, (b[0] - a[0]) / m, (b[1] - a[1]) / m]; });
}
function stamp(g, all, step, sd) {
  const R = noise(sd), Q = noise(3), r = step * .335; const holes = all.flatMap((l) => perforate(l, step).map((p) => [...p, Math.round((p[0] - l.mid[0]) / step / 1.1), Math.round((p[1] - l.mid[1]) / step / 1.1)]));
  g.beginPath(); for (const [x, y] of holes) { const k = r * (.95 + .1 * R(x | 0, y | 0)); g.moveTo(x + k, y); g.arc(x, y, k, 0, 7); } g.fill();
  if (all.scraps) { g.strokeStyle = g.fillStyle = '#00f'; g.lineWidth = 16; g.beginPath(); for (const l of all.scraps) { l.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](...p)); g.closePath(); } g.fill(); g.stroke(); } // too small for a row of holes: left out
  // where the stamp was torn off, a few bridges came away with paper from its neighbour, and some holes were never pushed out all the way. (dx, dy) points out of the piece
  g.fillStyle = '#0f0'; for (const [x, y, tx, ty, a, b] of holes) { const nx = ty, ny = -tx, h = Q(a, b), put = (list) => { g.beginPath(); list.forEach(([s, o], i) => g[i ? 'lineTo' : 'moveTo'](x + tx * s + nx * o, y + ty * s + ny * o)); g.closePath(); g.fill(); }, w = step * .5, j = (i) => R(x + i, y);
    if (h < .09) put([[w - r * .8, -r * .4], [w - r * (.8 - .3 * j(1)), r * (.3 + .5 * j(2))], [w - r * (.3 - .2 * j(3)), r * (.5 + .9 * j(4))], [w + r * (.2 + .3 * j(5)), r * (.6 + .9 * j(6))], [w + r * (.4 + .3 * j(7)), r * (.2 + .5 * j(8))], [w + r * .8, -r * .4]]); else if (h > .93) put([[-r * 1.02, -r * .3], [-r * .75, r * (.2 + .3 * j(4))], [-r * .1, -r * .1], [r * .3, r * (.5 * j(6) - .3)], [r * .8, -r * .7], [0, -r * 1.05], [-r * .8, -r * .7]]); }
}

/* o: { m the mask at full size, inside, behind, picture (targets), tuck, edge: { kind, margin, rough, rim: 'paper'|'picture', paper: [r, g, b], shade } } . Returns the finished picture. */
export function cutEdge(P, o) {
  P.add(SH); const gl = P.gl, e = o.edge, kind = EDGES[e.kind], st = EDGE_START[e.kind], margin = e.margin ?? st.margin, rough = e.rough ?? st.rough, tight = margin < 4, sd = P.sd * 100 % 97;
  const q = field(P, o.m, { margin: margin + (kind === 2 ? .5 + 2.5 * rough : kind === 4 && margin < 0 ? Math.min(-margin, rough * .3) : 0), reach: kind === 1 ? 66 : 14, close: kind === 1 ? tight ? 2.5 : 10 : kind === 2 ? tight ? 4 : 16 : kind === 3 ? tight ? 3 : 15 : tight ? 6 : Math.max(12, rough) }), pic = (e.rim || st.rim) === 'picture', un = { uK: q.wide, uF: q.F, uOver: q.over, uRough: kind === 1 ? rough : 0, uSpare: Math.min(1, Math.max(0, (margin - 6) / 30)), uKind: kind, uCrumb: pic ? 1 : .15 }, G = () => P.target('egG'); let c = null;
  if (kind === 2 || kind === 4) { const cv = P.egCanvas ||= makeCanvas(P.w, P.h); if (cv.width !== P.w || cv.height !== P.h) { cv.width = P.w; cv.height = P.h; } const g = cv.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.fillStyle = '#000'; g.fillRect(0, 0, P.w, P.h); g.setTransform(P.S, 0, 0, P.S, 0, 0); g.fillStyle = '#f00'; g.beginPath(); const all = loops(P, q, kind === 4 ? Math.max(700, 6 * rough * rough) : 500);
    if (kind === 2) { g.slits = []; g.size = [P.w / P.S, P.h / P.S]; scissors(g, all, rough, sd); g.fill('evenodd'); g.strokeStyle = '#000'; g.lineWidth = Math.max(.9, .9 / P.S); g.beginPath(); for (const [a, b] of g.slits) { g.moveTo(...a); g.lineTo(...b); } g.stroke(); } else stamp(g, all, rough, sd); c = P.tex(P.w, P.h, { data: cv }); }
  run(P, kind === 1 ? 'egTorn' : kind === 3 ? 'egSticker' : 'egDrawn', G(), { ...un, uC: c, uLine: pic ? kind === 4 ? rough * .3 + 5 : kind === 3 ? 3.2 : 1.1 : 0, uFibre: kind === 4 ? 1 : 0 }); if (c) gl.deleteTexture(c);
  const out = run(P, 'egMix', P.target('final'), { ...un, uM: o.m, uG: G(), uB: q.blur(G(), 'egS', 18, .35), uIn: o.inside, uOut: o.behind, uPic: o.picture, uRim: pic ? 1 : 0, uPaper: e.paper.map((v) => v / 255), uShade: e.shade ?? .6, uFeather: .5, uTuck: o.tuck });
  if (kind === 1 || kind === 4) { const cell = 13, gx = Math.ceil(P.w / P.S / cell), gy = Math.ceil(P.h / P.S / cell); P.use(P.prog('egHair', HV, HFS), { ...un, uCell: cell, uMany: kind === 1 ? .3 + .3 * rough : .12, uTorn: kind === 1 ? 1 : 0, uGrid: [gx, gy], uPaper: e.paper.map((v) => v / 255) }); gl.bindFramebuffer(gl.FRAMEBUFFER, out.f); gl.viewport(0, 0, P.w, P.h); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 20, gx * gy); gl.disable(gl.BLEND); }
  return out;
}
