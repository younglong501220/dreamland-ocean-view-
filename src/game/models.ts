import * as THREE from 'three';
import { RecipeId } from './constants';
import { IslandMaterials, enableShadow } from './materials';

export interface PersonModel {
  root: THREE.Group;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  tray: THREE.Group;
}

export interface DiningSeat {
  occupied: boolean;
  pos: THREE.Vector3;
  rotY: number;
}

export interface DiningTableSet {
  id: number;
  group: THREE.Group;
  tableTopPos: THREE.Vector3;
  seats: DiningSeat[];
  isExtra?: boolean;
}

export function createCherryTree(
  x: number,
  z: number,
  scale: number,
  mats: IslandMaterials,
  cherryTreeCrowns: Array<{ group: THREE.Group; worldPos: THREE.Vector3 }>,
): THREE.Group {
  const tree = new THREE.Group();
  tree.position.set(x, 0, z);
  tree.scale.setScalar(scale);

  const trunk1 = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.34, 1.8, 8),
    mats.woodDark,
  );
  trunk1.position.y = 0.9;
  trunk1.rotation.z = 0.06;
  tree.add(trunk1);

  const branch1 = new THREE.Mesh(
    new THREE.CylinderGeometry(0.12, 0.18, 1.1, 7),
    mats.woodDark,
  );
  branch1.position.set(-0.38, 1.8, 0.1);
  branch1.rotation.z = 0.55;
  tree.add(branch1);

  const branch2 = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.16, 1.0, 7),
    mats.woodDark,
  );
  branch2.position.set(0.42, 1.75, -0.1);
  branch2.rotation.z = -0.5;
  tree.add(branch2);

  const crown = new THREE.Group();
  const puffs: Array<[number, number, number, number, THREE.Material]> = [
    [0, 2.75, 0, 1.18, mats.sakura1],
    [-0.85, 2.35, 0.25, 0.88, mats.sakura2],
    [0.88, 2.3, -0.15, 0.92, mats.sakura3],
    [0.15, 2.45, 0.78, 0.82, mats.sakura2],
    [-0.2, 2.4, -0.75, 0.85, mats.sakura1],
    [0.1, 3.25, 0.1, 0.76, mats.sakura2],
  ];
  puffs.forEach(([px, py, pz, r, mat]) => {
    const s = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 12), mat);
    s.position.set(px, py, pz);
    s.scale.y = 0.85;
    crown.add(s);
  });
  tree.add(crown);
  cherryTreeCrowns.push({
    group: crown,
    worldPos: new THREE.Vector3(x, 2.6 * scale, z),
  });

  enableShadow(tree);
  return tree;
}

