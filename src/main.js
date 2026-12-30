import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { PMREMGenerator } from 'three/src/extras/PMREMGenerator.js';

/*------------------------------------------------------------
  Config & constants
------------------------------------------------------------*/
const ASSETS = 'assets';
const SUN_DIR = new THREE.Vector3(0.585, 0.107, 0.804).normalize(); // from HDR brightest spot
const TERRAIN_SIZE = 4000;
const GOAL_POS = new THREE.Vector3(560, 0, 430);
let started = false, assetsReady = false, gameWon = false;
let gathered = 0, energy = 100, thirst = 100;
const TARGET_GATHER = 5;

/*------------------------------------------------------------
  DOM
------------------------------------------------------------*/
const $ = id => document.getElementById(id);
const hudProgress = $('progress'), hudTask = $('task');
const hudEnergy = $('energy'), hudThirst = $('water');
const hudPrompt = $('prompt'), hudToast = $('toast');
const startScreen = $('start'), playBtn = $('play');

function setProgress(){ hudProgress.style.width = Math.min(100, 8 + (gathered/TARGET_GATHER)*92) + '%'; }
function setTask(t){ hudTask.textContent = t; }
function toast(t){ hudToast.textContent = t; hudToast.classList.add('show'); setTimeout(()=>hudToast.classList.remove('show'), 1200); }
setProgress(); setTask(`Gather ${TARGET_GATHER} resources to evolve`);

/*------------------------------------------------------------
  Three.js core
------------------------------------------------------------*/
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({canvas, antialias: true, powerPreference: 'high-performance'});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x4a6055, 0.0018);

const camera = new THREE.PerspectiveCamera(55, window.innerWidth/window.innerHeight, 0.1, 900);
camera.position.set(0, 2.6, 5);

/*------------------------------------------------------------
  Environment (HDR sky)
------------------------------------------------------------*/
let envMap = null;
const pmrem = new PMREMGenerator(renderer);
new RGBELoader().setPath(ASSETS + '/').load('sky.hdr', (tex) => {
  tex.mapping = THREE.EquirectangularReflectionMapping;
  const hdr = pmrem.fromEquirectangular(tex);
  envMap = hdr.texture;
  tex.dispose(); pmrem.dispose();
  scene.environment = envMap;
  scene.background = envMap;
  assetsReady = true;
  playBtn.disabled = false;
  playBtn.textContent = 'Begin the Odyssey';
});

/*------------------------------------------------------------
  Lighting
------------------------------------------------------------*/
const hemi = new THREE.HemisphereLight(0x8aa0a8, 0x2b3a30, 0.55);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xffe8c7, 2.6);
sun.position.set(SUN_DIR.x*300, SUN_DIR.y*300, SUN_DIR.z*300);
sun.lookAt(0,0,0);
sun.castShadow = true;
sun.shadow.mapSize.width = 2048;
sun.shadow.mapSize.height = 2048;
sun.shadow.camera.near = 50;
sun.shadow.camera.far = 1200;
sun.shadow.camera.left = -600;
sun.shadow.camera.right = 600;
sun.shadow.camera.top = 600;
sun.shadow.camera.bottom = -600;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.02;
scene.add(sun);

const sunTarget = new THREE.Mesh(new THREE.SphereGeometry(1.2, 16, 16), new THREE.MeshBasicMaterial({color: 0xffd77a}));
sunTarget.position.copy(sun.position);
scene.add(sunTarget);

/*------------------------------------------------------------
  Materials (PBR)
------------------------------------------------*/
const texDiff = (name) => { const t = new THREE.TextureLoader().load(`${ASSETS}/textures/${name}_diff.jpg`); t.colorSpace = THREE.SRGBColorSpace; return t; };
const texNM = (name) => { const t = new THREE.TextureLoader().load(`${ASSETS}/textures/${name}_nor_gl.jpg`); t.colorSpace = THREE.NoColorSpace; return t; };
const texARM = (name) => { const t = new THREE.TextureLoader().load(`${ASSETS}/textures/${name}_arm.jpg`); t.colorSpace = THREE.NoColorSpace; return t; };

