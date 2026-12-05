import * as THREE from 'three';

export interface IslandMaterials {
  woodDark: THREE.MeshStandardMaterial;
  woodMid: THREE.MeshStandardMaterial;
  woodLight: THREE.MeshStandardMaterial;
  cream: THREE.MeshStandardMaterial;
  stone: THREE.MeshStandardMaterial;
  stoneDark: THREE.MeshStandardMaterial;
  grass: THREE.MeshStandardMaterial;
  sand: THREE.MeshStandardMaterial;
  soil: THREE.MeshStandardMaterial;
  glass: THREE.MeshPhysicalMaterial;
  sakura1: THREE.MeshStandardMaterial;
  sakura2: THREE.MeshStandardMaterial;
  sakura3: THREE.MeshStandardMaterial;
  water: THREE.MeshPhysicalMaterial;
  iron: THREE.MeshStandardMaterial;
  copper: THREE.MeshStandardMaterial;
  apronBlue: THREE.MeshStandardMaterial;
  apronMint: THREE.MeshStandardMaterial;
  whiteCloth: THREE.MeshStandardMaterial;
  skin: THREE.MeshStandardMaterial;
  umbrellaBeige: THREE.MeshStandardMaterial;
  blueAwning: THREE.MeshStandardMaterial;
  pinkRoof: THREE.MeshStandardMaterial;
  gold: THREE.MeshStandardMaterial;
}

export function createIslandMaterials(): IslandMaterials {
  return {
    woodDark: new THREE.MeshStandardMaterial({ color: 0x6f472d, roughness: 0.82, metalness: 0.02 }),
    woodMid: new THREE.MeshStandardMaterial({ color: 0x9c6b43, roughness: 0.76, metalness: 0.02 }),
    woodLight: new THREE.MeshStandardMaterial({ color: 0xd9b38c, roughness: 0.7, metalness: 0.02 }),
    cream: new THREE.MeshStandardMaterial({ color: 0xfff8ec, roughness: 0.65, metalness: 0.0 }),
    stone: new THREE.MeshStandardMaterial({ color: 0xd6cfc2, roughness: 0.88, metalness: 0.04 }),
    stoneDark: new THREE.MeshStandardMaterial({ color: 0x9e9589, roughness: 0.92, metalness: 0.05 }),
    grass: new THREE.MeshStandardMaterial({ color: 0x7fd15b, roughness: 0.9, metalness: 0.0 }),
    sand: new THREE.MeshStandardMaterial({ color: 0xf4dca8, roughness: 0.94, metalness: 0.0 }),
    soil: new THREE.MeshStandardMaterial({ color: 0x684227, roughness: 0.96, metalness: 0.0 }),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0xdff6ff,
      transparent: true,
      opacity: 0.36,
      roughness: 0.12,
      metalness: 0.08,
      clearcoat: 1.0,
      ior: 1.5,
      depthWrite: false,
    }),
    sakura1: new THREE.MeshStandardMaterial({ color: 0xffa6c1, roughness: 0.72 }),
    sakura2: new THREE.MeshStandardMaterial({ color: 0xffc2d4, roughness: 0.72 }),
    sakura3: new THREE.MeshStandardMaterial({ color: 0xff85a8, roughness: 0.72 }),
    water: new THREE.MeshPhysicalMaterial({
      color: 0x4cc9f0,
      transparent: true,
      opacity: 0.82,
      roughness: 0.14,
      metalness: 0.05,
      clearcoat: 0.9,
    }),
    iron: new THREE.MeshStandardMaterial({ color: 0x3b3d42, roughness: 0.42, metalness: 0.65 }),
    copper: new THREE.MeshStandardMaterial({ color: 0xd97745, roughness: 0.3, metalness: 0.7 }),
    apronBlue: new THREE.MeshStandardMaterial({ color: 0x3b82f6, roughness: 0.68 }),
    apronMint: new THREE.MeshStandardMaterial({ color: 0x34d399, roughness: 0.68 }),
    whiteCloth: new THREE.MeshStandardMaterial({ color: 0xfafafa, roughness: 0.72 }),
    skin: new THREE.MeshStandardMaterial({ color: 0xffe0c2, roughness: 0.75 }),
    umbrellaBeige: new THREE.MeshStandardMaterial({
      color: 0xf5ebd6,
      roughness: 0.75,
      side: THREE.DoubleSide,
    }),
    blueAwning: new THREE.MeshStandardMaterial({ color: 0x2b8cbe, roughness: 0.65 }),
    pinkRoof: new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.6 }),
    gold: new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.25, metalness: 0.75 }),
  };
}

export function enableShadow(obj: THREE.Object3D, cast = true, receive = true): THREE.Object3D {
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = cast;
      child.receiveShadow = receive;
    }
  });
  return obj;
}

export function disposeMaterialLibrary(mats: IslandMaterials): void {
  Object.values(mats).forEach((m) => m.dispose());
}