export function createDiningSet(
  x: number,
  z: number,
  id: number,
  mats: IslandMaterials,
): DiningTableSet {
  const set = new THREE.Group();
  set.position.set(x, 0, z);

  const tableTop = new THREE.Mesh(
    new THREE.CylinderGeometry(0.72, 0.72, 0.09, 18),
    mats.woodLight,
  );
  tableTop.position.y = 0.76;
  set.add(tableTop);

  const tableLeg = new THREE.Mesh(
    new THREE.CylinderGeometry(0.1, 0.14, 0.74, 10),
    mats.woodDark,
  );
  tableLeg.position.y = 0.37;
  set.add(tableLeg);

  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.05, 2.55, 8),
    mats.woodMid,
  );
  pole.position.y = 1.35;
  set.add(pole);

  const canopy = new THREE.Mesh(
    new THREE.ConeGeometry(1.55, 0.65, 10),
    mats.umbrellaBeige,
  );
  canopy.position.y = 2.62;
  set.add(canopy);

  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), mats.gold);
  finial.position.y = 2.97;
  set.add(finial);

  const seatPositions = [
    { pos: new THREE.Vector3(x - 1.02, 0.44, z), rotY: Math.PI / 2 },
    { pos: new THREE.Vector3(x + 1.02, 0.44, z), rotY: -Math.PI / 2 },
  ];

  [-1.02, 1.02].forEach((cx, idx) => {
    const chair = new THREE.Group();
    chair.position.set(cx, 0, 0);
    chair.rotation.y = idx === 0 ? Math.PI / 2 : -Math.PI / 2;

    const seat = new THREE.Mesh(
      new THREE.BoxGeometry(0.48, 0.08, 0.48),
      mats.woodMid,
    );
    seat.position.y = 0.42;
    chair.add(seat);

    const back = new THREE.Mesh(
      new THREE.BoxGeometry(0.48, 0.48, 0.08),
      mats.woodMid,
    );
    back.position.set(0, 0.68, -0.2);
    chair.add(back);

    [
      [-0.18, -0.18],
      [0.18, -0.18],
      [-0.18, 0.18],
      [0.18, 0.18],
    ].forEach(([lx, lz]) => {
      const leg = new THREE.Mesh(
        new THREE.CylinderGeometry(0.035, 0.035, 0.42, 6),
        mats.woodDark,
      );
      leg.position.set(lx, 0.21, lz);
      chair.add(leg);
    });
    set.add(chair);
  });

  enableShadow(set);
  return {
    id,
    group: set,
    tableTopPos: new THREE.Vector3(x, 0.85, z),
    seats: [
      { occupied: false, pos: seatPositions[0].pos, rotY: seatPositions[0].rotY },
      { occupied: false, pos: seatPositions[1].pos, rotY: seatPositions[1].rotY },
    ],
  };
}

export function createPersonModel(
  opts: {
    shirtColor: number;
    apronColor?: number | null;
    hatType?: 'none' | 'chef' | 'waiter' | 'sunhat';
    scale?: number;
  },
  mats: IslandMaterials,
): PersonModel {
  const { shirtColor, apronColor = null, hatType = 'none', scale = 1 } = opts;
  const root = new THREE.Group();
  root.scale.setScalar(scale);

  const shirtMat = new THREE.MeshStandardMaterial({
    color: shirtColor,
    roughness: 0.72,
  });

  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.28, 0.58, 12),
    shirtMat,
  );
  body.position.y = 0.62;
  root.add(body);

  if (apronColor !== null) {
    const apronMat = new THREE.MeshStandardMaterial({
      color: apronColor,
      roughness: 0.65,
    });
    const apron = new THREE.Mesh(
      new THREE.CylinderGeometry(
        0.255,
        0.295,
        0.48,
        12,
        1,
        false,
        -Math.PI * 0.45,
        Math.PI * 0.9,
      ),
      apronMat,
    );
    apron.position.y = 0.56;
    root.add(apron);
  }

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.25, 14, 12), mats.skin);
  head.position.y = 1.13;
  root.add(head);

  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x2d2420 });
  [-0.08, 0.08].forEach((ex) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.028, 6, 6), eyeMat);
    eye.position.set(ex, 1.14, 0.22);
    root.add(eye);
  });

  if (hatType === 'chef') {
    const chefBand = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.22, 0.16, 12),
      mats.whiteCloth,
    );
    chefBand.position.y = 1.35;
    root.add(chefBand);
    const chefPuff = new THREE.Mesh(
      new THREE.SphereGeometry(0.27, 12, 10),
      mats.whiteCloth,
    );
    chefPuff.position.y = 1.5;
    chefPuff.scale.y = 0.75;
    root.add(chefPuff);
  } else if (hatType === 'waiter') {
    const ear1 = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.05, 0.28, 8),
      mats.whiteCloth,
    );
    ear1.position.set(-0.1, 1.44, 0);
    ear1.rotation.z = 0.15;
    root.add(ear1);
    const ear2 = ear1.clone();
    ear2.position.x = 0.1;
    ear2.rotation.z = -0.15;
    root.add(ear2);
  } else if (hatType === 'sunhat') {
    const brim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.38, 0.42, 0.04, 14),
      mats.umbrellaBeige,
    );
    brim.position.y = 1.32;
    root.add(brim);
    const crown = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.23, 0.14, 12),
      mats.sakura1,
    );
    crown.position.y = 1.39;
    root.add(crown);
  }

  const leftArm = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.06, 0.42, 8),
    shirtMat,
  );
  leftArm.position.set(-0.31, 0.65, 0);
  root.add(leftArm);
  const rightArm = leftArm.clone();
  rightArm.position.x = 0.31;
  root.add(rightArm);

  const leftLeg = new THREE.Mesh(
    new THREE.CylinderGeometry(0.07, 0.07, 0.36, 8),
    mats.woodDark,
  );
  leftLeg.position.set(-0.11, 0.18, 0);
  root.add(leftLeg);
  const rightLeg = leftLeg.clone();
  rightLeg.position.x = 0.11;
  root.add(rightLeg);

  const tray = new THREE.Group();
  tray.position.set(0, 0.78, 0.38);
  tray.visible = false;
  const trayPlate = new THREE.Mesh(
    new THREE.CylinderGeometry(0.2, 0.16, 0.04, 12),
    mats.woodLight,
  );
  tray.add(trayPlate);
  root.add(tray);

  enableShadow(root);
  return { root, leftArm, rightArm, leftLeg, rightLeg, tray };
}