let matGround, matDirt, matBark;
Promise.all([
  new THREE.TextureLoader().loadAsync(`${ASSETS}/textures/ground_diff.jpg`),
  new THREE.TextureLoader().loadAsync(`${ASSETS}/textures/ground_nor_gl.jpg`),
  new THREE.TextureLoader().loadAsync(`${ASSETS}/textures/ground_arm.jpg`),
  new THREE.TextureLoader().loadAsync(`${ASSETS}/textures/dirt_diff.jpg`),
  new THREE.TextureLoader().loadAsync(`${ASSETS}/textures/dirt_nor_gl.jpg`),
  new THREE.TextureLoader().loadAsync(`${ASSETS}/textures/dirt_arm.jpg`),
  new THREE.TextureLoader().loadAsync(`${ASSETS}/textures/bark_diff.jpg`),
  new THREE.TextureLoader().loadAsync(`${ASSETS}/textures/bark_nor_gl.jpg`),
  new THREE.TextureLoader().loadAsync(`${ASSETS}/textures/bark_arm.jpg`),
]).then(([gd,gn,ga,dd,dn,da,bd,bn,ba])=>{
  [gd,dd,bd].forEach(t=>t.colorSpace=THREE.SRGBColorSpace);
  [gn,ga,dn,da,bn,ba].forEach(t=>t.colorSpace=THREE.NoColorSpace);
  [gd,gn,ga,dd,dn,da,bd,bn,ba].forEach(t=>{t.wrapS=t.wrapT=THREE.RepeatWrapping;});
  gd.repeat.set(160,160); ga.repeat.set(160,160); gn.repeat.set(160,160);
  matGround = new THREE.MeshStandardMaterial({map:gd, normalMap:gn, roughnessMap:ga, metalnessMap:ga, roughness:0.85, metalness:0.05, envMap, envMapIntensity:1.0});
  matDirt = new THREE.MeshStandardMaterial({map:dd, normalMap:dn, roughnessMap:da, metalnessMap:da, roughness:0.9, metalness:0.02, envMap, envMapIntensity:1.0});
  matBark = new THREE.MeshStandardMaterial({map:bd, normalMap:bn, roughnessMap:ba, metalnessMap:ba, roughness:0.9, metalness:0.02, envMap, envMapIntensity:1.0});
  matGround.needsUpdate=true; matDirt.needsUpdate=true; matBark.needsUpdate=true;
});

const skinMat = new THREE.MeshStandardMaterial({color: 0x9a6f4b, roughness: 0.85, metalness: 0.1, envMap, envMapIntensity:0.6});
const furMat = new THREE.MeshStandardMaterial({color: 0x5a4230, roughness: 1, metalness: 0});
const stoneMat = new THREE.MeshStandardMaterial({color: 0x7a7468, roughness: 0.9, metalness: 0.1, envMap, envMapIntensity:0.7});
const berryMat = new THREE.MeshStandardMaterial({color: 0x8e2424, roughness: 0.4, metalness: 0});
const waterMat = new THREE.MeshStandardMaterial({color: 0x2b4a65, roughness: 0.15, metalness: 0.05, transparent: true, opacity: 0.85, envMap, envMapIntensity: 1.0});

/*------------------------------------------------------------
  Helpers
------------------------------------------------*/
const seeded = (()=>{ let s=123456; return ()=>{ s=(s*16807)%2147483647; return (s-1)/2147483646; }; })();
const rand = (a,b)=>a+seeded()*(b-a);
const clamp = (v,lo,hi)=>Math.max(lo,Math.min(hi,v));

function setMatMap(m, key, tex){ if(tex){ m[key]=tex; m.needsUpdate=true; } }

/*------------------------------------------------------------
  Hands (articulated, jointed fingers)
------------------------------------------------*/
function buildHand(side){ // side = +1 right, -1 left
  const hand = new THREE.Group();
  const palm = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.095, 0.06), skinMat);
  palm.position.set(side*0.055, 0, 0);
  hand.add(palm);
  hand.userData = { side, fingers: [], curl: 0, targetCurl: 0.3 };
  const spreads = [-0.42, -0.22, -0.08, 0.08, 0.30];
  const segLens = [0.085, 0.068, 0.052];
  const segRads = [0.0145, 0.012, 0.0095];
  for(let f=0; f<5; f++){
    const root = new THREE.Group();
    root.position.set(side*(0.062 + spreads[f]*0.035), 0, f===0?0.028 : f===4?-0.028 : 0);
    root.rotation.z = spreads[f]*0.5;
    palm.add(root);
    let prev = root;
    const joints = [];
    for(let s=0; s<3; s++){
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(segRads[s], segRads[s]*0.8, segLens[s], 6), skinMat);
      cyl.position.set(0, -segLens[s]/2, 0);
      cyl.rotation.x = -Math.PI/2; // length along local Y down
      prev.add(cyl);
      joints.push(cyl);
      prev = cyl;
    }
    hand.userData.fingers.push({root, joints, baseSpread: spreads[f]});
  }
  return hand;
}

