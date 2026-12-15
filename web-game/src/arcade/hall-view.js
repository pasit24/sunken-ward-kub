import * as THREE from 'three';
import { batch,block,stoneTexture,destroyModel } from './view.js';
import { HALL_SPOTS } from './hall.js';


function label(text,color,scale=2.18) {
  const canvas = document.createElement('canvas');
  canvas.width = 288;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#111a17';
  ctx.fillRect(0,10,288,44);
  ctx.fillStyle = color;
  ctx.fillRect(0,10,3,44);
  ctx.fillRect(285,10,3,44);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 24px system-ui';
  ctx.fillText(text,144,32,274);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({map:texture,depthWrite:false}));
  sprite.scale.set(scale,scale*64/288,1);
  return sprite;
}

function adventurer(cloak) {
  const root = new THREE.Group(), legs = [];
  block(root,cloak,0,1.02,0,.57,.62,.33);
  block(root,cloak,0,1.52,-.03,.49,.43,.40);
  block(root,0xc39c70,0,1.47,.167,.33,.26,.095);
  block(root,0xddd0a5,0,.89,.188,.12,.10,.055);
  for (const side of [-1,1]) {
    block(root,cloak,side*.38,1.02,.01,.20,.53,.23);
    block(root,0xd1ac86,side*.38,.72,.024,.17,.15,.21);
    block(root,0x302f2c,side*.089,1.49,.226,.05,.047,.021);
    const leg = new THREE.Group();
    leg.position.set(side*.14,.70,0);
    block(leg,0x403c33,0,-.25,0,.22,.48,.25);
    block(leg,0x302d26,0,-.60,.067,.25,.21,.37);
    legs.push(leg);
    root.add(leg);
  }
  return {root,legs};
}

function sign(scene,text,x,y,z,color) {
  const marker = label(text,'#'+color.toString(16).padStart(6,'0'));
  marker.position.set(x,y,z);
  scene.add(marker);
  return marker;
}

function arch(scene,x,z,color) {
  for (let i=0;i<5;i++) {
    const gap = 1.36-(i>3 ? .20 : 0);
    for (const side of [-1,1]) {
      block(scene,0x9ca68a,x+side*gap,.3+i*.53,z,.65,.50,.68);
    }
  }
  block(scene,0x949c7f,x,2.87,z,2.8,.43,.69);
  block(scene,color,x,.064,z+.58,2.21,.09,1.28,true);
  block(scene,0x253d35,x,1.3,z-.20,2.15,2.58,.13);
  for (const side of [-1,1]) {
    block(scene,color,x+side*1.06,1.24,z+.18,.09,2.48,.14,true);
  }
}