export function createDishMesh(
  recipeId: RecipeId,
  mats: IslandMaterials,
): THREE.Group {
  const g = new THREE.Group();
  const plate = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.18, 0.05, 14),
    mats.whiteCloth,
  );
  g.add(plate);

  if (recipeId === 'pasta') {
    const pasta = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xf4a261, roughness: 0.7 }),
    );
    pasta.scale.y = 0.55;
    pasta.position.y = 0.06;
    g.add(pasta);
    const sauce = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 8, 6),
      new THREE.MeshStandardMaterial({ color: 0xe63946, roughness: 0.4 }),
    );
    sauce.scale.y = 0.45;
    sauce.position.y = 0.11;
    g.add(sauce);
  } else if (recipeId === 'cake') {
    const sponge = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.14, 0.16, 12),
      mats.cream,
    );
    sponge.position.y = 0.1;
    g.add(sponge);
    const berry = new THREE.Mesh(
      new THREE.SphereGeometry(0.05, 8, 8),
      new THREE.MeshStandardMaterial({ color: 0xff4d6d, roughness: 0.35 }),
    );
    berry.position.y = 0.2;
    g.add(berry);
  } else {
    const bowl = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.11, 0.12, 12),
      mats.copper,
    );
    bowl.position.y = 0.07;
    g.add(bowl);
    const soup = new THREE.Mesh(
      new THREE.CylinderGeometry(0.15, 0.15, 0.03, 12),
      new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.25 }),
    );
    soup.position.y = 0.12;
    g.add(soup);
  }
  g.userData = { type: 'dish', recipeId };
  enableShadow(g);
  return g;
}

export function createExpansionMarker(
  x: number,
  z: number,
  colorHex: number,
  mats: IslandMaterials,
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  const pad = new THREE.Mesh(
    new THREE.RingGeometry(1.4, 1.65, 24),
    new THREE.MeshBasicMaterial({
      color: colorHex,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.65,
    }),
  );
  pad.rotation.x = -Math.PI / 2;
  pad.position.y = 0.04;
  g.add(pad);

  const post = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.06, 0.9, 8),
    mats.woodDark,
  );
  post.position.y = 0.45;
  g.add(post);

  const board = new THREE.Mesh(
    new THREE.BoxGeometry(0.9, 0.48, 0.08),
    mats.cream,
  );
  board.position.y = 0.85;
  g.add(board);

  enableShadow(g);
  return g;
}