const leftHand = buildHand(-1);
const rightHand = buildHand(1);
scene.add(leftHand, rightHand);

function updateHands(dt, state, moving){
  const now = performance.now()*0.001;
  const walk = Math.sin(now*4.2)*0.35 + 0.5; // 0..1 walk cycle
  const run = state==='run';
  const speed = run?1.6:(moving?1:0);
  const idleCurl = 0.32 + Math.sin(now*2)*0.06;
  const walkCurl = 0.28 + Math.sin(now*5)*0.08;
  const base = run?0.22:(moving?walkCurl:idleCurl);
  [leftHand, rightHand].forEach((h,hi)=>{
    const side = h.userData.side;
    // arm swing
    const swing = Math.sin(now*(run?7:4.2) + (hi===0?0:Math.PI)) * (run?0.45:0.3) * speed;
    // shoulder / arm pivot
    h.position.set(side*(0.24 + Math.abs(swing)*0.08), 0.42 - Math.abs(swing)*0.05, 0.12 - swing*0.18);
    h.rotation.set(
      swing*0.5,
      side*0.35 - swing*0.3,
      side*(0.12 + swing*0.2)
    );
    // finger curl target
    let target = base;
    if(h.userData.grabbing) target = 0.95;
    if(h.userData.inspecting) target = 0.02;
    h.userData.curl += (target - h.userData.curl)*dt*6;
    h.userData.fingers.forEach((f,i)=>{
      const c = h.userData.curl;
      f.root.rotation.z = f.baseSpread*0.5 + (i===0? side*-0.25 : 0) + c*0.15;
      f.joints.forEach((j, s)=>{
        // each joint curls more toward tip
        j.rotation.x = -Math.PI/2 + c * (0.75 + s*0.45) * (i===4?0.6:1);
      });
    });
  });
}

function setHandParent(hand, parent){ if(hand.parent) hand.parent.remove(hand); if(parent) parent.attach(hand); }

/*------------------------------------------------------------
  Character (procedural early-human)
------------------------------------------------*/
const player = new THREE.Group();
const bodyPivot = new THREE.Group();
player.add(bodyPivot);
scene.add(player);

const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.13, 0.5, 10), skinMat);
torso.rotation.x = Math.PI/2; torso.position.y = 0.12;
bodyPivot.add(torso);

const hips = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.12, 0.16), furMat);
hips.position.y = -0.22;
bodyPivot.add(hips);
const loin = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.16, 0.14, 10), furMat);
loin.rotation.x = Math.PI/2; loin.position.y = -0.285;
bodyPivot.add(loin);

const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.14, 8), skinMat);
neck.position.y = 0.44;
bodyPivot.add(neck);
const head = new THREE.Mesh(new THREE.SphereGeometry(0.125, 14, 14), skinMat);
head.position.y = 0.56;
bodyPivot.add(head);
const hair = new THREE.Mesh(new THREE.SphereGeometry(0.138, 14, 14), furMat);
hair.scale.set(1, 0.85, 1); hair.position.y = 0.56;
bodyPivot.add(hair);

function buildLeg(side){
  const g = new THREE.Group();
  g.position.set(side*0.105, -0.26, 0);
  const hip = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), skinMat);
  hip.position.set(0,0.02,0);
  g.add(hip);
  const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.075, 0.42, 8), skinMat);
  thigh.position.y = -0.23; thigh.rotation.x = 0;
  g.add(thigh);
  const knee = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 8), skinMat);
  knee.position.y = -0.455;
  g.add(knee);
  const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.058, 0.40, 8), skinMat);
  shin.position.y = -0.655;
  g.add(shin);
  const foot = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.05, 0.22), stoneMat);
  foot.position.set(0, -0.88, 0.04);
  g.add(foot);
  bodyPivot.add(g);
  return {g, thigh, shin, foot, side};
}
const legL = buildLeg(-1), legR = buildLeg(1);