function hallGeometry(scene) {
  const stone = stoneTexture(13,['#a6af9b','#8b9582','#929e89','#7f8a7a','#a0a992']);
  const floor = [], walls = [];
  for (let x=-9;x<9;x++) {
    for (let z=-10;z<9;z++) {
      const rug = (x === -1 || x === 0) && z > -10 && z < 6;
      floor.push([x+.5,-.12,z+.5,.98,.2,.98,rug ? 0x638769 : (x+z)%2 ? 0x939980 : 0x858b75]);
    }
    for (let i=0;i<7;i++) {
      for (const z of [-10.1,8.55]) walls.push([x+.5+(i%2)*.10,i*.54+.27,z,.99,.523,.40,0x818b73]);
    }
  }
  for (let z=-10;z<9;z++) {
    for (let i=0;i<7;i++) {
      for (const x of [-9.1,9.1]) walls.push([x,i*.54+.27,z+.5,.40,.523,.98,0x849076]);
    }
  }
  batch(scene,floor,stone);
  batch(scene,walls,stone);
  for (const z of [-8,-4,0,4,8]) {
    block(scene,0x49574a,0,3.77,z,18.25,.25,.32);
    block(scene,0x515e50,0,4.02,z,18.25,.21,3.96);
    for (const x of [-8.85,8.85]) {
      block(scene,0x6e7964,x,1.68,z,.34,3.37,.46);
      block(scene,0x765039,x,1.7,z,.26,.58,.24);
      block(scene,0xf4ad4f,x,2.04,z,.15,.26,.20,true);
    }
  }
  for (const [x,z,tint] of [[-6.8,-5.5,0xffb26a],[6,1,0xffac67],[-6,4,0xd0e3ba],[0,-8,0x86d6a4],[6,-8,0xab84db]]) {
    const lamp = new THREE.PointLight(tint,21,9);
    lamp.position.set(x,2.25,z);
    scene.add(lamp);
  }
  for (const spot of HALL_SPOTS) {
    const {x,z,color,id} = spot;
    if (id === 'ward' || id === 'deep') {
      arch(scene,x,-9.55,color);
      sign(scene,spot.title,x,3.27,-9.32,color);
      continue;
    }
    sign(scene,spot.title,x,2.39,z+.1,color);
    if (id === 'board') {
      block(scene,0x7c5c40,x,1.29,z-.09,2,.97,.16);
      for (const side of [-1,1]) {
        block(scene,0x7c5c40,x+side*.85,.7,z-.13,.15,1.4,.19);
        block(scene,0xd8cba5,x+side*.4,1.29,z+.015,.41,.55,.04);
      }
      continue;
    }
    block(scene,0x6c4e37,x,.52,z+.28,2.08,1.03,.79);
    block(scene,0xa17b52,x,1.055,z+.28,2.18,.10,.91);
    const npc = adventurer(id === 'forge' ? 0x86674b : 0x5b8898);
    npc.root.position.set(x,0,z-.48);
    scene.add(npc.root);
    if (id === 'forge') {
      block(scene,0x474c44,x+.44,1.19,z+.28,.61,.15,.29);
      block(scene,0xe2a251,x-.55,1.16,z+.31,.22,.14,.28,true);
    } else {
      block(scene,0xd1be90,x+.53,1.13,z+.28,.54,.08,.36);
    }
  }
  block(scene,0x76644d,-7,.45,-7.2,.86,.9,.9);
  block(scene,0x76644d,7.8,.6,5,1.02,1.2,1.24);
}

export class HallView {
  constructor(renderer) {
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x18221b);
    this.scene.fog = new THREE.FogExp2(0x17221a,.020);
    this.camera = new THREE.PerspectiveCamera(68,1,.045,48);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(new THREE.HemisphereLight(0xd7e9c8,0x8c775b,2.0));
    const direction = new THREE.DirectionalLight(0xffe2b8,1.2);
    direction.position.set(4,6,-3);
    this.scene.add(direction);
    hallGeometry(this.scene);
    this.peers = new Map();
  }

  setPeers(players) {
    const ids = new Set(players.map(player => player.id));
    for (const [id,actor] of this.peers) {
      if (ids.has(id)) continue;
      actor.label.material.map.dispose();
      actor.label.material.dispose();
      destroyModel(actor.root);
      this.peers.delete(id);
    }
    for (const player of players) {
      let actor = this.peers.get(player.id);
      if (!actor) {
        actor = adventurer(0x6a8d80 + parseInt(player.id.slice(-2),16)*156);
        const badge = label(player.name,0xf1d5a3,1.35);
        badge.position.y = 2.18;
        actor.root.add(badge);
        actor.label = badge;
        actor.sigil = block(actor.root,0xffcc61,0,1.13,.22,.16,.17,.06,true);
        actor.root.position.set(player.position.x,0,player.position.z);
        this.scene.add(actor.root);
        this.peers.set(player.id,actor);
      }
      actor.target = player.position;
      actor.sigil.visible = player.sigil;
    }
  }

  render(player,time,moving) {
    const width = window.innerWidth,height = window.innerHeight,aspect = width/height;
    if (this.camera.aspect !== aspect) {
      this.camera.aspect = aspect;
      this.camera.fov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2*Math.atan(Math.tan(THREE.MathUtils.degToRad(27))/aspect)),68,102);
      this.camera.updateProjectionMatrix();
    }
    const bob = moving ? Math.sin(time*13)*.025 : 0;
    this.camera.position.set(player.x,1.59+bob,player.z);
    this.camera.rotation.set(player.pitch,-player.yaw,0,'YXZ');
    for (const {root,target} of this.peers.values()) {
      root.position.x += (target.x-root.position.x)*.19;
      root.position.z += (target.z-root.position.z)*.19;
      root.rotation.y = Math.PI-target.yaw;
    }
    this.renderer.render(this.scene,this.camera);
  }
}