export function createCoffeeBarGroup(mats: IslandMaterials): THREE.Group {
  const coffeeGroup = new THREE.Group();
  coffeeGroup.position.set(8.6, 0, 2.6);
  coffeeGroup.visible = false;

  const cDeck = new THREE.Mesh(
    new THREE.BoxGeometry(3.8, 0.22, 4.2),
    mats.woodLight,
  );
  cDeck.position.y = 0.08;
  coffeeGroup.add(cDeck);

  const cBar = new THREE.Mesh(
    new THREE.BoxGeometry(1.1, 1.0, 2.8),
    mats.woodMid,
  );
  cBar.position.set(0.35, 0.65, 0);
  coffeeGroup.add(cBar);

  const cTop = new THREE.Mesh(
    new THREE.BoxGeometry(1.25, 0.1, 2.95),
    mats.cream,
  );
  cTop.position.set(0.35, 1.18, 0);
  coffeeGroup.add(cTop);

  const machine = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 0.55, 0.72),
    mats.iron,
  );
  machine.position.set(0.4, 1.5, -0.45);
  coffeeGroup.add(machine);

  const cupDecor = new THREE.Mesh(
    new THREE.CylinderGeometry(0.1, 0.08, 0.16, 10),
    mats.cream,
  );
  cupDecor.position.set(0.1, 1.31, 0.45);
  coffeeGroup.add(cupDecor);

  [
    [-0.2, -1.35],
    [-0.2, 1.35],
    [1.1, -1.35],
    [1.1, 1.35],
  ].forEach(([px, pz]) => {
    const p = new THREE.Mesh(
      new THREE.CylinderGeometry(0.07, 0.07, 2.4, 8),
      mats.woodDark,
    );
    p.position.set(px, 1.3, pz);
    coffeeGroup.add(p);
  });

  for (let i = 0; i < 6; i++) {
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(2.3, 0.12, 0.52),
      i % 2 === 0 ? mats.blueAwning : mats.whiteCloth,
    );
    stripe.position.set(0.25, 2.52, -1.3 + i * 0.52);
    stripe.rotation.z = 0.22;
    coffeeGroup.add(stripe);
  }

  [-0.6, 0.6].forEach((sz) => {
    const stool = new THREE.Group();
    stool.position.set(-1.35, 0, sz);
    const sTop = new THREE.Mesh(
      new THREE.CylinderGeometry(0.26, 0.26, 0.08, 12),
      mats.woodLight,
    );
    sTop.position.y = 0.62;
    stool.add(sTop);
    const sLeg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.12, 0.6, 8),
      mats.woodDark,
    );
    sLeg.position.y = 0.31;
    stool.add(sLeg);
    coffeeGroup.add(stool);
  });

  enableShadow(coffeeGroup);
  return coffeeGroup;
}