function buildArm(side){
  const g = new THREE.Group();
  g.position.set(side*0.195, 0.16, 0);
  const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), skinMat);
  shoulder.position.set(0,0.02,0);
  g.add(shoulder);
  const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.062, 0.38, 8), skinMat);
  upper.position.y = -0.215;
  g.add(upper);
  const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.066, 8, 8), skinMat);
  elbow.position.y = -0.43;
  g.add(elbow);
  const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.05, 0.36, 8), skinMat);
  lower.position.y = -0.62;
  g.add(lower);
  const wrist = new THREE.Mesh(new THREE.SphereGeometry(0.052, 8, 8), skinMat);
  wrist.position.y = -0.81;
  g.add(wrist);
  bodyPivot.add(g);
  return {g, upper, lower, wrist, side};
}
const armL = buildArm(-1), armR = buildArm(1);
setHandParent(leftHand, armL.wrist); leftHand.position.set(0,-0.05,0);
setHandParent(rightHand, armR.wrist); rightHand.position.set(0,-0.05,0);

/*------------------------------------------------------------
  Terrain
------------------------------------------------*/
const terrainGeo = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, 120, 120);
terrainGeo.rotateX(-Math.PI/2);
// gentle rolling displacement
const posAttr = terrainGeo.attributes.position;
for(let i=0;i<posAttr.count;i++){
  const x = posAttr.getX(i), z = posAttr.getZ(i);
  const h = Math.sin(x*0.007)*0.6 + Math.cos(z*0.009)*0.5 + Math.sin((x+z)*0.004)*0.4;
  posAttr.setY(i, h);
}
posAttr.needsUpdate = true;
terrainGeo.computeVertexNormals();
const terrain = new THREE.Mesh(terrainGeo, matGround);
terrain.receiveShadow = true;
scene.add(terrain);

/*------------------------------------------------------------
  Water
------------------------------------------------*/
const waterGeo = new THREE.PlaneGeometry(1400, 1400, 96, 96);
waterGeo.rotateX(-Math.PI/2);
waterGeo.translate(60, 0.03, -220); // pond
const waterVertex = `
uniform float uTime;
varying vec3 vWorldPosition;
varying vec3 vNormal;
varying float vHeight;
varying float vSteep;
varying vec2 vUv;
float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float noise(vec2 p){
  vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y);
}
void main(){
  vec3 pos = position;
  vec2 p = pos.xz*0.07;
  float h = 0.0;
  h += 0.14*noise(p + uTime*0.35);
  h += 0.07*noise(p*2.0 - uTime*0.55);
  h += 0.035*noise(p*4.0 + uTime*0.25);
  float eps = 0.6;
  float dx = noise(p+vec2(eps,0)) - noise(p-vec2(eps,0));
  float dz = noise(p+vec2(0,eps)) - noise(p-vec2(0,eps));
  vec3 n = normalize(vec3(-dx*0.07, 1.0, -dz*0.07));
  pos.y += h + 0.03;
  vHeight = h; vSteep = abs(dx)+abs(dz);
  vNormal = n;
  vWorldPosition = (modelMatrix*vec4(pos,1.0)).xyz;
  vUv = uv;
  gl_Position = projectionMatrix*modelViewMatrix*vec4(pos,1.0);
}`;
const waterFragment = `
uniform vec3 uDeepColor;
uniform vec3 uShallowColor;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uSunColor;
uniform vec3 uSunDir;
uniform vec3 uCamPos;
varying vec3 vWorldPosition;
varying vec3 vNormal;
varying float vHeight;
varying float vSteep;
varying vec2 vUv;
void main(){
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCamPos - vWorldPosition);
  vec3 deep = uDeepColor, shallow = uShallowColor;
  vec3 refr = mix(deep, shallow, smoothstep(-0.06, 0.22, vHeight));
  vec3 r = reflect(V, N);
  float skyLit = clamp(r.y*1.4 + 0.45, 0.0, 1.0);
  vec3 reflection = mix(uHorizon, uZenith, skyLit);
  float fres = pow(1.0 - clamp(dot(V,N),0.0,1.0), 5.2);
  vec3 col = mix(refr, reflection, fres*0.85);
  float spec = pow(clamp(dot(r, normalize(uSunDir)),0.0,1.0), 120.0);
  col += uSunColor * spec * 1.4;
  float foam = smoothstep(0.42, 0.9, vSteep);
  col = mix(col, vec3(0.96,0.985,1.0), foam*0.85);
  float d = length(uCamPos - vWorldPosition);
  col = mix(col, vec3(0.55,0.72,0.86), smoothstep(25.0, 110.0, d)*0.45);
  gl_FragColor = vec4(col, 1.0);
}`;
const waterMatCustom = new THREE.ShaderMaterial({
  uniforms: {
    uTime: {value:0},
    uDeepColor: {value: new THREE.Color(0x1b344d)},
    uShallowColor: {value: new THREE.Color(0x5c8db8)},
    uZenith: {value: new THREE.Color(0x6a93a8)},
    uHorizon: {value: new THREE.Color(0xd8a95e)},
    uSunColor: {value: new THREE.Color(0xffe8c7)},
    uSunDir: {value: new THREE.Vector3()},
    uCamPos: {value: new THREE.Vector3()},
  },
  vertexShader: waterVertex,
  fragmentShader: waterFragment,
  transparent: true,
});
const water = new THREE.Mesh(waterGeo, waterMatCustom);
water.receiveShadow = true;
scene.add(water);

