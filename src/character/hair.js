import * as THREE from 'three';

const vert = /* glsl */`
attribute vec3 aColor; attribute vec4 aData;
varying vec3 vColor; varying vec3 vN; varying vec3 vP; varying vec4 vData; varying vec2 vUv2;
void main(){
  vColor=aColor; vData=aData; vP=position; vUv2=uv;
  vN=normalize(normalMatrix*normal);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);
}`;

// Topology follows a small number of cross sections, independent of the
// tessellation used for the silhouette. The final highlight also follows
// each ribbon, so the broken edges track the same locks through an orbit.
const paintLocks = /* glsl */`
varying vec3 vColor, vN, vP;
varying vec2 vUv2;
varying vec4 vData;
uniform float uPaint,uFit;
float grid(float x){
  float f=max(fwidth(x),.00001);
  return (1.-smoothstep(0.,1.,abs(fract(x+.5)-.5)/f))*(1.-smoothstep(.14,.48,f));
}
// Tapered ink following a sweep across the crown. p is on the scalp,
// so this stays in place when viewed from behind or in profile.
float line(float error,float t,float width){
  float r=width*max(0.,sin(clamp(t,0.,1.)*3.14159));
  float aa=max(fwidth(error)*.6,.001);
  return (1.-smoothstep(r-aa,r+aa,abs(error)))*min(1.,r/aa);
}
void main(){
  vec3 n=normalize(vN);
  float x=vUv2.x,t=vUv2.y,id=vData.w;
  float key=dot(n,vec3(-.43,.54,.72));
  float y=vP.y;
  float shade=smoothstep(-.34,.45,key);
  float edge=1.-smoothstep(.05,.24,min(x,1.-x)+.04*sin(6.*t+id*14.));
  float root=smoothstep(1408.,1470.,y);
  float tip=smoothstep(.58,.99,t);
  float nape=(1.-smoothstep(1240.,1340.,y))*(1.-smoothstep(-24.,11.,vP.z));
  vec3 c=vColor*mix(vec3(.67,.57,.62),vec3(1.07,1.11,1.07),shade);
  c*=1.-.20*edge*tip;
  c*=1.-.17*root;
  c=mix(c,c*vec3(1.21,1.07,.99),tip*shade);
  c=mix(c,vec3(.062,.023,.038),.63*nape);
  // Triangular shadow wedges run along the edges of the locks.
  float wedge=smoothstep(.7,.98,t+.21*id)*smoothstep(.78,.82,x+.13*t);
  c*=1.-wedge*.31;
  float taper=sin(3.14159*clamp((t-.15)/.75,0.,1.));
  float streak=1.-smoothstep(.042*taper,.042*taper+max(fwidth(x),.001),abs(x-.22-.29*id-.2*t));
  c*=1.-.34*taper*streak*step(.48,id);
  // A broken honey-coloured band, with points on both edges.
  float f=x+.05*id;
  float high=1401.+2.*sin(id*19.)+12.*(1.-n.z);
  float points=pow(abs(fract(2.32*f+id)-.5)*2.,3.);
  float aa=max(.46,fwidth(y)*.54);
  float focus=smoothstep(.08,.21,x)*(1.-smoothstep(.82,.97,x));
  float center=high+3.*sin(8.*f+13.*id);
  float width=(2.4+5.2*points)*focus;
  float glint=1.-smoothstep(width-aa,width+aa,abs(y-center));
  float secondary=1.-smoothstep(.04,.062,abs(x-.62+.15*id));
  float lash=(1.-smoothstep(6.,9.,abs(y-high-.4)))*secondary;
  float light=smoothstep(.06,.55,n.z)*vData.z;
  c=mix(c,vec3(.74,.361,.192),light*max(glint,lash)*.74);
  float chin=1.-smoothstep(2.,5.,abs(y-1274.+2.*sin(11.*x))-.35*points);
  c=mix(c,vec3(.68,.29,.14),.43*light*chin*focus*smoothstep(4.,20.,vP.z));
  float rim=smoothstep(.68,.93,1.-n.z)*smoothstep(-.1,.38,n.y)*smoothstep(1320.,1390.,y);
  c+=vec3(.20,.12,.064)*rim;
  vec2 q=vec2(vP.x-1.,1466.-y);
  float front=smoothstep(4.,29.,vP.z);
  float part=line(q.y-.008*(q.x-14.)*(q.x-14.)-1.,(q.x-2.)/32.,.59);
  part=max(part,line(q.y-.014*(q.x+19.)*(q.x+19.)-1.,(-q.x-4.)/23.,.61));
  float groove=line(q.y-.010*(q.x-18.)*(q.x-18.)+1.,(q.x-1.)/20.,1.23);
  groove=max(groove,line(q.y-.011*(q.x+14.)*(q.x+14.)+1.,(-q.x-1.)/19.,1.46));
  float flank=abs(q.x);
  float arc=q.y-8.-.023*(flank-9.)*(flank-9.);
  part=max(part,line(arc,(flank-9.)/52.,.83));
  groove=max(groove,line(arc+2.,(flank-10.)/34.,2.35));
  part=max(part,line(q.y-6.-.008*(flank-14.)*(flank-14.),(flank-5.)/26.,.48));
  c*=1.-.48*groove*front;
  c=mix(c,vec3(.042,.009,.007),.93*part*front);
  float sideSweep=vP.z-40.+.42*q.y+.0032*q.y*q.y;
  float sideInk=line(sideSweep,(q.y-8.)/107.,.65);
  float sideShade=line(sideSweep-1.7,(q.y-7.)/70.,1.7);
  c*=1.-(.8*sideInk+.33*sideShade)*smoothstep(27.,65.,flank);
  float split=line(x-.18-.06*sin(5.*t), (t-.2)/.64, .015);
  float late=line(x-.82+.12*cos(5.*t), (t-.58)/.42, .028);
  c*=1.-max(.47*split,.26*late)*vData.z;
  float cap=1.-step(.0001,id);
  float wire=max(grid(mix(3.,27.,cap)*x),grid(t*10.));
  vec3 clay=mix(vec3(.27,.206,.173),vec3(.79,.73,.66),.48+.52*key);
  clay*=1.-wire*.63;
  float paint=smoothstep(-.08,.08,uPaint-(1477.-y)*.0035);
  float cover=uFit*smoothstep(1228.,1360.,y);
  c=mix(c,c*vec3(.54,.62,.67),cover);
  gl_FragColor=vec4(mix(clay,c,paint),1.);
  #include <colorspace_fragment>
}`