export function createPatisserieGroup(mats: IslandMaterials): THREE.Group {
  const patisserieGroup = new THREE.Group();
  patisserieGroup.position.set(-8.6, 0, 2.2);
  patisserieGroup.visible = false;

  const pDeck = new THREE.Mesh(
    new THREE.BoxGeometry(4.0, 0.18, 4.2),
    mats.cream,
  );
  pDeck.position.y = 0.09;
  patisserieGroup.add(pDeck);

  const pBody = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 1.85, 2.6),
    mats.cream,
  );
  pBody.position.set(-0.3, 1.1, -0.2);
  patisserieGroup.add(pBody);

  const roof = new THREE.Mesh(
    new THREE.ConeGeometry(2.2, 1.45, 4),
    mats.pinkRoof,
  );
  roof.rotation.y = Math.PI / 4;
  roof.position.set(-0.3, 2.75, -0.2);
  patisserieGroup.add(roof);

  const glassWindow = new THREE.Mesh(
    new THREE.BoxGeometry(0.15, 1.25, 1.8),
    mats.glass,
  );
  glassWindow.position.set(1.02, 1.15, -0.2);
  patisserieGroup.add(glassWindow);

  const cakeCase = new THREE.Mesh(
    new THREE.BoxGeometry(0.62, 0.9, 1.25),
    mats.glass,
  );
  cakeCase.position.set(1.25, 0.65, 0.65);
  patisserieGroup.add(cakeCase);

  const cakeTier1 = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.26, 0.18, 14),
    mats.sakura2,
  );
  cakeTier1.position.set(1.25, 0.52, 0.65);
  patisserieGroup.add(cakeTier1);

  const cakeTier2 = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.18, 0.16, 14),
    mats.whiteCloth,
  );
  cakeTier2.position.set(1.25, 0.7, 0.65);
  patisserieGroup.add(cakeTier2);

  const flowerColors = [0xff4d6d, 0xfbbf24, 0xc084fc, 0xfb7185];
  [-0.8, -0.25, 0.3].forEach((_fz, idx) => {
    const bucket = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.14, 0.35, 10),
      mats.woodMid,
    );
    bucket.position.set(1.3, 0.35, -1.2 + idx * 0.48);
    patisserieGroup.add(bucket);
    const bouquet = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 10, 8),
      new THREE.MeshStandardMaterial({
        color: flowerColors[idx % flowerColors.length],
        roughness: 0.7,
      }),
    );
    bouquet.position.set(1.3, 0.64, -1.2 + idx * 0.48);
    patisserieGroup.add(bouquet);
  });

  const miniTree = new THREE.Mesh(
    new THREE.SphereGeometry(0.7, 10, 8),
    mats.sakura1,
  );
  miniTree.position.set(-1.3, 2.2, 1.2);
  patisserieGroup.add(miniTree);

  enableShadow(patisserieGroup);
  return patisserieGroup;
}

export function createStreetLamp(
  x: number,
  z: number,
  rotY: number,
  mats: IslandMaterials,
  bulbMat: THREE.MeshStandardMaterial,
): THREE.Group {
  const lamp = new THREE.Group();
  lamp.position.set(x, 0, z);
  lamp.rotation.y = rotY;

  // 1. Stone pedestal base
  const plinth = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.22, 0.24, 10),
    mats.stoneDark,
  );
  plinth.position.y = 0.12;
  lamp.add(plinth);

  // 2. Wrought-iron post
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.075, 2.15, 10),
    mats.iron,
  );
  pole.position.y = 1.25;
  lamp.add(pole);

  // 3. Decorative collar ring
  const collar = new THREE.Mesh(
    new THREE.TorusGeometry(0.085, 0.025, 8, 12),
    mats.gold,
  );
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 1.9;
  lamp.add(collar);

  // 4. Curved bracket arm
  const arm = new THREE.Mesh(
    new THREE.BoxGeometry(0.45, 0.06, 0.06),
    mats.iron,
  );
  arm.position.set(0.2, 2.25, 0);
  lamp.add(arm);

  // 5. Lantern roof cap
  const cap = new THREE.Mesh(
    new THREE.ConeGeometry(0.22, 0.18, 6),
    mats.iron,
  );
  cap.position.set(0.38, 2.18, 0);
  lamp.add(cap);

  // 6. Glowing warm bulb
  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.13, 12, 10),
    bulbMat,
  );
  bulb.position.set(0.38, 2.01, 0);
  lamp.add(bulb);

  enableShadow(lamp);
  return lamp;
}

export function createKitchenPendantLight(
  x: number,
  y: number,
  z: number,
  mats: IslandMaterials,
  bulbMat: THREE.MeshStandardMaterial,
): THREE.Group {
  const pendant = new THREE.Group();
  pendant.position.set(x, y, z);

  const cord = new THREE.Mesh(
    new THREE.CylinderGeometry(0.018, 0.018, 0.55, 6),
    mats.iron,
  );
  cord.position.y = -0.275;
  pendant.add(cord);

  const shade = new THREE.Mesh(
    new THREE.ConeGeometry(0.22, 0.18, 12, 1, true),
    mats.copper,
  );
  shade.position.y = -0.56;
  pendant.add(shade);

  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.09, 10, 8),
    bulbMat,
  );
  bulb.position.y = -0.62;
  pendant.add(bulb);

  return pendant;
}