/* ripples */
const rippleGeo = new THREE.RingGeometry(0.05, 0.12, 32);
const rippleMat = new THREE.MeshBasicMaterial({color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide});
const ripples = [];
function spawnRipple(x, z){
  const m = new THREE.Mesh(rippleGeo, rippleMat.clone());
  m.position.set(x, 0.045, z);
  m.rotation.x = -Math.PI/2;
  m.userData = { r: 0.12, maxR: 3.6, life: 1, opacity: 0.45 };
  scene.add(m);
  ripples.push(m);
}

/*------------------------------------------------------------
  Vegetation & decorations
------------------------------------------------*/
function scatter(kind, count, xRange, zRange, avoid, scl){
  const arr=[];
  const geo = kind==='tree' ? new THREE.CylinderGeometry(0.07,0.11,2.4,8) :
              kind==='bush' ? new THREE.SphereGeometry(0.5,8,8) :
              kind==='rock' ? new THREE.IcosahedronGeometry(0.7,2) : null;
  const mat = kind==='tree' ? matBark : kind==='bush' ? new THREE.MeshStandardMaterial({color:0x3d5a3a, roughness:1, envMap, envMapIntensity:0.8}) :
             stoneMat;
  for(let i=0;i<count;i++){
    let x,z, tries=0;
    do{ x=rand(xRange[0],xRange[1]); z=rand(zRange[0],zRange[1]); tries++; }while(tries<60 && Math.hypot(x-avoid.x,z-avoid.z)<scl);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, 0, z);
    if(kind==='tree'){ m.position.y=1.2; const c=new THREE.Mesh(new THREE.SphereGeometry(1.2,10,10), new THREE.MeshStandardMaterial({color:0x4a733c, roughness:1, envMap, envMapIntensity:0.8})); c.position.y=2.6; m.add(c); m.castShadow=true; c.castShadow=true; }
    else if(kind==='rock'){ m.position.y=0.35; m.rotation.set(Math.random(),Math.random(),0); m.castShadow=true; m.receiveShadow=true; m.scale.setScalar(rand(0.6,1.3)); }
    else { m.position.y=0.25; m.castShadow=true; m.receiveShadow=true; m.scale.setScalar(rand(0.5,1.1)); }
    scene.add(m); arr.push(m);
  }
  return arr;
}
const trees = scatter('tree', 36, [-1500,1500], [-1400,1400], player.position, 45);
const bushes = scatter('bush', 70, [-1300,1300], [-1200,1200], player.position, 22);
const rocks = scatter('rock', 40, [-900,900], [-900,900], player.position, 28);

/*------------------------------------------------------------
  Resources
------------------------------------------------*/
const resources = [];
function makeResource(x,z,type){
  const g = new THREE.Group();
  if(type==='berry'){
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03,0.04,0.35,6), matBark); stem.position.y=0.175; g.add(stem);
    for(let i=0;i<5;i++){ const b=new THREE.Mesh(new THREE.SphereGeometry(0.13,8,8), berryMat); b.position.set(rand(-0.16,0.16), 0.28+rand(-0.06,0.06), rand(-0.16,0.16)); g.add(b); }
  } else {
    const r = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16,1), stoneMat); r.position.y=0.08; r.castShadow=true; g.add(r);
  }
  g.position.set(x,0,z); g.userData={type, got:false};
  scene.add(g);
  return g;
}
for(let i=0;i<14;i++){
  let x,z,t=0; for(let t2=0;t2<40;t2++){ x=rand(-700,700); z=rand(-650,650); if(Math.hypot(x,z)>120 && Math.hypot(x-GOAL_POS.x,z-GOAL_POS.z)>150) break; }
  resources.push(makeResource(x,z, i%3===0?'stone':'berry'));
}

