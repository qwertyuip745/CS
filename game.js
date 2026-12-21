import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone as cloneSkinnedModel } from "three/addons/utils/SkeletonUtils.js";

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87949d);
scene.fog = new THREE.Fog(0x87949d, 38, 105);

const camera = new THREE.PerspectiveCamera(76, window.innerWidth / window.innerHeight, 0.1, 120);
camera.rotation.order = "YXZ";
camera.position.set(0, 1.65, 24);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
document.querySelector("#game").prepend(renderer.domElement);

const overlay = document.querySelector("#overlay");
const overlayTitle = document.querySelector("#overlay-title");
const overlayCopy = document.querySelector("#overlay-copy");
const startButton = document.querySelector("#start-button");
const enemyCount = document.querySelector("#enemies");
const timerDisplay = document.querySelector("#timer");
const healthValue = document.querySelector("#health-value");
const healthBar = document.querySelector("#health-bar");
const ammoValue = document.querySelector("#ammo-value");
const reserveValue = document.querySelector("#reserve-value");
const weaponName = document.querySelector("#weapon-name");
const grenadeValue = document.querySelector("#grenade-count");
const notice = document.querySelector("#notice");
const hitMarker = document.querySelector("#hit-marker");

const ARENA_HALF = 30;
const ARENA_SPAN = ARENA_HALF * 2;
const BOUNDARY_CENTER = ARENA_HALF + 0.5;
const PLAYABLE_LIMIT = ARENA_HALF - 0.8;
const SPAWN_LIMIT = ARENA_HALF - 2.5;
const obstacleSpecs = [
  { x: 0, z: 0, w: 3.2, d: 2.2, h: 1.72 },
  { x: -7, z: -5, w: 4.2, d: 1.5, h: 1.72 },
  { x: 7, z: -5, w: 4.2, d: 1.5, h: 1.72 },
  { x: -7, z: 5, w: 1.6, d: 4, h: 1.72 },
  { x: 7, z: 5, w: 1.6, d: 4, h: 1.72 },
  { x: 0, z: -10, w: 7, d: 1.3, h: 1.72 },
  { x: 0, z: 10, w: 7, d: 1.3, h: 1.72 }
];
const solidSpecs = obstacleSpecs.slice();
const obstacleMeshes = [];
const boundaryMeshes = [];
const bots = [];
const projectiles = [];
const pickups = [];
const grenades = [];
const explosions = [];
const keys = new Set();
const raycaster = new THREE.Raycaster();
const screenCenter = new THREE.Vector2(0, 0);
const clock = new THREE.Clock();
const projectileGeometry = new THREE.SphereGeometry(0.035, 6, 6);
const projectileMaterials = {
  player: new THREE.MeshBasicMaterial({ color: 0xc9fa58 }),
  enemy: new THREE.MeshBasicMaterial({ color: 0xff765b })
};
const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(ARENA_SPAN + 2, ARENA_SPAN + 2),
  new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
);
floor.rotation.x = -Math.PI / 2;
scene.add(floor);
const trailMaterials = {
  player: new THREE.LineBasicMaterial({ color: 0xe9ffab, transparent: true, opacity: 0.75 }),
  enemy: new THREE.LineBasicMaterial({ color: 0xff9578, transparent: true, opacity: 0.7 })
};
const weaponSpecs = {
  rifle: { name: "標準步槍", magazineSize: 30, fireInterval: 220, reloadDuration: 1.25 },
  machinegun: { name: "機關槍", magazineSize: 100, fireInterval: 150, reloadDuration: 2 }
};
const MAX_ACTIVE_PICKUPS = 4;
const MAX_GRENADES = 3;
const GRENADE_FUSE = 2.2;
const GRENADE_RADIUS = 0.13;

let state = "menu";
let health = 100;
let ammo = 30;
let reserveAmmo = 90;
let activeWeapon = "rifle";
let grenadesCount = 1;
let roundTime = 90;
let yaw = 0;
let pitch = 0;
let isFiring = false;
let nextShotAt = 0;
let isReloading = false;
let reloadTimer = 0;
let noticeTimer = 0;
let hitMarkerTimer = 0;
let pickupSpawnTimer = 0;
const prototypeModels = new Map();
let enemyModel;
let enemyModelHeight;
let enemyWalkClip;
let enemyShootClip;

const player = {
  position: new THREE.Vector3(0, 1.65, 24),
  radius: 0.38,
  speed: 5.2
};

scene.add(new THREE.HemisphereLight(0xe5f2ff, 0x45535a, 2.3));
const sun = new THREE.DirectionalLight(0xffe6c6, 2.6);
sun.position.set(-9, 18, 8);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -ARENA_HALF - 2;
sun.shadow.camera.right = ARENA_HALF + 2;
sun.shadow.camera.top = ARENA_HALF + 2;
sun.shadow.camera.bottom = -ARENA_HALF - 2;
scene.add(sun);

function addArenaSpotlights() {
  const rigs = [
    { source: [-28.5, 3.2, -28.5], target: [-9, 0.2, -9] },
    { source: [28.5, 3.2, -28.5], target: [9, 0.2, -9] },
    { source: [-28.5, 3.2, 28.5], target: [-9, 0.2, 9] },
    { source: [28.5, 3.2, 28.5], target: [9, 0.2, 9] }
  ];
  const beamMaterial = new THREE.MeshBasicMaterial({
    color: 0xffe4b0,
    transparent: true,
    opacity: 0.035,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending
  });
  const beamDirection = new THREE.Vector3(0, -1, 0);

  for (const rig of rigs) {
    const source = new THREE.Vector3(...rig.source);
    const target = new THREE.Vector3(...rig.target);
    const direction = target.clone().sub(source);
    const distance = direction.length();
    direction.normalize();

    const spotlight = new THREE.SpotLight(0xffe2ad, 120, 32, 0.58, 0.75, 2);
    spotlight.position.copy(source);
    spotlight.target.position.copy(target);
    scene.add(spotlight, spotlight.target);

    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 1.1, distance, 32, 1, true),
      beamMaterial
    );
    beam.position.copy(source).add(target).multiplyScalar(0.5);
    beam.quaternion.setFromUnitVectors(beamDirection, direction);
    scene.add(beam);

    const emitter = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xffe8c2, toneMapped: false })
    );
    emitter.position.copy(source);
    scene.add(emitter);
  }
}