export function hairMaterial() {
  return new THREE.ShaderMaterial({
    vertexShader: vert, fragmentShader: paintLocks,
    uniforms: { uPaint: { value: 1.12 }, uFit: { value: 1 } },
  });
}

const inkVert = /* glsl */`
attribute vec3 aColor; attribute vec3 aHull; attribute vec4 aData;
uniform float uWidth; uniform float uBias; varying vec3 vColor;
void main(){
  vColor=aColor;
  vec4 mv=modelViewMatrix*vec4(position+aHull*uWidth*aData.y,1.0);
  mv.z-=uBias*length(modelViewMatrix[0].xyz);
  gl_Position=projectionMatrix*mv;
}`;
const inkFrag = /* glsl */`
uniform vec3 uInk; uniform float uKeep; varying vec3 vColor;
void main(){
  gl_FragColor=vec4(uInk+vColor*uKeep,1.0);
  #include <colorspace_fragment>
}`;

export function ink(hex, width = 1.7, keep = 0.06, bias = 1) {
  return new THREE.ShaderMaterial({
    vertexShader: inkVert, fragmentShader: inkFrag, side: THREE.BackSide,
    uniforms: { uInk: { value: new THREE.Color(hex) }, uWidth: { value: width }, uKeep: { value: keep }, uBias: { value: bias } },
  });
}