/*------------------------------------------------------------
  Predator
------------------------------------------------*/
const predator = new THREE.Group();
const pBody = new THREE.Mesh(new THREE.CylinderGeometry(0.18,0.16,0.75,8), new THREE.MeshStandardMaterial({color:0x3a261e, roughness:0.8, metalness:0.1}));
pBody.rotation.z=Math.PI/2; pBody.position.y=0.35; predator.add(pBody);
const pHead = new THREE.Mesh(new THREE.SphereGeometry(0.13,8,8), new THREE.MeshStandardMaterial({color:0x2a1a15}));
pHead.position.set(0.62,0.35,0); predator.add(pHead);
const pLegs=[-0.12,0,0.12].map(o=>{ const l=new THREE.Mesh(new THREE.CylinderGeometry(0.055,0.04,0.42,6), new THREE.MeshStandardMaterial({color:0x2a1a15})); l.position.set(o,0.06,0); l.rotation.x=-Math.PI/4; predator.add(l); return l; });
predator.position.set(420,0,340);
predator.userData={ang:Math.random()*Math.PI, speed:0.09};
scene.add(predator);

/*------------------------------------------------------------
  Goal beacon
------------------------------------------------*/
const goalGeo = new THREE.CylinderGeometry(0.5,0.5,3.2,12);
const goalMat = new THREE.MeshStandardMaterial({color:0x7ee8a7, emissive:0x44a060, emissiveIntensity:2, roughness:0.3});
const goal = new THREE.Mesh(goalGeo, goalMat);
goal.position.copy(GOAL_POS); goal.position.y=1.6; goal.visible=false;
goal.castShadow=true; goal.receiveShadow=true;
scene.add(goal);

/*------------------------------------------------------------
  Input
------------------------------------------------*/
const keys={};
const touch={active:false, start:{x:0,y:0}, cur:{x:0,y:0}, id:null};
const lookTouch={active:false, start:{x:0,y:0}};
let pointerLocked=false;

function onKeyDown(e){ keys[e.key.toLowerCase()]=true; if(e.code==='Space'){ e.preventDefault(); interact(); } if(e.key.toLowerCase()==='h') toggleHandView(); }
function onKeyUp(e){ keys[e.key.toLowerCase()]=false; }
addEventListener('keydown', onKeyDown); addEventListener('keyup', onKeyUp);

canvas.addEventListener('mousedown',()=>{ if(started && !pointerLocked) canvas.requestPointerLock(); });
addEventListener('pointerlockchange',()=>{ pointerLocked = !!document.pointerLockElement; });
addEventListener('mousemove', e=>{ if(started && pointerLocked){ player.rotation.y += e.movementX*0.0014; camera.rotation.x = clamp(camera.rotation.x - e.movementY*0.0014, -1.1, 0.6); } });

canvas.addEventListener('touchstart', e=>{
  for(const t of e.changedTouches){
    const tx=t.clientX/innerWidth, ty=t.clientY/innerHeight;
    if(tx>0.55 && ty>0.55){ lookTouch.active=true; lookTouch.start={x:t.clientX,y:t.clientY}; lookTouch.id=t.identifier; }
    else if(tx<0.45){ touch.active=true; touch.start={x:t.clientX,y:t.clientY}; touch.cur={x:t.clientX,y:t.clientY}; touch.id=t.identifier; }
  }
}, {passive:false});
canvas.addEventListener('touchmove', e=>{
  e.preventDefault();
  for(const t of e.changedTouches){
    if(t.identifier===touch.id){ touch.cur={x:t.clientX,y:t.clientY}; }
    if(t.identifier===lookTouch.id){ player.rotation.y += (t.clientX-lookTouch.start.x)*0.0015; lookTouch.start={x:t.clientX,y:t.clientY}; camera.rotation.x=clamp(camera.rotation.x+(t.clientY-lookTouch.start.y)*0.0015,-1.1,0.6); }
  }
}, {passive:false});
canvas.addEventListener('touchend', e=>{
  for(const t of e.changedTouches){
    if(t.identifier===touch.id) touch.active=false;
    if(t.identifier===lookTouch.id) lookTouch.active=false;
  }
});
$('act').addEventListener('click', interact);
playBtn.addEventListener('click', ()=>{ startScreen.style.display='none'; started=true; canvas.focus(); canvas.requestPointerLock(); });

function toggleHandView(){
  for(const h of [leftHand, rightHand]) h.userData.inspecting = !h.userData.inspecting;
}

