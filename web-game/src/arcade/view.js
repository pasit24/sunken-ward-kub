import * as THREE from 'three';
import { ARMS, COLUMNS } from '../../../packages/game-core/src/dungeon.ts';
import { ImpactField } from './impacts.js';
import { RARITY_COLORS } from '../../../packages/game-core/src/loot.ts';

const cube = new THREE.BoxGeometry(1, 1, 1);
const orbShape = new THREE.OctahedronGeometry(.145);
const dummy = new THREE.Object3D();
const indexedColor = (color, variation) => new THREE.Color(color).multiplyScalar(.72 + ((variation * 83 + 215) % 97) / 180);

export function stoneTexture(seed, colors) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 16;
  const ctx = canvas.getContext('2d');
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const noise = Math.abs((x * 113 + y * 409 + x * y * 31 + seed) ^ (x * 71 + y * 53 + seed * 19));
      ctx.fillStyle = colors[noise % colors.length];
      ctx.fillRect(x, y, 1, 1);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const standard = color => new THREE.MeshStandardMaterial({ color, roughness: .9 });
const ember = color => new THREE.MeshBasicMaterial({ color });

export function block(parent, color, x, y, z, width, height, depth, luminous = false) {
  const mesh = new THREE.Mesh(cube, luminous ? ember(color) : standard(color));
  mesh.position.set(x, y, z);
  mesh.scale.set(width, height, depth);
  parent.add(mesh);
  return mesh;
}

export function destroyModel(model) {
  model.removeFromParent();
  model.traverse(node => { if (node.isMesh) node.material.dispose(); });
}

export function batch(scene, pieces, map) {
  const mesh = new THREE.InstancedMesh(cube, new THREE.MeshStandardMaterial({ map, roughness: 1 }), pieces.length);
  pieces.forEach(([x, y, z, w, h, d, color], index) => {
    dummy.position.set(x, y, z);
    dummy.scale.set(w, h, d);
    dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix);
    mesh.setColorAt(index, indexedColor(color, index));
  });
  scene.add(mesh);
}

function crest(scene, x, z, color, angle = 0) {
  const flag = new THREE.Group();
  flag.rotation.y = angle;
  flag.position.set(x, 2.08, z);
  block(flag, 0x876747, 0, .63, 0, 1.1, .11, .12);
  for (let column = -2; column <= 2; column++) {
    const height = 1.04 + (.25 - Math.abs(column) * .09);
    block(flag, column % 2 ? color : color + 0x071108, column * .17, .52 - height / 2, .045, .169, height, .055);
  }
  for (const [cx, cy] of [[0,.2],[-1,0],[0,0],[1,0],[0,-.2]]) {
    block(flag, 0xa4c3ad, cx * .15, cy, .08, .125, .155, .04);
  }
  scene.add(flag);
}

function arch(scene, z) {
  const pieces = [];
  for (let step = 0; step < 5; step++) {
    const y = step * .58 + .29;
    const x = step < 3 ? 2.06 : 2.06 - (step - 2) * .25;
    for (const side of [-1, 1]) pieces.push([side * x, y, z, .63, .55, .69, 0x9a957a]);
  }
  for (let i = -3; i <= 3; i++) pieces.push([i * .54, 3.12, z, .51, .44, .69, 0x9a957a]);
  batch(scene, pieces);
}