function addCollisionBox(position, size, target) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(size.x, size.y, size.z),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
  );
  mesh.position.copy(position);
  scene.add(mesh);
  target.push(mesh);
}

function addPrototypeInstances(
  name,
  placements,
  { castShadow = true, receiveShadow = true, materialColor = null, doubleSided = false } = {}
) {
  if (placements.length === 0) return;
  const prototype = prototypeModels.get(name);
  const sourceMeshes = [];
  prototype.updateMatrixWorld(true);
  prototype.traverse((part) => {
    if (part.isMesh) sourceMeshes.push(part);
  });

  for (const source of sourceMeshes) {
    let material = source.material;
    if (materialColor !== null || doubleSided) {
      material = source.material.clone();
      if (materialColor !== null) material.color.set(materialColor);
      if (doubleSided) material.side = THREE.DoubleSide;
    }
    const instances = new THREE.InstancedMesh(source.geometry, material, placements.length);
    const transform = new THREE.Object3D();
    for (let index = 0; index < placements.length; index += 1) {
      const placement = placements[index];
      transform.position.set(placement.x, placement.y, placement.z);
      transform.rotation.set(0, placement.rotationY || 0, 0);
      transform.scale.set(
        placement.scaleX || 1,
        placement.scaleY || 1,
        placement.scaleZ || 1
      );
      transform.updateMatrix();
      instances.setMatrixAt(index, transform.matrix.clone().multiply(source.matrixWorld));
    }
    instances.instanceMatrix.needsUpdate = true;
    instances.castShadow = castShadow;
    instances.receiveShadow = receiveShadow;
    instances.computeBoundingSphere();
    scene.add(instances);
  }
}

async function loadPrototypeKit() {
  const modelNames = [
    "floor-square",
    "wall",
    "wall-corner",
    "crate",
    "crate-color",
    "target-a-square",
    "target-b-square",
    "flag",
    "button-floor-square"
  ];
  const loader = new GLTFLoader();
  const [models, enemyGltf] = await Promise.all([
    Promise.all(modelNames.map(async (name) => {
      const gltf = await loader.loadAsync(
        `./kenney_prototype-kit/Models/GLB%20format/${name}.glb`
      );
      return [name, gltf.scene];
    })),
    loader.loadAsync("./ass/walk%2Bshoot.glb")
  ]);
  for (const [name, model] of models) prototypeModels.set(name, model);
  enemyModel = enemyGltf.scene;
  const enemyBounds = new THREE.Box3().setFromObject(enemyModel);
  enemyModelHeight = enemyBounds.max.y - enemyBounds.min.y;
  if (enemyModelHeight <= 0) throw new Error("Enemy model has no measurable height.");
  enemyWalkClip = enemyGltf.animations.find((clip) => clip.name === "walk");
  enemyShootClip = enemyGltf.animations.find((clip) => clip.name === "shoot");
  if (!enemyWalkClip || !enemyShootClip) {
    throw new Error("Enemy model must contain walk and shoot animations.");
  }
}

