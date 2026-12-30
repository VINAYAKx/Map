// Analytic PBR shaders. Every line pattern is box-filtered over the pixel footprint, so nothing shimmers.
import * as THREE from 'three';

export const U = {night: {value: 0}, time: {value: 0}, noiseTex: {value: null}};

const COMMON = `
uniform float night, time; uniform sampler2D noiseTex; varying vec3 vW;
float h31(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float h21(vec2 p){ return h31(p.xyx); }
// exact coverage of a repeating stripe [0,w) with period p over a filter width fw
float pint(float x,float p,float w){ return floor(x/p)*w+min(mod(x,p),w); }
float cov(float x,float p,float w,float fw){ fw=max(fw,.001); float a=x-fw*.5; a-=floor(a/p)*p; return clamp((pint(a+fw,p,w)-pint(a,p,w))/fw,0.,1.); }
vec4 nz(vec2 m){ return texture2D(noiseTex,m); }
`;

// Wraps a MeshStandardMaterial: body sets sCol, sRough, sMetal, sEmit and sTilt (world-space normal offset).
function surface(key, body, {extraVert = '', extraVar = '', assign = '', env = 1, params = {}} = {}) {
  const m = new THREE.MeshStandardMaterial({color: 0xffffff, side: THREE.DoubleSide, envMapIntensity: env, ...params});
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = 'varying vec3 vW;\n' + extraVert + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=(modelMatrix*vec4(position,1.)).xyz;\n' + assign);
    s.fragmentShader = COMMON + extraVar + s.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
      vec3 sCol=vec3(.2), sEmit=vec3(0.), sTilt=vec3(0.); float sRough=.9, sMetal=0.;
      { ${body} }
      diffuseColor.rgb=sCol;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=sRough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=sMetal;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal=normalize(normal+(viewMatrix*vec4(sTilt,0.)).xyz);')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=sEmit;');
  };
  m.customProgramCacheKey = () => key;
  return m;
}