function makeDungeon(scene) {
  const floor = [], walls = [], trim = [];
  for (let row = -51; row < 9; row++) {
    for (let col = -8; col < 8; col++) {
      floor.push([col + .5,-.15,row + .5,.974,.25,.974, row % 5 === 0 ? 0x878875 : 0x777c6a]);
      if ((row > 6 || row < -49) && col % 2 === 0) walls.push([col + .5,2.8,row + .5,.99,5,.99,0x666e63]);
    }
    for (const side of [-1, 1]) {
      for (let layer = 0; layer < 7; layer++) {
        const color = layer === 0 || layer === 5 ? 0x676d5c : 0x898e7b;
        walls.push([7.88 * side, layer * .49 + .23, row + .5 + (layer % 2 ? .5 : 0), .7, .463, .962, color]);
      }
      trim.push([7.54 * side,.16,row + .5,.27,.32,.99,0x5f6453]);
    }
  }
  for (let z = -49; z < 8; z += 4) {
    trim.push([0,3.51,z,16,.25,.5,0x454e41]);
    for (let x = -7; x <= 7; x++) trim.push([x,3.65,z + 1.8,.98,.2,3.06,0x3c453a]);
  }
  for (const z of [-10, -30, -51]) {
    for (let column = -8; column < 8; column++) {
      for (let layer = 0; layer < 7; layer++) {
        if (z !== -51 && column >= -2 && column < 2 && layer < 6) continue;
        walls.push([column + .5,.24 + layer * .49,z,.97,.466,.61,0x7c8374]);
      }
    }
  }
  for (const [x,z] of COLUMNS) {
    for (let i = 0; i < 7; i++) trim.push([x,i * .48 + .23,z,i % 3 === 0 ? 1.2 : .91,.455,i % 3 === 0 ? 1.2 : .91,0x8d8e77]);
  }
  for (const z of [-10,-30,-50.4]) arch(scene,z);
  const floorTexture = stoneTexture(4, ['#a7ae98','#8d9986','#9caa92','#6f7b69','#a7ad95','#a4ab9b']);
  const wallTexture = stoneTexture(6, ['#999e85','#acb19a','#838a76','#a1a78d','#8c9585','#a2ab99']);
  batch(scene, floor, floorTexture);
  batch(scene, walls, wallTexture);
  batch(scene, trim, wallTexture);
  for (const [i,z] of [1,-16,-36].entries()) {
    for (const side of [-1,1]) {
      crest(scene, side * 7.42,z, i === 2 ? 0x663831 : 0x266b64, -side * Math.PI / 2);
      crest(scene, side * 3.05,z - 10.65, i === 2 ? 0x663831 : 0x266b64);
    }
  }
  for (const [i,z] of [4,-5,-14,-24,-34,-46].entries()) {
    const side = i % 2 ? -1 : 1;
    for (const ox of [side * 7.31,-side * 7.31]) {
      block(scene,0x513d2f,ox,1.64,z,.23,.56,.22);
      block(scene,0xf5a23c,ox,2.01,z,.18,.23,.18,true);
      block(scene,0xffeb9a,ox,2.17,z,.09,.26,.10,true);
    }
  }
  return [-10,-30].map(z => {
    const gate = new THREE.Group();
    gate.position.z = z;
    for (let x = -1.8; x < 1.91; x += .36) block(gate,0x454a40,x,1.43,0,.13,2.86,.19);
    for (const y of [.4,1.65,2.72]) block(gate,0x697156,0,y,0,3.97,.13,.21);
    scene.add(gate);
    return gate;
  });
}

