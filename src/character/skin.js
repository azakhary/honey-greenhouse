import * as THREE from 'three';

// The model stores these band heights in millimetres.
const BASE = { torsoCut: 956, waistBand: 886, topBand: 1018 };
const SKIN_INK = '#643f39';
const SKIN_TINT = { shade: [0.86, 0.66, 0.61], deep: [0.73, 0.50, 0.47] };
const CLOTH_TINT = { shade: [0.59, 0.58, 0.64], deep: [0.42, 0.41, 0.48] };

const V = (a) => new THREE.Vector3(...a);
const num = (v) => v.toFixed(1);

export function bodyPaint() {
  return new THREE.ShaderMaterial({
    name: 'base-body',
    uniforms: {
      uShade: { value: V(SKIN_TINT.shade) }, uDeep: { value: V(SKIN_TINT.deep) },
      uClothShade: { value: V(CLOTH_TINT.shade) }, uClothDeep: { value: V(CLOTH_TINT.deep) },
    },
    vertexShader: /* glsl */`
attribute vec3 aColor; attribute vec4 aData;
varying vec3 vColor; varying vec3 vN; varying vec3 vP; varying vec4 vData; varying vec2 vEdge; varying float vX;
void main(){
  vColor=aColor; vData=aData; vP=position; vEdge=uv; vN=normalize(normalMatrix*normal);
  vec4 mv=modelViewMatrix*vec4(position,1.0); vX=mv.x/length(modelViewMatrix[0].xyz);
  gl_Position=projectionMatrix*mv;
}`,
    fragmentShader: /* glsl */`
uniform vec3 uShade; uniform vec3 uDeep; uniform vec3 uClothShade; uniform vec3 uClothDeep;
varying vec3 vColor; varying vec3 vN; varying vec3 vP; varying vec4 vData; varying vec2 vEdge; varying float vX;
#define KEY vec3(-0.421,0.521,0.742)
float steep(float d){ return max(length(vec2(dFdx(d),dFdy(d))),1.0e-5); }
// a drawn line of w units where d crosses zero, the same width however the surface turns
float seam(float d,float w,float unit){ return clamp(0.5+0.5*w/unit-abs(d)/steep(d),0.0,1.0)*min(1.0,w/unit+0.15); }
float inside(float d){ return clamp(0.5-d/steep(d),0.0,1.0); }
float round2(vec2 p,vec2 at,vec2 r){ return length((p-at)/r)-1.0; }
// what the first oval leaves uncovered by the second: the soft shade under a rounded form
float crescent(vec2 p,vec2 a,vec2 ra,vec2 b,vec2 rb){ return (1.0-smoothstep(-0.16,0.06,round2(p,a,ra)))*smoothstep(-0.04,0.24,round2(p,b,rb)); }
float dash(float t){ return smoothstep(0.30,0.36,abs(fract(t)-0.5)*2.0); }
void main(){
  vec3 n=normalize(vN); float cloth=step(0.5,vData.w);
  float turned=dot(n,KEY)*0.5+0.5+(vData.x-0.5)*0.8, w=fwidth(turned)*0.8+mix(0.012,0.016,cloth);
  float lit=smoothstep(0.62-w,0.62+w,turned), deep=smoothstep(0.40-w,0.40+w,turned);
  vec3 c=vColor*mix(mix(mix(uDeep,uClothDeep,cloth),mix(uShade,uClothShade,cloth),deep),vec3(1.0),lit);

  // a breath of airbrush turns every form away from the light
  float soft=smoothstep(0.62,0.93,turned);
  c*=mix(mix(vec3(0.955,0.875,0.835),vec3(1.0),soft),vec3(mix(0.88,1.06,soft)),cloth);

  // painted joints: shade under the kneecap and in the elbow, one small light on the knee
  vec2 k=vec2(abs(vP.x),vP.y); float ahead=step(0.0,vP.z+20.0*step(700.0,vP.y));
  float joint=0.80*ahead*crescent(k,vec2(64.0,449.0),vec2(17.0,21.0),vec2(63.0,462.0),vec2(20.0,19.0));
  joint=max(joint,0.62*ahead*crescent(k,vec2(155.0,981.0),vec2(12.0,11.0),vec2(153.0,988.0),vec2(13.5,10.0)));
  joint=max(joint,0.50*(1.0-ahead)*crescent(k,vec2(158.0,977.0),vec2(12.0,13.0),vec2(157.0,985.0),vec2(13.0,11.0)));
  c=mix(c,vColor*uShade,joint*lit*(1.0-cloth));
  float glint=1.0-smoothstep(-0.5,0.1,round2(k,vec2(61.0,486.0),vec2(3.0,4.2)));
  c=mix(c,vec3(1.0,0.93,0.87),0.60*glint*ahead*lit*(1.0-cloth));

  // tailoring
  float unit=max(length(vec2(dFdx(vX),dFdy(vX))),1.0e-4), y=vP.y, top=step(${num(BASE.torsoCut)},y);
  float dip=mix(1.5,5.5,smoothstep(-40.0,40.0,vP.z))*max(0.0,1.0-vP.x*vP.x/8836.0);
  float band=mix(y-${num(BASE.waistBand)}+dip,y-${num(BASE.topBand)},top), below=(1.0-top)*step(band,0.0);
  float edge=inside(vEdge.x-1.4);
  float lines=max(seam(vEdge.y-6.5,0.8,unit),seam(band,0.9,unit));
  lines=max(lines,seam(vP.x,0.9,unit)*below);
  float side=vP.z-6.0-0.0016*(y-830.0)*(y-830.0);                                                    // side seam, swinging forward to the hem
  lines=max(lines,seam(side,0.8,unit)*below*step(70.0,abs(vP.x)));
  // bound edges and bands are a tone lighter, the waistband finely ribbed, the turned edge catches light
  float inBand=mix(inside(-band),inside(band),top), trim=max(inside(vEdge.y-6.5),inBand);
  float girth=atan(vP.z-12.0,vP.x)/6.2831853, leg=atan(vP.z-8.0,abs(vP.x)-62.0)/6.2831853;
  c*=1.0+cloth*0.24*trim;
  c*=1.0-cloth*0.13*(1.0-top)*inBand*smoothstep(0.35,0.65,abs(fract(girth*150.0)-0.5)*2.0)*(1.0-smoothstep(0.35,0.95,unit));
  c*=1.0+cloth*0.45*seam(vEdge.x-2.5,0.8,unit)*lit;
  c*=1.0-cloth*max(edge*0.72,lines*0.55);
  float thread=max(seam(vEdge.y-9.0,0.7,unit)*dash(leg*84.0)*(1.0-top),seam(band+3.0,0.7,unit)*dash(girth*132.0));
  c=mix(c,c*1.9+vec3(0.012),thread*cloth*0.6);

  float rim=smoothstep(0.66,0.82,1.0-n.z)*smoothstep(-0.2,0.5,n.y*0.6-n.x*0.5+0.2);
  c+=(vColor*0.35+vec3(0.004,0.005,0.009))*rim*0.5*cloth;
  gl_FragColor=vec4(min(c,vec3(1.0)),1.0);
  #include <colorspace_fragment>
}`,
  });
}

export function bodyInk(width = 1.7) {
  return new THREE.ShaderMaterial({
    name: 'base-ink', side: THREE.BackSide,
    uniforms: { uSkin: { value: new THREE.Color(SKIN_INK) }, uCloth: { value: new THREE.Color('#0d0e12') }, uWidth: { value: width } },
    vertexShader: /* glsl */`
attribute vec3 aHull; attribute vec4 aData; uniform float uWidth; varying float vCloth;
void main(){
  vCloth=aData.w;
  vec4 mv=modelViewMatrix*vec4(position+aHull*uWidth*aData.y,1.0); mv.z-=0.6*length(modelViewMatrix[0].xyz);
  gl_Position=projectionMatrix*mv;
}`,
    fragmentShader: /* glsl */`
uniform vec3 uSkin; uniform vec3 uCloth; varying float vCloth;
void main(){
  gl_FragColor=vec4(mix(uSkin,uCloth,step(0.5,vCloth)),1.0);
  #include <colorspace_fragment>
}`,
  });
}