// Buildings and roofs share one material. building = style, base height, building height, seed.
export const buildingMaterial = () => surface('building', `
  vec3 faceN=normalize(vFace); if(dot(faceN,cameraPosition-vW)<0.) faceN=-faceN;
  float roof=smoothstep(.75,.9,abs(faceN.y));
  float up=vW.y-vB.y, id=floor(vB.w+.5), seed=id/997., st=floor(vB.x+.5);
  vec3 T=normalize(vec3(faceN.z,0.,-faceN.x)+vec3(1e-5,0.,0.));
  float u=dot(vW.xz,T.xz);
  float fu=fwidth(u)+1e-4, fv=fwidth(vW.y)+1e-4;
  vec4 grain=nz(vec2(u,vW.y)/11.), broad=nz(vec2(u,vW.y)/90.+seed);

  float bay=1.6,flr=3.6,ww=.94,wh=.9,wr=.32,wm=.85,led=0.; vec3 wall=vec3(.06,.068,.078), glassCol=vec3(.04,.058,.078);
  if(st>.5&&st<1.5){bay=2.8;flr=3.5;ww=.5;wh=.64;wall=vec3(.36,.30,.22);wr=.9;wm=0.;led=5.;}
  else if(st>1.5&&st<2.5){bay=2.4;flr=3.2;ww=.46;wh=.6;wall=seed<.5?vec3(.20,.072,.045):vec3(.31,.14,.095);wr=.93;wm=0.;led=6.;}
  else if(st>2.5&&st<3.5){bay=4.4;flr=3.6;ww=.78;wh=.46;wall=vec3(.21,.20,.18);wr=.87;wm=0.;}
  else if(st>3.5&&st<4.5){bay=2.0;flr=4.1;ww=.76;wh=.74;wall=vec3(.038,.04,.043);wr=.55;wm=.45;led=1.;}
  else if(st>4.5){bay=2.2;flr=3.6;ww=.62;wh=.82;wall=vec3(.15,.125,.12);wr=.55;wm=0.;}
  if(st<.5&&seed>.5){glassCol=vec3(.025,.022,.018);wall=vec3(.11,.085,.055);}
  wall*=.82+.36*fract(seed*7.31);
  bool podium=up<4.6;
  if(podium){bay=4.6;flr=4.6;ww=.8;wh=.7; if(st>4.5){wall=vec3(.055,.05,.05);wr=.4;}}

  // window grid in metres, centred in each bay
  float su=u+seed*bay, ou=bay*(1.-ww)*.5, ov=flr*(1.-wh)*.55;
  float wu=cov(su-ou,bay,bay*ww,fu), wv=cov(up-ov,flr,flr*wh,fv);
  float win=wu*wv*step(.3,up)*step(up,vB.z-1.1);
  float detail=1.-smoothstep(.04,.16,max(fu/bay,fv/flr));
  vec2 cell=vec2(floor(su/bay),floor(up/flr));
  vec2 p=vec2(mod(su,bay),mod(up,flr));
  vec2 q=(p-vec2(ou,ov))/vec2(bay*ww,flr*wh);      // 0..1 inside the window

  // masonry
  vec3 face=wall*(.86+.28*grain.b)*(.9+.2*broad.g);
  if(st>1.5&&st<2.5&&!podium){
    float row=floor(vW.y/.075), mortar=max(cov(vW.y,.075,.012,fv), cov(u+mod(row,2.)*.11,.22,.012,fu));
    face*=mix(.85+.3*h21(vec2(floor((u+mod(row,2.)*.11)/.22),row)),1.,smoothstep(.02,.09,max(fu,fv)));
    face=mix(face,vec3(.27,.23,.19),mortar*.75);
  }
  if(st>.5&&st<1.5) face*=1.-.3*cov(vW.y,.7,.025,fv);
  if(st>2.5&&st<3.5) face*=1.-.35*max(cov(u,1.3,.03,fu),cov(vW.y,1.2,.03,fv));
  // cornice ledges with a shadow line under them
  if(led>0.&&!podium){
    float ledge=cov(up,flr*led,.38,fv), under=cov(up+.55,flr*led,.55,fv);
    face=mix(face*(1.-.5*under),wall*1.7,ledge); win*=1.-max(ledge,under*.6); sTilt.y+=ledge*.35;
  }
  // parapet and streaks
  face*=1.-.3*smoothstep(vB.z-1.2,vB.z-.9,up)*(1.-smoothstep(vB.z-.45,vB.z-.3,up));
  face*=1.-.22*smoothstep(.55,.85,nz(vec2(u/7.,vW.y/60.)).b);

  // mullions on glass styles, sashes elsewhere
  vec2 g2=q*vec2(bay*ww,flr*wh);
  float mull=max(cov(g2.x,st<.5?1.6:bay*ww*.5,.06,fu),cov(g2.y,st<.5?1.25:flr*wh*.5,.06,fv))*(1.-smoothstep(.015,.05,max(fu,fv)));

  // parallax interior: intersect the view ray with a box room behind the glass
  vec3 d=normalize(vW-cameraPosition);
  vec3 rd=vec3(dot(d,T),d.y,abs(dot(d,faceN))+.02);
  vec3 ro=vec3(p.x,p.y,0.), box=vec3(bay,flr,4.);
  vec3 tt=(step(vec3(0.),rd)*box-ro)/(rd+vec3(1e-5));
  float t=min(tt.x,min(tt.y,box.z/rd.z)); vec3 hp=ro+rd*t;
  float room= hp.z>box.z-.03?.55 : (hp.y<.03?.2 : (hp.y>box.y-.03?.85:.34));
  room*=1.-.4*hp.z/box.z;
  if(hp.z>box.z-.03 && fu<.04) room*=.55+.45*step(.35,h21(floor(vec2(hp.x/1.1,hp.y/1.4))+cell));  // furniture
  float rnd=h31(vec3(cell,id));
  float lit=step(podium?.35:.68,rnd);
  vec3 lamp=h31(vec3(cell.yx,id+7.))<.72?vec3(1.,.62,.28):vec3(.62,.76,1.);
  vec3 inside=mix(vec3(.62),vec3(room*1.5),detail)*lamp;
  float glass=win*(1.-mull);

  float recessShade=mix(1.,.35,smoothstep(.82,.97,q.y)*detail);
  vec3 col=mix(face,glassCol*recessShade,win);
  vec3 frame=st<.5?vec3(.16,.17,.18):vec3(.03,.032,.034);
  col=mix(col,frame,win*mull);
  sRough=mix(wr,.07+.07*h21(cell),glass); sMetal=mix(wm,.75,glass); sRough=mix(sRough,.3,win*mull); sMetal=mix(sMetal,.9,win*mull);
  // bevels around each opening give the bays depth
  float edge=.14, ex=p.x-ou, ey=p.y-ov, W=bay*ww, H=flr*wh;
  float inY=step(0.,ey)*step(ey,H), inX=step(0.,ex)*step(ex,W);
  sTilt+=T*.55*detail*inY*(step(-edge,ex)*step(ex,0.)-step(W,ex)*step(ex,W+edge));
  sTilt.y+=.55*detail*inX*(step(-edge,ey)*step(ey,0.)-step(H,ey)*step(ey,H+edge));
  // slightly uneven panes break up reflections
  sTilt+=(T*(h21(cell+3.)-.5)+vec3(0.,h21(cell+9.)-.5,0.))*.035*glass*detail;
  // fire escapes on some brick walk-ups
  if(st>1.5&&st<2.5&&vB.z<45.&&seed>.35&&!podium){
    float bayMask=cov(su,bay*4.,bay*2.,fu);
    float plat=cov(up-ov+.2,flr,.12,fv), rail=max(cov(up-ov-.7,flr,.05,fv),cov(su,.18,.03,fu)*cov(up-ov+.1,flr,.9,fv));
    float iron=max(plat,rail*.9)*bayMask; col=mix(col,vec3(.02),iron); sRough=mix(sRough,.6,iron); sMetal=mix(sMetal,.7,iron); glass*=1.-iron;
  }
  sEmit=inside*glass*(night*lit*1.5+.012*detail*(1.-night));

  if(roof>0.){
    vec4 r1=nz(vW.xz/5.+seed), r2=nz(vW.xz/47.);
    vec3 tar=mix(vec3(.035,.035,.038),vec3(.17,.155,.135),step(.55,fract(seed*3.7)));
    tar*=.75+.5*r1.b; tar*=mix(1.,.72+.56*r1.a,1.-smoothstep(.02,.1,fwidth(vW.x)));
    float seam=cov(vW.x+vW.z*.02,1.1,.07,fwidth(vW.x)+1e-4);
    tar=mix(tar,vec3(.015),seam*.7); tar*=1.-.35*smoothstep(.55,.75,r2.g);
    col=mix(col,tar,roof); sRough=mix(sRough,.93,roof); sMetal*=1.-roof; sEmit*=1.-roof; sTilt*=1.-roof;
    sTilt+=vec3(r1.r-.5,0.,r1.b-.5)*.3*roof;
  }
  // contact darkening at street level
  float ao=mix(.42,1.,smoothstep(0.,5.,up)); col*=mix(ao,1.,roof);
  sCol=col;
`, {extraVar: 'varying vec4 vB; varying vec3 vFace;\n', extraVert: 'attribute vec4 building; varying vec4 vB; varying vec3 vFace;\n', assign: 'vB=building; vFace=mat3(modelMatrix)*normal;', env: 1.25});