function makeEnemy(type) {
  const root = new THREE.Group();
  const isBoss = ['warden','dragon','treant'].includes(type);
  const isRunner = type === 'runner';
  const size = isBoss ? 1.5 : isRunner ? .72 : type === 'guard' ? 1.02 : .88;
  const armor = type === "dragon" ? 0x8f492b : type === "treant" ? 0x557442 : type === "elite" ? 0x80659b : isBoss ? 0x685257 : isRunner ? 0x71865b : type === 'guard' ? 0x697365 : 0x536e62;
  const bones = isBoss ? 0xbcb48a : isRunner ? 0x9ba873 : 0xb5bca3;
  const limbs = [];
  root.scale.setScalar(size);
  block(root, armor, 0, 1.04, 0, .64, .58, .44);
  block(root, bones, 0, 1.53, 0, .45, .42, .42);
  block(root, armor, 0, 1.74, -.016, .57, .14, .46);
  block(root, bones, 0, 1.36, .21, .30, .13, .14);
  for (const sign of [-1,1]) {
    const arm = new THREE.Group();
    arm.position.set(sign * .4, 1.27, 0);
    block(arm, armor, 0,-.17,0,.22,.43,.23);
    block(arm, bones, 0,-.43,.05,.18,.19,.21);
    root.add(arm);
    limbs.push(arm);
    const leg = new THREE.Group();
    leg.position.set(sign * .17,.77,0);
    block(leg, armor, 0,-.27,0,.22,.56,.27);
    block(leg, 0x443c36, 0,-.65,.08,.24,.18,.38);
    root.add(leg);
    limbs.push(leg);
    block(root, 0xff5f45, sign * .11, 1.53, .219, .099, .055, .047, true);
    if (type === 'dragon') {
      block(root,0x9f472d,sign*.69,1.40,-.27,.68,.43,.14);
      block(root,0xe3b266,sign*.22,1.83,-.02,.15,.30,.15);
    }
    if (type === 'treant') {
      block(root,0x576f35,sign*.43,1.83,-.03,.47,.3,.46);
      block(root,0x76613e,sign*.35,1.56,-.03,.18,.57,.17);
    }
    if (isBoss) {
      block(root, 0x9e8b60, sign * .28, 1.87, -.02, .16, .24, .19);
      block(root, 0x8d7051, sign * .42, 1.31, -.015, .29, .18, .46);
    }
  }
  block(root, 0xaa8055, 0,.82,.25,.59,.07,.058);
  const ring = new THREE.Mesh(new THREE.RingGeometry(.33,isBoss ? .91 : .49,16), new THREE.MeshBasicMaterial({ color:0xff533e, side:THREE.DoubleSide, transparent:true, opacity:.46 }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = .03;
  root.add(ring);
  return { root, limbs, ring };
}

function makeWeapon(item, hand) {
  const root = new THREE.Group();
  const type = ARMS[item.id];
  const metal = item.tier ? type.metal + 0x100008 : type.metal;
  if (hand) {
    block(root, 0x536d63, .02,-.31,.016,.125,.28,.13);
    block(root, 0x9f7956, 0,-.18,.017,.105,.125,.13);
  }
  block(root,0x665044,0,-.17,0,.075,.27,.072);
  block(root,0xc19856,0,-.042,0,.225,.063,.086);
  const width = item.id === 'cleaver' ? .145 : item.id === 'rapier' ? .065 : .105;
  const depth = .049;
  block(root,metal,0,.2,0,width,.49,depth);
  block(root,0xe5e5c7,width * .35,.2,.019,width * .22,.45,.018);
  block(root,metal,.008,.465,0,width * .71,.065,depth);
  block(root,metal,.012,.517,0,width * .37,.043,depth);
  if (item.tier) block(root,RARITY_COLORS[item.tier],0,.038,.03,.058,.078,.013,true);
  return root;
}

function makeLoot(item) {
  if (item.id === 'xp') {
    const root = new THREE.Group();
    const gem = new THREE.Mesh(orbShape,new THREE.MeshBasicMaterial({ color:0x6ef6d2 }));
    const halo = new THREE.Mesh(orbShape,new THREE.MeshBasicMaterial({ color:0x51ecc1,transparent:true,opacity:.23,depthWrite:false }));
    halo.scale.setScalar(1.55);
    root.add(gem,halo);
    return root;
  }
  if (item.id === 'key') {
    const key = new THREE.Group();
    block(key,0xe5b543,-.16,0,0,.25,.22,.09,true);
    block(key,0xf2ce6a,.085,0,0,.32,.085,.07,true);
    block(key,0xf2ce6a,.21,-.065,0,.067,.15,.07,true);
    return key;
  }
  if (item.id === 'cache' || item.kind) {
    const root = new THREE.Group();
    block(root,0x483529,0,0,0,.70,.37,.48);
    block(root,0x8c6944,0,.225,0,.73,.13,.51);
    for (const x of [-.25,.25]) block(root,0xbaa46d,x,.055,.248,.086,.38,.033);
    block(root,0xffc371,0,.065,.26,.10,.12,.055,true);
    return root;
  }
  if (item.id !== 'heal') {
    const root = makeWeapon(item,false);
    if (item.tier >= 2) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(.42,.48,24),new THREE.MeshBasicMaterial({ color:RARITY_COLORS[item.tier],side:THREE.DoubleSide }));
      ring.rotation.x = -Math.PI/2;
      ring.position.y = -.31;
      root.add(ring);
    }
    return root;
  }
  const root = new THREE.Group();
  block(root,0xda6f58,0,.07,0,.22,.22,.22,true);
  block(root,0xcfbd91,0,.23,0,.105,.13,.10);
  block(root,0xffdbc5,.068,.087,.115,.061,.135,.024,true);
  return root;
}

