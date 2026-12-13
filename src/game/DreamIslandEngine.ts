import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  ACHIEVEMENT_DEFS,
  AchievementId,
  CROPS,
  CUSTOMER_COLORS,
  CropId,
  DAY_NIGHT_DURATION,
  GameSnapshot,
  RECIPES,
  RecipeId,
  TimeOfDayPhase,
  UPGRADE_COSTS,
  UpgradeId,
} from './constants';
import {
  IslandMaterials,
  createIslandMaterials,
  disposeMaterialLibrary,
  enableShadow,
} from './materials';
import {
  DiningSeat,
  DiningTableSet,
  PersonModel,
  createCherryTree,
  createCoffeeBarGroup,
  createDiningSet,
  createDishMesh,
  createExpansionMarker,
  createKitchenPendantLight,
  createPatisserieGroup,
  createPersonModel,
  createStreetLamp,
} from './models';
import { ParticleSystemManager } from './particles';
import { IslandSoundManager } from './soundManager';

interface FarmPlotData {
  index: number;
  group: THREE.Group;
  soilMesh: THREE.Mesh;
  plantContainer: THREE.Group;
  cropType: CropId | null;
  progress: number;
  mature: boolean;
  fruits: THREE.Mesh[];
  stemGroup: THREE.Group | null;
  sparkleTimer: number;
  worldPos: THREE.Vector3;
}

interface ReadyDish {
  id: string;
  recipeId: RecipeId;
  mesh: THREE.Group;
}

interface CustomerEntity {
  id: string;
  model: PersonModel;
  table: DiningTableSet;
  seat: DiningSeat;
  wantRecipe: RecipeId;
  state: 'entering' | 'waiting' | 'eating' | 'leaving';
  eatTimer: number;
  bubbleEl: HTMLDivElement | null;
  tableDishMesh: THREE.Group | null;
}

interface CoffeeTourist {
  model: PersonModel;
  seat: DiningSeat;
  state: 'walkIn' | 'relax' | 'walkOut';
  timer: number;
}

interface BounceAnim {
  obj: THREE.Object3D;
  elapsed: number;
  duration: number;
}

export interface EngineCallbacks {
  onSnapshot: (snapshot: GameSnapshot) => void;
  onToast: (message: string) => void;
  onSoundStateChange: (enabled: boolean) => void;
  onContextLost?: (lost: boolean) => void;
}

// Reusable scratch math objects (zero GC allocations inside render loop)
const _projVec = new THREE.Vector3();
const _greenColor = new THREE.Color(0x7bc950);
const _ripeColor = new THREE.Color();
const _sparkleOffset = new THREE.Vector3();
const _counterTarget = new THREE.Vector3(0, 0.18, 1.45);
const _waiterStandPos = new THREE.Vector3(2.4, 0.18, 1.45);
const _exitTarget = new THREE.Vector3(0, 0.1, 11.2);
const _coffeeExitTarget = new THREE.Vector3(11.2, 0.05, 9.2);
const _tableWalkTarget = new THREE.Vector3();
const _dishFloatOrigin = new THREE.Vector3(0, 1.8, 0.78);
const _coffeeFloatOrigin = new THREE.Vector3(8.6, 2.4, 2.6);

// Day-night palette stops
const SKY_DAWN = new THREE.Color(0xfbcfe8);
const SKY_DAY = new THREE.Color(0xa6e5ff);
const SKY_SUNSET = new THREE.Color(0xfb923c);
const SKY_DUSK = new THREE.Color(0x4c3575);
const SKY_NIGHT = new THREE.Color(0x0f172a);

const SUN_DAWN = new THREE.Color(0xffcdb2);
const SUN_DAY = new THREE.Color(0xfff5db);
const SUN_SUNSET = new THREE.Color(0xff8c42);
const SUN_NIGHT = new THREE.Color(0x93c5fd);

const HEMI_SKY_DAY = new THREE.Color(0xfff9e8);
const HEMI_SKY_SUNSET = new THREE.Color(0xffb4a2);
const HEMI_SKY_NIGHT = new THREE.Color(0x3b4d7a);
const HEMI_GND_DAY = new THREE.Color(0x76b865);
const HEMI_GND_NIGHT = new THREE.Color(0x1e293b);