const asphaltBody = `
  vec4 n1=nz(vW.xz/7.), n2=nz(vW.xz/83.), n3=nz(vW.xz/1.9);
  float near=1.-smoothstep(.03,.2,fwidth(vW.x)+fwidth(vW.z));
  float lat=vR.x, along=vR.y, width=vR.z, len=vR.w;
  float fl=fwidth(lat)+1e-4, fa=fwidth(along)+1e-4;
  vec3 col=vec3(.036,.039,.044)*(.7+.6*n1.b)*(1.+(n3.a-.5)*.7*near);
  float puddle=smoothstep(.56,.68,n2.g*.7+n1.g*.3);
  float rough=.78+.14*n3.r;
  if(width>.5){
    float lanes=max(1.,floor(width/3.2+.513)), lw=width/lanes, x=mod(lat+width*.5,lw)-lw*.5;
    float track=exp(-pow((abs(x)-.78)/.3,2.));
    col*=1.-.22*track; rough-=.2*track;
    puddle=max(puddle,smoothstep(.72,.95,abs(lat)/(width*.5))*smoothstep(.45,.6,n2.g));   // gutters
    float dA=vJ.x>.5?along:1e4, dB=vJ.y>.5?len-along:1e4, dj=min(dA,dB);
    float body=step(8.5,dj);
    float dash=cov(along,7.,3.,fa);
    float lane=cov(lat+width*.5+.07,lw,.14,fl)*step(abs(lat),width*.5-lw*.5)*dash*body*step(4.93,width);
    float edgeL=cov(abs(lat)-(width*.5-.45),50.,.14,fl)*step(6.43,width)*body;
    float wear=.55+.45*n1.r;
    col=mix(col,vec3(.55,.55,.52),max(lane,edgeL)*wear); rough=mix(rough,.6,max(lane,edgeL));
    // zebra crossing and amber box junction
    float zone=step(4.8,dj)*step(dj,7.8)*step(abs(lat),width*.5-.4)*step(14.,len)*step(4.93,width);
    float zebra=cov(lat+width*.5,1.1,.55,fl)*zone;
    col=mix(col,vec3(.42,.19,.055),zebra*wear);
    float hatch=max(cov(lat+along,1.5,.17,fl+fa),cov(lat-along,1.5,.17,fl+fa));
    float frame=max(cov(dj-.15,100.,.22,fa),cov(dj-4.3,100.,.22,fa));
    float boxz=step(dj,4.5)*step(abs(lat),width*.5-.3)*step(6.93,width)*step(14.,len);
    col=mix(col,vec3(.5,.27,.035),max(hatch,frame)*boxz*wear);
    float tar=cov(along+n2.r*9.,23.,.08,fa)*near; col*=1.-.5*tar;
  }
  col*=1.-.4*puddle;
  sCol=col; sRough=mix(rough,.14,puddle); sMetal=0.;
  sTilt=vec3(n3.r-.5,0.,n3.b-.5)*.35*near*(1.-puddle);
`;
export const roadMaterial = () => surface('road', asphaltBody, {extraVar: 'varying vec4 vR; varying vec2 vJ;\n', extraVert: 'attribute vec4 road; attribute vec2 junction; varying vec4 vR; varying vec2 vJ;\n', assign: 'vR=road; vJ=junction;', env: 1.1,
  params: {polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4}});