function buildEnvironment() {
  const floorTiles = [];
  for (let x = -ARENA_HALF + 0.5; x < ARENA_HALF; x += 1) {
    for (let z = -ARENA_HALF + 0.5; z < ARENA_HALF; z += 1) {
      floorTiles.push({ x, y: 0, z });
    }
  }
  addPrototypeInstances("floor-square", floorTiles, { castShadow: false });

  const walls = [];
  const boundarySegments = ARENA_SPAN + 2;
  for (let index = 0; index < boundarySegments; index += 1) {
    const offset = -BOUNDARY_CENTER + index;
    walls.push(
      { x: offset, y: 0, z: -BOUNDARY_CENTER, rotationY: Math.PI / 2, scaleX: 5, scaleY: 3 },
      { x: offset, y: 0, z: BOUNDARY_CENTER, rotationY: Math.PI / 2, scaleX: 5, scaleY: 3 },
      { x: -BOUNDARY_CENTER, y: 0, z: offset, scaleX: 5, scaleY: 3 },
      { x: BOUNDARY_CENTER, y: 0, z: offset, scaleX: 5, scaleY: 3 }
    );
  }
  addPrototypeInstances("wall", walls);
  addPrototypeInstances("wall-corner", [
    { x: -BOUNDARY_CENTER, y: 0, z: -BOUNDARY_CENTER, scaleY: 3 },
    { x: -BOUNDARY_CENTER, y: 0, z: BOUNDARY_CENTER, scaleY: 3 },
    { x: BOUNDARY_CENTER, y: 0, z: -BOUNDARY_CENTER, scaleY: 3 },
    { x: BOUNDARY_CENTER, y: 0, z: BOUNDARY_CENTER, scaleY: 3 }
  ]);
  for (const wall of [
    { position: new THREE.Vector3(0, 1.5, -BOUNDARY_CENTER), size: new THREE.Vector3(boundarySegments, 3, 1) },
    { position: new THREE.Vector3(0, 1.5, BOUNDARY_CENTER), size: new THREE.Vector3(boundarySegments, 3, 1) },
    { position: new THREE.Vector3(-BOUNDARY_CENTER, 1.5, 0), size: new THREE.Vector3(1, 3, boundarySegments) },
    { position: new THREE.Vector3(BOUNDARY_CENTER, 1.5, 0), size: new THREE.Vector3(1, 3, boundarySegments) }
  ]) {
    addCollisionBox(wall.position, wall.size, boundaryMeshes);
  }

  const crates = [[], []];
  for (const [index, spec] of obstacleSpecs.entries()) {
    addCollisionBox(
      new THREE.Vector3(spec.x, spec.h / 2, spec.z),
      new THREE.Vector3(spec.w, spec.h, spec.d),
      obstacleMeshes
    );
    const spacing = 0.86;
    const columns = Math.max(1, Math.floor(spec.w / spacing));
    const rows = Math.max(1, Math.floor(spec.d / spacing));
    const layers = 2;
    const crateGroup = crates[index % crates.length];
    for (let layer = 0; layer < layers; layer += 1) {
      for (let column = 0; column < columns; column += 1) {
        for (let row = 0; row < rows; row += 1) {
          crateGroup.push({
            x: spec.x + (column - (columns - 1) / 2) * spacing,
            y: layer * spacing,
            z: spec.z + (row - (rows - 1) / 2) * spacing,
            scaleX: 1.7,
            scaleY: 1.7,
            scaleZ: 1.7
          });
        }
      }
    }
  }
  addPrototypeInstances("crate-color", crates[0]);
  addPrototypeInstances("crate", crates[1]);

  const buildingWalls = [];
  const buildingRoofs = [];
  function addBuildingWall(x, z, rotationY = 0) {
    buildingWalls.push({
      x,
      y: 0,
      z,
      rotationY,
      scaleX: 5,
      scaleY: 4
    });
    addCollisionBox(
      new THREE.Vector3(x, 2, z),
      new THREE.Vector3(1, 4, 1),
      obstacleMeshes
    );
    solidSpecs.push({ x, z, w: 1, d: 1, h: 4 });
  }

  function addTrainingBuilding(centerX, centerZ) {
    const doorSide = centerX > 0 ? "west" : "east";
    for (let index = 0; index < 8; index += 1) {
      const offset = index - 3.5;
      addBuildingWall(centerX + offset, centerZ - 4, Math.PI / 2);
      addBuildingWall(centerX + offset, centerZ + 4, Math.PI / 2);
      if (doorSide !== "west" || (index !== 3 && index !== 4)) {
        addBuildingWall(centerX - 4, centerZ + offset);
      }
      if (doorSide !== "east" || (index !== 3 && index !== 4)) {
        addBuildingWall(centerX + 4, centerZ + offset);
      }

      for (let roofIndex = 0; roofIndex < 8; roofIndex += 1) {
        buildingRoofs.push({
          x: centerX + offset,
          y: 4,
          z: centerZ + roofIndex - 3.5
        });
      }
    }
    addCollisionBox(
      new THREE.Vector3(centerX, 4, centerZ),
      new THREE.Vector3(8, 0.15, 8),
      obstacleMeshes
    );
  }

  for (const centerX of [-18, 18]) {
    for (const centerZ of [-18, 18]) {
      addTrainingBuilding(centerX, centerZ);
    }
  }
  addPrototypeInstances("wall", buildingWalls);
  addPrototypeInstances("floor-square", buildingRoofs, {
    doubleSided: true,
    materialColor: 0x626e78
  });

  const targets = [];
  for (const [index, x] of [-14, 0, 14].entries()) {
    targets.push({
      x,
      y: 0,
      z: -28.8,
      rotationY: -Math.PI / 2,
      scaleX: 2.5,
      scaleY: 2.5,
      scaleZ: 2.5
    });
    targets.push({
      x,
      y: 0,
      z: 28.8,
      rotationY: Math.PI / 2,
      scaleX: 2.5,
      scaleY: 2.5,
      scaleZ: 2.5
    });
    if (index < 2) {
      targets.push({
        x: -28.8,
        y: 0,
        z: index === 0 ? -8 : 8,
        rotationY: 0,
        scaleX: 2.5,
        scaleY: 2.5,
        scaleZ: 2.5
      });
      targets.push({
        x: 28.8,
        y: 0,
        z: index === 0 ? 8 : -8,
        rotationY: Math.PI,
        scaleX: 2.5,
        scaleY: 2.5,
        scaleZ: 2.5
      });
    }
  }
  addPrototypeInstances("target-a-square", targets.slice(0, 8));
  addPrototypeInstances("target-b-square", targets.slice(8));
  addPrototypeInstances("flag", [
    { x: -26, y: 0, z: -26, scaleX: 3, scaleY: 3, scaleZ: 3 },
    { x: 26, y: 0, z: -26, scaleX: 3, scaleY: 3, scaleZ: 3 },
    { x: -26, y: 0, z: 26, scaleX: 3, scaleY: 3, scaleZ: 3 },
    { x: 26, y: 0, z: 26, scaleX: 3, scaleY: 3, scaleZ: 3 }
  ]);
  addPrototypeInstances("button-floor-square", [
    { x: -12, y: 0.01, z: 0, scaleX: 1.5, scaleY: 1.5, scaleZ: 1.5 },
    { x: 12, y: 0.01, z: 0, scaleX: 1.5, scaleY: 1.5, scaleZ: 1.5 },
    { x: 0, y: 0.01, z: -12, scaleX: 1.5, scaleY: 1.5, scaleZ: 1.5 },
    { x: 0, y: 0.01, z: 12, scaleX: 1.5, scaleY: 1.5, scaleZ: 1.5 }
  ]);
  addArenaSpotlights();
}

const weapon = new THREE.Group();
const weaponMaterial = new THREE.MeshStandardMaterial({ color: 0x252c2e, metalness: 0.6, roughness: 0.45 });
const weaponBody = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 0.48), weaponMaterial);
weaponBody.position.set(0.31, -0.28, -0.56);
weapon.add(weaponBody);
const weaponBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.28, 8), weaponMaterial);
weaponBarrel.rotation.x = Math.PI / 2;
weaponBarrel.position.set(0.31, -0.245, -0.9);
weapon.add(weaponBarrel);
camera.add(weapon);
scene.add(camera);

function createBot(x, z, index) {
  const group = new THREE.Group();
  const character = cloneSkinnedModel(enemyModel);
  const characterBounds = new THREE.Box3().setFromObject(character);
  const modelScale = 1.8 / enemyModelHeight;
  character.scale.setScalar(modelScale);
  character.position.y = -characterBounds.min.y * modelScale;
  character.traverse((part) => {
    if (!part.isMesh) return;
    part.castShadow = true;
    part.receiveShadow = true;
  });
  group.add(character);
  group.position.set(x, 0, z);

  const mixer = new THREE.AnimationMixer(character);
  const walkAction = mixer.clipAction(enemyWalkClip);
  const shootAction = mixer.clipAction(enemyShootClip);
  walkAction.play();
  shootAction.setLoop(THREE.LoopOnce, 1);
  shootAction.clampWhenFinished = true;
  mixer.addEventListener("finished", (event) => {
    if (event.action !== shootAction) return;
    shootAction.crossFadeTo(walkAction, 0.18, false);
    walkAction.play();
  });

  const healthBar = createBotHealthBar();
  healthBar.sprite.position.y = 2.15;
  group.add(healthBar.sprite);
  const bot = {
    group,
    mixer,
    walkAction,
    shootAction,
    headshotThreshold: enemyModelHeight * 0.78 * modelScale,
    health: 100,
    healthBar,
    alive: true,
    shotCooldown: 1.5 + Math.random() * 3,
    strafeDirection: index % 2 ? 1 : -1,
    strafeTimer: 1.5 + index
  };
  updateBotHealthBar(bot);
  scene.add(group);
  bots.push(bot);
}