const LAMP_OFF_COLOR = new THREE.Color(0xe7dfd3);
const LAMP_ON_COLOR = new THREE.Color(0xffe7a3);

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class DreamIslandEngine {
  private mountEl: HTMLElement;
  private overlayEl: HTMLElement;
  private callbacks: EngineCallbacks;

  private isSoftwareGl: boolean;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private controls: OrbitControls;
  private mats: IslandMaterials;
  private particles: ParticleSystemManager;
  readonly soundManager = new IslandSoundManager();

  private oceanGeo!: THREE.PlaneGeometry;
  private clouds: THREE.Group[] = [];
  private cherryTreeCrowns: Array<{ group: THREE.Group; worldPos: THREE.Vector3 }> = [];
  private farmPlots: FarmPlotData[] = [];
  private plotBubbles: HTMLDivElement[] = [];
  private interactiveObjects: THREE.Object3D[] = [];

  private fountainWaterTop!: THREE.Mesh;
  private sprinklerPipesGroup!: THREE.Group;
  private stoveFlamesGroup!: THREE.Group;
  private stoveLight!: THREE.PointLight;
  private hemiLight!: THREE.HemisphereLight;
  private sunLight!: THREE.DirectionalLight;
  private rimLight!: THREE.DirectionalLight;
  private sceneFog!: THREE.FogExp2;
  private skyColor = new THREE.Color(0xa6e5ff);
  private starFieldMat!: THREE.PointsMaterial;
  private lampBulbMat!: THREE.MeshStandardMaterial;
  private kitchenBulbMat!: THREE.MeshStandardMaterial;
  private kitchenLampLight!: THREE.PointLight;
  private patioLampLight!: THREE.PointLight;
  private gardenLampLight!: THREE.PointLight;
  private counterSlots: THREE.Vector3[] = [];
  private diningTables: DiningTableSet[] = [];
  private extraTablesGroup!: THREE.Group;

  private coffeeMarker!: THREE.Group;
  private patisserieMarker!: THREE.Group;
  private coffeeGroup!: THREE.Group;
  private patisserieGroup!: THREE.Group;
  private coffeeBarSeats: DiningSeat[] = [
    { pos: new THREE.Vector3(7.1, 0.48, 2.0), rotY: Math.PI / 2, occupied: false },
    { pos: new THREE.Vector3(7.1, 0.48, 3.2), rotY: Math.PI / 2, occupied: false },
  ];

  private chef!: PersonModel;
  private waiter!: PersonModel & {
    state: 'idle' | 'toCounter' | 'toTable';
    targetCustomer: CustomerEntity | null;
    carryingDish: RecipeId | null;
  };

  private bounceAnimations: BounceAnim[] = [];
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private pointerDownPos = { x: 0, y: 0 };

  private clock = new THREE.Clock();
  private frameId = 0;
  private disposed = false;

  // Timers
  private smokeTimer = 0;
  private fountainTimer = 0;
  private petalTimer = 0;
  private sprinklerTimer = 0;
  private coffeeSmokeTimer = 0;

  // Day-Night Cycle (starts in bright morning daylight: 0.25 of 300s = 75s)
  private cycleTime = DAY_NIGHT_DURATION * 0.25;
  private lastHudCycleMinuteEmit = -1;
  private currentTimePhase: TimeOfDayPhase = 'day';
  private lampsLit = false;

  // Game state & Achievements
  private coins = 120;
  private stars = 1.0;
  private cropsHarvested = 0;
  private dishesServed = 0;
  private totalCoinsEarned = 0;
  private unlockedAchievements: Record<AchievementId, boolean> = {
    expert_farmer: false,
    master_chef: false,
    resort_tycoon: false,
    five_star_island: false,
    golden_host: false,
  };
  private inventory: Record<CropId, number> = {
    tomato: 2,
    strawberry: 2,
    wheat: 2,
  };
  private selectedCrop: CropId = 'tomato';
  private upgrades: Record<UpgradeId, boolean> = {
    sprinkler: false,
    stove: false,
    tables: false,
    waiter: false,
    coffee: false,
    patisserie: false,
  };
  private cookingQueue: RecipeId[] = [];
  private activeCook: {
    recipeId: RecipeId;
    elapsed: number;
    duration: number;
  } | null = null;
  private lastCookProgressEmit = -1;
  private readyDishes: ReadyDish[] = [];
  private readonly maxCounterDishes = 6;
  private customers: CustomerEntity[] = [];
  private coffeeTourists: CoffeeTourist[] = [];
  private customerSpawnTimer = 1.5;
  private coffeeSpawnTimer = 2.0;
  private coffeePassiveTimer = 0;
  private patisserieFlowerTimer = 0;

  // Camera smooth reset damping
  private resettingCamera = false;
  private readonly defaultCamPos = new THREE.Vector3(0, 15.5, 20.5);
  private readonly defaultTarget = new THREE.Vector3(0, 0.8, 0.6);

  constructor(
    mountEl: HTMLElement,
    overlayEl: HTMLElement,
    callbacks: EngineCallbacks,
  ) {
    this.mountEl = mountEl;
    this.overlayEl = overlayEl;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();

    this.scene = new THREE.Scene();
    this.scene.background = this.skyColor;
    this.sceneFog = new THREE.FogExp2(this.skyColor.getHex(), 0.0072);
    this.scene.fog = this.sceneFog;

    const width = mountEl.clientWidth || window.innerWidth;
    const height = mountEl.clientHeight || window.innerHeight;

    this.camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 200);
    this.camera.position.copy(this.defaultCamPos);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2),
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    mountEl.appendChild(this.renderer.domElement);

    // Studio environment reflection via RoomEnvironment
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmremGenerator.fromScene(
      new RoomEnvironment(),
      0.04,
    ).texture;
    pmremGenerator.dispose();

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(this.defaultTarget);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.065;
    this.controls.minDistance = 8;
    this.controls.maxDistance = 38;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.08;
    this.controls.minPolarAngle = 0.22;
    this.controls.addEventListener('start', this.handleControlsStart);

    this.mats = createIslandMaterials();
    this.lampBulbMat = new THREE.MeshStandardMaterial({
      color: LAMP_OFF_COLOR.clone(),
      emissive: new THREE.Color(0xffb347),
      emissiveIntensity: 0,
      roughness: 0.25,
    });
    this.kitchenBulbMat = new THREE.MeshStandardMaterial({
      color: LAMP_OFF_COLOR.clone(),
      emissive: new THREE.Color(0xffc966),
      emissiveIntensity: 0,
      roughness: 0.25,
    });

    this.particles = new ParticleSystemManager(
      this.renderer.capabilities.getMaxAnisotropy(),
    );
    this.scene.add(this.particles.group);

    this.setupLights();
    this.buildStarfield();
    this.buildOceanAndIsland();
    this.buildGreenhouseAndFarm();
    this.buildOpenKitchen();
    this.buildPatioRestaurant();
    this.buildStreetLamps();
    this.buildExpansions();
    this.buildCharacters();
    this.initPlotBubbles();
    this.updateDayNightCycle(0);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.emitSnapshot();
    this.callbacks.onToast(
      '🌸 歡迎來到解憂夢幻島！點擊農田採收蔬果，製作美食招待遊客吧～',
    );
    this.tick();
  }

  private handleControlsStart = (): void => {
    this.resettingCamera = false;
  };

  private setupLights(): void {
    this.hemiLight = new THREE.HemisphereLight(0xfff9e8, 0x76b865, 0.85);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff5db, 1.1);
    this.sunLight.position.set(16, 26, 14);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 70;
    const d = 17;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);

    // Subtle cool rim light
    this.rimLight = new THREE.DirectionalLight(0xcceeff, 0.35);
    this.rimLight.position.set(-14, 12, -16);
    this.scene.add(this.rimLight);

    this.stoveLight = new THREE.PointLight(0xff6b2b, 0, 7, 1.8);
    this.stoveLight.position.set(0, 1.35, -1.05);
    this.scene.add(this.stoveLight);

    // Night phase warm lights (kitchen + patio street lamps + garden)
    this.kitchenLampLight = new THREE.PointLight(0xffcf7d, 0, 11, 1.5);
    this.kitchenLampLight.position.set(0, 2.35, -0.35);
    this.scene.add(this.kitchenLampLight);

    this.patioLampLight = new THREE.PointLight(0xffc970, 0, 15, 1.4);
    this.patioLampLight.position.set(0, 2.75, 5.1);
    this.scene.add(this.patioLampLight);

    this.gardenLampLight = new THREE.PointLight(0xffcf82, 0, 13, 1.5);
    this.gardenLampLight.position.set(0, 2.5, -4.8);
    this.scene.add(this.gardenLampLight);
  }

  private buildStarfield(): void {
    const count = 180;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.42;
      const r = 68 + Math.random() * 12;
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi) + 4;
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.starFieldMat = new THREE.PointsMaterial({
      color: 0xfff8dc,
      size: 0.75,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false,
    });
    const stars = new THREE.Points(geo, this.starFieldMat);
    stars.frustumCulled = false;
    this.scene.add(stars);
  }

  private buildStreetLamps(): void {
    const lampSpecs: Array<[number, number, number]> = [
      [-1.35, 8.2, 0],
      [1.35, 8.2, Math.PI],
      [-5.1, 4.9, 0],
      [5.1, 4.9, Math.PI],
      [-4.9, -2.5, 0],
      [4.9, -2.5, Math.PI],
    ];
    lampSpecs.forEach(([x, z, rotY]) => {
      this.scene.add(
        createStreetLamp(x, z, rotY, this.mats, this.lampBulbMat),
      );
    });
  }

  private buildOceanAndIsland(): void {
    this.oceanGeo = new THREE.PlaneGeometry(140, 140, 44, 44);
    this.oceanGeo.rotateX(-Math.PI / 2);
    const oceanMat = new THREE.MeshStandardMaterial({
      color: 0x3ab6e8,
      roughness: 0.22,
      metalness: 0.08,
      transparent: true,
      opacity: 0.92,
      flatShading: true,
    });
    const oceanMesh = new THREE.Mesh(this.oceanGeo, oceanMat);
    oceanMesh.position.y = -0.68;
    oceanMesh.receiveShadow = true;
    this.scene.add(oceanMesh);

    const foamGeo = new THREE.RingGeometry(12.2, 13.5, 48);
    foamGeo.rotateX(-Math.PI / 2);
    const foamMat = new THREE.MeshBasicMaterial({
      color: 0xe6f9ff,
      transparent: true,
      opacity: 0.65,
    });
    const foam = new THREE.Mesh(foamGeo, foamMat);
    foam.position.set(0, -0.58, 0.5);
    this.scene.add(foam);

    const beachGeo = new THREE.CylinderGeometry(12.6, 13.4, 0.7, 36);
    const beach = new THREE.Mesh(beachGeo, this.mats.sand);
    beach.position.set(0, -0.45, 0.5);
    beach.receiveShadow = true;
    this.scene.add(beach);

    const grassGeo = new THREE.CylinderGeometry(10.6, 11.2, 0.45, 36);
    const grassIsland = new THREE.Mesh(grassGeo, this.mats.grass);
    grassIsland.scale.set(1.08, 1, 0.96);
    grassIsland.position.set(0, -0.18, 0);
    grassIsland.receiveShadow = true;
    grassIsland.castShadow = true;
    this.scene.add(grassIsland);

    const rockPositions: Array<[number, number, number]> = [
      [-11.2, -0.35, -3.2],
      [11.3, -0.35, -2.5],
      [-9.2, -0.4, 7.2],
      [9.6, -0.4, 6.8],
      [3.5, -0.42, 10.6],
      [-4.2, -0.42, 10.4],
    ];
    rockPositions.forEach(([x, y, z], i) => {
      const rock = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.45 + (i % 2) * 0.2, 0),
        this.mats.stoneDark,
      );
      rock.position.set(x, y, z);
      rock.scale.set(1.2, 0.75, 1);
      rock.rotation.y = i * 1.1;
      enableShadow(rock);
      this.scene.add(rock);
    });

    const puffMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.95,
    });
    for (let i = 0; i < 6; i++) {
      const cloud = new THREE.Group();
      for (let p = 0; p < 3; p++) {
        const puff = new THREE.Mesh(
          new THREE.SphereGeometry(1.1 + (p === 1 ? 0.45 : 0), 12, 10),
          puffMat,
        );
        puff.position.set((p - 1) * 1.1, p === 1 ? 0.35 : 0, 0);
        puff.scale.y = 0.72;
        cloud.add(puff);
      }
      cloud.position.set(-24 + i * 10, 12 + (i % 2) * 2.5, -16 - (i % 3) * 4);
      cloud.userData.speed = 0.35 + (i % 3) * 0.15;
      this.scene.add(cloud);
      this.clouds.push(cloud);
    }
  }

  private buildGreenhouseAndFarm(): void {
    const gardenGroup = new THREE.Group();
    this.scene.add(gardenGroup);

    const addFenceLine = (
      x1: number,
      z1: number,
      x2: number,
      z2: number,
      count: number,
    ) => {
      for (let i = 0; i <= count; i++) {
        const t = i / count;
        const post = new THREE.Mesh(
          new THREE.BoxGeometry(0.14, 0.62, 0.14),
          this.mats.woodMid,
        );
        post.position.set(x1 + (x2 - x1) * t, 0.31, z1 + (z2 - z1) * t);
        gardenGroup.add(post);
      }
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      const rail = new THREE.Mesh(
        new THREE.BoxGeometry(len, 0.08, 0.08),
        this.mats.woodLight,
      );
      rail.position.set((x1 + x2) / 2, 0.44, (z1 + z2) / 2);
      rail.rotation.y = -Math.atan2(dz, dx);
      gardenGroup.add(rail);
    };

    addFenceLine(-5.8, -8.3, 5.8, -8.3, 8);
    addFenceLine(-5.8, -8.3, -5.8, -3.2, 4);
    addFenceLine(5.8, -8.3, 5.8, -3.2, 4);

    const ghGroup = new THREE.Group();
    ghGroup.position.set(0, 0, -5.6);

    const baseLeft = new THREE.Mesh(
      new THREE.BoxGeometry(0.25, 0.55, 5.0),
      this.mats.cream,
    );
    baseLeft.position.set(-3.45, 0.275, 0);
    ghGroup.add(baseLeft);
    const baseRight = baseLeft.clone();
    baseRight.position.x = 3.45;
    ghGroup.add(baseRight);

    const archGlassGeo = new THREE.CylinderGeometry(
      3.45,
      3.45,
      4.9,
      24,
      1,
      true,
      0,
      Math.PI,
    );
    archGlassGeo.rotateZ(Math.PI / 2);
    archGlassGeo.rotateY(Math.PI / 2);
    const archGlass = new THREE.Mesh(archGlassGeo, this.mats.glass);
    archGlass.position.y = 0.55;
    archGlass.scale.set(1, 0.88, 1);
    archGlass.renderOrder = 5;
    archGlass.raycast = () => {};
    ghGroup.add(archGlass);

    for (let i = -2; i <= 2; i++) {
      const ribGeo = new THREE.TorusGeometry(3.46, 0.065, 8, 28, Math.PI);
      const rib = new THREE.Mesh(ribGeo, this.mats.woodLight);
      rib.position.set(0, 0.55, i * 1.2);
      rib.scale.set(1, 0.88, 1);
      rib.raycast = () => {};
      ghGroup.add(rib);
    }

    const ridge = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.12, 5.0),
      this.mats.woodLight,
    );
    ridge.position.set(0, 3.6, 0);
    ghGroup.add(ridge);

    this.sprinklerPipesGroup = new THREE.Group();
    this.sprinklerPipesGroup.visible = false;
    const pipe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.05, 4.6, 8),
      this.mats.copper,
    );
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(0, 3.35, 0);
    this.sprinklerPipesGroup.add(pipe);
    [-1.5, 0, 1.5].forEach((z) => {
      const nozzle = new THREE.Mesh(
        new THREE.ConeGeometry(0.1, 0.16, 8),
        this.mats.gold,
      );
      nozzle.position.set(0, 3.22, z);
      this.sprinklerPipesGroup.add(nozzle);
    });
    ghGroup.add(this.sprinklerPipesGroup);
    gardenGroup.add(ghGroup);

    const xs = [-2.1, 0, 2.1];
    const zs = [-4.45, -6.75];
    let idx = 0;
    const presetTypes: CropId[] = ['tomato', 'strawberry', 'wheat'];

    zs.forEach((pz) => {
      xs.forEach((px) => {
        const plotGroup = new THREE.Group();
        plotGroup.position.set(px, 0.05, pz);

        const frame = new THREE.Mesh(
          new THREE.BoxGeometry(1.72, 0.16, 1.62),
          this.mats.woodMid,
        );
        frame.position.y = 0.06;
        plotGroup.add(frame);

        const soil = new THREE.Mesh(
          new THREE.BoxGeometry(1.52, 0.18, 1.42),
          this.mats.soil,
        );
        soil.position.y = 0.09;
        soil.userData = { type: 'plot', plotIndex: idx };
        plotGroup.add(soil);
        this.interactiveObjects.push(soil);

        const plantContainer = new THREE.Group();
        plantContainer.position.y = 0.18;
        plotGroup.add(plantContainer);

        const plotData: FarmPlotData = {
          index: idx,
          group: plotGroup,
          soilMesh: soil,
          plantContainer,
          cropType: null,
          progress: 0,
          mature: false,
          fruits: [],
          stemGroup: null,
          sparkleTimer: 0,
          worldPos: new THREE.Vector3(px, 0.9, pz),
        };

        if (idx < 3) {
          this.setPlotCrop(plotData, presetTypes[idx], 0.65);
        }

        this.farmPlots.push(plotData);
        gardenGroup.add(plotGroup);
        idx++;
      });
    });

    // Garden cart
    const cart = new THREE.Group();
    cart.position.set(-4.65, 0, -4.3);
    cart.rotation.y = 0.45;
    const cartBed = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.4, 0.72),
      this.mats.woodMid,
    );
    cartBed.position.y = 0.45;
    cart.add(cartBed);
    const wheel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.28, 0.1, 14),
      this.mats.woodDark,
    );
    wheel.rotation.x = Math.PI / 2;
    wheel.position.set(0.62, 0.28, 0);
    cart.add(wheel);
    const leg1 = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.05, 0.35, 6),
      this.mats.woodDark,
    );
    leg1.position.set(-0.42, 0.18, 0.24);
    cart.add(leg1);
    const leg2 = leg1.clone();
    leg2.position.z = -0.24;
    cart.add(leg2);
    const handle1 = new THREE.Mesh(
      new THREE.BoxGeometry(0.55, 0.06, 0.06),
      this.mats.woodDark,
    );
    handle1.position.set(-0.72, 0.48, 0.25);
    cart.add(handle1);
    const handle2 = handle1.clone();
    handle2.position.z = -0.25;
    cart.add(handle2);
    gardenGroup.add(cart);

    // Stone fountain
    const fountain = new THREE.Group();
    fountain.position.set(4.75, 0, -4.4);
    const fPoolRim = new THREE.Mesh(
      new THREE.CylinderGeometry(1.05, 1.15, 0.35, 18),
      this.mats.stone,
    );
    fPoolRim.position.y = 0.18;
    fountain.add(fPoolRim);
    const fWater = new THREE.Mesh(
      new THREE.CylinderGeometry(0.88, 0.88, 0.28, 18),
      this.mats.water,
    );
    fWater.position.y = 0.24;
    fountain.add(fWater);
    const fPillar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.24, 0.85, 12),
      this.mats.stone,
    );
    fPillar.position.y = 0.58;
    fountain.add(fPillar);
    const fBowl = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.22, 0.2, 14),
      this.mats.stone,
    );
    fBowl.position.y = 0.98;
    fountain.add(fBowl);
    this.fountainWaterTop = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 10, 8),
      this.mats.water,
    );
    this.fountainWaterTop.position.y = 1.15;
    fountain.add(this.fountainWaterTop);
    gardenGroup.add(fountain);

    // Cherry trees
    this.scene.add(
      createCherryTree(-6.7, -7.2, 1.12, this.mats, this.cherryTreeCrowns),
    );
    this.scene.add(
      createCherryTree(6.8, -7.0, 1.08, this.mats, this.cherryTreeCrowns),
    );
    this.scene.add(
      createCherryTree(-7.6, -2.0, 0.95, this.mats, this.cherryTreeCrowns),
    );
    this.scene.add(
      createCherryTree(0.0, -9.4, 1.22, this.mats, this.cherryTreeCrowns),
    );

    enableShadow(gardenGroup);
  }

  private buildOpenKitchen(): void {
    const kitchen = new THREE.Group();
    this.scene.add(kitchen);

    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(8.8, 0.18, 3.4),
      this.mats.woodLight,
    );
    deck.position.set(0, 0.09, -0.35);
    kitchen.add(deck);

    [-4.1, 4.1].forEach((px) => {
      const pillar = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 3.0, 0.24),
        this.mats.woodMid,
      );
      pillar.position.set(px, 1.6, -1.75);
      kitchen.add(pillar);
      const frontPillar = new THREE.Mesh(
        new THREE.BoxGeometry(0.2, 2.8, 0.2),
        this.mats.woodMid,
      );
      frontPillar.position.set(px, 1.5, 1.0);
      kitchen.add(frontPillar);
    });

    for (let x = -4.0; x <= 4.0; x += 1.0) {
      const beam = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, 0.14, 3.0),
        this.mats.woodMid,
      );
      beam.position.set(x, 3.05, -0.35);
      kitchen.add(beam);
    }

    const wallBeam = new THREE.Mesh(
      new THREE.BoxGeometry(8.6, 0.22, 0.22),
      this.mats.woodDark,
    );
    wallBeam.position.set(0, 3.12, -1.75);
    kitchen.add(wallBeam);

    const backWall = new THREE.Mesh(
      new THREE.BoxGeometry(8.2, 1.55, 0.16),
      this.mats.cream,
    );
    backWall.position.set(0, 0.92, -1.78);
    kitchen.add(backWall);

    const wallShelf = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 0.08, 0.35),
      this.mats.woodMid,
    );
    wallShelf.position.set(-2.5, 2.15, -1.62);
    kitchen.add(wallShelf);
    const wallShelf2 = wallShelf.clone();
    wallShelf2.position.x = 2.5;
    kitchen.add(wallShelf2);

    [-3.1, -2.0, 2.0, 3.1].forEach((px, i) => {
      const pot = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14, 0.1, 0.18, 10),
        this.mats.copper,
      );
      pot.position.set(px, 2.28, -1.62);
      kitchen.add(pot);
      const leaf = new THREE.Mesh(
        new THREE.SphereGeometry(0.18, 10, 8),
        new THREE.MeshStandardMaterial({
          color: i % 2 === 0 ? 0x4ca640 : 0x67c258,
          roughness: 0.78,
        }),
      );
      leaf.position.set(px, 2.43, -1.62);
      kitchen.add(leaf);
    });

    const cabinet = new THREE.Mesh(
      new THREE.BoxGeometry(7.2, 0.9, 0.95),
      this.mats.woodMid,
    );
    cabinet.position.set(0, 0.62, -1.2);
    kitchen.add(cabinet);

    const counterTop = new THREE.Mesh(
      new THREE.BoxGeometry(7.35, 0.1, 1.05),
      this.mats.cream,
    );
    counterTop.position.set(0, 1.1, -1.2);
    kitchen.add(counterTop);

    const sink = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 0.06, 0.62),
      this.mats.stone,
    );
    sink.position.set(-2.3, 1.14, -1.2);
    kitchen.add(sink);

    const stoveBase = new THREE.Mesh(
      new THREE.BoxGeometry(1.8, 0.08, 0.72),
      this.mats.iron,
    );
    stoveBase.position.set(0, 1.16, -1.2);
    kitchen.add(stoveBase);

    this.stoveFlamesGroup = new THREE.Group();
    this.stoveFlamesGroup.visible = false;
    const flameMat = new THREE.MeshBasicMaterial({ color: 0xff6b1a });
    [-0.45, 0.45].forEach((bx) => {
      const burner = new THREE.Mesh(
        new THREE.TorusGeometry(0.22, 0.04, 8, 16),
        this.mats.iron,
      );
      burner.rotation.x = Math.PI / 2;
      burner.position.set(bx, 1.22, -1.2);
      kitchen.add(burner);

      const flame = new THREE.Mesh(
        new THREE.TorusGeometry(0.18, 0.045, 8, 16),
        flameMat,
      );
      flame.rotation.x = Math.PI / 2;
      flame.position.set(bx, 1.23, -1.2);
      this.stoveFlamesGroup.add(flame);
    });
    kitchen.add(this.stoveFlamesGroup);

    const pot1 = new THREE.Mesh(
      new THREE.CylinderGeometry(0.26, 0.24, 0.24, 16),
      this.mats.copper,
    );
    pot1.position.set(-0.45, 1.36, -1.2);
    kitchen.add(pot1);

    const pan2 = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.22, 0.12, 16),
      this.mats.iron,
    );
    pan2.position.set(0.45, 1.3, -1.2);
    kitchen.add(pan2);

    const panHandle = new THREE.Mesh(
      new THREE.BoxGeometry(0.35, 0.05, 0.07),
      this.mats.woodDark,
    );
    panHandle.position.set(0.82, 1.32, -1.2);
    kitchen.add(panHandle);

    const hoodCone = new THREE.Mesh(
      new THREE.CylinderGeometry(0.38, 1.05, 0.55, 4),
      this.mats.copper,
    );
    hoodCone.rotation.y = Math.PI / 4;
    hoodCone.position.set(0, 2.38, -1.2);
    kitchen.add(hoodCone);

    const chimney = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.85, 0.42),
      this.mats.copper,
    );
    chimney.position.set(0, 2.95, -1.2);
    kitchen.add(chimney);

    const passBar = new THREE.Mesh(
      new THREE.BoxGeometry(5.6, 0.86, 0.72),
      this.mats.woodMid,
    );
    passBar.position.set(0, 0.6, 0.78);
    kitchen.add(passBar);

    const passTop = new THREE.Mesh(
      new THREE.BoxGeometry(5.8, 0.1, 0.86),
      this.mats.woodLight,
    );
    passTop.position.set(0, 1.06, 0.78);
    kitchen.add(passTop);

    this.counterSlots = [];
    for (let i = 0; i < 6; i++) {
      this.counterSlots.push(new THREE.Vector3(-2.1 + i * 0.84, 1.13, 0.78));
    }

    // Overhead pendant lights on kitchen pergola beams
    [-2.0, 0, 2.0].forEach((px) => {
      kitchen.add(
        createKitchenPendantLight(
          px,
          3.0,
          -0.35,
          this.mats,
          this.kitchenBulbMat,
        ),
      );
    });

    enableShadow(kitchen);
  }

  private buildPatioRestaurant(): void {
    const patio = new THREE.Group();
    this.scene.add(patio);

    const stoneFloor = new THREE.Mesh(
      new THREE.BoxGeometry(10.2, 0.12, 6.2),
      this.mats.stone,
    );
    stoneFloor.position.set(0, 0.06, 4.9);
    patio.add(stoneFloor);

    for (let x = -4; x <= 4; x += 2) {
      for (let z = 2.6; z <= 7.2; z += 1.5) {
        const tile = new THREE.Mesh(
          new THREE.BoxGeometry(1.75, 0.03, 1.3),
          this.mats.cream,
        );
        tile.position.set(x, 0.125, z);
        patio.add(tile);
      }
    }

    const pier = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 0.14, 3.6),
      this.mats.woodMid,
    );
    pier.position.set(0, 0.04, 9.5);
    patio.add(pier);

    const initCoords: Array<[number, number]> = [
      [-3.1, 3.8],
      [0, 5.1],
      [3.1, 3.8],
    ];
    initCoords.forEach(([x, z], idx) => {
      const ds = createDiningSet(x, z, idx, this.mats);
      patio.add(ds.group);
      this.diningTables.push(ds);
    });

    this.extraTablesGroup = new THREE.Group();
    this.extraTablesGroup.visible = false;
    const extraCoords: Array<[number, number]> = [
      [-3.1, 6.6],
      [3.1, 6.6],
    ];
    extraCoords.forEach(([x, z], idx) => {
      const ds = createDiningSet(x, z, 3 + idx, this.mats);
      ds.isExtra = true;
      this.extraTablesGroup.add(ds.group);
      this.diningTables.push(ds);
    });
    patio.add(this.extraTablesGroup);

    enableShadow(patio);
  }

  private buildExpansions(): void {
    this.coffeeMarker = createExpansionMarker(8.6, 2.6, 0x38bdf8, this.mats);
    this.patisserieMarker = createExpansionMarker(
      -8.6,
      2.2,
      0xf472b6,
      this.mats,
    );
    this.scene.add(this.coffeeMarker);
    this.scene.add(this.patisserieMarker);

    this.coffeeGroup = createCoffeeBarGroup(this.mats);
    this.patisserieGroup = createPatisserieGroup(this.mats);
    this.scene.add(this.coffeeGroup);
    this.scene.add(this.patisserieGroup);
  }

  private buildCharacters(): void {
    this.chef = createPersonModel(
      {
        shirtColor: 0xffffff,
        apronColor: 0x3b82f6,
        hatType: 'chef',
        scale: 1.04,
      },
      this.mats,
    );
    this.chef.root.position.set(0, 0.18, -0.2);
    this.chef.root.rotation.y = Math.PI;
    this.scene.add(this.chef.root);

    const waiterBase = createPersonModel(
      {
        shirtColor: 0xfffbeb,
        apronColor: 0x34d399,
        hatType: 'waiter',
        scale: 0.92,
      },
      this.mats,
    );
    waiterBase.root.position.set(2.3, 0.18, 0.1);
    waiterBase.root.visible = false;
    this.scene.add(waiterBase.root);

    this.waiter = {
      ...waiterBase,
      state: 'idle',
      targetCustomer: null,
      carryingDish: null,
    };
  }

  private initPlotBubbles(): void {
    this.farmPlots.forEach((plot) => {
      const el = document.createElement('div');
      el.className =
        'absolute -translate-x-1/2 -translate-y-full bg-[#fffbe0] border-2 border-[#eab308] text-[#92400e] text-[11px] font-bold px-2 py-0.5 rounded-xl pointer-events-auto cursor-pointer shadow-md animate-float-bob whitespace-nowrap';
      el.style.display = 'none';
      el.onclick = () => {
        this.soundManager.unlock();
        this.harvestPlot(plot);
      };
      this.overlayEl.appendChild(el);
      this.plotBubbles.push(el);
    });
  }

  private clearGroup(g: THREE.Group): void {
    while (g.children.length > 0) {
      g.remove(g.children[0]);
    }
  }

  private setPlotCrop(
    plot: FarmPlotData,
    cropKey: CropId,
    initProgress = 0,
  ): void {
    this.clearGroup(plot.plantContainer);
    plot.cropType = cropKey;
    plot.progress = initProgress;
    plot.mature = initProgress >= 1;
    plot.fruits = [];

    const info = CROPS[cropKey];
    const stemGroup = new THREE.Group();
    const leafMat = new THREE.MeshStandardMaterial({
      color: info.leafColor,
      roughness: 0.75,
    });
    const fruitMat = new THREE.MeshStandardMaterial({
      color: 0x7bc950,
      roughness: 0.45,
    });

    const offsets: Array<[number, number]> = [
      [-0.36, -0.28],
      [0.36, -0.28],
      [-0.36, 0.28],
      [0.36, 0.28],
    ];
    offsets.forEach(([ox, oz], idx) => {
      const plant = new THREE.Group();
      plant.position.set(ox, 0, oz);

      if (cropKey === 'wheat') {
        for (let s = 0; s < 3; s++) {
          const stalk = new THREE.Mesh(
            new THREE.CylinderGeometry(0.025, 0.035, 0.7, 6),
            leafMat,
          );
          stalk.position.set((s - 1) * 0.07, 0.35, (s % 2) * 0.05);
          stalk.rotation.z = (s - 1) * 0.12;
          plant.add(stalk);

          const ear = new THREE.Mesh(
            new THREE.SphereGeometry(0.075, 8, 6),
            fruitMat.clone(),
          );
          ear.scale.set(0.8, 1.8, 0.8);
          ear.position.set((s - 1) * 0.09, 0.68, (s % 2) * 0.05);
          plant.add(ear);
          plot.fruits.push(ear);
        }
      } else {
        const bush = new THREE.Mesh(
          new THREE.SphereGeometry(0.22, 10, 8),
          leafMat,
        );
        bush.position.y = 0.22;
        bush.scale.y = cropKey === 'tomato' ? 1.35 : 0.85;
        plant.add(bush);

        for (let f = 0; f < 2; f++) {
          const fruit = new THREE.Mesh(
            new THREE.SphereGeometry(0.085, 8, 8),
            fruitMat.clone(),
          );
          const angle = idx + f * 2.2;
          fruit.position.set(
            Math.cos(angle) * 0.16,
            cropKey === 'tomato' ? 0.32 : 0.16,
            Math.sin(angle) * 0.16,
          );
          plant.add(fruit);
          plot.fruits.push(fruit);
        }
      }
      stemGroup.add(plant);
    });

    const scale = 0.25 + initProgress * 0.85;
    stemGroup.scale.set(scale, scale, scale);
    plot.stemGroup = stemGroup;
    plot.plantContainer.add(stemGroup);
    enableShadow(plot.plantContainer);
  }

  private updatePlotVisual(plot: FarmPlotData, time: number): void {
    if (!plot.cropType || !plot.stemGroup) return;
    const p = Math.min(1, plot.progress);
    const scale = 0.25 + p * 0.85;
    const bob = plot.mature ? Math.sin(time * 4 + plot.index) * 0.04 : 0;
    plot.stemGroup.scale.set(scale, scale + bob, scale);

    const info = CROPS[plot.cropType];
    _ripeColor.setHex(info.fruitColor);
    const fruitRatio = Math.max(0, (p - 0.35) / 0.65);

    plot.fruits.forEach((mesh) => {
      (mesh.material as THREE.MeshStandardMaterial).color.lerpColors(
        _greenColor,
        _ripeColor,
        fruitRatio,
      );
      const fs = 0.45 + fruitRatio * 0.65;
      mesh.scale.setScalar(plot.cropType === 'wheat' ? 1 : fs);
    });
  }

  // Public interactive actions
  selectCrop(cropKey: CropId): void {
    this.soundManager.unlock();
    this.selectedCrop = cropKey;
    this.emitSnapshot();
  }

  private plantPlot(plot: FarmPlotData, silent = false): boolean {
    if (plot.cropType !== null) return false;
    this.setPlotCrop(plot, this.selectedCrop, 0);
    if (!silent) this.soundManager.playPlant();
    return true;
  }

  private harvestPlot(plot: FarmPlotData, silent = false): boolean {
    if (!plot.cropType || !plot.mature) return false;
    const info = CROPS[plot.cropType];
    this.inventory[plot.cropType] += info.yield;
    this.cropsHarvested += 1;
    this.showFloatingText(
      plot.worldPos,
      `+${info.yield} ${info.emoji}`,
      '#15803d',
    );

    for (let i = 0; i < 6; i++) {
      this.particles.spawn(
        'sparkle',
        plot.worldPos.x + (Math.random() - 0.5) * 0.7,
        0.7,
        plot.worldPos.z + (Math.random() - 0.5) * 0.7,
        (Math.random() - 0.5) * 0.8,
        1.2 + Math.random(),
        (Math.random() - 0.5) * 0.8,
        0.8,
      );
    }

    this.clearGroup(plot.plantContainer);
    plot.cropType = null;
    plot.progress = 0;
    plot.mature = false;
    plot.fruits = [];
    plot.stemGroup = null;

    if (!silent) this.soundManager.playHarvest();
    this.checkAchievements();
    this.emitSnapshot();
    return true;
  }

  plantAllEmpty(): void {
    this.soundManager.unlock();
    let count = 0;
    this.farmPlots.forEach((p) => {
      if (this.plantPlot(p, true)) count++;
    });
    if (count > 0) {
      this.soundManager.playPlant();
      this.callbacks.onToast(
        `🌱 已播種 ${count} 塊${CROPS[this.selectedCrop].name}！`,
      );
    } else {
      this.callbacks.onToast('💡 沒有空的農田格子囉，請先採收成熟作物！');
    }
    this.emitSnapshot();
  }

  harvestAllReady(): void {
    this.soundManager.unlock();
    let count = 0;
    this.farmPlots.forEach((p) => {
      if (this.harvestPlot(p, true)) count++;
    });
    if (count > 0) {
      this.soundManager.playHarvest();
      this.callbacks.onToast(`🧺 一鍵採收了 ${count} 塊新鮮蔬果！`);
    } else {
      this.callbacks.onToast('⏳ 作物還在努力長高高，請稍候一下～');
    }
    this.emitSnapshot();
  }

  queueRecipe(recipeId: RecipeId): void {
    this.soundManager.unlock();
    const recipe = RECIPES[recipeId];
    if (
      this.readyDishes.length +
        this.cookingQueue.length +
        (this.activeCook ? 1 : 0) >=
      this.maxCounterDishes
    ) {
      this.callbacks.onToast('🍽️ 出餐吧台已經擺滿囉！請先上菜給顧客～');
      return;
    }

    for (const [k, amt] of Object.entries(recipe.cost)) {
      const cropKey = k as CropId;
      if (this.inventory[cropKey] < (amt ?? 0)) {
        this.callbacks.onToast(
          `🧺 ${CROPS[cropKey].name}不足！請先去溫室菜園種植採收～`,
        );
        return;
      }
    }

    for (const [k, amt] of Object.entries(recipe.cost)) {
      const cropKey = k as CropId;
      this.inventory[cropKey] -= amt ?? 0;
    }

    this.cookingQueue.push(recipeId);
    if (!this.activeCook) {
      this.startNextCook();
    }
    this.emitSnapshot();
  }

  private startNextCook(): void {
    if (this.cookingQueue.length === 0) {
      this.activeCook = null;
      return;
    }
    const recipeId = this.cookingQueue.shift()!;
    const speedMul = this.upgrades.stove ? 2.0 : 1.0;
    this.activeCook = {
      recipeId,
      elapsed: 0,
      duration: RECIPES[recipeId].cookTime / speedMul,
    };
  }

  private reorganizeCounterDishes(): void {
    this.readyDishes.forEach((d, idx) => {
      if (idx < this.counterSlots.length) {
        d.mesh.position.copy(this.counterSlots[idx]);
      }
    });
  }

  private getDishPrice(recipeId: RecipeId): number {
    const base = RECIPES[recipeId].price;
    return this.upgrades.patisserie ? Math.round(base * 1.4) : base;
  }

  private getAvailableTables(): DiningTableSet[] {
    return this.diningTables.filter((t) => !t.isExtra || this.upgrades.tables);
  }

  private spawnCustomer(): void {
    const availableSeats: Array<{ table: DiningTableSet; seat: DiningSeat }> =
      [];
    this.getAvailableTables().forEach((table) => {
      table.seats.forEach((seat) => {
        if (!seat.occupied) availableSeats.push({ table, seat });
      });
    });
    if (availableSeats.length === 0) return;

    const pick =
      availableSeats[Math.floor(Math.random() * availableSeats.length)];
    pick.seat.occupied = true;

    const recipeKeys = Object.keys(RECIPES) as RecipeId[];
    const wantRecipe =
      recipeKeys[Math.floor(Math.random() * recipeKeys.length)];
    const shirtColor =
      CUSTOMER_COLORS[Math.floor(Math.random() * CUSTOMER_COLORS.length)];
    const model = createPersonModel(
      {
        shirtColor,
        hatType: Math.random() < 0.45 ? 'sunhat' : 'none',
        scale: 0.94,
      },
      this.mats,
    );

    model.root.position.set((Math.random() - 0.5) * 1.4, 0.1, 10.5);
    this.scene.add(model.root);

    const cust: CustomerEntity = {
      id: `cust_${Date.now()}_${Math.floor(Math.random() * 999)}`,
      model,
      table: pick.table,
      seat: pick.seat,
      wantRecipe,
      state: 'entering',
      eatTimer: 0,
      bubbleEl: null,
      tableDishMesh: null,
    };

    model.root.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) {
        c.userData = { type: 'customer', customerId: cust.id };
        this.interactiveObjects.push(c);
      }
    });

    this.customers.push(cust);
  }

  serveCustomerById(custId: string): boolean {
    this.soundManager.unlock();
    const cust = this.customers.find((c) => c.id === custId);
    if (!cust || cust.state !== 'waiting') return false;

    const dishIndex = this.readyDishes.findIndex(
      (d) => d.recipeId === cust.wantRecipe,
    );
    if (dishIndex === -1) {
      this.callbacks.onToast(
        `🍳 還沒有煮好的 ${RECIPES[cust.wantRecipe].emoji} ${RECIPES[cust.wantRecipe].name}，快去廚房料理吧！`,
      );
      return false;
    }

    const [dish] = this.readyDishes.splice(dishIndex, 1);
    this.scene.remove(dish.mesh);
    this.removeInteractiveTree(dish.mesh);
    this.reorganizeCounterDishes();

    const tableDish = createDishMesh(cust.wantRecipe, this.mats);
    const sideOffset = cust.seat.pos.x < cust.table.tableTopPos.x ? -0.28 : 0.28;
    tableDish.position.set(
      cust.table.tableTopPos.x + sideOffset,
      0.82,
      cust.table.tableTopPos.z,
    );
    this.scene.add(tableDish);
    cust.tableDishMesh = tableDish;

    cust.state = 'eating';
    cust.eatTimer = 3.0;
    this.dishesServed += 1;
    if (cust.bubbleEl) {
      cust.bubbleEl.remove();
      cust.bubbleEl = null;
    }

    this.chef.root.rotation.y = 0;

    for (let i = 0; i < 6; i++) {
      this.particles.spawn(
        'heart',
        cust.seat.pos.x + (Math.random() - 0.5) * 0.4,
        1.5,
        cust.seat.pos.z + (Math.random() - 0.5) * 0.4,
        (Math.random() - 0.5) * 0.3,
        0.75 + Math.random() * 0.4,
        (Math.random() - 0.5) * 0.3,
        1.35,
      );
    }

    this.checkAchievements();
    this.emitSnapshot();
    return true;
  }

  private removeInteractiveTree(root: THREE.Object3D): void {
    const set = new Set<THREE.Object3D>();
    root.traverse((c) => set.add(c));
    this.interactiveObjects = this.interactiveObjects.filter((o) => !set.has(o));
  }

  // ==================== 存檔 ====================
  toSaveData() {
    return {
      v: 1 as const,
      coins: this.coins,
      stars: this.stars,
      cropsHarvested: this.cropsHarvested,
      dishesServed: this.dishesServed,
      totalCoinsEarned: this.totalCoinsEarned,
      unlockedAchievements: this.unlockedAchievements,
      inventory: this.inventory,
      selectedCrop: this.selectedCrop,
      upgrades: this.upgrades,
      plots: this.farmPlots.map((p) => ({ crop: p.cropType, progress: p.progress })),
      cycleTime: this.cycleTime,
    };
  }

  /** 讀取存檔：重新啟用已購買的擴建、種回田裡的作物，再還原金幣與統計 */
  applySaveData(d: ReturnType<DreamIslandEngine['toSaveData']> | null): boolean {
    if (!d || d.v !== 1 || !d.upgrades) return false;
    const realToast = this.callbacks.onToast;
    this.callbacks = { ...this.callbacks, onToast: () => {} };
    try {
      (Object.keys(d.upgrades) as UpgradeId[]).forEach((key) => {
        if (d.upgrades[key] && !this.upgrades[key]) {
          this.coins = Number.MAX_SAFE_INTEGER;
          try { this.buyUpgrade(key); } catch { /* 單一擴建失敗不影響其他 */ }
        }
      });
      d.plots.forEach((p, i) => {
        const plot = this.farmPlots[i];
        if (!plot) return;
        if (p.crop) {
          this.setPlotCrop(plot, p.crop, Math.min(1, Math.max(0, p.progress)));
        } else if (plot.cropType) {
          this.clearGroup(plot.plantContainer);
          plot.cropType = null;
          plot.progress = 0;
          plot.mature = false;
          plot.fruits = [];
          plot.stemGroup = null;
        }
      });
    } finally {
      this.callbacks = { ...this.callbacks, onToast: realToast };
    }
    this.coins = d.coins;
    this.stars = d.stars;
    this.cropsHarvested = d.cropsHarvested;
    this.dishesServed = d.dishesServed;
    this.totalCoinsEarned = d.totalCoinsEarned;
    this.unlockedAchievements = { ...this.unlockedAchievements, ...d.unlockedAchievements };
    this.inventory = { ...this.inventory, ...d.inventory };
    this.selectedCrop = d.selectedCrop;
    this.cycleTime = d.cycleTime;
    this.emitSnapshot();
    return true;
  }

  buyUpgrade(key: UpgradeId): void {
    this.soundManager.unlock();
    if (this.upgrades[key]) return;
    const cost = UPGRADE_COSTS[key];
    if (this.coins < cost) {
      this.callbacks.onToast(
        `💰 金幣不足！還需要 $${cost - this.coins} 夢幻島金幣～`,
      );
      return;
    }

    this.coins -= cost;
    this.upgrades[key] = true;

    if (key === 'sprinkler') {
      this.sprinklerPipesGroup.visible = true;
      this.callbacks.onToast(
        '💧 自動灑水溫室已啟動！作物生長速度提升 50%！',
      );
      this.soundManager.playExpansion();
    } else if (key === 'stove') {
      this.callbacks.onToast('🔥 雙口高速料理台升級完成！烹飪速度加倍！');
      this.soundManager.playExpansion();
    } else if (key === 'tables') {
      this.triggerBounceIn(this.extraTablesGroup);
      this.callbacks.onToast(
        '⛱️ 新增 2 組海景遮陽傘露天餐桌，可招待更多度假遊客！',
      );
      this.soundManager.playExpansion();
    } else if (key === 'waiter') {
      this.waiter.root.visible = true;
      this.callbacks.onToast(
        '🐇 可愛服務生助手報到！將自動幫忙端菜上桌囉！',
      );
      this.soundManager.playExpansion();
    } else if (key === 'coffee') {
      this.coffeeMarker.visible = false;
      this.triggerBounceIn(this.coffeeGroup);
      this.stars = Math.min(5.0, +(this.stars + 0.4).toFixed(2));
      this.callbacks.onToast(
        '☕ 海景咖啡吧落成！專屬遊客前來消費，持續提供被動收入！',
      );
      this.soundManager.playExpansion();
    } else if (key === 'patisserie') {
      this.patisserieMarker.visible = false;
      this.triggerBounceIn(this.patisserieGroup);
      this.stars = Math.min(5.0, +(this.stars + 0.6).toFixed(2));
      this.callbacks.onToast(
        '💐 浪漫花藝甜點屋開幕！全島料理售價永久提升 40%！',
      );
      this.soundManager.playExpansion();
    }

    this.checkAchievements();
    this.emitSnapshot();
  }

  private triggerBounceIn(obj: THREE.Object3D): void {
    obj.visible = true;
    obj.scale.set(0.01, 0.01, 0.01);
    this.bounceAnimations.push({ obj, elapsed: 0, duration: 0.75 });
  }

  toggleSound(): boolean {
    const enabled = this.soundManager.toggle();
    this.callbacks.onSoundStateChange(enabled);
    return enabled;
  }

  resetCamera(): void {
    this.resettingCamera = true;
  }

  cycleTimeOfDayPhase(): void {
    this.soundManager.unlock();
    const progress = (this.cycleTime % DAY_NIGHT_DURATION) / DAY_NIGHT_DURATION;
    if (progress < 0.15) {
      this.cycleTime = DAY_NIGHT_DURATION * 0.35; // -> Day
    } else if (progress < 0.58) {
      this.cycleTime = DAY_NIGHT_DURATION * 0.64; // -> Sunset
    } else if (progress < 0.72) {
      this.cycleTime = DAY_NIGHT_DURATION * 0.84; // -> Night
    } else {
      this.cycleTime = DAY_NIGHT_DURATION * 0.06; // -> Dawn
    }
    this.updateDayNightCycle(0);
    this.emitSnapshot();
  }

  private checkAchievements(): void {
    const upgradesBought = Object.values(this.upgrades).filter(Boolean).length;
    const metricValues = {
      cropsHarvested: this.cropsHarvested,
      dishesServed: this.dishesServed,
      upgradesBought,
      stars: this.stars,
      totalCoinsEarned: this.totalCoinsEarned,
    };

    let anyUnlocked = false;
    for (const def of ACHIEVEMENT_DEFS) {
      if (
        !this.unlockedAchievements[def.id] &&
        metricValues[def.metric] >= def.target
      ) {
        this.unlockedAchievements[def.id] = true;
        anyUnlocked = true;
        this.callbacks.onToast(
          `🏆 成就解鎖：${def.icon} ${def.title} (${def.subtitle})`,
        );
      }
    }
    if (anyUnlocked) {
      this.soundManager.playAchievement();
    }
  }

  private moveCharacterTowards(
    model: PersonModel,
    targetPos: THREE.Vector3,
    speed: number,
    dt: number,
    time: number,
  ): boolean {
    const pos = model.root.position;
    const dx = targetPos.x - pos.x;
    const dz = targetPos.z - pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.08) {
      model.leftLeg.rotation.x = 0;
      model.rightLeg.rotation.x = 0;
      model.leftArm.rotation.x = 0;
      model.rightArm.rotation.x = 0;
      return true;
    }
    const step = Math.min(dist, speed * dt);
    pos.x += (dx / dist) * step;
    pos.z += (dz / dist) * step;
    model.root.rotation.y = Math.atan2(dx, dz);

    const swing = Math.sin(time * 11) * 0.55;
    model.leftLeg.rotation.x = swing;
    model.rightLeg.rotation.x = -swing;
    model.leftArm.rotation.x = -swing * 0.7;
    model.rightArm.rotation.x = swing * 0.7;
    return false;
  }

  private updateCooking(dt: number, time: number): void {
    const isCooking = Boolean(this.activeCook);
    this.stoveFlamesGroup.visible = isCooking;
    this.soundManager.updateSizzle(isCooking, dt);

    if (this.activeCook) {
      this.stoveLight.intensity = 1.8 + Math.sin(time * 18) * 0.35;
      this.chef.root.rotation.y = Math.PI;
      this.chef.rightArm.rotation.x = -0.6 + Math.sin(time * 10) * 0.28;
      this.chef.leftArm.rotation.x = -0.35 + Math.cos(time * 8) * 0.15;

      this.smokeTimer -= dt;
      if (this.smokeTimer <= 0) {
        this.smokeTimer = 0.12;
        const potX = Math.random() < 0.5 ? -0.45 : 0.45;
        this.particles.spawn(
          'smoke',
          potX + (Math.random() - 0.5) * 0.15,
          1.5,
          -1.2 + (Math.random() - 0.5) * 0.15,
          (Math.random() - 0.5) * 0.18,
          0.85 + Math.random() * 0.35,
          (Math.random() - 0.5) * 0.18,
          1.6,
        );
      }

      this.activeCook.elapsed += dt;
      const ratio = Math.min(
        1,
        this.activeCook.elapsed / this.activeCook.duration,
      );
      if (Math.abs(ratio - this.lastCookProgressEmit) > 0.025 || ratio >= 1) {
        this.lastCookProgressEmit = ratio;
        this.emitSnapshot();
      }

      if (this.activeCook.elapsed >= this.activeCook.duration) {
        const doneId = this.activeCook.recipeId;
        const dishMesh = createDishMesh(doneId, this.mats);
        this.scene.add(dishMesh);
        dishMesh.traverse((c) => {
          if ((c as THREE.Mesh).isMesh) {
            c.userData = { type: 'dish', recipeId: doneId };
            this.interactiveObjects.push(c);
          }
        });

        this.readyDishes.push({
          id: `${Date.now()}_${Math.random()}`,
          recipeId: doneId,
          mesh: dishMesh,
        });
        this.reorganizeCounterDishes();
        this.soundManager.playCookDone();
        this.showFloatingText(
          _dishFloatOrigin,
          `✨ ${RECIPES[doneId].emoji} 完成！`,
          '#b45309',
        );

        this.startNextCook();
        this.lastCookProgressEmit = -1;
        this.emitSnapshot();
      }
    } else {
      this.stoveLight.intensity = 0;
      this.chef.rightArm.rotation.x = Math.sin(time * 2) * 0.06;
      this.chef.leftArm.rotation.x = -Math.sin(time * 2) * 0.06;
      this.chef.root.rotation.y = Math.sin(time * 0.8) * 0.25;
    }
  }

  private updateCustomers(dt: number, time: number): void {
    const maxCust = this.getAvailableTables().length * 2;
    this.customerSpawnTimer -= dt;
    if (this.customerSpawnTimer <= 0) {
      this.customerSpawnTimer = this.upgrades.tables ? 2.8 : 4.2;
      if (this.customers.length < maxCust) {
        this.spawnCustomer();
      }
    }

    for (let i = this.customers.length - 1; i >= 0; i--) {
      const c = this.customers[i];
      if (c.state === 'entering') {
        const arrived = this.moveCharacterTowards(
          c.model,
          c.seat.pos,
          2.3,
          dt,
          time,
        );
        if (arrived) {
          c.model.root.position.set(c.seat.pos.x, 0.32, c.seat.pos.z);
          c.model.root.rotation.y = c.seat.rotY;
          c.model.leftLeg.rotation.x = -Math.PI / 2.3;
          c.model.rightLeg.rotation.x = -Math.PI / 2.3;
          c.state = 'waiting';
        }
      } else if (c.state === 'waiting') {
        c.model.root.position.y = 0.32 + Math.sin(time * 3 + i) * 0.015;
      } else if (c.state === 'eating') {
        c.eatTimer -= dt;
        c.model.rightArm.rotation.x = -0.7 + Math.sin(time * 12) * 0.25;
        if (Math.random() < dt * 1.8) {
          this.particles.spawn(
            'heart',
            c.seat.pos.x + (Math.random() - 0.5) * 0.35,
            1.55,
            c.seat.pos.z,
            0,
            0.7,
            0,
            1.1,
          );
        }
        if (c.eatTimer <= 0) {
          const earned = this.getDishPrice(c.wantRecipe);
          const starGain = RECIPES[c.wantRecipe].stars;
          this.coins += earned;
          this.totalCoinsEarned += earned;
          this.stars = Math.min(5.0, +(this.stars + starGain).toFixed(2));
          this.soundManager.playCoin();

          _sparkleOffset.copy(c.seat.pos).add(new THREE.Vector3(0, 1.4, 0));
          this.showFloatingText(_sparkleOffset, `+$${earned} 💰`, '#d97706');

          if (c.tableDishMesh) {
            this.scene.remove(c.tableDishMesh);
            c.tableDishMesh = null;
          }
          c.seat.occupied = false;
          c.model.root.position.y = 0.1;
          c.model.leftLeg.rotation.x = 0;
          c.model.rightLeg.rotation.x = 0;
          c.state = 'leaving';
          this.checkAchievements();
          this.emitSnapshot();
        }
      } else if (c.state === 'leaving') {
        const done = this.moveCharacterTowards(
          c.model,
          _exitTarget,
          2.5,
          dt,
          time,
        );
        if (done) {
          this.removeInteractiveTree(c.model.root);
          this.scene.remove(c.model.root);
          if (c.bubbleEl) {
            c.bubbleEl.remove();
            c.bubbleEl = null;
          }
          this.customers.splice(i, 1);
        }
      }
    }
  }

  private updateWaiter(dt: number, time: number): void {
    if (!this.upgrades.waiter) return;
    this.waiter.root.visible = true;

    if (this.waiter.state === 'idle') {
      const waitingCust = this.customers.find(
        (c) =>
          c.state === 'waiting' &&
          this.readyDishes.some((d) => d.recipeId === c.wantRecipe),
      );
      if (waitingCust) {
        this.waiter.targetCustomer = waitingCust;
        this.waiter.state = 'toCounter';
      } else {
        this.moveCharacterTowards(this.waiter, _waiterStandPos, 2.6, dt, time);
      }
    } else if (this.waiter.state === 'toCounter') {
      const arrived = this.moveCharacterTowards(
        this.waiter,
        _counterTarget,
        3.0,
        dt,
        time,
      );
      if (arrived) {
        const c = this.waiter.targetCustomer;
        if (!c || c.state !== 'waiting') {
          this.waiter.state = 'idle';
          return;
        }
        const dishIdx = this.readyDishes.findIndex(
          (d) => d.recipeId === c.wantRecipe,
        );
        if (dishIdx === -1) {
          this.waiter.state = 'idle';
          return;
        }
        const [dish] = this.readyDishes.splice(dishIdx, 1);
        this.scene.remove(dish.mesh);
        this.removeInteractiveTree(dish.mesh);
        this.reorganizeCounterDishes();
        this.waiter.carryingDish = c.wantRecipe;
        this.waiter.tray.visible = true;
        this.waiter.state = 'toTable';
        this.emitSnapshot();
      }
    } else if (this.waiter.state === 'toTable') {
      const c = this.waiter.targetCustomer;
      if (!c || c.state !== 'waiting' || !this.waiter.carryingDish) {
        this.waiter.tray.visible = false;
        this.waiter.state = 'idle';
        return;
      }
      const tablePos = c.table.tableTopPos;
      _tableWalkTarget.set(tablePos.x, 0.18, tablePos.z + 0.9);
      const arrived = this.moveCharacterTowards(
        this.waiter,
        _tableWalkTarget,
        3.1,
        dt,
        time,
      );
      if (arrived) {
        this.waiter.tray.visible = false;
        const tableDish = createDishMesh(this.waiter.carryingDish, this.mats);
        const sideOffset =
          c.seat.pos.x < c.table.tableTopPos.x ? -0.28 : 0.28;
        tableDish.position.set(
          c.table.tableTopPos.x + sideOffset,
          0.82,
          c.table.tableTopPos.z,
        );
        this.scene.add(tableDish);
        c.tableDishMesh = tableDish;
        c.state = 'eating';
        c.eatTimer = 2.8;
        this.dishesServed += 1;
        if (c.bubbleEl) {
          c.bubbleEl.remove();
          c.bubbleEl = null;
        }
        for (let i = 0; i < 5; i++) {
          this.particles.spawn(
            'heart',
            c.seat.pos.x,
            1.5,
            c.seat.pos.z,
            (Math.random() - 0.5) * 0.3,
            0.8,
            (Math.random() - 0.5) * 0.3,
            1.2,
          );
        }
        this.waiter.carryingDish = null;
        this.waiter.targetCustomer = null;
        this.waiter.state = 'idle';
        this.checkAchievements();
        this.emitSnapshot();
      }
    }
  }

  private updateExpansionsLogic(dt: number, time: number): void {
    for (let i = this.bounceAnimations.length - 1; i >= 0; i--) {
      const b = this.bounceAnimations[i];
      b.elapsed += dt;
      const t = Math.min(1, b.elapsed / b.duration);
      const c1 = 1.70158;
      const c3 = c1 + 1;
      const ease = 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
      const s = Math.max(0.01, ease);
      b.obj.scale.set(s, s, s);
      if (t >= 1) {
        b.obj.scale.set(1, 1, 1);
        this.bounceAnimations.splice(i, 1);
      }
    }

    if (this.upgrades.coffee) {
      this.coffeeSmokeTimer -= dt;
      if (this.coffeeSmokeTimer <= 0) {
        this.coffeeSmokeTimer = 0.28;
        this.particles.spawn(
          'smoke',
          9.0,
          1.85,
          2.15,
          (Math.random() - 0.5) * 0.1,
          0.65,
          (Math.random() - 0.5) * 0.1,
          1.5,
        );
      }

      this.coffeeSpawnTimer -= dt;
      if (this.coffeeSpawnTimer <= 0 && this.coffeeTourists.length < 2) {
        this.coffeeSpawnTimer = 3.5;
        const freeSeat = this.coffeeBarSeats.find((s) => !s.occupied);
        if (freeSeat) {
          freeSeat.occupied = true;
          const tourist = createPersonModel(
            {
              shirtColor: Math.random() < 0.5 ? 0x38bdf8 : 0xfbbf24,
              hatType: 'sunhat',
              scale: 0.92,
            },
            this.mats,
          );
          tourist.root.position.set(10.8, 0.05, 8.0);
          this.scene.add(tourist.root);
          this.coffeeTourists.push({
            model: tourist,
            seat: freeSeat,
            state: 'walkIn',
            timer: 7.5 + Math.random() * 4,
          });
        }
      }

      for (let i = this.coffeeTourists.length - 1; i >= 0; i--) {
        const ct = this.coffeeTourists[i];
        if (ct.state === 'walkIn') {
          const arrived = this.moveCharacterTowards(
            ct.model,
            ct.seat.pos,
            2.1,
            dt,
            time,
          );
          if (arrived) {
            ct.model.root.position.set(
              ct.seat.pos.x,
              0.42,
              ct.seat.pos.z,
            );
            ct.model.root.rotation.y = ct.seat.rotY;
            ct.state = 'relax';
          }
        } else if (ct.state === 'relax') {
          ct.timer -= dt;
          ct.model.root.position.y = 0.42 + Math.sin(time * 2.5 + i) * 0.02;
          if (ct.timer <= 0) {
            ct.seat.occupied = false;
            ct.model.root.position.y = 0.05;
            ct.state = 'walkOut';
          }
        } else {
          const done = this.moveCharacterTowards(
            ct.model,
            _coffeeExitTarget,
            2.2,
            dt,
            time,
          );
          if (done) {
            this.scene.remove(ct.model.root);
            this.coffeeTourists.splice(i, 1);
          }
        }
      }

      this.coffeePassiveTimer += dt;
      if (this.coffeePassiveTimer >= 4.5) {
        this.coffeePassiveTimer = 0;
        const tip = 18 + Math.floor(Math.random() * 8);
        this.coins += tip;
        this.totalCoinsEarned += tip;
        this.soundManager.playCoin();
        this.showFloatingText(_coffeeFloatOrigin, `☕ +$${tip}`, '#0284c7');
        this.checkAchievements();
        this.emitSnapshot();
      }
    }

    if (this.upgrades.patisserie) {
      this.patisserieFlowerTimer += dt;
      if (this.patisserieFlowerTimer >= 0.45) {
        this.patisserieFlowerTimer = 0;
        this.particles.spawn(
          'petal',
          -8.6 + (Math.random() - 0.5) * 3.0,
          2.6,
          2.2 + (Math.random() - 0.5) * 3.0,
          (Math.random() - 0.5) * 0.45,
          -0.35,
          (Math.random() - 0.5) * 0.45,
          2.6,
        );
        if (Math.random() < 0.45) {
          this.particles.spawn(
            'sparkle',
            -7.4 + (Math.random() - 0.5) * 1.4,
            1.3,
            2.5 + (Math.random() - 0.5) * 1.4,
            0,
            0.55,
            0,
            1.2,
          );
        }
      }
      if (this.stars < 5.0) {
        const prevRounded = this.stars.toFixed(1);
        this.stars = Math.min(5.0, this.stars + dt * 0.015);
        if (this.stars >= 5.0) {
          this.checkAchievements();
        }
        if (this.stars.toFixed(1) !== prevRounded) {
          this.emitSnapshot();
        }
      }
    }
  }

  private projectToScreen(vec3: THREE.Vector3): {
    x: number;
    y: number;
    visible: boolean;
  } {
    _projVec.copy(vec3).project(this.camera);
    const width = this.mountEl.clientWidth || window.innerWidth;
    const height = this.mountEl.clientHeight || window.innerHeight;
    return {
      x: (_projVec.x * 0.5 + 0.5) * width,
      y: (-_projVec.y * 0.5 + 0.5) * height,
      visible: _projVec.z < 1,
    };
  }

  private showFloatingText(
    worldPos: THREE.Vector3,
    text: string,
    color = '#5c3d2e',
  ): void {
    const p = this.projectToScreen(worldPos);
    if (!p.visible) return;
    const el = document.createElement('div');
    el.className =
      'absolute -translate-x-1/2 -translate-y-1/2 font-extrabold text-[15px] pointer-events-none animate-float-up whitespace-nowrap';
    el.style.left = `${p.x}px`;
    el.style.top = `${p.y}px`;
    el.style.color = color;
    el.style.textShadow =
      '0 2px 4px rgba(255,255,255,0.95), 0 0 8px rgba(255,255,255,0.9)';
    el.textContent = text;
    this.overlayEl.appendChild(el);
    window.setTimeout(() => el.remove(), 1350);
  }

  private updateOverlays(): void {
    this.farmPlots.forEach((plot, idx) => {
      const el = this.plotBubbles[idx];
      if (!el) return;
      if (plot.mature && plot.cropType) {
        _sparkleOffset.set(plot.worldPos.x, plot.worldPos.y + 0.65, plot.worldPos.z);
        const p = this.projectToScreen(_sparkleOffset);
        if (p.visible) {
          el.style.display = 'block';
          el.style.left = `${p.x}px`;
          el.style.top = `${p.y}px`;
          el.textContent = `✨ 採收 ${CROPS[plot.cropType].emoji}`;
        } else {
          el.style.display = 'none';
        }
      } else {
        el.style.display = 'none';
      }
    });

    this.customers.forEach((c) => {
      if (c.state === 'waiting') {
        if (!c.bubbleEl) {
          const b = document.createElement('div');
          b.className =
            'customer-bubble-tail absolute -translate-x-1/2 -translate-y-full rounded-[18px] px-2.5 py-1 shadow-md flex items-center gap-1.5 text-xs font-bold pointer-events-auto cursor-pointer transition-transform duration-150 whitespace-nowrap';
          b.onclick = () => this.serveCustomerById(c.id);
          this.overlayEl.appendChild(b);
          c.bubbleEl = b;
        }
        _sparkleOffset.copy(c.model.root.position);
        _sparkleOffset.y += 1.75;
        const p = this.projectToScreen(_sparkleOffset);
        if (p.visible) {
          const recipe = RECIPES[c.wantRecipe];
          const hasDish = this.readyDishes.some(
            (d) => d.recipeId === c.wantRecipe,
          );
          c.bubbleEl.style.display = 'flex';
          c.bubbleEl.style.left = `${p.x}px`;
          c.bubbleEl.style.top = `${p.y}px`;
          c.bubbleEl.classList.toggle('ready-match', hasDish);
          if (hasDish) {
            c.bubbleEl.style.background = '#ecfdf5';
            c.bubbleEl.style.border = '2.5px solid #5fb854';
            c.bubbleEl.style.color = '#14532d';
          } else {
            c.bubbleEl.style.background = '#fffdf7';
            c.bubbleEl.style.border = '2.5px solid #8b5e3c';
            c.bubbleEl.style.color = '#5c3d2e';
          }
          c.bubbleEl.replaceChildren();
          const labelSpan = document.createElement('span');
          labelSpan.textContent = `${recipe.emoji} ${recipe.name}`;
          c.bubbleEl.appendChild(labelSpan);
          if (hasDish) {
            const actionSpan = document.createElement('span');
            actionSpan.className =
              'bg-[#5fb854] text-white text-[10px] px-1.5 py-0.5 rounded-[10px]';
            actionSpan.textContent = '點擊上菜';
            c.bubbleEl.appendChild(actionSpan);
          }
        } else {
          c.bubbleEl.style.display = 'none';
        }
      } else if (c.bubbleEl) {
        c.bubbleEl.remove();
        c.bubbleEl = null;
      }
    });
  }

  private emitSnapshot(): void {
    const readyCropCount = this.farmPlots.filter((p) => p.mature).length;
    const readyDishCounts: Record<RecipeId, number> = {
      pasta: 0,
      cake: 0,
      soup: 0,
    };
    this.readyDishes.forEach((d) => {
      readyDishCounts[d.recipeId]++;
    });
    const upgradesBought = Object.values(this.upgrades).filter(Boolean).length;
    const cycleProgress =
      (this.cycleTime % DAY_NIGHT_DURATION) / DAY_NIGHT_DURATION;

    this.callbacks.onSnapshot({
      coins: this.coins,
      stars: this.stars,
      inventory: { ...this.inventory },
      selectedCrop: this.selectedCrop,
      upgrades: { ...this.upgrades },
      readyCropCount,
      readyDishCounts,
      totalReadyDishes: this.readyDishes.length,
      maxCounterDishes: this.maxCounterDishes,
      activeCookRecipe: this.activeCook ? this.activeCook.recipeId : null,
      activeCookProgress: this.activeCook
        ? Math.min(1, this.activeCook.elapsed / this.activeCook.duration)
        : 0,
      stats: {
        cropsHarvested: this.cropsHarvested,
        dishesServed: this.dishesServed,
        totalCoinsEarned: this.totalCoinsEarned,
        upgradesBought,
      },
      unlockedAchievements: { ...this.unlockedAchievements },
      cycleProgress,
      timePhase: this.currentTimePhase,
      lampsLit: this.lampsLit,
    });
  }

  private onPointerDown = (e: PointerEvent): void => {
    this.soundManager.unlock();
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
  };

  private onPointerUp = (e: PointerEvent): void => {
    const dist = Math.hypot(
      e.clientX - this.pointerDownPos.x,
      e.clientY - this.pointerDownPos.y,
    );
    if (dist > 6) return;

    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.interactiveObjects, false);
    if (hits.length > 0) {
      const hitData = hits[0].object.userData as {
        type?: string;
        plotIndex?: number;
        customerId?: string;
        recipeId?: RecipeId;
      };
      if (hitData.type === 'plot' && typeof hitData.plotIndex === 'number') {
        const plot = this.farmPlots[hitData.plotIndex];
        if (plot.cropType === null) {
          this.plantPlot(plot);
        } else if (plot.mature) {
          this.harvestPlot(plot);
        } else {
          const pct = Math.round(plot.progress * 100);
          this.callbacks.onToast(
            `🌱 ${CROPS[plot.cropType].name}正在長大中 (${pct}%)`,
          );
        }
        this.emitSnapshot();
      } else if (hitData.type === 'customer' && hitData.customerId) {
        this.serveCustomerById(hitData.customerId);
      } else if (hitData.type === 'dish' && hitData.recipeId) {
        const match = this.customers.find(
          (c) => c.state === 'waiting' && c.wantRecipe === hitData.recipeId,
        );
        if (match) {
          this.serveCustomerById(match.id);
        } else {
          this.callbacks.onToast(
            '🍽️ 目前還沒有點這道料理的顧客喔，先留著吧～',
          );
        }
      }
    }
  };

  private onResize = (): void => {
    const width = this.mountEl.clientWidth || window.innerWidth;
    const height = this.mountEl.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2),
    );
  };

  private onContextLost = (e: Event): void => {
    e.preventDefault();
    this.callbacks.onContextLost?.(true);
  };

  private onContextRestored = (): void => {
    this.callbacks.onContextLost?.(false);
  };

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('webglcontextlost', this.onContextLost);
    dom.addEventListener('webglcontextrestored', this.onContextRestored);
    window.addEventListener('resize', this.onResize);
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const status = sync
        ? gl.getSyncParameter(sync, gl.SYNC_STATUS)
        : gl.SIGNALED;
      if (status === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;

    const dt = Math.min(this.clock.getDelta(), 0.1);
    const time = this.clock.elapsedTime;

    if (this.resettingCamera) {
      this.camera.position.x = THREE.MathUtils.damp(
        this.camera.position.x,
        this.defaultCamPos.x,
        6,
        dt,
      );
      this.camera.position.y = THREE.MathUtils.damp(
        this.camera.position.y,
        this.defaultCamPos.y,
        6,
        dt,
      );
      this.camera.position.z = THREE.MathUtils.damp(
        this.camera.position.z,
        this.defaultCamPos.z,
        6,
        dt,
      );
      this.controls.target.x = THREE.MathUtils.damp(
        this.controls.target.x,
        this.defaultTarget.x,
        6,
        dt,
      );
      this.controls.target.y = THREE.MathUtils.damp(
        this.controls.target.y,
        this.defaultTarget.y,
        6,
        dt,
      );
      this.controls.target.z = THREE.MathUtils.damp(
        this.controls.target.z,
        this.defaultTarget.z,
        6,
        dt,
      );
      if (
        this.camera.position.distanceTo(this.defaultCamPos) < 0.05 &&
        this.controls.target.distanceTo(this.defaultTarget) < 0.05
      ) {
        this.camera.position.copy(this.defaultCamPos);
        this.controls.target.copy(this.defaultTarget);
        this.resettingCamera = false;
      }
    }

    this.controls.update();

    // 1. Ocean wave vertices & cloud drift
    const posAttr = this.oceanGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < posAttr.count; i++) {
      const x = posAttr.getX(i);
      const z = posAttr.getZ(i);
      posAttr.setY(
        i,
        Math.sin(x * 0.25 + time * 1.4) * 0.14 +
          Math.cos(z * 0.22 + time * 1.1) * 0.12,
      );
    }
    posAttr.needsUpdate = true;

    this.clouds.forEach((c) => {
      c.position.x += (c.userData.speed as number) * dt;
      if (c.position.x > 34) c.position.x = -34;
    });

    // 2. Fountain & cherry petals
    this.fountainWaterTop.scale.setScalar(1 + Math.sin(time * 8) * 0.14);
    this.fountainTimer -= dt;
    if (this.fountainTimer <= 0) {
      this.fountainTimer = 0.09;
      const ang = Math.random() * Math.PI * 2;
      this.particles.spawn(
        'smoke',
        4.75,
        1.25,
        -4.4,
        Math.cos(ang) * 0.45,
        1.4 + Math.random() * 0.5,
        Math.sin(ang) * 0.45,
        0.75,
        -4.2,
      );
    }

    this.petalTimer -= dt;
    if (this.petalTimer <= 0) {
      this.petalTimer = 0.28;
      const tInfo =
        this.cherryTreeCrowns[
          Math.floor(Math.random() * this.cherryTreeCrowns.length)
        ];
      if (tInfo) {
        this.particles.spawn(
          'petal',
          tInfo.worldPos.x + (Math.random() - 0.5) * 2.2,
          tInfo.worldPos.y,
          tInfo.worldPos.z + (Math.random() - 0.5) * 2.2,
          0.35 + (Math.random() - 0.5) * 0.4,
          -0.42,
          (Math.random() - 0.5) * 0.3,
          3.2,
        );
      }
    }

    // 3. Greenhouse crop growth
    const growMul = this.upgrades.sprinkler ? 1.5 : 1.0;
    let anyNewlyMatured = false;
    this.farmPlots.forEach((plot) => {
      if (plot.cropType && !plot.mature) {
        const info = CROPS[plot.cropType];
        plot.progress += (dt * growMul) / info.growTime;
        if (plot.progress >= 1) {
          plot.progress = 1;
          plot.mature = true;
          anyNewlyMatured = true;
        }
      }
      if (plot.mature) {
        plot.sparkleTimer -= dt;
        if (plot.sparkleTimer <= 0) {
          plot.sparkleTimer = 0.32;
          this.particles.spawn(
            'sparkle',
            plot.worldPos.x + (Math.random() - 0.5) * 0.9,
            0.75 + Math.random() * 0.35,
            plot.worldPos.z + (Math.random() - 0.5) * 0.9,
            0,
            0.45,
            0,
            0.85,
          );
        }
      }
      this.updatePlotVisual(plot, time);
    });
    if (anyNewlyMatured) this.emitSnapshot();

    if (this.upgrades.sprinkler) {
      this.sprinklerTimer -= dt;
      if (this.sprinklerTimer <= 0) {
        this.sprinklerTimer = 0.14;
        const nz = [-1.5, 0, 1.5][Math.floor(Math.random() * 3)] - 5.6;
        this.particles.spawn(
          'smoke',
          (Math.random() - 0.5) * 0.5,
          3.1,
          nz,
          (Math.random() - 0.5) * 1.4,
          -1.6,
          (Math.random() - 0.5) * 1.0,
          0.9,
          -2.5,
        );
      }
    }

    // 4. Day-night cycle, kitchen, customers, waiter, expansions, particles
    this.updateDayNightCycle(dt);
    this.updateCooking(dt, time);
    this.updateCustomers(dt, time);
    this.updateWaiter(dt, time);
    this.updateExpansionsLogic(dt, time);
    this.particles.update(dt);

    // 5. Render & sync 2D overlays
    this.renderer.render(this.scene, this.camera);
    this.updateOverlays();

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private updateDayNightCycle(dt: number): void {
    this.cycleTime = (this.cycleTime + dt) % DAY_NIGHT_DURATION;
    const p = this.cycleTime / DAY_NIGHT_DURATION; // 0..1 over 5 minutes

    // Determine semantic phase
    let phase: TimeOfDayPhase = 'day';
    if (p < 0.15) phase = 'dawn';
    else if (p < 0.58) phase = 'day';
    else if (p < 0.72) phase = 'sunset';
    else if (p < 0.96) phase = 'night';
    else phase = 'dawn';

    // Compute smooth night factor (0 = full day, 1 = full night)
    let nightFactor = 0;
    if (p >= 0.62 && p < 0.75) {
      nightFactor = (p - 0.62) / 0.13;
    } else if (p >= 0.75 && p < 0.92) {
      nightFactor = 1;
    } else if (p >= 0.92) {
      nightFactor = 1 - (p - 0.92) / 0.12;
    } else if (p < 0.08) {
      nightFactor = Math.max(0, 0.33 - (p / 0.08) * 0.33);
    }
    nightFactor = THREE.MathUtils.clamp(nightFactor, 0, 1);

    // Sky color keyframes across the 5-minute cycle
    if (p < 0.15) {
      const t = p / 0.15;
      this.skyColor.lerpColors(SKY_DAWN, SKY_DAY, t);
    } else if (p < 0.58) {
      this.skyColor.copy(SKY_DAY);
    } else if (p < 0.66) {
      const t = (p - 0.58) / 0.08;
      this.skyColor.lerpColors(SKY_DAY, SKY_SUNSET, t);
    } else if (p < 0.73) {
      const t = (p - 0.66) / 0.07;
      this.skyColor.lerpColors(SKY_SUNSET, SKY_DUSK, t);
    } else if (p < 0.79) {
      const t = (p - 0.73) / 0.06;
      this.skyColor.lerpColors(SKY_DUSK, SKY_NIGHT, t);
    } else if (p < 0.93) {
      this.skyColor.copy(SKY_NIGHT);
    } else {
      const t = (p - 0.93) / 0.07;
      this.skyColor.lerpColors(SKY_NIGHT, SKY_DAWN, t);
    }

    this.sceneFog.color.copy(this.skyColor);

    // Sun/Moon directional light arc & color temperature
    const sunAngle = (p - 0.08) * Math.PI * 2;
    this.sunLight.position.set(
      Math.cos(sunAngle) * 20,
      Math.max(7, Math.sin(sunAngle) * 24 + 8),
      14,
    );

    if (p >= 0.58 && p < 0.73) {
      const st = (p - 0.58) / 0.15;
      this.sunLight.color.lerpColors(SUN_DAY, SUN_SUNSET, Math.sin(st * Math.PI));
    } else if (nightFactor > 0.4) {
      this.sunLight.color.lerpColors(
        SUN_SUNSET,
        SUN_NIGHT,
        (nightFactor - 0.4) / 0.6,
      );
    } else if (p < 0.15) {
      this.sunLight.color.lerpColors(SUN_DAWN, SUN_DAY, p / 0.15);
    } else {
      this.sunLight.color.copy(SUN_DAY);
    }

    // Ambient (Hemisphere) & Directional intensities
    this.hemiLight.intensity = THREE.MathUtils.lerp(0.86, 0.28, nightFactor);
    if (p >= 0.58 && p < 0.74) {
      this.hemiLight.color.lerpColors(
        HEMI_SKY_DAY,
        HEMI_SKY_SUNSET,
        Math.sin(((p - 0.58) / 0.16) * Math.PI),
      );
    } else {
      this.hemiLight.color.lerpColors(HEMI_SKY_DAY, HEMI_SKY_NIGHT, nightFactor);
    }
    this.hemiLight.groundColor.lerpColors(
      HEMI_GND_DAY,
      HEMI_GND_NIGHT,
      nightFactor,
    );

    this.sunLight.intensity = THREE.MathUtils.lerp(1.1, 0.34, nightFactor);
    this.rimLight.intensity = THREE.MathUtils.lerp(0.35, 0.18, nightFactor);
    this.renderer.toneMappingExposure = THREE.MathUtils.lerp(
      1.05,
      0.86,
      nightFactor,
    );

    // Night starfield fade
    this.starFieldMat.opacity = Math.max(0, (nightFactor - 0.35) / 0.65) * 0.92;

    // Street lamps & Kitchen overhead lights toggle cleanly at dusk/night
    const lampStrength = THREE.MathUtils.clamp((nightFactor - 0.25) / 0.55, 0, 1);
    const lampsAreLit = lampStrength > 0.15;

    this.lampBulbMat.color.lerpColors(LAMP_OFF_COLOR, LAMP_ON_COLOR, lampStrength);
    this.lampBulbMat.emissiveIntensity = lampStrength * 2.4;

    this.kitchenBulbMat.color.lerpColors(
      LAMP_OFF_COLOR,
      LAMP_ON_COLOR,
      lampStrength,
    );
    this.kitchenBulbMat.emissiveIntensity = lampStrength * 2.2;

    this.kitchenLampLight.intensity = lampStrength * 2.1;
    this.patioLampLight.intensity = lampStrength * 2.0;
    this.gardenLampLight.intensity = lampStrength * 1.65;

    const bucket = Math.floor(this.cycleTime / 2);
    if (
      phase !== this.currentTimePhase ||
      lampsAreLit !== this.lampsLit ||
      bucket !== this.lastHudCycleMinuteEmit
    ) {
      this.currentTimePhase = phase;
      this.lampsLit = lampsAreLit;
      this.lastHudCycleMinuteEmit = bucket;
      this.emitSnapshot();
    }
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    dom.removeEventListener('pointerup', this.onPointerUp);
    dom.removeEventListener('webglcontextlost', this.onContextLost);
    dom.removeEventListener('webglcontextrestored', this.onContextRestored);
    window.removeEventListener('resize', this.onResize);
    this.controls.removeEventListener('start', this.handleControlsStart);
    this.controls.dispose();

    this.soundManager.dispose();
    this.particles.dispose();

    this.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      if (mesh.material) {
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => m.dispose());
        } else {
          mesh.material.dispose();
        }
      }
    });

    disposeMaterialLibrary(this.mats);
    this.renderer.dispose();
    if (dom.parentElement) {
      dom.parentElement.removeChild(dom);
    }
    this.overlayEl.replaceChildren();
  }
}