/*------------------------------------------------------------
  Gameplay
------------------------------------------------*/
function interact(){
  if(!started || gameWon) return;
  let best=null, bd=42;
  resources.forEach(r=>{ if(r.got) return; const d=Math.hypot(r.position.x-player.position.x, r.position.z-player.position.z); if(d<bd){bd=d; best=r;} });
  if(best){
    best.got=true; best.visible=false; gathered++;
    energy=Math.min(100, energy+14); thirst=Math.min(100, thirst+8);
    setProgress();
    setTask(gathered>=TARGET_GATHER?'Reach the golden valley beacon':'Gather '+(TARGET_GATHER-gathered)+' more resources');
    const sx=best.position.x, sz=best.position.z;
    spawnRipple(sx, sz);
    for(let i=0;i<10;i++) spawnParticle(sx, 0.3, sz);
    toast('Resource gathered');
    if(gathered>=TARGET_GATHER){ goal.visible=true; setTask('Reach the golden valley beacon'); }
  } else if(gathered>=TARGET_GATHER && Math.hypot(player.position.x-GOAL_POS.x, player.position.z-GOAL_POS.z)<7){
    gameWon=true; setTask('Odyssey complete — humanity moves forward'); toast('New horizon reached');
  }
}
function spawnParticle(x,y,z,count=8){
  for(let i=0;i<count;i++){
    const p=new THREE.Mesh(new THREE.SphereGeometry(0.05,6,6), new THREE.MeshBasicMaterial({color:0xd4b87a}));
    p.position.set(x+rand(-0.2,0.2), y+rand(0,0.3), z+rand(-0.2,0.2));
    p.userData={vy:rand(1,3), life:1};
    scene.add(p); particles.push(p);
  }
}
const particles=[];

/*------------------------------------------------------------
  Camera rig
------------------------------------------------*/
const camPivot = new THREE.Vector3();