function createBotHealthBar() {
  const canvas = document.createElement("canvas");
  canvas.width = 160;
  canvas.height = 32;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Unable to create the enemy health bar canvas.");

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    toneMapped: false
  }));
  sprite.position.y = 2.15;
  sprite.scale.set(1.5, 0.3, 1);
  sprite.raycast = () => {};
  return { canvas, context, texture, sprite };
}

function updateBotHealthBar(bot) {
  const { canvas, context, texture } = bot.healthBar;
  const ratio = THREE.MathUtils.clamp(bot.health / 100, 0, 1);
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "rgba(12, 16, 20, 0.88)";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#293139";
  context.fillRect(5, 4, 150, 13);
  context.fillStyle = ratio > 0.5 ? "#c9fa58" : ratio > 0.25 ? "#ffd166" : "#ff655b";
  context.fillRect(6, 5, 148 * ratio, 11);
  context.fillStyle = "#f2f4f4";
  context.font = "bold 12px Segoe UI, sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(`${Math.ceil(bot.health)} / 100 HP`, 80, 25);
  texture.needsUpdate = true;
}

function isBotSpawnAvailable(position, reservedPositions) {
  if (Math.hypot(position.x - player.position.x, position.z - player.position.z) < 8) return false;
  if (solidSpecs.some((spec) =>
    Math.abs(position.x - spec.x) < spec.w / 2 + 0.8 &&
    Math.abs(position.z - spec.z) < spec.d / 2 + 0.8
  )) return false;
  return reservedPositions.every((reserved) => reserved.distanceTo(position) >= 2.5);
}

function createRandomSpawnPositions(count) {
  const positions = [];
  for (let attempt = 0; positions.length < count && attempt < 1200; attempt += 1) {
    const candidate = new THREE.Vector3(
      THREE.MathUtils.randFloat(-SPAWN_LIMIT, SPAWN_LIMIT),
      0,
      THREE.MathUtils.randFloat(-SPAWN_LIMIT, SPAWN_LIMIT)
    );
    if (isBotSpawnAvailable(candidate, positions)) positions.push(candidate);
  }

  for (let z = -SPAWN_LIMIT; positions.length < count && z <= SPAWN_LIMIT; z += 2.5) {
    for (let x = -SPAWN_LIMIT; positions.length < count && x <= SPAWN_LIMIT; x += 2.5) {
      const candidate = new THREE.Vector3(x, 0, z);
      if (isBotSpawnAvailable(candidate, positions)) positions.push(candidate);
    }
  }
  return positions;
}

function createProjectile(origin, direction, owner, damage, speed, gravity) {
  const mesh = new THREE.Mesh(projectileGeometry, projectileMaterials[owner]);
  mesh.position.copy(origin);
  scene.add(mesh);

  const trailGeometry = new THREE.BufferGeometry();
  const trailPositions = new Float32Array(6);
  trailGeometry.setAttribute("position", new THREE.BufferAttribute(trailPositions, 3));
  const trail = new THREE.Line(trailGeometry, trailMaterials[owner]);
  trail.frustumCulled = false;
  scene.add(trail);

  projectiles.push({
    mesh,
    trail,
    velocity: direction.clone().normalize().multiplyScalar(speed),
    owner,
    damage,
    gravity,
    age: 0
  });
}

function setState(nextState) {
  state = nextState;
  document.body.dataset.state = nextState;
  const messages = {
    menu: ["準備進場", "每回合隨機刷新 5–20 名 BOT 與補給道具。走近即可拾取機關槍或手榴彈，按 G 投擲手榴彈。", "進入訓練場"],
    paused: ["暫停中", "戰場已暫停。準備好後繼續回合。", "繼續遊戲"],
    won: ["回合勝利", "所有對手已被擊敗，做得好。", "再玩一回合"],
    lost: ["回合結束", "這次沒能守住訓練場，再試一次吧。", "重新開始"]
  };
  if (messages[nextState]) {
    overlayTitle.textContent = messages[nextState][0];
    overlayCopy.textContent = messages[nextState][1];
    startButton.innerHTML = `${messages[nextState][2]} <span>→</span>`;
  }
}

function updateHud() {
  healthValue.textContent = String(Math.ceil(health));
  healthBar.style.width = `${Math.max(0, health)}%`;
  healthBar.style.backgroundColor = health <= 30 ? "#ff655b" : "";
  ammoValue.textContent = isReloading ? "…" : String(ammo).padStart(2, "0");
  reserveValue.textContent = String(reserveAmmo).padStart(2, "0");
  weaponName.textContent = weaponSpecs[activeWeapon].name;
  grenadeValue.textContent = String(grenadesCount).padStart(2, "0");
  enemyCount.textContent = String(bots.filter((bot) => bot.alive).length).padStart(2, "0");
  const seconds = Math.max(0, Math.ceil(roundTime));
  timerDisplay.textContent = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

function showNotice(message) {
  notice.textContent = message;
  notice.classList.add("visible");
  noticeTimer = 1.5;
}

function removeProjectile(index) {
  const [projectile] = projectiles.splice(index, 1);
  if (!projectile) return;
  scene.remove(projectile.mesh, projectile.trail);
  projectile.trail.geometry.dispose();
}

function clearProjectiles() {
  while (projectiles.length > 0) removeProjectile(projectiles.length - 1);
}

function createPickupLabel(text, color) {
  const canvas = document.createElement("canvas");
  canvas.width = 192;
  canvas.height = 48;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Unable to create the pickup label canvas.");
  context.fillStyle = "rgba(12, 16, 20, 0.88)";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.strokeStyle = color;
  context.lineWidth = 3;
  context.strokeRect(2, 2, canvas.width - 4, canvas.height - 4);
  context.fillStyle = "#f2f4f4";
  context.font = "bold 22px Segoe UI, sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(text, canvas.width / 2, canvas.height / 2);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    toneMapped: false
  }));
  sprite.position.y = 1.35;
  sprite.scale.set(1.25, 0.31, 1);
  return sprite;
}

