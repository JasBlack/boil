// Claymation: the scene is rebuilt as lumps of plasticine with real thickness, then lit like a small studio set.
import { HEAD } from './glsl.js'; import { MEDIA } from './engine.js';
const F = b => HEAD + `in vec2 vP; out vec4 o;\n` + b;
const SH = {
  // distance to the edge of the region (jump flooding): seeds are pixels whose neighbour belongs to something else
  claySeed: F(`uniform sampler2D uL; uniform sampler2D uZ; uniform int uSub; int key(vec2 p){ vec4 t=texelFetch(uL,ivec2(clamp(p,vec2(0),uR-1.)),0); int id=int(t.r*255.+.5); if(uSub==2) return int(texelFetch(uZ,ivec2(id,1),0).w+.5); return id*8+(uSub==1?int(t.g*3.+.5):0); } void main(){ int k=key(vP); bool e=key(vP+vec2(1,0))!=k||key(vP-vec2(1,0))!=k||key(vP+vec2(0,1))!=k||key(vP-vec2(0,1))!=k; o=e?vec4(vP,1,1):vec4(-9999,-9999,0,1); }`),
  clayJump: F(`uniform sampler2D uA; uniform float uStep; void main(){ vec4 b=texelFetch(uA,ivec2(vP),0); float bd=distance(b.xy,vP); for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 q=vP+vec2(x,y)*uStep; if(q.x<0.||q.y<0.||q.x>=uR.x||q.y>=uR.y) continue; vec4 t=texelFetch(uA,ivec2(q),0); float d=distance(t.xy,vP); if(d<bd){bd=d;b=t;} } o=b; }`),
  clayBelly: F(`uniform sampler2D uD,uD3,uL,uZ,uDep; uniform float uUseDep; float bev(float d,float r){ float t=1.-clamp(d/r,0.,1.); return sqrt(max(0.,1.-t*t)); }
   void main(){ ivec2 i=ivec2(vP); int id=int(texelFetch(uL,i,0).r*255.+.5); vec4 z=texelFetch(uZ,ivec2(id,0),0); float grp=texelFetch(uZ,ivec2(id,1),0).w,d=distance(texelFetch(uD,i,0).xy,vP)/uS,d3=distance(texelFetch(uD3,i,0).xy,vP)/uS; float h=z.x+bev(d,z.y)*z.y*.34; if(grp>.5) h+=bev(d3,110.)*30.+4.; h+=uUseDep*(texture(uDep,vP/uR).r-.5)*(grp>.5?150.:46.); o=vec4(vec3(h*.01),1); }`),
  clayHeight: F(`uniform sampler2D uD,uD2,uD3,uL,uT,uA,uB,uE,uBig; uniform sampler2D uZ; uniform float uPrint;
   vec2 flow(vec2 p){ vec4 j=texture(uE,p/uR); float a=.5*atan(2.*j.z,j.x-j.y)+1.5707963; return vec2(cos(a),sin(a)); }
   float bev(float d,float r){ float t=1.-clamp(d/r,0.,1.); return sqrt(max(0.,1.-t*t)); }
   void main(){ ivec2 i=ivec2(vP); vec4 t=texelFetch(uL,i,0); int id=int(t.r*255.+.5); vec4 z=texelFetch(uZ,ivec2(id,0),0); vec2 p=vP/uS; float d=distance(texelFetch(uD,i,0).xy,vP)/uS,d2=distance(texelFetch(uD2,i,0).xy,vP)/uS;
    float d3=distance(texelFetch(uD3,i,0).xy,vP)/uS; float grp=texelFetch(uZ,ivec2(id,1),0).w; float big=z.y; float h=texelFetch(uBig,i,0).r*100.+bev(d,min(9.,big))*5.5; h+=(bev(d2,5.)-1.)*1.7*z.w;                    // slab, belly, inlaid pieces
    float l=lum(texture(uA,vP/uR).rgb),m=lum(texture(uB,vP/uR).rgb); h+=(l-m)*z.z*(1.-.45*smoothstep(.0,.25,abs(l-m)));                                       // modelling: noses, folds
    float s=0.,w=0.; if(z.w<.5||z.z>30.){ } 
    if(texelFetch(uZ,ivec2(id,1),0).x>.5){ vec2 q=vP,q2=vP; for(int k=0;k<12;k++){ vec2 f=flow(q),f2=flow(q2); if(f.y<0.)f=-f; if(f2.y<0.)f2=-f2; q+=f*2.2*uS; q2-=f2*2.2*uS; s+=vn(q/uS*.21)+vn(q2/uS*.21); w+=2.; } float g=s/w-.5; h+=clamp(g*26.,-3.4,3.4); }   // hair: rolled strands
    vec2 a=p+uSeed*400.; h+=(fbm(a*.02)-.5)*(grp>.5?6.:9.)+(vn(a*.07)-.5)*1.9+(fbm(a*.3)-.5)*.42;                                   // hand pressed, lumpy
    vec2 c=floor(a/58.),fr=fract(a/58.); vec3 r=h3(c+3.); if(r.x<.62){ vec2 v=(fr-.5-(r.yz-.5)*.45)*58.; float an=r.y*6.28; v=mat2(cos(an),sin(an),-sin(an),cos(an))*v; v.y*=.72; float rr=length(v+vec2(0,7.*r.z)); float fp=sin(rr*2.1+2.2*vn(v*.13+r.xy*9.)); float mk=smoothstep(21.,11.,length(v)); h-=mk*1.05*uPrint; h+=fp*mk*.17*uPrint; } // thumb dents with prints
    vec2 c2=floor(a/33.); vec3 r2=h3(c2+91.); if(r2.x<.28){ vec2 v=fract(a/33.)-.5-(r2.yz-.5)*.5; float an=r2.z*6.28; float x=dot(v,vec2(cos(an),sin(an)))*33.,y=dot(v,vec2(-sin(an),cos(an)))*33.; h-=exp(-y*y/.7)*smoothstep(9.,5.,abs(x))*.75; } // tool nicks
    o=vec4(h,d,0,1); }`),
  clayLight: F(`uniform sampler2D uH,uHB,uHW,uL,uT,uZ; uniform float uMarble;
   float H(vec2 p){ return texture(uH,p/uR).r; }
   void main(){ ivec2 i=ivec2(vP); vec4 t=texelFetch(uL,i,0); int id=int(t.r*255.+.5),tn=int(t.g*3.+.5); vec4 z=texelFetch(uZ,ivec2(id,1),0); vec2 e=vec2(uS,0); float h=H(vP);
    vec3 n=normalize(vec3(H(vP-e)-H(vP+e),H(vP-e.yx)-H(vP+e.yx),1.75)); vec3 K=normalize(vec3(-.52,-.62,.62)); vec3 Fi=normalize(vec3(.75,.1,.55)),V=vec3(0,0,1);
    float sh=0.; float j=h1(vP+uSeed*77.); for(int k=0;k<26;k++){ float s=(float(k)+j)*(1.6+float(k)*.09); float q=H(vP+K.xy*s*uS*1.05)-(h+.5+s*.72); sh=max(sh,smoothstep(0.,2.4+s*.3,q)); }
    float ao=clamp(1.-.055*max(0.,texture(uHB,vP/uR).r-h)-.022*max(0.,texture(uHW,vP/uR).r-h),.22,1.);
    int row=z.y>.5?0:(tn==2?0:tn==1?1:tn==0?2:3); vec3 c=texelFetch(uT,ivec2(id,row),0).rgb; if(z.y<.5&&tn==1) c=mix(c,texelFetch(uT,ivec2(id,0),0).rgb,.25);
    float mb=fbm(vP/uS*.013+z.y*7.+vec2(3.2*fbm(vP/uS*.011+uSeed*50.),2.6*fbm(vP/uS*.012+uSeed*31.+8.))); c=mix(c,texelFetch(uT,ivec2(id,3),0).rgb,smoothstep(.42,.78,mb)*uMarble); c=pow(min(c,vec3(.93,.915,.885)),vec3(2.2)); c*=.93+.14*fbm(vP/uS*.05+uSeed*9.);
    float nl=dot(n,K),wrap=max(0.,(nl+.28)/1.28); vec3 sss=pow(c,vec3(.72)); float lit=wrap*(1.-.86*sh);
    vec3 col=c*lit*vec3(1.5,1.36,1.16)+sss*c*.45*smoothstep(-.35,.35,nl)*(1.-smoothstep(.1,.8,nl))*vec3(1.2,.62,.42);
    col+=c*ao*(vec3(.30,.35,.46)*(.55+.45*n.y*-1.)+.16)+c*max(0.,dot(n,Fi))*vec3(.16,.2,.3)*ao;
    vec3 Hh=normalize(K+V); float ro=z.z; float a2=ro*ro*ro*ro; float nh=max(0.,dot(n,Hh)); float D=a2/(3.14159*pow(nh*nh*(a2-1.)+1.,2.)); col+=D*.028*(1.-.9*sh)*max(0.,nl)*vec3(1.,.95,.86);
    float so=pow(max(0.,dot(n,normalize(Fi+V))),26.); col+=so*.05*vec3(.7,.85,1.)*ao; col*=ao*.35+.65; 
    vec2 q=vP/uR-.5; col*=1.06-.62*dot(q,q); col=col/(1.+.5*col)*1.17; o=vec4(pow(clamp(col,0.,1.),vec3(1./2.2)),1); }`),
  clayLens: F(`uniform sampler2D uA,uL,uZ,uDep; uniform float uFocus,uAt,uUseDep; float G(vec2 p){ if(uUseDep>.5) return 1.-smoothstep(.10,.38,uAt-texture(uDep,p/uR).r); int id=int(texelFetch(uL,ivec2(clamp(p,vec2(0),uR-1.)),0).r*255.+.5); return texelFetch(uZ,ivec2(id,1),0).w; }
   void main(){ vec3 c=texture(uA,vP/uR).rgb; vec4 s=vec4(c,1)*.6; float g=G(vP),far=(1.-g)*uFocus; float r=mix(.9,4.6,far)*uS; for(int i=0;i<28;i++){ float a=float(i)*2.39996,q=sqrt((float(i)+.5)/28.); vec2 v=vP+vec2(cos(a),sin(a))*q*r; float w=1.-.96*smoothstep(.12,.4,G(v)-g); vec3 t=texture(uA,v/uR).rgb; w*=1.+far*2.*smoothstep(.75,1.,lum(t)); s+=vec4(t,1)*w*mix(.12,1.,far); } c=s.rgb/s.w; c+=(h1(vP+uSeed*999.)-.5)*.018; o=vec4(c,1); }`),
};
const DEPTH = { sky: -26, ground: -14, road: -14, building: -18, veg: -12, thing: -9, bg: -16, hair: 8, face: 2, arm: 7, hand: 9, leg: 1, skin: 3, top: 0, dress: 0, clothes: 0, pants: -2, skirt: 0, shoe: 3, bag: 9, glasses: 12, hat: 12, scarf: 6, belt: 4, brow: 6, lips: 5, eye: 3.4, iris: 5, mouth: -4, mark: 1.5 };
const SMALL = { brow: 5, lips: 7, eye: 11, iris: 5, mouth: 5, mark: 2.5, glasses: 6 };
MEDIA.clay = (P, c) => { P.add(SH); const { S, w, h } = P, gl = P.gl, Z = new Float32Array(256 * 2 * 4), R = c.R;
  const PEOPLE = new Set(['hair', 'face', 'arm', 'leg', 'hand', 'skin', 'top', 'dress', 'clothes', 'pants', 'skirt', 'shoe', 'bag', 'glasses', 'hat', 'scarf', 'belt', 'brow', 'lips', 'eye', 'iris', 'mouth', 'mark']), isP = (r) => PEOPLE.has(r.kind) && !SMALL[r.kind];
  const faceP = c.regions.find((r) => r.kind === 'face')?.person ?? 0;
  for (const r of c.regions) { if (SMALL[r.kind] && r.person === undefined) r.person = faceP; const skin = ['face', 'arm', 'leg', 'hand', 'skin'].includes(r.kind), small = SMALL[r.kind], back = (DEPTH[r.kind] ?? -9) < -8, big = small || Math.max(10, Math.min(back ? 30 : 46, Math.sqrt(r.area * w * h) / S * .32));
    Z.set([(DEPTH[r.kind] ?? -9) + (R() - .5) * 2, big, small ? 0 : skin ? 78 : r.kind === 'hair' ? 10 : back ? 14 : 46, skin || small || r.kind === 'hair' ? 0 : 1], r.id * 4);
    Z.set([r.kind === 'hair' ? 1 : 0, skin || small || r.kind === 'hair' ? 1 : 0, r.kind === 'iris' || r.kind === 'eye' ? .32 : r.kind === 'lips' ? .4 : .47 + .08 * R(), PEOPLE.has(r.kind) ? 1 : 0], (256 + r.id) * 4); }
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, P.ztab ||= gl.createTexture()); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 256, 2, 0, gl.RGBA, gl.FLOAT, Z); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
  const dist = (sub, name) => { P.pass('claySeed', P.target(name + 'a', true, true), { uL: c.tone, uSub: sub, uZ: P.ztab }); for (let s = sub === 2 ? 64 : 32; s >= 1; s >>= 1) { P.pass('clayJump', P.target(name + 'b', true, true), { uA: P.T[name + 'a'], uStep: s }); P.swap(name + 'a', name + 'b'); } return P.T[name + 'a']; };
  const D = dist(0, 'jd'), D2 = dist(1, 'je'), D3 = dist(2, 'jf');
  let rel = c.fine; for (let i = 0; i < 2; i++) { P.pass('smooth_', P.target('tmp', true), { uA: rel, uL: c.label, uD: [2.1 * S, 0], uRange: .05, uTol: 0 }); rel = P.pass('smooth_', P.target('rel' + i, true), { uA: P.T.tmp, uL: c.label, uD: [0, 2.1 * S], uRange: .05, uTol: 0 }); }
  let dep = null; if (c.frame?.depth) { const g = new Uint8Array(w * h * 4), q = c.frame.depth; for (let i = 0; i < q.length; i++) g[i * 4] = q[i]; dep = P.tex(w, h, { data: g }); }
  let big = P.pass('clayBelly', P.target('big0', true), { uD: D, uD3: D3, uL: c.tone, uZ: P.ztab, uDep: dep || c.fine, uUseDep: dep ? 1 : 0 }); for (let i = 0; i < 3; i++) { P.pass('smooth_', P.target('tmp', true), { uA: big, uL: c.label, uD: [(2.6 - i * .7) * S, 0], uRange: 9, uTol: 0 }); big = P.pass('smooth_', P.target('big' + (1 + i % 2), true), { uA: P.T.tmp, uL: c.label, uD: [0, (2.6 - i * .7) * S], uRange: 9, uTol: 0 }); }
  P.pass('clayHeight', P.target('h0', true), { uD: D, uD2: D2, uD3: D3, uL: c.tone, uT: P.tab, uA: rel, uB: c.wide, uE: c.flow, uZ: P.ztab, uBig: big, uPrint: c.style.prints ?? 1 });
  const bl = (src, out, r) => { P.pass('blur', P.target('hx', true), { uA: src, uD: [r * S, 0] }); return P.pass('blur', P.target(out, true), { uA: P.T.hx, uD: [0, r * S] }); };
  const Hs = bl(P.T.h0, 'h1', .36), HB = bl(Hs, 'h2', 1.2), HW = bl(HB, 'h3', 4.5);
  P.pass('clayLight', P.target('art2'), { uH: Hs, uHB: HB, uHW: HW, uL: c.tone, uT: P.tab, uZ: P.ztab, uMarble: c.style.marble ?? .35 }); const people = c.regions.filter((r) => PEOPLE.has(r.kind) && r.area > .012); let at = 0; if (dep) { const ids = new Set(people.map((r) => r.id)), q = c.frame.depth, l = c.frame.labels, H = new Uint32Array(256); let n = 0; for (let i = 0; i < q.length; i += 7) if (ids.has(l[i])) { H[q[i]]++; n++; } let s = 0; for (let i = 0; i < 256; i++) { s += H[i]; if (s >= n * .3) { at = i / 255; break; } } }
  P.pass('clayLens', P.target('out'), { uA: P.T.art2, uL: c.tone, uZ: P.ztab, uDep: dep || c.fine, uUseDep: dep ? 1 : 0, uAt: at, uFocus: people.length ? 1 : 0 }); if (dep) gl.deleteTexture(dep); };
export const CLAY = { engine: 'clay', finish: false, paper: [200, 190, 180], round: 3.4, wobble: 1.1, simplify: 2.1, shuffle: .45, border: 0, lineGain: 0, lineEps: .02, dogSigma: 1.5, ink: [40, 30, 35], prints: 1, marble: .26, trueSkin: true, hold: 25, depth: true, detail: 2.4 };
