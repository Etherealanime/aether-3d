import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { MODES, SPACES } from './modes.js';
import {
  ORB_VERTEX,
  ORB_FRAGMENT,
  BG_VERTEX,
  BG_FRAGMENT,
  AURA_VERTEX,
  AURA_FRAGMENT,
  PARTICLE_VERTEX,
  PARTICLE_FRAGMENT,
} from './shaders.js';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createExperience({ canvas, onReady, onFallback } = {}) {
  const reduceMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const finePointerQuery = window.matchMedia('(pointer: fine)');
  let reduced = reduceMotionQuery.matches;
  let finePointer = finePointerQuery.matches;
  const motionScale = () => (reduced ? 0.28 : 1);

  let width = Math.max(1, canvas.clientWidth || window.innerWidth);
  let height = Math.max(1, canvas.clientHeight || window.innerHeight);
  const compact = Math.min(width, height) < 600 || width < 900;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      stencil: false,
      powerPreference: 'high-performance',
    });
  } catch (error) {
    if (onFallback) onFallback(error);
    throw error;
  }

  renderer.setClearColor(0x04060b, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 80);
  camera.position.set(0, 0, 7.5);

  // Image-based lighting for the chrome rings and satellites.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new RoomEnvironment();
  const envTarget = pmrem.fromScene(envScene, 0.035);
  scene.environment = envTarget.texture;
  if (typeof envScene.dispose === 'function') envScene.dispose();
  pmrem.dispose();

  // Coloured point lights give the metal parts a hint of each mood.
  const lightA = new THREE.PointLight(0xffffff, 34, 20, 2);
  lightA.position.set(3.6, 2.4, 3.4);
  scene.add(lightA);

  const lightB = new THREE.PointLight(0xffffff, 26, 20, 2);
  lightB.position.set(-3.8, -2.2, 2.4);
  scene.add(lightB);

  const keyLight = new THREE.DirectionalLight(0xffffff, 0.7);
  keyLight.position.set(-3.5, 4.5, 5);
  scene.add(keyLight);

  // ---------------------------------------------------------------------------
  // Backdrop
  // ---------------------------------------------------------------------------
  const bgUniforms = {
    uFocus: { value: new THREE.Vector2(0.68, 0.5) },
    uAspect: { value: width / height },
    uTime: { value: 0 },
    uEnergy: { value: 0 },
    uBgInk: { value: new THREE.Color('#04060b') },
    uBgA: { value: new THREE.Color('#0d3444') },
    uBgB: { value: new THREE.Color('#2a1b66') },
  };
  const bgMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      uniforms: bgUniforms,
      vertexShader: BG_VERTEX,
      fragmentShader: BG_FRAGMENT,
      depthTest: false,
      depthWrite: false,
    })
  );
  bgMesh.frustumCulled = false;
  bgMesh.renderOrder = -1000;
  scene.add(bgMesh);

  // ---------------------------------------------------------------------------
  // Sculpture
  // ---------------------------------------------------------------------------
  const orbRoot = new THREE.Group();
  scene.add(orbRoot);
  const orbTilt = new THREE.Group();
  orbRoot.add(orbTilt);

  const orbUniforms = {
    uTime: { value: 0 },
    uEnergy: { value: 0 },
    uBass: { value: 0 },
    uAmp: { value: 0.078 },
    uColorA: { value: new THREE.Color('#7ce7ff') },
    uColorB: { value: new THREE.Color('#6c63ff') },
    uColorC: { value: new THREE.Color('#d7ff5e') },
    uColorD: { value: new THREE.Color('#ff6fb5') },
  };

  const coreGeometry = new THREE.SphereGeometry(1, compact ? 108 : 148, compact ? 76 : 104);
  const coreMesh = new THREE.Mesh(
    coreGeometry,
    new THREE.ShaderMaterial({
      uniforms: orbUniforms,
      vertexShader: ORB_VERTEX,
      fragmentShader: ORB_FRAGMENT,
    })
  );
  coreMesh.frustumCulled = false;
  orbTilt.add(coreMesh);

  // Soft swirling aura behind the sculpture.
  const auraUniforms = {
    uTime: { value: 0 },
    uEnergy: { value: 0 },
    uAuraA: { value: new THREE.Color('#20c8ff') },
    uAuraB: { value: new THREE.Color('#6b4bff') },
  };
  const auraMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(7.6, 7.6),
    new THREE.ShaderMaterial({
      uniforms: auraUniforms,
      vertexShader: AURA_VERTEX,
      fragmentShader: AURA_FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  auraMesh.position.z = -1.65;
  auraMesh.renderOrder = 1;
  orbRoot.add(auraMesh);

  // Materials for the rings and orbiters.
  const chromeRingMat = new THREE.MeshPhysicalMaterial({
    color: 0xdffcff,
    metalness: 1,
    roughness: 0.12,
    envMapIntensity: 2.35,
    clearcoat: 1,
    clearcoatRoughness: 0.06,
  });
  const chromeRingBMat = new THREE.MeshPhysicalMaterial({
    color: 0xa99aff,
    metalness: 1,
    roughness: 0.2,
    envMapIntensity: 2.65,
  });
  const chromeWhiteMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    metalness: 1,
    roughness: 0.07,
    envMapIntensity: 2.7,
  });
  const chromeAccentAMat = new THREE.MeshPhysicalMaterial({
    color: 0x7ce7ff,
    metalness: 1,
    roughness: 0.16,
    envMapIntensity: 2.5,
  });
  const chromeAccentBMat = new THREE.MeshPhysicalMaterial({
    color: 0xd7ff5e,
    metalness: 1,
    roughness: 0.2,
    envMapIntensity: 2.45,
  });
  const accentSatMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const neonRingMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const beadAccentMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const beadOrbCMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const fragAccentMat = new THREE.LineBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.58,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const fragLightMat = new THREE.LineBasicMaterial({
    color: 0xdde8ff,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  // ---------------------------------------------------------------------------
  // Rings
  // ---------------------------------------------------------------------------
  const ringsGroup = new THREE.Group();
  orbTilt.add(ringsGroup);
  const rings = [];
  const beadGeometry = new THREE.SphereGeometry(1, 20, 14);

  function addRing({ radius, tube, material, tilt, speed, beads = [], phase = 0 }) {
    const pivot = new THREE.Group();
    pivot.rotation.set(tilt[0], tilt[1], tilt[2]);
    const spinner = new THREE.Group();
    pivot.add(spinner);
    ringsGroup.add(pivot);

    const mesh = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 14, 256), material);
    spinner.add(mesh);

    beads.forEach(({ angle, size, material: beadMaterial }) => {
      const bead = new THREE.Mesh(beadGeometry, beadMaterial);
      bead.position.set(Math.cos(angle) * radius, Math.sin(angle) * radius, 0);
      bead.scale.setScalar(size);
      spinner.add(bead);
    });

    rings.push({
      pivot,
      spinner,
      speed,
      phase,
      baseRotY: tilt[1],
    });
  }

  addRing({
    radius: 2.06,
    tube: 0.014,
    material: chromeRingMat,
    tilt: [1.12, 0.08, 0.2],
    speed: 0.2,
    phase: 0.4,
    beads: [
      { angle: 0.65, size: 0.064, material: beadAccentMat },
      { angle: 3.55, size: 0.036, material: chromeWhiteMat },
    ],
  });
  addRing({
    radius: 2.4,
    tube: 0.011,
    material: chromeRingBMat,
    tilt: [-0.94, 0.3, 0.72],
    speed: -0.145,
    phase: 2.1,
    beads: [
      { angle: 2.25, size: 0.054, material: beadOrbCMat },
      { angle: 5.3, size: 0.036, material: beadAccentMat },
    ],
  });
  addRing({
    radius: 1.9,
    tube: 0.0065,
    material: neonRingMat,
    tilt: [0.44, 1.02, -0.24],
    speed: 0.31,
    phase: 4.2,
    beads: [{ angle: 1.35, size: 0.038, material: beadOrbCMat }],
  });

  // ---------------------------------------------------------------------------
  // Orbiters
  // ---------------------------------------------------------------------------
  const satellitesGroup = new THREE.Group();
  orbTilt.add(satellitesGroup);
  const satellites = [];

  function addSatellite({ geometry, material, orbit, tilt, speed, phase = 0, bob = 0.06, selfX = 0.5, selfY = 0.35 }) {
    const pivot = new THREE.Group();
    pivot.rotation.set(tilt[0], tilt[1], tilt[2]);
    const spinner = new THREE.Group();
    spinner.rotation.z = phase;
    pivot.add(spinner);
    satellitesGroup.add(pivot);

    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(orbit, 0, 0);
    spinner.add(mesh);

    satellites.push({ pivot, spinner, mesh, speed, phase, bob, selfX, selfY });
  }

  addSatellite({
    geometry: new THREE.SphereGeometry(0.15, 32, 24),
    material: chromeWhiteMat,
    orbit: 2.74,
    tilt: [0.5, 0.05, 0.42],
    speed: 0.25,
    phase: 0.5,
    bob: 0.07,
    selfX: 0.25,
    selfY: 0.2,
  });
  addSatellite({
    geometry: new THREE.OctahedronGeometry(0.15, 0),
    material: chromeAccentAMat,
    orbit: 2.3,
    tilt: [-0.66, 0.26, -0.46],
    speed: -0.34,
    phase: 1.7,
    bob: 0.05,
    selfX: 0.75,
    selfY: -0.5,
  });
  addSatellite({
    geometry: new THREE.TorusKnotGeometry(0.115, 0.038, 80, 12, 2, 3),
    material: chromeWhiteMat,
    orbit: 3.06,
    tilt: [0.96, 0.1, 0.62],
    speed: 0.17,
    phase: 3.1,
    bob: 0.06,
    selfX: 0.6,
    selfY: 0.9,
  });
  addSatellite({
    geometry: new THREE.IcosahedronGeometry(0.12, 0),
    material: chromeAccentBMat,
    orbit: 3.2,
    tilt: [-0.38, 0.52, 0.84],
    speed: -0.21,
    phase: 4.5,
    bob: 0.05,
    selfX: 0.5,
    selfY: -0.45,
  });
  addSatellite({
    geometry: new THREE.SphereGeometry(0.068, 24, 18),
    material: accentSatMat,
    orbit: 2.54,
    tilt: [1.22, 0.16, 0.2],
    speed: 0.37,
    phase: 5.3,
    bob: 0.04,
    selfX: 0,
    selfY: 0,
  });

  // ---------------------------------------------------------------------------
  // Floating wire fragments
  // ---------------------------------------------------------------------------
  const fragmentsGroup = new THREE.Group();
  orbRoot.add(fragmentsGroup);
  const fragments = [];
  const fragmentRand = mulberry32(41723);
  const fragmentGeometry = new THREE.EdgesGeometry(new THREE.OctahedronGeometry(0.11, 0));
  const fragmentCount = compact ? 9 : 13;

  for (let i = 0; i < fragmentCount; i += 1) {
    const material = i % 3 === 0 ? fragAccentMat : fragLightMat;
    const lines = new THREE.LineSegments(fragmentGeometry, material);
    const theta = fragmentRand() * Math.PI * 2;
    const radius = 2.7 + fragmentRand() * 1.45;
    const y = (fragmentRand() - 0.5) * 3.6;
    const z = -1.9 + fragmentRand() * 2.8;
    lines.position.set(Math.cos(theta) * radius, y, z);
    const stretch = 1.1 + fragmentRand() * 1.7;
    lines.scale.set(0.9 + fragmentRand() * 0.8, stretch, 0.9 + fragmentRand() * 0.5);
    lines.rotation.set(fragmentRand() * 6, fragmentRand() * 6, fragmentRand() * 6);
    fragmentsGroup.add(lines);
    fragments.push({
      mesh: lines,
      baseY: y,
      phase: fragmentRand() * Math.PI * 2,
      speedX: (fragmentRand() - 0.5) * 0.26,
      speedY: (fragmentRand() - 0.5) * 0.3,
      speedZ: (fragmentRand() - 0.5) * 0.2,
      bobAmp: 0.1 + fragmentRand() * 0.12,
    });
  }

  // ---------------------------------------------------------------------------
  // Star dust
  // ---------------------------------------------------------------------------
  const particleCount = compact ? 640 : 980;
  const particlePositions = new Float32Array(particleCount * 3);
  const particleSizes = new Float32Array(particleCount);
  const particlePhases = new Float32Array(particleCount);
  const particleMixes = new Float32Array(particleCount);
  const particleRand = mulberry32(90210);

  for (let i = 0; i < particleCount; i += 1) {
    const u = particleRand() * 2 - 1;
    const angle = particleRand() * Math.PI * 2;
    const ring = Math.sqrt(1 - u * u);
    const radius = 2.8 + Math.pow(particleRand(), 0.72) * 4.3;
    particlePositions[i * 3] = Math.cos(angle) * ring * radius * 1.05;
    particlePositions[i * 3 + 1] = u * radius * 0.72;
    particlePositions[i * 3 + 2] = Math.sin(angle) * ring * radius * 0.82 - 0.4;
    particleSizes[i] = 1.15 + Math.pow(particleRand(), 3.2) * 4.4;
    particlePhases[i] = particleRand() * Math.PI * 2;
    particleMixes[i] = particleRand();
  }

  const particleGeometry = new THREE.BufferGeometry();
  particleGeometry.setAttribute('position', new THREE.BufferAttribute(particlePositions, 3));
  particleGeometry.setAttribute('aSize', new THREE.BufferAttribute(particleSizes, 1));
  particleGeometry.setAttribute('aPhase', new THREE.BufferAttribute(particlePhases, 1));
  particleGeometry.setAttribute('aMix', new THREE.BufferAttribute(particleMixes, 1));

  const particleUniforms = {
    uTime: { value: 0 },
    uPointScale: { value: 1 },
    uEnergy: { value: 0 },
    uColorA: { value: new THREE.Color('#c4f7ff') },
    uColorB: { value: new THREE.Color('#d7ff5e') },
    uColorC: { value: new THREE.Color('#9d8cff') },
  };
  const particles = new THREE.Points(
    particleGeometry,
    new THREE.ShaderMaterial({
      uniforms: particleUniforms,
      vertexShader: PARTICLE_VERTEX,
      fragmentShader: PARTICLE_FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  particles.frustumCulled = false;
  particles.renderOrder = 2;
  orbRoot.add(particles);

  // ---------------------------------------------------------------------------
  // Post-processing
  // ---------------------------------------------------------------------------
  const composer = new EffectComposer(renderer);
  composer.renderTarget1.samples = compact ? 0 : 2;
  composer.renderTarget2.samples = compact ? 0 : 2;
  composer.addPass(new RenderPass(scene, camera));
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.24, 0.56, 0.88);
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());

  // ---------------------------------------------------------------------------
  // Palette transitions
  // ---------------------------------------------------------------------------
  const bindings = [];
  const tempColor = new THREE.Color();

  function register(resolve, apply, hdr = 1) {
    bindings.push({
      resolve,
      apply,
      hdr,
      current: new THREE.Color('#ffffff'),
      target: new THREE.Color('#ffffff'),
      first: true,
    });
  }

  register((m) => m.shader.bgInk, (c) => bgUniforms.uBgInk.value.copy(c));
  register((m) => m.shader.bgA, (c) => bgUniforms.uBgA.value.copy(c));
  register((m) => m.shader.bgB, (c) => bgUniforms.uBgB.value.copy(c));
  register((m) => m.shader.auraA, (c) => auraUniforms.uAuraA.value.copy(c));
  register((m) => m.shader.auraB, (c) => auraUniforms.uAuraB.value.copy(c));
  register(
    (m) => m.shader.orbA,
    (c) => {
      orbUniforms.uColorA.value.copy(c);
      chromeAccentAMat.color.copy(c);
      lightA.color.copy(c);
    }
  );
  register((m) => m.shader.orbB, (c) => orbUniforms.uColorB.value.copy(c));
  register((m) => m.shader.orbC, (c) => orbUniforms.uColorC.value.copy(c));
  register((m) => m.shader.orbD, (c) => orbUniforms.uColorD.value.copy(c));
  register(
    (m) => m.shader.ring,
    (c) => {
      chromeRingMat.color.copy(c);
      chromeWhiteMat.color.copy(c);
    }
  );
  register((m) => m.shader.ringB, (c) => chromeRingBMat.color.copy(c));
  register((m) => m.shader.orbC, (c) => chromeAccentBMat.color.copy(c));
  register((m) => m.css.accent, (c) => neonRingMat.color.copy(c), 1.5);
  register((m) => m.css.accent, (c) => beadAccentMat.color.copy(c), 2.0);
  register((m) => m.css.accent, (c) => accentSatMat.color.copy(c), 1.7);
  register((m) => m.css.accent, (c) => fragAccentMat.color.copy(c), 1.15);
  register((m) => m.shader.orbC, (c) => beadOrbCMat.color.copy(c), 1.72);
  register((m) => m.css.accent2, (c) => lightB.color.copy(c));
  register((m) => m.css.accent2, (c) => fragLightMat.color.copy(c), 0.72);
  register((m) => m.shader.particles[0], (c) => particleUniforms.uColorA.value.copy(c));
  register((m) => m.shader.particles[1], (c) => particleUniforms.uColorB.value.copy(c));
  register((m) => m.shader.particles[2], (c) => particleUniforms.uColorC.value.copy(c));

  let bloomTarget = 0.24;
  let ampTarget = 0.078;

  // Active visual room. `deepfield` follows the mood palette; other spaces impose their own.
  let activeSpace = 'deepfield';
  let paletteTheme = MODES.lucid;
  const spaceState = { ringSpeed: 1, fragScale: 1, auraScale: 1 };
  const spaceTarget = { ringSpeed: 1, fragScale: 1, auraScale: 1 };

  function retargetPalette(immediate = false) {
    bindings.forEach((binding) => {
      binding.target.set(binding.resolve(paletteTheme));
      if (immediate || binding.first) {
        binding.current.copy(binding.target);
        binding.first = false;
        tempColor.copy(binding.current).multiplyScalar(binding.hdr);
        binding.apply(tempColor);
      }
    });
    bloomTarget = paletteTheme.shader.bloom;
    if (immediate) bloomPass.strength = bloomTarget;
  }

  function applyMode(modeKey, immediate = false) {
    const mode = MODES[modeKey];
    if (!mode) return;
    ampTarget = mode.id === 'solar' ? 0.09 : mode.id === 'velvet' ? 0.072 : 0.078;
    if (activeSpace === 'deepfield') paletteTheme = mode;
    retargetPalette(immediate);
    if (immediate) orbUniforms.uAmp.value = ampTarget;
  }

  function applySpace(spaceKey, immediate = false) {
    const space = SPACES[spaceKey];
    if (!space) return;
    activeSpace = spaceKey;
    paletteTheme = spaceKey === 'deepfield' ? MODES[activeMode] : space;
    retargetPalette(immediate);
    spaceTarget.ringSpeed = space.ringSpeed;
    spaceTarget.fragScale = space.fragScale;
    spaceTarget.auraScale = space.auraScale;
    if (immediate) Object.assign(spaceState, spaceTarget);
  }

  // ---------------------------------------------------------------------------
  // State
  // ---------------------------------------------------------------------------
  const pose = { x: 2.05, y: 0.04, scale: 1 };
  const poseTarget = { x: 2.05, y: 0.04, scale: 1 };
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  const smooth = { bass: 0, mid: 0, treble: 0, energy: 0 };
  const drag = {
    active: false,
    targetX: 0,
    targetY: 0,
    currentX: 0,
    currentY: 0,
    spin: 0,
    lastDx: 0,
    lastDy: 0,
    lastX: 0,
    lastY: 0,
  };
  let getLevels = () => null;
  let activeMode = 'lucid';
  let elapsed = 0;
  let raf = 0;
  let lastFrame = performance.now();
  let firstFrameRendered = false;
  let readyFired = false;
  let dprScale = 1;
  let perfFrames = 0;
  let perfTime = 0;
  let perfCooldown = 1.6;
  const focusVector = new THREE.Vector3();

  function targetDpr() {
    const rawDpr = window.devicePixelRatio || 1;
    const maxDpr = width < 900 ? 1.3 : 1.55;
    return Math.max(0.65, Math.min(rawDpr, maxDpr) * dprScale);
  }

  function resize() {
    width = Math.max(1, canvas.clientWidth || window.innerWidth);
    height = Math.max(1, canvas.clientHeight || window.innerHeight);
    const dpr = targetDpr();
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    composer.setPixelRatio(dpr);
    composer.setSize(width, height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    bgUniforms.uAspect.value = camera.aspect;
    particleUniforms.uPointScale.value = dpr * clamp(height / 900, 0.72, 1.32);
    focusVector.set(orbRoot.position.x, orbRoot.position.y, 0).project(camera);
    bgUniforms.uFocus.value.set(focusVector.x * 0.5 + 0.5, focusVector.y * 0.5 + 0.5);
  }

  // ---------------------------------------------------------------------------
  // Events
  // ---------------------------------------------------------------------------
  const interactiveSelector = 'a, button, input, select, textarea, label, [data-no-drag]';

  function onPointerMove(event) {
    if (event.pointerType === 'touch') return;
    pointer.tx = clamp((event.clientX / window.innerWidth) * 2 - 1, -1, 1);
    pointer.ty = clamp((event.clientY / window.innerHeight) * 2 - 1, -1, 1);

    if (!drag.active) return;
    const dx = event.clientX - drag.lastX;
    const dy = event.clientY - drag.lastY;
    drag.lastX = event.clientX;
    drag.lastY = event.clientY;
    drag.lastDx = dx;
    drag.lastDy = dy;
    drag.targetX += dx * 0.0065;
    drag.targetY = clamp(drag.targetY + dy * 0.0045, -0.9, 0.9);
  }

  function onPointerDown(event) {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    const target = event.target;
    if (target instanceof Element && target.closest(interactiveSelector)) return;
    drag.active = true;
    drag.lastX = event.clientX;
    drag.lastY = event.clientY;
    drag.lastDx = 0;
    drag.lastDy = 0;
    drag.spin = 0;
    document.documentElement.classList.add('is-dragging');
  }

  function releaseDrag() {
    if (!drag.active) return;
    drag.active = false;
    drag.spin = clamp(drag.lastDx * 0.17, -2.8, 2.8);
    drag.targetY = clamp(drag.targetY, -0.9, 0.9);
    document.documentElement.classList.remove('is-dragging');
  }

  function onDoubleClick(event) {
    const target = event.target;
    if (target instanceof Element && target.closest(interactiveSelector)) return;
    drag.targetX = 0;
    drag.targetY = 0;
    drag.spin = 0;
  }

  function onPointerLeave() {
    pointer.tx = 0;
    pointer.ty = 0;
  }

  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('pointerdown', onPointerDown, { passive: true });
  window.addEventListener('pointerup', releaseDrag, { passive: true });
  window.addEventListener('pointercancel', releaseDrag, { passive: true });
  window.addEventListener('blur', releaseDrag);
  window.addEventListener('dblclick', onDoubleClick, { passive: true });
  document.documentElement.addEventListener('pointerleave', onPointerLeave, { passive: true });
  window.addEventListener('resize', resize, { passive: true });

  const onReduceChange = (event) => {
    reduced = event.matches;
  };
  const onFineChange = (event) => {
    finePointer = event.matches;
    pointer.tx = 0;
    pointer.ty = 0;
  };
  if (reduceMotionQuery.addEventListener) reduceMotionQuery.addEventListener('change', onReduceChange);
  if (finePointerQuery.addEventListener) finePointerQuery.addEventListener('change', onFineChange);

  // ---------------------------------------------------------------------------
  // Animation loop
  // ---------------------------------------------------------------------------
  function update(dt, rawDt) {
    const scale = motionScale();
    const step = dt * scale;
    elapsed += step;

    // Audio analysis, eased so the sculpture breathes instead of twitching.
    const raw = getLevels();
    const audioK = 1 - Math.exp(-dt * 7.5);
    smooth.bass += ((raw ? raw.bass : 0) - smooth.bass) * audioK;
    smooth.mid += ((raw ? raw.mid : 0) - smooth.mid) * audioK;
    smooth.treble += ((raw ? raw.treble : 0) - smooth.treble) * audioK;
    smooth.energy += ((raw ? raw.energy : 0) - smooth.energy) * audioK;
    const energy = smooth.energy;
    const bass = smooth.bass;

    // Colours.
    const paletteK = 1 - Math.exp(-dt * 2.6);
    for (let i = 0; i < bindings.length; i += 1) {
      const binding = bindings[i];
      binding.current.lerp(binding.target, paletteK);
      tempColor.copy(binding.current).multiplyScalar(binding.hdr);
      binding.apply(tempColor);
    }
    bloomPass.strength += (bloomTarget - bloomPass.strength) * paletteK;

    // Space atmosphere eases in: ring tempo, fragment scale, halo size.
    const spaceK = 1 - Math.exp(-dt * 2.2);
    spaceState.ringSpeed += (spaceTarget.ringSpeed - spaceState.ringSpeed) * spaceK;
    spaceState.fragScale += (spaceTarget.fragScale - spaceState.fragScale) * spaceK;
    spaceState.auraScale += (spaceTarget.auraScale - spaceState.auraScale) * spaceK;
    fragmentsGroup.scale.setScalar(spaceState.fragScale);
    auraMesh.scale.setScalar(spaceState.auraScale);

    // Pointer + drag easing.
    const pointerK = 1 - Math.exp(-dt * 4.6);
    pointer.x += (pointer.tx - pointer.x) * pointerK;
    pointer.y += (pointer.ty - pointer.y) * pointerK;

    if (!drag.active) {
      drag.targetX += drag.spin * dt;
      drag.spin *= Math.exp(-dt * 2.5);
      drag.targetY += (0 - drag.targetY) * (1 - Math.exp(-dt * 0.9));
    }
    const dragK = 1 - Math.exp(-dt * (drag.active ? 13 : 3.4));
    drag.currentX += (drag.targetX - drag.currentX) * dragK;
    drag.currentY += (drag.targetY - drag.currentY) * dragK;

    // Pose docking.
    const poseK = 1 - Math.exp(-dt * 3.0);
    pose.x += (poseTarget.x - pose.x) * poseK;
    pose.y += (poseTarget.y - pose.y) * poseK;
    pose.scale += (poseTarget.scale - pose.scale) * poseK;

    const swayX = finePointer ? pointer.x : Math.sin(elapsed * 0.32) * 0.55;
    const swayY = finePointer ? pointer.y : Math.cos(elapsed * 0.27) * 0.34;
    orbRoot.position.x = pose.x + swayX * 0.19 + Math.sin(elapsed * 0.21) * 0.04;
    orbRoot.position.y = pose.y - swayY * 0.15 + Math.sin(elapsed * 0.47) * 0.045;
    const sc = pose.scale * (1 + bass * 0.035 + energy * 0.03);
    orbRoot.scale.setScalar(sc);

    const targetRotY = Math.sin(elapsed * 0.14) * 0.1 + swayX * 0.33 + drag.currentX;
    const targetRotX = swayY * 0.2 + drag.currentY;
    const rotK = 1 - Math.exp(-dt * 5);
    orbTilt.rotation.y += (targetRotY - orbTilt.rotation.y) * rotK;
    orbTilt.rotation.x += (targetRotX - orbTilt.rotation.x) * rotK;
    orbTilt.rotation.z = Math.sin(elapsed * 0.18) * 0.045;

    // Shader time.
    orbUniforms.uTime.value = elapsed;
    orbUniforms.uEnergy.value = energy;
    orbUniforms.uBass.value = bass;
    orbUniforms.uAmp.value += (ampTarget - orbUniforms.uAmp.value) * paletteK;
    auraUniforms.uTime.value = elapsed;
    auraUniforms.uEnergy.value = energy;
    particleUniforms.uTime.value = elapsed;
    particleUniforms.uEnergy.value = energy;
    auraMesh.rotation.z = elapsed * 0.03;

    // Rings.
    for (let i = 0; i < rings.length; i += 1) {
      const ring = rings[i];
      ring.spinner.rotation.z += step * ring.speed * spaceState.ringSpeed * (1 + energy * 0.55);
      ring.pivot.rotation.y = ring.baseRotY + Math.sin(elapsed * 0.23 + ring.phase) * 0.09;
    }

    // Orbiters.
    for (let i = 0; i < satellites.length; i += 1) {
      const satellite = satellites[i];
      satellite.spinner.rotation.z += step * satellite.speed * spaceState.ringSpeed * (1 + energy * 0.45);
      satellite.mesh.position.y = Math.sin(elapsed * 0.85 + satellite.phase) * satellite.bob;
      satellite.mesh.rotation.x += step * satellite.selfX;
      satellite.mesh.rotation.y += step * satellite.selfY;
    }

    // Floating fragments.
    for (let i = 0; i < fragments.length; i += 1) {
      const fragment = fragments[i];
      fragment.mesh.rotation.x += step * fragment.speedX;
      fragment.mesh.rotation.y += step * fragment.speedY;
      fragment.mesh.rotation.z += step * fragment.speedZ;
      fragment.mesh.position.y = fragment.baseY + Math.sin(elapsed * 0.42 + fragment.phase) * fragment.bobAmp;
    }

    // Focus the backdrop halo on the sculpture.
    if (firstFrameRendered) {
      focusVector.set(orbRoot.position.x, orbRoot.position.y, 0).project(camera);
      bgUniforms.uFocus.value.set(focusVector.x * 0.5 + 0.5, focusVector.y * 0.5 + 0.5);
    }
    bgUniforms.uTime.value = elapsed;
    bgUniforms.uEnergy.value = energy;
    bgUniforms.uAspect.value = camera.aspect;

    // Adaptive resolution if a device is struggling.
    perfFrames += 1;
    perfTime += rawDt;
    perfCooldown -= rawDt;
    if (perfCooldown <= 0 && perfTime > 1.8) {
      const fps = perfFrames / perfTime;
      perfFrames = 0;
      perfTime = 0;
      if (fps < 48 && dprScale > 0.66) {
        dprScale = Math.max(0.65, dprScale - 0.15);
        resize();
        perfCooldown = 2.2;
      } else {
        perfCooldown = 2.2;
      }
    }
  }

  function frame(now) {
    raf = window.requestAnimationFrame(frame);
    const rawDt = Math.min(0.25, Math.max(0.001, (now - lastFrame) / 1000));
    lastFrame = now;
    const dt = Math.min(rawDt, 0.05);
    update(dt, rawDt);
    composer.render();
    if (!firstFrameRendered) {
      firstFrameRendered = true;
      if (!readyFired) {
        readyFired = true;
        if (onReady) onReady();
      }
    }
  }

  canvas.addEventListener(
    'webglcontextlost',
    (event) => {
      event.preventDefault();
      window.cancelAnimationFrame(raf);
      document.documentElement.classList.add('no-webgl');
    },
    false
  );

  resize();
  applyMode('lucid', true);
  raf = window.requestAnimationFrame(frame);

  return {
    setMode(modeKey, immediate = false) {
      if (!MODES[modeKey]) return;
      activeMode = modeKey;
      applyMode(modeKey, immediate);
    },
    getMode() {
      return activeMode;
    },
    setSpace(spaceKey, immediate = false) {
      if (!SPACES[spaceKey]) return;
      applySpace(spaceKey, immediate);
    },
    getSpace() {
      return activeSpace;
    },
    getPose() {
      return { ...pose };
    },
    setPose(next, immediate = false) {
      if (typeof next.x === 'number') poseTarget.x = next.x;
      if (typeof next.y === 'number') poseTarget.y = next.y;
      if (typeof next.scale === 'number') poseTarget.scale = next.scale;
      if (immediate) {
        pose.x = poseTarget.x;
        pose.y = poseTarget.y;
        pose.scale = poseTarget.scale;
      }
    },
    setAudioSource(fn) {
      getLevels = fn;
    },
    resetView() {
      drag.targetX = 0;
      drag.targetY = 0;
      drag.spin = 0;
    },
    captureFrame() {
      // Render synchronously so callers can copy the drawing buffer in the same task.
      composer.render();
      return canvas;
    },
    captureStream(frameRate = 30) {
      composer.render();
      return typeof canvas.captureStream === 'function' ? canvas.captureStream(frameRate) : null;
    },
    destroy() {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', releaseDrag);
      window.removeEventListener('pointercancel', releaseDrag);
      window.removeEventListener('blur', releaseDrag);
      window.removeEventListener('dblclick', onDoubleClick);
      document.documentElement.removeEventListener('pointerleave', onPointerLeave);
      window.removeEventListener('resize', resize);
      if (reduceMotionQuery.removeEventListener) reduceMotionQuery.removeEventListener('change', onReduceChange);
      if (finePointerQuery.removeEventListener) finePointerQuery.removeEventListener('change', onFineChange);
      composer.dispose();
      renderer.dispose();
    },
  };
}