/*------------------------------------------------------------
  Main loop
------------------------------------------------*/
let lastTime=performance.now();
function loop(){
  const now = performance.now();
  let dt = (now-lastTime)/1000; lastTime=now; dt = clamp(dt, 0, 0.05);

  if(started && !gameWon && assetsReady){
    // movement input
    let fx=0, fz=0;
    if(keys.w || keys.arrowup) fz-=1;
    if(keys.s || keys.arrowdown) fz+=1;
    if(keys.a || keys.arrowleft) fx-=1;
    if(keys.d || keys.arrowright) fx+=1;
    // touch joystick
    if(touch.active){
      const dx=(touch.cur.x-touch.start.x)/140, dy=(touch.cur.y-touch.start.y)/140;
      fx+=clamp(dx,-1,1); fz-=clamp(dy,-1,1);
      const s=$('stick'); const r=28; const m=Math.hypot(dx,dy);
      const vx=clamp(dx,-1,1), vy=clamp(dy,-1,1);
      s.style.transform=`translate(${vx*r}px,${vy*r}px)`;
    } else { $('stick').style.transform='translate(0,0)'; }
    const len = Math.hypot(fx,fz);
    const moving = len>0.12;
    const run = keys.shift && moving;
    const sp = run?6.4:(moving?4.2:0);
    const ang = player.rotation.y;
    const dx = Math.sin(ang)*fz + Math.cos(ang)*fx;
    const dz = Math.cos(ang)*fz - Math.sin(ang)*fx;
    player.position.x += dx*sp*dt;
    player.position.z += dz*sp*dt;
    // snap to terrain height + water
    let groundY = 0;
    // simple terrain height estimate from the same function
    groundY = Math.sin(player.position.x*0.007)*0.6 + Math.cos(player.position.z*0.009)*0.5 + Math.sin((player.position.x+player.position.z)*0.004)*0.4;
    let inWater = Math.hypot(player.position.x-60, player.position.z+220) < 700;
    let y = groundY + (inWater?0.05:0) + 1.55;
    if(inWater && len>0.1 && Math.floor(now/260)%2===0) spawnRipple(player.position.x + Math.sin(ang)*0.9, player.position.z - Math.cos(ang)*0.9);
    player.position.y = THREE.MathUtils.lerp(player.position.y, y, dt*6);
    if(moving){
      energy-= (run?0.25:0.12)*dt*20;
      thirst-= 0.06*dt*20;
      if(inWater) thirst = Math.min(100, thirst + 0.1*dt*20);
    }
    energy=clamp(energy,0,100); thirst=clamp(thirst,0,100);
    if(energy<=0 || thirst<=0){ player.position.set(0,1.55,0); player.rotation.y=0; energy=100; thirst=100; toast('Exhausted — rest and continue'); }

    // rotation toward movement
    if(moving){ const targetAng = Math.atan2(dx, dz); player.rotation.y += (targetAng - player.rotation.y + Math.PI)%(2*Math.PI) - Math.PI; player.rotation.y = targetAng; }
    // body bob
    const bob = moving ? Math.sin(now*(run?14:9))* (run?0.07:0.04) : 0;
    bodyPivot.position.y = bob;

    // legs
    const phase = moving ? now*(run?10:6) : 0;
    const swing = moving ? Math.sin(phase)*(run?0.85:0.55) : 0;
    legL.thigh.rotation.x = swing*0.9; legL.shin.rotation.x = swing*1.1;
    legR.thigh.rotation.x = -swing*0.9; legR.shin.rotation.x = -swing*1.1;

    // arms opposite
    const asw = moving ? -Math.sin(phase)*(run?0.75:0.45) : 0;
    armL.upper.rotation.x = asw; armR.upper.rotation.x = -asw;

    // hands
    const state = run?'run':(moving?'walk':'idle');
    updateHands(dt, state, moving);

    // camera follow
    const camDist = run?6.2:5.2, camH = 2.0;
    const cx = player.position.x - Math.sin(player.rotation.y)*camDist;
    const cz = player.position.z - Math.cos(player.rotation.y)*camDist;
    camPivot.set(cx, player.position.y + camH, cz);
    camera.position.lerp(camPivot, dt*7);
    camera.lookAt(player.position.x, player.position.y+0.5, player.position.z);
    camera.rotation.x = clamp(camera.rotation.x, -1.1, 0.6);

    // predator AI
    const pd = predator;
    const pdAng = pd.userData.ang;
    pd.position.x += Math.sin(pdAng)*pd.userData.speed*dt*30;
    pd.position.z += Math.cos(pdAng)*pd.userData.speed*dt*30;
    pd.userData.ang += rand(-0.02,0.02);
    const pdist = Math.hypot(pd.position.x-player.position.x, pd.position.z-player.position.z);
    if(pdist<60){
      const ta = Math.atan2(player.position.x-pd.position.x, player.position.z-pd.position.z);
      pd.rotation.y = ta;
      if(pdist<2.6){ player.position.x -= Math.sin(ta)*1.4; player.position.z -= Math.cos(ta)*1.4; energy-=12; thirst-=8; toast('Predator encounter!'); }
    } else { pd.rotation.y += (0 - pd.rotation.y)*dt*2; }

    // water proximity thirst
    hudPrompt.classList.remove('show');
    const resNear = resources.find(r=>!r.got && Math.hypot(r.position.x-player.position.x, r.position.z-player.position.z)<40);
    if(resNear){ hudPrompt.textContent = resNear.userData.type==='berry'?'SPACE — Gather berries':'SPACE — Collect stone'; hudPrompt.classList.add('show'); }
  }

  // uniforms
  if(waterMatCustom){
    waterMatCustom.uniforms.uTime.value += dt;
    waterMatCustom.uniforms.uSunDir.value.copy(sun.position).normalize();
    waterMatCustom.uniforms.uCamPos.value.copy(camera.position);
  }
  if(envMap){
    [matGround, matDirt, matBark, skinMat, furMat, stoneMat, berryMat].forEach(m=>{ m.envMap = envMap; m.needsUpdate = true; });
  }

  // particles
  for(let i=particles.length-1;i>=0;i--){
    const p=particles[i]; p.position.y += p.userData.vy*dt; p.userData.life -= dt;
    p.scale.setScalar(p.userData.life);
    if(p.userData.life<=0){ scene.remove(p); particles.splice(i,1); }
  }

  // ripples
  for(let i=ripples.length-1;i>=0;i--){
    const r=ripples[i];
    r.userData.r += dt*2.4; r.userData.life -= dt;
    const s = r.userData.r/0.12;
    r.scale.set(s,s,1);
    r.material.opacity = clamp(r.userData.life,0,1)*r.userData.opacity;
    if(r.userData.life<=0){ scene.remove(r); ripples.splice(i,1); }
  }

  // goal bob
  if(goal.visible){ goal.position.y = 1.6 + Math.sin(now*2)*0.15; goal.rotation.y += dt*1.2; }

  renderer.render(scene, camera);
  requestAnimationFrame(loop);
}
loop();

/*------------------------------------------------------------
  Resize
------------------------------------------------*/
function onResize(){
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth/window.innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', onResize);