// Stone slabs with bevelled joints. gutter = metres from the road edge.
const pavingBody = tone => `
  vec2 m=vW.xz, f=vec2(fwidth(m.x),fwidth(m.y))+1e-4;
  vec4 n1=nz(m/6.), n2=nz(m/71.);
  float S=1.5;
  float joint=max(cov(m.x,S,.035,f.x),cov(m.y,S,.035,f.y));
  float detail=1.-smoothstep(.05,.3,max(f.x,f.y));
  float slab=mix(.5,h21(floor(m/S)),detail);
  vec3 col=${tone}*(.82+.3*slab)*(.82+.36*n1.b)*(1.-.28*smoothstep(.55,.8,n2.g));
  col*=1.+(n1.a-.5)*.3*detail; col*=1.-.55*joint;
  col*=mix(.45,1.,smoothstep(0.,.55,vG));
  vec2 c=mod(m,S);
  sTilt=vec3(step(c.x,.09)-step(S-.09,c.x),0.,step(c.y,.09)-step(S-.09,c.y))*.3*detail;
  sCol=col; sRough=.86+.1*n1.r-.3*smoothstep(.66,.8,n2.g);
`;
export const sidewalkMaterial = () => surface('walk', pavingBody('vec3(.23,.215,.19)'), {extraVar: 'varying float vG;\n', extraVert: 'attribute float gutter; varying float vG;\n', assign: 'vG=gutter;',
  params: {polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2}});
export const groundMaterial = () => surface('ground', 'float vG=10.;' + pavingBody('vec3(.135,.128,.115)'));

export const turfMaterial = () => surface('turf', `
  vec4 n1=nz(vW.xz/4.), n2=nz(vW.xz/57.);
  float near=1.-smoothstep(.03,.2,fwidth(vW.x));
  vec3 col=mix(vec3(.052,.068,.026),vec3(.11,.095,.048),smoothstep(.45,.75,n2.g))*(.65+.7*n1.b)*(1.+(n1.a-.5)*.8*near);
  sCol=col; sRough=.96; sTilt=vec3(n1.r-.5,0.,n1.b-.5)*.6*near;
`, {params: {polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1}});

export const waterMaterial = () => surface('water', `
  vec2 p=vW.xz; float f=fwidth(p.x)+fwidth(p.y);
  vec2 d=vec2(cos(p.x*.21+time*1.3)+.6*cos((p.x+p.y)*.47-time*1.9),cos(p.y*.27-time*1.1)+.6*cos((p.x-p.y)*.39+time*1.6));
  sTilt=vec3(d.x,0.,d.y)*.08*clamp(1.-f*.08,0.,1.);
  sCol=vec3(.018,.045,.055); sRough=.07; sMetal=.6;
`, {env: 1.2});