export class DungeonView {
  constructor(host) {
    this.renderer = new THREE.WebGLRenderer({ antialias: false, alpha:false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.45));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.25;
    host.append(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x111b15);
    this.scene.fog = new THREE.FogExp2(0x111b15,.043);
    this.camera = new THREE.PerspectiveCamera(72, 1, .04, 75);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);
    this.scene.add(new THREE.HemisphereLight(0xb7dcbf,0x716146,1.62));
    const light = new THREE.DirectionalLight(0xeeedcb, 1.35);
    light.position.set(-3,6,3);
    this.scene.add(light);
    for (const [i,z] of [4,-5,-14,-24,-34,-46].entries()) {
      const torch = new THREE.PointLight(i % 2 ? 0xffaa55 : 0xf8c467, 18, 12);
      torch.position.set(i % 2 ? -5.8 : 5.8,2.03,z);
      this.scene.add(torch);
    }
    this.gates = makeDungeon(this.scene);
    this.impactField = new ImpactField(this.scene);
    this.hitStops = new Map();
    this.swingStop = 0;
    this.enemies = new Map();
    this.drops = new Map();
    this.weaponKey = '';
    this.pulseRing = new THREE.Mesh(new THREE.RingGeometry(.94,1,32),new THREE.MeshBasicMaterial({ color:0x80ffd2, transparent:true, opacity:.4, side:THREE.DoubleSide }));
    this.pulseRing.rotation.x = -Math.PI / 2;
    this.pulseRing.visible = false;
    this.scene.add(this.pulseRing);
    this.hubWarden = makeEnemy('warden').root;
    this.hubWarden.position.set(2.85,0,-1.8);
    this.hubWarden.rotation.y = -.18;
    this.scene.add(this.hubWarden);
    window.addEventListener('resize',() => this.resize());
    this.resize();
  }

  resetImpacts() {
    this.impactField.clear();
    this.hitStops.clear();
    this.swingStop = 0;
  }

  showImpact(event,now,offset=0) {
    this.impactField.emit(event,now,offset);
    if (event.type === 'kill') this.hitStops.delete(event.target);
    else this.hitStops.set(event.target,now+40);
    if (Object.hasOwn(ARMS,event.source)) this.swingStop = now+40;
  }

  showFusion(player,now,sequence) {
    this.impactField.emit({ x:player.x+Math.sin(player.yaw)*.85,z:player.z-Math.cos(player.yaw)*.85,
      yaw:player.yaw,source:'fusion',type:'hit',sequence },now);
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w,h);
    this.camera.aspect = w / h;
    const minHorizontalFov = THREE.MathUtils.degToRad(54);
    const portraitFov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(minHorizontalFov / 2) / this.camera.aspect));
    this.camera.fov = THREE.MathUtils.clamp(portraitFov,68,102);
    this.camera.updateProjectionMatrix();
  }

  refreshObjects(map, entries, create, update) {
    const keep = new Set(entries);
    for (const [entry,model] of map) {
      if (keep.has(entry)) continue;
      destroyModel(model.root ?? model);
      map.delete(entry);
    }
    for (const entry of entries) {
      if (!map.has(entry)) {
        const model = create(entry);
        this.scene.add(model.root ?? model);
        map.set(entry, model);
      }
      update(map.get(entry),entry);
    }
  }

  render(game, time, moving, hub) {
    const now = performance.now();
    this.hubWarden.visible = hub;
    if (hub) {
      this.camera.position.set(.2,1.62,5.7);
      this.camera.rotation.set(-.024,-.10 + Math.sin(time * .55) * .013,0,'YXZ');
      if (this.hand) this.hand.visible = false;
      this.refreshObjects(this.enemies, [], () => {}, () => {});
      this.refreshObjects(this.drops, [], () => {}, () => {});
      this.gates.forEach(gate => { gate.position.y = 0; });
      this.pulseRing.visible = false;
    } else if (game) {
      const { player } = game;
      this.camera.position.set(player.x,1.58 + (moving ? Math.sin(time * 13) * .035 : 0),player.z);
      this.camera.rotation.set(player.pitch,-player.yaw,0,'YXZ');
      this.gates.forEach((gate,index) => { gate.position.y = game.gateOpen(index) ? 3.13 : 0; });
      this.refreshObjects(this.enemies,game.enemies.filter(enemy => enemy.hp > 0),e => makeEnemy(e.type),(model,e) => {
        model.root.position.set(e.x,0,e.z);
        model.root.rotation.y = Math.atan2(player.x - e.x, player.z - e.z);
        model.ring.visible = e.wind > 0;
        const stride = Math.sin(time * (e.type === 'runner' ? 15 : 8) + e.x) * .42;
        if (!(this.hitStops.get(e.id) > now)) model.limbs.forEach((limb,index) => {
          limb.rotation.x = e.wind > 0 && index % 2 === 0 ? -1.05 : index < 2 ? stride : -stride;
        });
        model.root.position.y = e.hit > 0 ? .08 : 0;
      });
      const visibleLoot = game.loot.concat(game.experienceOrbs,game.chests.filter(chest=>!chest.offer?.claimed));
      this.refreshObjects(this.drops,visibleLoot,makeLoot,(model,item) => {
        const chest = item.id === 'cache' || item.kind;
        const height = item.id === 'xp' ? .25 + Math.sin(time * 5 + item.x) * .05 : .49 + Math.sin(time * 3 + item.x) * .12;
        model.position.set(item.x,chest ? .20 : height,item.z);
        model.rotation.y = chest ? 0 : time * 1.6;
      });
      const weaponKey = game.weapon.id + game.weapon.tier;
      if (weaponKey !== this.weaponKey) {
        if (this.hand) destroyModel(this.hand);
        this.hand = makeWeapon(game.weapon,true);
        this.camera.add(this.hand);
        this.weaponKey = weaponKey;
      }
      this.hand.visible = true;
      const motion = ARMS[game.weapon.id].motion;
      const swing = this.swingStop > now ? .72 : game.swing ? Math.sin((1-game.swing/motion)*Math.PI) : 0;
      const thrust = game.weapon.id === 'rapier';
      const cleave = game.weapon.id === 'cleaver';
      this.hand.position.set((this.camera.aspect < 1 ? .18 : .42) - swing*(thrust ? .06 : cleave ? .53 : .30),-.39,-.59-swing*(thrust ? .34 : .02));
      this.hand.rotation.set(-.40 - swing*(thrust ? 1.14 : .7),.08,swing*(thrust ? .13 : cleave ? 1.95 : 1.35)-.28);
      this.pulseRing.visible = game.pulseEffect > 0;
      if (this.pulseRing.visible) {
        this.pulseRing.position.set(player.x,.06,player.z);
        this.pulseRing.scale.setScalar(4.1 * (1 - game.pulseEffect / .44));
        this.pulseRing.material.opacity = game.pulseEffect / .6;
      }
    }
    this.impactField.render(now);
    this.renderer.render(this.scene,this.camera);
  }
}