function createPickup(type, x, z) {
  const group = new THREE.Group();
  const isMachinegun = type === "machinegun";
  const accentColor = isMachinegun ? 0xc9fa58 : 0xffb44d;
  const accentMaterial = new THREE.MeshStandardMaterial({
    color: accentColor,
    emissive: accentColor,
    emissiveIntensity: 0.35,
    roughness: 0.42
  });
  const darkMaterial = new THREE.MeshStandardMaterial({ color: 0x252c2e, metalness: 0.5, roughness: 0.5 });
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.48, 0.035, 6, 24),
    accentMaterial
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.08;
  group.add(ring);

  if (isMachinegun) {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.13, 0.16), darkMaterial);
    body.position.y = 0.46;
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.34, 8), accentMaterial);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.48, -0.25);
    const magazine = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.24, 0.13), accentMaterial);
    magazine.position.set(0.06, 0.29, 0.04);
    group.add(body, barrel, magazine);
  } else {
    const body = new THREE.Mesh(new THREE.DodecahedronGeometry(0.23, 0), accentMaterial);
    body.position.y = 0.48;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.09, 8), darkMaterial);
    cap.position.y = 0.7;
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.2, 0.06), darkMaterial);
    handle.position.set(0.15, 0.66, 0);
    group.add(body, cap, handle);
  }

  group.add(createPickupLabel(isMachinegun ? "機關槍" : "手榴彈", `#${accentColor.toString(16).padStart(6, "0")}`));
  group.position.set(x, 0, z);
  group.rotation.y = Math.random() * Math.PI * 2;
  group.traverse((part) => {
    if (part.isMesh) {
      part.castShadow = true;
      part.receiveShadow = true;
    }
  });
  scene.add(group);
  pickups.push({ type, group, elapsed: Math.random() * Math.PI * 2, notifiedFull: false });
}

function isPickupPositionAvailable(position) {
  if (Math.hypot(position.x - player.position.x, position.z - player.position.z) < 6) return false;
  if (solidSpecs.some((spec) =>
    Math.abs(position.x - spec.x) < spec.w / 2 + 0.9 &&
    Math.abs(position.z - spec.z) < spec.d / 2 + 0.9
  )) return false;
  if (bots.some((bot) => bot.alive && bot.group.position.distanceTo(position) < 2.5)) return false;
  return pickups.every((pickup) => pickup.group.position.distanceTo(position) >= 2.5);
}

function spawnPickup(type) {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    const position = new THREE.Vector3(
      THREE.MathUtils.randFloat(-SPAWN_LIMIT, SPAWN_LIMIT),
      0,
      THREE.MathUtils.randFloat(-SPAWN_LIMIT, SPAWN_LIMIT)
    );
    if (!isPickupPositionAvailable(position)) continue;
    createPickup(type, position.x, position.z);
    return true;
  }
  return false;
}

function spawnRandomPickup() {
  return spawnPickup(Math.random() < 0.5 ? "machinegun" : "grenade");
}

function removePickup(index) {
  const [pickup] = pickups.splice(index, 1);
  if (!pickup) return;
  scene.remove(pickup.group);
  const geometries = new Set();
  const materials = new Set();
  const textures = new Set();
  pickup.group.traverse((part) => {
    if (part.isSprite) {
      if (part.material.map) textures.add(part.material.map);
      materials.add(part.material);
    } else if (part.isMesh) {
      geometries.add(part.geometry);
      materials.add(part.material);
    }
  });
  for (const texture of textures) texture.dispose();
  for (const material of materials) material.dispose();
  for (const geometry of geometries) geometry.dispose();
}

function clearPickups() {
  while (pickups.length > 0) removePickup(pickups.length - 1);
}

function pickupCapacityAvailable(pickup) {
  if (pickup.type === "grenade") return grenadesCount < MAX_GRENADES;
  return activeWeapon !== "machinegun" || reserveAmmo < 500;
}

function collectPickup(pickup) {
  if (pickup.type === "machinegun") {
    if (activeWeapon !== "machinegun") {
      activeWeapon = "machinegun";
      ammo = weaponSpecs.machinegun.magazineSize;
      reserveAmmo = 200;
      isReloading = false;
      weapon.scale.setScalar(1.18);
      showNotice("已裝備機關槍 · 100 發彈匣 · 400 發/分");
    } else {
      reserveAmmo = Math.min(500, reserveAmmo + 100);
      showNotice("機關槍彈藥 +100");
    }
  } else {
    grenadesCount += 1;
    showNotice(`取得手榴彈 · ${grenadesCount} 枚`);
  }

  removePickup(pickups.indexOf(pickup));
  updateHud();
}

function updatePickups(delta) {
  if (pickups.length < MAX_ACTIVE_PICKUPS) {
    pickupSpawnTimer -= delta;
    if (pickupSpawnTimer <= 0) {
      if (spawnRandomPickup()) pickupSpawnTimer = 8 + Math.random() * 5;
      else pickupSpawnTimer = 3;
    }
  }

  for (let index = pickups.length - 1; index >= 0; index -= 1) {
    const pickup = pickups[index];
    pickup.elapsed += delta;
    pickup.group.position.y = 0.05 + Math.sin(pickup.elapsed * 2.4) * 0.08;
    pickup.group.children[0].rotation.z += delta * 0.8;
    const distance = Math.hypot(
      player.position.x - pickup.group.position.x,
      player.position.z - pickup.group.position.z
    );
    if (distance > 1.35) continue;
    if (pickupCapacityAvailable(pickup)) {
      collectPickup(pickup);
    } else if (!pickup.notifiedFull) {
      pickup.notifiedFull = true;
      showNotice(pickup.type === "grenade" ? "手榴彈已滿" : "機關槍備用彈藥已滿");
    }
  }
}

function createGrenade() {
  const material = new THREE.MeshStandardMaterial({
    color: 0x6f8050,
    metalness: 0.35,
    roughness: 0.48
  });
  const mesh = new THREE.Mesh(new THREE.DodecahedronGeometry(GRENADE_RADIUS, 0), material);
  mesh.castShadow = true;
  scene.add(mesh);
  return mesh;
}

function throwGrenade() {
  if (state !== "playing") return;
  if (grenadesCount <= 0) {
    showNotice("沒有手榴彈 · 靠近場內道具補充");
    return;
  }

  grenadesCount -= 1;
  const direction = camera.getWorldDirection(new THREE.Vector3());
  const origin = camera.position.clone().addScaledVector(direction, 0.8);
  const velocity = direction.multiplyScalar(9);
  velocity.y += 3.6;
  const mesh = createGrenade();
  mesh.position.copy(origin);
  grenades.push({ mesh, velocity, fuse: GRENADE_FUSE, bounces: 0, grounded: false });
  updateHud();
}

function removeGrenade(index) {
  const [grenade] = grenades.splice(index, 1);
  if (!grenade) return;
  scene.remove(grenade.mesh);
  grenade.mesh.geometry.dispose();
  grenade.mesh.material.dispose();
}

function clearGrenades() {
  while (grenades.length > 0) removeGrenade(grenades.length - 1);
}

function createExplosion(position) {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(1, 18, 12),
    new THREE.MeshBasicMaterial({
      color: 0xffa743,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      side: THREE.DoubleSide
    })
  );
  mesh.position.copy(position);
  mesh.scale.setScalar(0.2);
  scene.add(mesh);
  explosions.push({ mesh, elapsed: 0, duration: 0.38 });
}

function clearExplosions() {
  for (const explosion of explosions) {
    scene.remove(explosion.mesh);
    explosion.mesh.geometry.dispose();
    explosion.mesh.material.dispose();
  }
  explosions.length = 0;
}

function updateExplosions(delta) {
  for (let index = explosions.length - 1; index >= 0; index -= 1) {
    const explosion = explosions[index];
    explosion.elapsed += delta;
    const progress = THREE.MathUtils.clamp(explosion.elapsed / explosion.duration, 0, 1);
    explosion.mesh.scale.setScalar(6 * progress);
    explosion.mesh.material.opacity = 0.28 * (1 - progress);
    if (progress >= 1) {
      scene.remove(explosion.mesh);
      explosion.mesh.geometry.dispose();
      explosion.mesh.material.dispose();
      explosions.splice(index, 1);
    }
  }
}

function hasBlastLineOfSight(origin, target) {
  const direction = target.clone().sub(origin);
  const distance = direction.length();
  if (distance <= 0.01) return true;
  raycaster.set(origin, direction.normalize());
  raycaster.far = distance - 0.05;
  return raycaster.intersectObjects([...boundaryMeshes, ...obstacleMeshes], false).length === 0;
}

function detonateGrenade(position) {
  createExplosion(position);
  const explosionOrigin = position.clone().add(new THREE.Vector3(0, 0.08, 0));
  for (const bot of bots) {
    if (!bot.alive) continue;
    const target = bot.group.position.clone().add(new THREE.Vector3(0, 0.9, 0));
    const distance = target.distanceTo(position);
    const damage = distance <= 3 ? 100 : distance <= 5 ? 50 : distance <= 6 ? 30 : 0;
    if (damage > 0 && hasBlastLineOfSight(explosionOrigin, target)) {
      applyBotDamage(bot, damage);
      if (state !== "playing") return;
    }
  }
}

function updateGrenades(delta) {
  for (let index = grenades.length - 1; index >= 0; index -= 1) {
    const grenade = grenades[index];
    if (!grenade.grounded) {
      grenade.velocity.y -= 9.8 * delta;
      const start = grenade.mesh.position.clone();
      const end = start.clone().addScaledVector(grenade.velocity, delta);
      const movement = end.clone().sub(start);
      const distance = movement.length();
      if (distance > 0) {
        raycaster.set(start, movement.normalize());
        raycaster.far = distance;
        const hit = raycaster.intersectObjects([floor, ...boundaryMeshes, ...obstacleMeshes], false)[0];
        if (hit) {
          const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
          grenade.mesh.position.copy(hit.point).addScaledVector(normal, GRENADE_RADIUS);
          if (hit.object === floor || normal.y > 0.65) {
            grenade.grounded = true;
            grenade.velocity.set(0, 0, 0);
          } else {
            grenade.velocity.reflect(normal).multiplyScalar(0.38);
            grenade.bounces += 1;
            if (grenade.bounces >= 3 || grenade.velocity.lengthSq() < 1) {
              grenade.grounded = true;
              grenade.velocity.set(0, 0, 0);
            }
          }
        } else {
          grenade.mesh.position.copy(end);
        }
      }
    }

    grenade.fuse -= delta;
    if (grenade.fuse <= 0) {
      const position = grenade.mesh.position.clone();
      removeGrenade(index);
      detonateGrenade(position);
      if (state !== "playing") return;
    }
  }
}

function removeBots() {
  for (const bot of bots) {
    scene.remove(bot.group);
    bot.mixer.stopAllAction();
    bot.healthBar.texture.dispose();
    bot.healthBar.sprite.material.dispose();
  }
  bots.length = 0;
}

function applyProjectileDamageToBot(bot, hit) {
  const isHeadshot = hit.point.y - bot.group.position.y >= bot.headshotThreshold;
  applyBotDamage(bot, isHeadshot ? 80 : 20);
  hitMarker.classList.add("active");
  hitMarkerTimer = 0.12;
}

function applyBotDamage(bot, damage) {
  bot.health = Math.max(0, bot.health - damage);
  updateBotHealthBar(bot);
  if (bot.health <= 0) {
    bot.alive = false;
    scene.remove(bot.group);
    updateHud();
    if (bots.every((candidate) => !candidate.alive)) endRound(true);
  }
}

function getPlayerHitDistance(start, end) {
  const segment = end.clone().sub(start);
  const lengthSquared = segment.lengthSq();
  if (lengthSquared === 0) return null;
  const playerCenter = player.position.clone();
  playerCenter.y -= 0.55;
  const amount = THREE.MathUtils.clamp(playerCenter.clone().sub(start).dot(segment) / lengthSquared, 0, 1);
  const closestPoint = start.clone().addScaledVector(segment, amount);
  if (closestPoint.distanceTo(playerCenter) > 0.48) return null;
  return amount * Math.sqrt(lengthSquared);
}

function updateProjectiles(delta) {
  for (let index = projectiles.length - 1; index >= 0; index -= 1) {
    const projectile = projectiles[index];
    const start = projectile.mesh.position.clone();
    projectile.velocity.y -= projectile.gravity * delta;
    const end = start.clone().addScaledVector(projectile.velocity, delta);
    const segment = end.clone().sub(start);
    const segmentLength = segment.length();

    if (segmentLength > 0) {
      raycaster.set(start, segment.normalize());
      raycaster.far = segmentLength;
      const targets = projectile.owner === "player"
        ? [floor, ...boundaryMeshes, ...obstacleMeshes, ...bots.filter((bot) => bot.alive).map((bot) => bot.group)]
        : [floor, ...boundaryMeshes, ...obstacleMeshes];
      const hit = raycaster.intersectObjects(targets, true)[0];
      const playerHitDistance = projectile.owner === "enemy" ? getPlayerHitDistance(start, end) : null;

      const trailPositions = projectile.trail.geometry.attributes.position;
      trailPositions.setXYZ(0, start.x, start.y, start.z);
      trailPositions.setXYZ(1, end.x, end.y, end.z);
      trailPositions.needsUpdate = true;

      if (playerHitDistance !== null && (!hit || playerHitDistance <= hit.distance)) {
        removeProjectile(index);
        health = Math.max(0, health - projectile.damage);
        updateHud();
        if (health <= 0) {
          endRound(false);
          return;
        }
        continue;
      }

      if (hit) {
        if (projectile.owner === "player") {
          const bot = bots.find((candidate) =>
            candidate.alive &&
            candidate.group.getObjectById(hit.object.id) !== undefined
          );
          if (bot) applyProjectileDamageToBot(bot, hit);
        }
        removeProjectile(index);
        if (state !== "playing") return;
        continue;
      }
    }

    projectile.mesh.position.copy(end);
    projectile.age += delta;
    if (
      projectile.age > 1.4 ||
      Math.abs(end.x) > ARENA_HALF + 3 ||
      Math.abs(end.z) > ARENA_HALF + 3 ||
      end.y < -1
    ) {
      removeProjectile(index);
    }
  }
}

function resolvePosition(position, radius) {
  const result = position.clone();
  result.x = THREE.MathUtils.clamp(result.x, -PLAYABLE_LIMIT + radius, PLAYABLE_LIMIT - radius);
  result.z = THREE.MathUtils.clamp(result.z, -PLAYABLE_LIMIT + radius, PLAYABLE_LIMIT - radius);

  for (const spec of solidSpecs) {
    const halfWidth = spec.w / 2 + radius;
    const halfDepth = spec.d / 2 + radius;
    if (Math.abs(result.x - spec.x) < halfWidth && Math.abs(result.z - spec.z) < halfDepth) {
      const overlapX = halfWidth - Math.abs(result.x - spec.x);
      const overlapZ = halfDepth - Math.abs(result.z - spec.z);
      if (overlapX < overlapZ) result.x = spec.x + Math.sign(result.x - spec.x || 1) * halfWidth;
      else result.z = spec.z + Math.sign(result.z - spec.z || 1) * halfDepth;
    }
  }
  return result;
}

function movePlayer(delta) {
  const forward = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
  const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  const movement = new THREE.Vector3();
  if (keys.has("KeyW")) movement.add(forward);
  if (keys.has("KeyS")) movement.sub(forward);
  if (keys.has("KeyD")) movement.add(right);
  if (keys.has("KeyA")) movement.sub(right);
  if (movement.lengthSq() === 0) return;
  movement.normalize().multiplyScalar(player.speed * delta);
  const next = player.position.clone().add(movement);
  const resolved = resolvePosition(next, player.radius);
  if (Math.abs(resolved.x - next.x) > 0.001) resolved.x = player.position.x;
  if (Math.abs(resolved.z - next.z) > 0.001) resolved.z = player.position.z;
  player.position.copy(resolvePosition(resolved, player.radius));
  camera.position.copy(player.position);
}

function moveBots(delta) {
  const playerGround = new THREE.Vector3(player.position.x, 0, player.position.z);
  for (const bot of bots) {
    if (!bot.alive) continue;
    bot.mixer.update(delta);
    const position = bot.group.position;
    const toPlayer = playerGround.clone().sub(position);
    const distance = toPlayer.length();
    if (distance > 4.8) {
      const direction = toPlayer.normalize();
      const next = position.clone().addScaledVector(direction, 2.1 * delta);
      const resolved = resolvePosition(next, 0.42);
      if (Math.abs(resolved.x - next.x) > 0.01 || Math.abs(resolved.z - next.z) > 0.01) {
        bot.strafeTimer -= delta;
        if (bot.strafeTimer <= 0) {
          bot.strafeDirection *= -1;
          bot.strafeTimer = 1.2;
        }
        const side = new THREE.Vector3(-direction.z, 0, direction.x).multiplyScalar(bot.strafeDirection * 1.7 * delta);
        position.copy(resolvePosition(position.clone().add(side), 0.42));
      } else {
        position.copy(resolved);
      }
    } else {
      bot.strafeTimer -= delta;
      if (bot.strafeTimer <= 0) {
        bot.strafeDirection *= -1;
        bot.strafeTimer = 1.4;
      }
      const side = new THREE.Vector3(-toPlayer.z, 0, toPlayer.x).normalize()
        .multiplyScalar(bot.strafeDirection * 1.3 * delta);
      position.copy(resolvePosition(position.clone().add(side), 0.42));
    }

    bot.group.rotation.y = Math.atan2(position.x - player.position.x, position.z - player.position.z);
    bot.shotCooldown -= delta;
    if (distance < 16 && bot.shotCooldown <= 0 && hasLineOfSight(bot)) {
      const origin = position.clone().add(new THREE.Vector3(0, 1.12, 0));
      const target = player.position.clone().add(new THREE.Vector3(0, -0.55, 0));
      const direction = target.sub(origin);
      direction.x += (Math.random() - 0.5) * 0.07;
      direction.y += (Math.random() - 0.5) * 0.045;
      direction.z += (Math.random() - 0.5) * 0.07;
      createProjectile(origin, direction, "enemy", 4, 48, 2.5);
      bot.walkAction.crossFadeTo(bot.shootAction, 0.12, false);
      bot.shootAction.reset().play();
      bot.shotCooldown = 2.4 + Math.random() * 1.5;
    }
  }
}

function hasLineOfSight(bot) {
  const origin = bot.group.position.clone().add(new THREE.Vector3(0, 1.3, 0));
  const target = player.position.clone().add(new THREE.Vector3(0, -0.2, 0));
  const direction = target.sub(origin);
  const distance = direction.length();
  raycaster.set(origin, direction.normalize());
  raycaster.far = distance;
  return raycaster.intersectObjects(obstacleMeshes, false).length === 0;
}

function shoot() {
  if (state !== "playing" || isReloading || performance.now() < nextShotAt) return;
  if (ammo <= 0) {
    showNotice("彈匣已空 · 按 R 重新裝填");
    nextShotAt = performance.now() + 350;
    return;
  }
  const weaponSpec = weaponSpecs[activeWeapon];
  ammo -= 1;
  nextShotAt = performance.now() + weaponSpec.fireInterval;
  updateHud();

  const direction = camera.getWorldDirection(new THREE.Vector3());
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
  const origin = camera.position.clone()
    .addScaledVector(direction, 0.85)
    .addScaledVector(right, 0.22);
  origin.y -= 0.2;
  createProjectile(origin, direction, "player", 34, 72, 3.2);
}

function reload() {
  const magazineSize = weaponSpecs[activeWeapon].magazineSize;
  if (state !== "playing" || isReloading || ammo === magazineSize || reserveAmmo === 0) return;
  isReloading = true;
  reloadTimer = weaponSpecs[activeWeapon].reloadDuration;
  updateHud();
}

function resetRound() {
  clearProjectiles();
  clearGrenades();
  clearPickups();
  clearExplosions();
  removeBots();
  player.position.set(0, 1.65, 24);
  camera.position.copy(player.position);
  const botCount = 5 + Math.floor(Math.random() * 16);
  createRandomSpawnPositions(botCount).forEach((point, index) => createBot(point.x, point.z, index));
  health = 100;
  ammo = 30;
  reserveAmmo = 90;
  activeWeapon = "rifle";
  weapon.scale.setScalar(1);
  grenadesCount = 1;
  roundTime = 90;
  isReloading = false;
  reloadTimer = 0;
  spawnPickup("machinegun");
  spawnPickup("grenade");
  spawnRandomPickup();
  pickupSpawnTimer = 6 + Math.random() * 4;
  yaw = 0;
  pitch = 0;
  camera.rotation.set(0, 0, 0);
  updateHud();
}

function endRound(won) {
  if (state !== "playing") return;
  isFiring = false;
  clearProjectiles();
  clearGrenades();
  if (document.pointerLockElement) document.exitPointerLock();
  setState(won ? "won" : "lost");
}

function showPointerLockFailure() {
  overlayCopy.textContent = "瀏覽器拒絕滑鼠控制，請使用桌面瀏覽器並允許此頁面鎖定滑鼠。";
}

function beginRound() {
  if (state === "won" || state === "lost") resetRound();
  try {
    const lockRequest = renderer.domElement.requestPointerLock();
    if (lockRequest && typeof lockRequest.catch === "function") {
      lockRequest.catch(showPointerLockFailure);
    }
  } catch {
    showPointerLockFailure();
  }
}

startButton.addEventListener("click", beginRound);

document.addEventListener("pointerlockchange", () => {
  if (document.pointerLockElement === renderer.domElement) {
    setState("playing");
  } else if (state === "playing") {
    isFiring = false;
    keys.clear();
    setState("paused");
  }
});

document.addEventListener("pointerlockerror", () => {
  showPointerLockFailure();
});

document.addEventListener("mousemove", (event) => {
  if (state !== "playing" || document.pointerLockElement !== renderer.domElement) return;
  yaw -= event.movementX * 0.0022;
  pitch -= event.movementY * 0.0022;
  pitch = THREE.MathUtils.clamp(pitch, -1.35, 1.35);
  camera.rotation.set(pitch, yaw, 0);
});

document.addEventListener("keydown", (event) => {
  if (state === "playing") keys.add(event.code);
  if (event.code === "KeyR") reload();
  if (event.code === "KeyG" && !event.repeat) throwGrenade();
  if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.code)) event.preventDefault();
});

document.addEventListener("keyup", (event) => keys.delete(event.code));
document.addEventListener("mousedown", (event) => {
  if (event.button === 0 && state === "playing") {
    isFiring = true;
    shoot();
  }
});
document.addEventListener("mouseup", (event) => {
  if (event.button === 0) isFiring = false;
});
document.addEventListener("contextmenu", (event) => event.preventDefault());
window.addEventListener("blur", () => keys.clear());

function update(delta) {
  if (state !== "playing") return;
  movePlayer(delta);
  updatePickups(delta);
  moveBots(delta);
  if (state !== "playing") return;
  updateProjectiles(delta);
  if (state !== "playing") return;
  updateGrenades(delta);
  if (state !== "playing") return;
  updateExplosions(delta);
  if (isFiring) shoot();
  if (isReloading) {
    reloadTimer -= delta;
    if (reloadTimer <= 0) {
      const needed = weaponSpecs[activeWeapon].magazineSize - ammo;
      const loaded = Math.min(needed, reserveAmmo);
      ammo += loaded;
      reserveAmmo -= loaded;
      isReloading = false;
      updateHud();
    }
  }
  roundTime -= delta;
  if (roundTime <= 0) {
    roundTime = 0;
    updateHud();
    endRound(false);
  } else {
    updateHud();
  }
  noticeTimer -= delta;
  if (noticeTimer <= 0) notice.classList.remove("visible");
  hitMarkerTimer -= delta;
  if (hitMarkerTimer <= 0) hitMarker.classList.remove("active");
}

function animate() {
  requestAnimationFrame(animate);
  const delta = Math.min(clock.getDelta(), 0.05);
  update(delta);
  renderer.render(scene, camera);
}

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

startButton.disabled = true;
startButton.textContent = "載入場景中…";
loadPrototypeKit().then(() => {
  buildEnvironment();
  resetRound();
  startButton.disabled = false;
  startButton.innerHTML = "進入訓練場 <span>→</span>";
  animate();
}).catch((error) => {
  overlayTitle.textContent = "場景載入失敗";
  overlayCopy.textContent = "請確認 kenney_prototype-kit 與 ass 資料夾素材完整，並重新整理頁面。";
  startButton.textContent = "無法載入場景";
  console.error("Failed to load game assets.", error);
});
