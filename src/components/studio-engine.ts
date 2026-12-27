/* Studio Lab Hilmi — Three.js engine for /ruang.
   One room, one viewport, no page scroll. Dramatic wind-zoom flights to
   hotspots, per-hotspot signature animations, three quality tiers with
   adaptive downgrade, render loop that sleeps when idle. */

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export type HotspotId =
  | 'projects' | 'about' | 'skills' | 'certificates' | 'github' | 'contact' | 'world';

export type QualityTier = 'high' | 'medium' | 'low';

export const HOTSPOT_IDS: HotspotId[] = [
  'about', 'projects', 'skills', 'certificates', 'github', 'contact', 'world',
];

type Callbacks = {
  onProgress: (pct: number) => void;
  onReady: () => void;
  onError: () => void;
  onHover: (id: HotspotId | null) => void;
  onSelect: (id: HotspotId | null) => void;
  onTier: (tier: QualityTier, fps: number) => void;
};

const ACCENT = new THREE.Color('#2f5fd0');

/* World-space anchor + focus distance per hotspot (model: room x -2.6..2.5,
   z -2.1..2.0, back wall -Z, left wall -X, camera from south-east). */
const ANCHORS: Record<HotspotId, { pos: THREE.Vector3; dist: number; lift: 'y' | 'z' }> = {
  projects: { pos: new THREE.Vector3(1.15, 0.95, -1.62), dist: 3.5, lift: 'y' },
  about: { pos: new THREE.Vector3(1.05, 0.62, -0.88), dist: 3.1, lift: 'y' },
  skills: { pos: new THREE.Vector3(-1.72, 1.0, -1.58), dist: 3.4, lift: 'y' },
  certificates: { pos: new THREE.Vector3(-0.56, 1.62, -1.95), dist: 3.0, lift: 'z' },
  github: { pos: new THREE.Vector3(-2.28, 0.48, -0.42), dist: 3.0, lift: 'y' },
  contact: { pos: new THREE.Vector3(-2.48, 1.05, 1.17), dist: 3.6, lift: 'y' },
  world: { pos: new THREE.Vector3(1.25, 1.72, -1.98), dist: 3.6, lift: 'z' },
};

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

type Flight = {
  fromPos: THREE.Vector3; toPos: THREE.Vector3;
  fromTgt: THREE.Vector3; toTgt: THREE.Vector3;
  start: number; dur: number; dir: 1 | -1; done?: () => void;
};

export class StudioEngine {
  private canvas: HTMLCanvasElement;
  private cb: Callbacks;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2(-2, -2);
  private groups = new Map<HotspotId, THREE.Group>();
  private proxies: THREE.Mesh[] = [];
  private basePos = new Map<HotspotId, THREE.Vector3>();
  private focusAmt = new Map<HotspotId, number>();
  private hoverId: HotspotId | null = null;
  private focusId: HotspotId | null = null;
  private flight: Flight | null = null;
  private raf = 0;
  private running = false;
  private lastT = 0;
  private idleSince = performance.now();
  private disposed = false;
  private reduced = false;
  private tier: QualityTier = 'low';
  private tierLocked = false;
  private fpsAcc = 0; private fpsN = 0; private fpsT = performance.now();
  private composer: { render: () => void; setSize: (w: number, h: number) => void } | null = null;
  private bloomPass: { enabled: boolean } | null = null;
  private grainPass: { uniforms: Record<string, { value: number }> } | null = null;
  /* orbit state (spherical around target) */
  private target = new THREE.Vector3(-0.15, 0.85, -0.45);
  private homeTarget = this.target.clone();
  private azimuth = 0.72; private polar = 1.02; private radius = 8.4;
  private homeAz = 0.72; private homePolar = 1.02; private homeRadius = 8.4;
  private velAz = 0; private velPolar = 0;
  private dragging = false;
  private pointers = new Map<number, { x: number; y: number }>();
  private pinchDist = 0;
  private downAt = 0; private downXY = { x: 0, y: 0 }; private moved = 0;
  private baseFov = 38;
  private wind!: THREE.Points;
  private windVel!: Float32Array;
  private windLife = 0;
  private dust!: THREE.Points;
  private labelEls = new Map<HotspotId, HTMLElement>();
  private streakEl: HTMLElement | null = null;
  private door: THREE.Object3D | null = null;
  private extras = new THREE.Group();
  private ledMats: THREE.MeshStandardMaterial[] = [];
  private pulseDots: THREE.Mesh[] = [];
  private cards: THREE.Mesh[] = [];
  private papers: THREE.Mesh[] = [];
  private books: THREE.Mesh[] = [];
  private photoCard: THREE.Mesh | null = null;
  private curtain: THREE.Mesh | null = null;
  private shaft: THREE.Mesh | null = null;
  private doorGlow: THREE.Mesh | null = null;
  private screenMats: THREE.MeshStandardMaterial[] = [];
  private certMat: THREE.MeshStandardMaterial | null = null;
  private accentMat: THREE.MeshStandardMaterial | null = null;
  private startedAt = performance.now();
  private introDone = false;

  constructor(canvas: HTMLCanvasElement, cb: Callbacks, reduced: boolean) {
    this.canvas = canvas;
    this.cb = cb;
    this.reduced = reduced;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.camera = new THREE.PerspectiveCamera(this.baseFov, 1, 0.1, 60);
    this.scene.background = new THREE.Color('#efe9dd');
    this.scene.fog = new THREE.Fog(new THREE.Color('#f5ede2'), 16, 34);
    this.tier = this.detectTier();
    this.setupLights();
    this.setupWind();
    this.setupDust();
    this.applyTier(false);
    this.scene.add(this.extras);
    this.bindEvents();
    this.resize();
    this.loadModel();
  }

  /* ---------- setup ---------- */

  private detectTier(): QualityTier {
    const coarse = window.matchMedia('(pointer: coarse)').matches;
    const cores = navigator.hardwareConcurrency || 4;
    const mem = (navigator as { deviceMemory?: number }).deviceMemory || 4;
    if (coarse || window.innerWidth < 820) return cores >= 8 && mem >= 6 ? 'medium' : 'low';
    return cores >= 8 ? 'high' : 'medium';
  }

  private setupLights() {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.55;
    const hemi = new THREE.HemisphereLight(0xfff4e0, 0xcfc6b8, 0.5);
    this.scene.add(hemi);
    const key = new THREE.DirectionalLight(0xffe3c2, 2.6);
    key.position.set(4.5, 5.2, -3.4); // afternoon sun through the window side
    key.castShadow = true;
    key.shadow.mapSize.set(this.tier === 'high' ? 2048 : 1024, this.tier === 'high' ? 2048 : 1024);
    key.shadow.camera.left = -4; key.shadow.camera.right = 4;
    key.shadow.camera.top = 4; key.shadow.camera.bottom = -4;
    key.shadow.camera.near = 1; key.shadow.camera.far = 16;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    key.shadow.radius = 4;
    key.target.position.set(-0.4, 0.4, 0.2);
    this.scene.add(key, key.target);
    const fill = new THREE.DirectionalLight(0xe8eef7, 0.55);
    fill.position.set(5, 3, 6);
    this.scene.add(fill);
    const rim = new THREE.DirectionalLight(0xdce9f5, 0.5);
    rim.position.set(-5, 3.4, 3);
    this.scene.add(rim);
  }

  private streakTexture() {
    const c = document.createElement('canvas');
    c.width = 128; c.height = 16;
    const ctx = c.getContext('2d')!;
    const g = ctx.createLinearGradient(0, 0, 128, 0);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.9)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 7, 128, 2);
    const tex = new THREE.CanvasTexture(c);
    return tex;
  }

  private setupWind() {
    const N = 380;
    const pos = new Float32Array(N * 3);
    this.windVel = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 9;
      pos[i * 3 + 1] = Math.random() * 3.4;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 9;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.17, map: this.streakTexture(), transparent: true, opacity: 0,
      depthWrite: false, blending: THREE.AdditiveBlending, color: 0xfff6e6,
      sizeAttenuation: true,
    });
    this.wind = new THREE.Points(geo, mat);
    this.wind.frustumCulled = false;
    this.wind.renderOrder = 20;
    this.scene.add(this.wind);
  }

  private setupDust() {
    const N = 140;
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      // dust motes in the window light shaft (window at back-right)
      const t = Math.random();
      pos[i * 3] = lerp(1.25, 0.1, t) + (Math.random() - 0.5) * 0.9;
      pos[i * 3 + 1] = lerp(2.1, 0.15, t) + (Math.random() - 0.5) * 0.5;
      pos[i * 3 + 2] = lerp(-1.9, -0.2, t) + (Math.random() - 0.5) * 0.7;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.02, transparent: true, opacity: 0.5, color: 0xffe9c4, depthWrite: false,
    });
    this.dust = new THREE.Points(geo, mat);
    this.dust.frustumCulled = false;
    this.scene.add(this.dust);
  }

  /* ---------- model ---------- */

  private loadModel() {
    const loader = new GLTFLoader();
    loader.load(
      '/models/ruang-porto-hilmi.glb',
      (gltf) => {
        if (this.disposed) return;
        this.scene.add(gltf.scene);
        this.prepareModel(gltf.scene);
        this.cb.onProgress(100);
        this.startIntro();
        this.cb.onReady();
        this.wake();
      },
      (ev) => {
        if (ev.total > 0) this.cb.onProgress(Math.round((ev.loaded / ev.total) * 100));
      },
      () => { if (!this.disposed) this.cb.onError(); },
    );
  }

  private tuneMaterial(mat: THREE.MeshStandardMaterial, name: string) {
    const tune: Record<string, { rough: number; metal: number; env: number }> = {
      wall: { rough: 0.96, metal: 0, env: 0.35 },
      floor: { rough: 0.58, metal: 0, env: 0.7 },
      wood: { rough: 0.62, metal: 0, env: 0.55 },
      white: { rough: 0.5, metal: 0, env: 0.6 },
      metal: { rough: 0.38, metal: 0.9, env: 1.0 },
      dark: { rough: 0.52, metal: 0.15, env: 0.6 },
      screen: { rough: 0.14, metal: 0, env: 1.3 },
      fabric: { rough: 1, metal: 0, env: 0.3 },
      sage: { rough: 0.75, metal: 0, env: 0.4 },
      terracotta: { rough: 0.85, metal: 0, env: 0.4 },
      accent: { rough: 0.4, metal: 0, env: 0.8 },
      glass: { rough: 0.1, metal: 0, env: 1.4 },
    };
    const t = tune[name];
    if (t) {
      mat.roughness = t.rough;
      mat.metalness = t.metal;
      mat.envMapIntensity = t.env;
    }
    if (name === 'accent') {
      mat.emissive = ACCENT.clone();
      mat.emissiveIntensity = 0.55;
    }
    if (name === 'glass') {
      mat.transparent = true;
      mat.opacity = 0.32;
    }
    /* Procedural noise (world-space, model has no UVs): subtle ±4% variation
       on floor / wood / wall so surfaces don't read as flat plastic. */
    if (name === 'floor' || name === 'wood' || name === 'wall') {
      mat.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
          .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', `#include <common>
            varying vec3 vWPos;
            float srHash(vec3 p){ return fract(sin(dot(p, vec3(127.1,311.7,74.7))) * 43758.5453); }
            float srNoise(vec3 p){
              vec3 i = floor(p); vec3 f = fract(p); f = f*f*(3.0-2.0*f);
              return mix(mix(mix(srHash(i), srHash(i+vec3(1,0,0)), f.x),
                             mix(srHash(i+vec3(0,1,0)), srHash(i+vec3(1,1,0)), f.x), f.y),
                         mix(mix(srHash(i+vec3(0,0,1)), srHash(i+vec3(1,0,1)), f.x),
                             mix(srHash(i+vec3(0,1,1)), srHash(i+vec3(1,1,1)), f.x), f.y), f.z);
            }`)
          .replace('#include <color_fragment>', `#include <color_fragment>
            float srN = srNoise(vWPos * 14.0) * 0.6 + srNoise(vWPos * 3.5) * 0.4;
            diffuseColor.rgb *= 0.955 + srN * 0.09;`);
      };
    }
    mat.needsUpdate = true;
  }

  private prepareModel(root: THREE.Object3D) {
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const cloned = mats.map((m) => {
          const c = (m as THREE.MeshStandardMaterial).clone();
          this.tuneMaterial(c, c.name || '');
          return c;
        });
        mesh.material = Array.isArray(mesh.material) ? cloned : cloned[0];
      }
    });
    for (const id of HOTSPOT_IDS) {
      const g = root.getObjectByName(`hotspot_${id}`) as THREE.Group | undefined;
      if (!g) continue;
      this.groups.set(id, g);
      this.basePos.set(id, g.position.clone());
      this.focusAmt.set(id, 0);
      // generous invisible tap proxy
      const box = new THREE.Box3().setFromObject(g);
      const size = box.getSize(new THREE.Vector3()).add(new THREE.Vector3(0.34, 0.3, 0.34));
      const center = box.getCenter(new THREE.Vector3());
      const proxy = new THREE.Mesh(
        new THREE.BoxGeometry(size.x, size.y, size.z),
        new THREE.MeshBasicMaterial({ visible: false }),
      );
      proxy.position.copy(center);
      proxy.userData.hotspot = id;
      this.scene.add(proxy);
      this.proxies.push(proxy);
      // grab signature materials
      g.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
        if (!m || Array.isArray(m)) return;
        if (id === 'projects' && m.name === 'screen') this.screenMats.push(m);
        if (id === 'certificates' && m.name === 'white' && !this.certMat) this.certMat = m;
        if (id === 'skills' && m.name === 'accent' && !this.accentMat) this.accentMat = m;
      });
    }
    this.door = root.getObjectByName('hotspot_contact_door') || null;
    this.buildExtras();
  }

  private cardTexture(title: string, sub: string, hue: string) {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 160;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, 256, 160);
    ctx.fillStyle = hue; ctx.fillRect(0, 0, 256, 62);
    ctx.fillStyle = '#1c1a17';
    ctx.font = '700 30px system-ui, sans-serif';
    ctx.fillText(title, 18, 108);
    ctx.fillStyle = '#8a8378';
    ctx.font = '500 19px system-ui, sans-serif';
    ctx.fillText(sub, 18, 136);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  private buildExtras() {
    const add = (mesh: THREE.Mesh, parent: THREE.Object3D = this.extras) => {
      mesh.castShadow = false; mesh.receiveShadow = false;
      parent.add(mesh);
      return mesh;
    };
    /* projects: floating cards above the desk */
    const cardData: [string, string, string][] = [
      ['Ramzy', 'Android · RAM', '#2f5fd0'],
      ['Netly', 'Network Sim', '#7d8c6f'],
      ['LensaREA', 'Dev Tool', '#c96f4a'],
    ];
    cardData.forEach(([t, s, hue], i) => {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(0.42, 0.26),
        new THREE.MeshStandardMaterial({
          map: this.cardTexture(t, s, hue), roughness: 0.6, transparent: true, opacity: 0,
          side: THREE.DoubleSide, emissive: 0xffffff, emissiveIntensity: 0.12,
        }),
      );
      m.position.set(0.72 + i * 0.4, 1.52 + (i % 2) * 0.16, -1.28);
      m.rotation.y = -0.35 + i * 0.3;
      m.scale.setScalar(0.6);
      this.cards.push(add(m));
    });
    /* about: floating photo card (texture swapped when profile loads) */
    this.photoCard = add(new THREE.Mesh(
      new THREE.PlaneGeometry(0.34, 0.44),
      new THREE.MeshStandardMaterial({
        map: this.cardTexture('Hilmi', 'XII TJKT · IT/ICT', '#2f5fd0'),
        roughness: 0.6, transparent: true, opacity: 0, side: THREE.DoubleSide,
      }),
    ));
    this.photoCard.position.set(0.62, 1.05, -0.72);
    this.photoCard.rotation.y = 0.5;
    /* skills: LED column + travelling pulse dots on the rack front */
    for (let i = 0; i < 8; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0x10233f, emissive: ACCENT.clone(), emissiveIntensity: 0.4, roughness: 0.4,
      });
      this.ledMats.push(mat);
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.035, 0.012), mat);
      led.position.set(-2.02, 0.42 + i * 0.16, -1.26);
      add(led);
    }
    for (let i = 0; i < 3; i++) {
      const dot = new THREE.Mesh(
        new THREE.SphereGeometry(0.022, 10, 10),
        new THREE.MeshBasicMaterial({ color: 0x9db9f2, transparent: true, opacity: 0 }),
      );
      dot.position.set(-1.86, 0.3, -1.24);
      this.pulseDots.push(add(dot));
    }
    /* certificates: paper sheets that lift off the board */
    for (let i = 0; i < 3; i++) {
      const p = new THREE.Mesh(
        new THREE.PlaneGeometry(0.3, 0.4),
        new THREE.MeshStandardMaterial({
          color: 0xffffff, roughness: 0.9, transparent: true, opacity: 0,
          side: THREE.DoubleSide, emissive: 0xfff6e6, emissiveIntensity: 0.15,
        }),
      );
      p.position.set(-0.92 + i * 0.36, 1.66, -1.9);
      this.papers.push(add(p));
    }
    /* github: books that slide out of the shelf */
    const bookColors = [0x2f5fd0, 0x7d8c6f, 0xc96f4a, 0x8a8378, 0x3a3835];
    bookColors.forEach((col, i) => {
      const b = new THREE.Mesh(
        new THREE.BoxGeometry(0.05, 0.3, 0.2),
        new THREE.MeshStandardMaterial({ color: col, roughness: 0.85 }),
      );
      b.position.set(-2.14, 0.62, -0.72 + i * 0.14);
      b.userData.baseX = -2.14;
      this.books.push(add(b));
    });
    /* contact: warm glow plane in the doorway */
    this.doorGlow = add(new THREE.Mesh(
      new THREE.PlaneGeometry(0.9, 2.05),
      new THREE.MeshBasicMaterial({
        color: 0xffd9a0, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      }),
    ));
    this.doorGlow.position.set(-2.52, 1.03, 1.17);
    this.doorGlow.rotation.y = Math.PI / 2;
    /* world: sheer curtain sway + light shaft */
    this.curtain = add(new THREE.Mesh(
      new THREE.PlaneGeometry(0.55, 1.5, 8, 1),
      new THREE.MeshStandardMaterial({
        color: 0xfff8ec, roughness: 1, transparent: true, opacity: 0.55,
        side: THREE.DoubleSide, emissive: 0xffe3c2, emissiveIntensity: 0.18, depthWrite: false,
      }),
    ));
    this.curtain.position.set(1.78, 1.78, -1.9);
    this.shaft = add(new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 2.6),
      new THREE.MeshBasicMaterial({
        color: 0xffe3c2, transparent: true, opacity: 0.05,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      }),
    ));
    this.shaft.position.set(0.85, 1.15, -1.35);
    this.shaft.rotation.set(0.5, 0.25, 0.35);
    /* contact shadows: soft radial blobs under big furniture */
    const blobTex = (() => {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const ctx = c.getContext('2d')!;
      const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
      g.addColorStop(0, 'rgba(40,32,22,0.5)');
      g.addColorStop(1, 'rgba(40,32,22,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
      return new THREE.CanvasTexture(c);
    })();
    const blobs: [number, number, number, number][] = [
      [1.15, -1.55, 2.0, 1.1], [1.1, -0.85, 1.0, 1.0], [-1.8, -1.55, 1.4, 1.1],
      [-2.25, -0.42, 0.8, 1.7], [-0.4, 0.3, 2.6, 1.8],
    ];
    for (const [x, z, w, d] of blobs) {
      const b = new THREE.Mesh(
        new THREE.PlaneGeometry(w, d),
        new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, opacity: 0.55 }),
      );
      b.rotation.x = -Math.PI / 2;
      b.position.set(x, 0.012, z);
      b.renderOrder = 1;
      add(b);
    }
  }

  setPhoto(url: string) {
    if (!url || !this.photoCard) return;
    new THREE.TextureLoader().load(url, (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      const m = this.photoCard!.material as THREE.MeshStandardMaterial;
      m.map = tex;
      m.needsUpdate = true;
      this.wake();
    }, undefined, () => undefined);
  }

  /* ---------- quality ---------- */

  private applyTier(notify = true) {
    const dprCap = this.tier === 'high' ? 2 : this.tier === 'medium' ? 1.5 : 1.25;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
    this.dust.visible = this.tier === 'high';
    if (this.shaft) this.shaft.visible = this.tier !== 'low';
    if (this.bloomPass) this.bloomPass.enabled = this.tier !== 'low';
    if (this.tier !== 'low' && !this.composer) void this.setupComposer();
    this.resize();
    if (notify) this.cb.onTier(this.tier, 0);
    this.wake();
  }

  private async setupComposer() {
    try {
      const [{ EffectComposer }, { RenderPass }, { UnrealBloomPass }, { ShaderPass }, { OutputPass }] =
        await Promise.all([
          import('three/examples/jsm/postprocessing/EffectComposer.js'),
          import('three/examples/jsm/postprocessing/RenderPass.js'),
          import('three/examples/jsm/postprocessing/UnrealBloomPass.js'),
          import('three/examples/jsm/postprocessing/ShaderPass.js'),
          import('three/examples/jsm/postprocessing/OutputPass.js'),
        ]);
      if (this.disposed) return;
      const size = new THREE.Vector2();
      this.renderer.getSize(size);
      const rt = new THREE.WebGLRenderTarget(size.x, size.y, { samples: this.tier === 'high' ? 4 : 2 });
      const composer = new EffectComposer(this.renderer, rt);
      composer.addPass(new RenderPass(this.scene, this.camera));
      const bloom = new UnrealBloomPass(
        new THREE.Vector2(size.x / 2, size.y / 2), 0.38, 0.55, 0.85,
      );
      bloom.enabled = this.tier !== 'low';
      composer.addPass(bloom);
      this.bloomPass = bloom;
      const grain = new ShaderPass({
        uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uAmt: { value: 0.028 } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: `
          uniform sampler2D tDiffuse; uniform float uTime; uniform float uAmt; varying vec2 vUv;
          float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
          void main(){
            vec4 c = texture2D(tDiffuse, vUv);
            float d = distance(vUv, vec2(0.5));
            c.rgb *= 1.0 - smoothstep(0.55, 0.95, d) * 0.16;
            c.rgb += (hash(vUv * vec2(1920.0,1080.0) + uTime) - 0.5) * uAmt;
            gl_FragColor = c;
          }`,
      });
      composer.addPass(grain);
      this.grainPass = grain as unknown as { uniforms: Record<string, { value: number }> };
      composer.addPass(new OutputPass());
      this.composer = composer;
      this.resize();
      this.wake();
    } catch {
      this.composer = null; // plain rendering still fine
    }
  }

  setQuality(tier: QualityTier | 'auto') {
    if (tier === 'auto') {
      this.tierLocked = false;
      this.tier = this.detectTier();
    } else {
      this.tierLocked = true;
      this.tier = tier;
    }
    this.applyTier();
  }

  getTier() { return this.tier; }

  /* ---------- camera / flight ---------- */

  private homePose() {
    const portrait = this.canvas.clientHeight > this.canvas.clientWidth;
    return {
      az: this.homeAz,
      polar: portrait ? 0.98 : this.homePolar,
      radius: portrait ? 14.2 : this.homeRadius,
      target: this.homeTarget.clone(),
      fov: portrait ? 44 : 38,
    };
  }

  private poseFromSpherical(az: number, polar: number, radius: number, target: THREE.Vector3) {
    return new THREE.Vector3(
      target.x + radius * Math.sin(polar) * Math.sin(az),
      target.y + radius * Math.cos(polar),
      target.z + radius * Math.sin(polar) * Math.cos(az),
    );
  }

  private applyOrbitCamera() {
    this.camera.position.copy(this.poseFromSpherical(this.azimuth, this.polar, this.radius, this.target));
    this.camera.lookAt(this.target);
  }

  private startIntro() {
    const home = this.homePose();
    this.azimuth = home.az; this.polar = home.polar; this.radius = home.radius;
    this.target.copy(home.target);
    this.baseFov = home.fov;
    if (this.reduced) { this.introDone = true; this.applyOrbitCamera(); return; }
    // dramatic opening: start far + high, wind-zoom into the room
    const from = this.poseFromSpherical(home.az + 0.5, 0.62, home.radius * 1.9, home.target);
    const to = this.poseFromSpherical(home.az, home.polar, home.radius, home.target);
    this.camera.position.copy(from);
    this.camera.lookAt(home.target);
    this.flight = {
      fromPos: from, toPos: to,
      fromTgt: home.target.clone().add(new THREE.Vector3(0, 0.5, 0)),
      toTgt: home.target.clone(),
      start: performance.now() + 60, dur: 1500, dir: 1,
      done: () => { this.introDone = true; },
    };
    this.windLife = 1;
  }

  skipIntro() {
    if (this.introDone || !this.flight) return;
    this.flight.start = performance.now() - this.flight.dur;
    this.wake();
  }

  focus(id: HotspotId | null, instant = false) {
    this.focusId = id;
    this.idleSince = performance.now();
    const portrait = this.canvas.clientHeight > this.canvas.clientWidth;
    let toPos: THREE.Vector3;
    let toTgt: THREE.Vector3;
    if (id) {
      const a = ANCHORS[id];
      const dir = new THREE.Vector3(0.62, 0.42, 1).normalize();
      if (id === 'github' || id === 'contact') dir.set(1, 0.38, 0.55).normalize();
      toTgt = a.pos.clone();
      // leave room for the panel: object sits left (desktop) / upper (mobile)
      if (portrait) toTgt.y -= 0.34; else toTgt.x += 0.55;
      toPos = a.pos.clone().add(dir.multiplyScalar(a.dist * (portrait ? 1.25 : 1)));
    } else {
      const home = this.homePose();
      this.azimuth = home.az; this.polar = home.polar; this.radius = home.radius;
      toTgt = home.target;
      toPos = this.poseFromSpherical(home.az, home.polar, home.radius, home.target);
    }
    if (this.reduced || instant) {
      this.flight = null;
      this.camera.position.copy(toPos);
      this.target.copy(toTgt);
      this.camera.lookAt(toTgt);
      this.wake();
      return;
    }
    this.flight = {
      fromPos: this.camera.position.clone(), toPos,
      fromTgt: this.target.clone(), toTgt,
      start: performance.now(), dur: id ? 1150 : 1000, dir: id ? 1 : -1,
    };
    this.windLife = 1;
    this.wake();
  }

  /* ---------- events ---------- */

  private onResize = () => this.resize();
  private resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    const home = this.homePose();
    this.baseFov = home.fov;
    if (!this.focusId && !this.flight && this.introDone) {
      this.radius = clamp(this.radius, home.radius * 0.62, home.radius * 1.25);
    }
    this.camera.updateProjectionMatrix();
    this.composer?.setSize(w, h);
    this.wake();
  }

  private setPointer(e: PointerEvent) {
    const r = this.canvas.getBoundingClientRect();
    this.pointer.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    this.pointer.y = -((e.clientY - r.top) / r.height) * 2 + 1;
  }

  private pick(): HotspotId | null {
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.proxies, false);
    return hits.length ? (hits[0].object.userData.hotspot as HotspotId) : null;
  }

  private bindEvents() {
    window.addEventListener('resize', this.onResize);
    const el = this.canvas;
    el.style.touchAction = 'none';
    el.addEventListener('pointerdown', (e) => {
      el.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 1) {
        this.dragging = true;
        this.downAt = performance.now();
        this.downXY = { x: e.clientX, y: e.clientY };
        this.moved = 0;
        this.velAz = 0; this.velPolar = 0;
      } else if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        this.pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
      }
      this.idleSince = performance.now();
      this.wake();
    });
    el.addEventListener('pointermove', (e) => {
      this.setPointer(e);
      const prev = this.pointers.get(e.pointerId);
      if (prev) {
        const dx = e.clientX - prev.x;
        const dy = e.clientY - prev.y;
        this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (this.pointers.size === 2) {
          const [a, b] = [...this.pointers.values()];
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          if (this.pinchDist > 0 && !this.focusId && !this.flight) {
            const home = this.homePose();
            this.radius = clamp(this.radius * (this.pinchDist / d), home.radius * 0.62, home.radius * 1.3);
            this.windLife = Math.max(this.windLife, 0.35);
          }
          this.pinchDist = d;
          this.moved += Math.abs(dx) + Math.abs(dy);
        } else if (this.dragging && !this.flight) {
          this.moved += Math.abs(dx) + Math.abs(dy);
          if (!this.focusId) {
            const home = this.homePose();
            this.azimuth = clamp(this.azimuth - dx * 0.0042, home.az - 0.61, home.az + 0.61);
            this.polar = clamp(this.polar - dy * 0.0032, 0.62, 1.22);
            this.velAz = -dx * 0.0042;
            this.velPolar = -dy * 0.0032;
            if (Math.abs(dx) + Math.abs(dy) > 14) this.windLife = Math.max(this.windLife, 0.3);
          }
        }
        this.idleSince = performance.now();
        this.wake();
      } else if (e.pointerType === 'mouse' && !this.flight) {
        const id = this.pick();
        if (id !== this.hoverId) {
          this.hoverId = id;
          el.style.cursor = id ? 'pointer' : 'grab';
          this.cb.onHover(id);
        }
        this.wake();
      }
    });
    const up = (e: PointerEvent) => {
      const wasTap = this.pointers.size === 1 && this.moved < 9 && performance.now() - this.downAt < 450;
      this.pointers.delete(e.pointerId);
      if (this.pointers.size === 0) this.dragging = false;
      if (wasTap && !this.flight) {
        this.setPointer(e);
        const id = this.pick();
        if (id && id !== this.focusId) this.cb.onSelect(id);
        else if (!id && this.focusId) this.cb.onSelect(null);
        else if (!this.introDone) this.skipIntro();
      }
      this.idleSince = performance.now();
      this.wake();
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (this.focusId || this.flight) return;
      const home = this.homePose();
      this.radius = clamp(this.radius * (1 + Math.sign(e.deltaY) * 0.07), home.radius * 0.62, home.radius * 1.3);
      this.windLife = Math.max(this.windLife, 0.4);
      this.idleSince = performance.now();
      this.wake();
    }, { passive: false });
  }

  setLabelEl(id: HotspotId, el: HTMLElement | null) {
    if (el) this.labelEls.set(id, el); else this.labelEls.delete(id);
  }
  setStreakEl(el: HTMLElement | null) { this.streakEl = el; }

  /* ---------- loop ---------- */

  private wake() {
    if (this.disposed || this.running) return;
    this.running = true;
    this.lastT = performance.now();
    const step = (now: number) => {
      if (this.disposed) { this.running = false; return; }
      const dt = Math.min(0.05, (now - this.lastT) / 1000);
      this.lastT = now;
      const active = this.tick(now, dt);
      if (this.composer && this.tier !== 'low') this.composer.render();
      else this.renderer.render(this.scene, this.camera);
      this.updateLabels();
      this.trackFps(now);
      if (active) this.raf = requestAnimationFrame(step);
      else this.running = false;
    };
    this.raf = requestAnimationFrame(step);
  }

  private trackFps(now: number) {
    this.fpsN++;
    if (now - this.fpsT >= 3000) {
      const fps = (this.fpsN * 1000) / (now - this.fpsT);
      this.fpsN = 0; this.fpsT = now;
      this.cb.onTier(this.tier, Math.round(fps));
      if (!this.tierLocked && fps < 30 && this.tier !== 'low' && now - this.startedAt > 6000) {
        this.tier = this.tier === 'high' ? 'medium' : 'low';
        this.applyTier();
      }
    }
  }

  private updateLabels() {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    const v = new THREE.Vector3();
    for (const id of HOTSPOT_IDS) {
      const el = this.labelEls.get(id);
      if (!el) continue;
      v.copy(ANCHORS[id].pos);
      v.y += id === 'certificates' || id === 'world' ? 0.42 : 0.62;
      v.project(this.camera);
      const behind = v.z > 1;
      const x = clamp((v.x * 0.5 + 0.5) * w, 56, Math.max(56, w - 56));
      const dy: Record<HotspotId, number> = {
        contact: -30, github: 22, skills: 18, certificates: -24,
        world: -16, projects: 18, about: 24,
      };
      const y = (-v.y * 0.5 + 0.5) * h + (w < 640 ? dy[id] : 0);
      el.style.transform = `translate(-50%,-100%) translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
      el.style.opacity = behind ? '0' : '';
      el.style.pointerEvents = behind ? 'none' : '';
    }
  }

  private tick(now: number, dt: number): boolean {
    let active = false;
    const t = now / 1000;
    /* flight with wind drama */
    if (this.flight) {
      active = true;
      const f = this.flight;
      const raw = clamp((now - f.start) / f.dur, 0, 1);
      const e = easeInOut(raw);
      const pos = f.fromPos.clone().lerp(f.toPos, e);
      pos.y += Math.sin(raw * Math.PI) * 0.38; // arc over the room
      // anticipation dip + settle shake
      const shake = this.reduced ? 0 : Math.sin(raw * Math.PI * 2) * 0.012 * (1 - raw) + (raw > 0.92 ? Math.sin((raw - 0.92) * 60) * 0.006 * (1 - raw) * 12 : 0);
      pos.x += shake; pos.y += shake * 0.6;
      this.camera.position.copy(pos);
      this.target.copy(f.fromTgt.clone().lerp(f.toTgt, e));
      this.camera.lookAt(this.target);
      this.camera.rotateZ(this.reduced ? 0 : Math.sin(raw * Math.PI) * 0.035 * f.dir);
      // FOV punch: widen mid-flight (speed), narrow on arrival (focus)
      const punch = this.reduced ? 0 : Math.sin(raw * Math.PI) * 11 - Math.pow(raw, 6) * 3;
      this.camera.fov = this.baseFov + punch;
      this.camera.updateProjectionMatrix();
      this.windLife = Math.max(this.windLife, Math.sin(raw * Math.PI));
      if (this.streakEl) this.streakEl.style.opacity = String(this.reduced ? 0 : Math.sin(raw * Math.PI) * 0.55);
      if (raw >= 1) {
        this.flight = null;
        this.camera.fov = this.baseFov - (this.focusId ? 3 : 0);
        this.camera.updateProjectionMatrix();
        if (this.streakEl) this.streakEl.style.opacity = '0';
        f.done?.();
      }
    } else {
      if (this.camera.fov !== this.baseFov - (this.focusId ? 3 : 0)) {
        this.camera.fov = lerp(this.camera.fov, this.baseFov - (this.focusId ? 3 : 0), 0.12);
        this.camera.updateProjectionMatrix();
        active = true;
      }
      /* orbit inertia */
      if (!this.focusId && !this.dragging && (Math.abs(this.velAz) > 0.0004 || Math.abs(this.velPolar) > 0.0004)) {
        const home = this.homePose();
        this.azimuth = clamp(this.azimuth + this.velAz, home.az - 0.61, home.az + 0.61);
        this.polar = clamp(this.polar + this.velPolar, 0.62, 1.22);
        this.velAz *= 0.92; this.velPolar *= 0.92;
        active = true;
      }
      if (!this.focusId) this.applyOrbitCamera();
      else this.camera.lookAt(this.target);
    }
    /* wind particles rush past the camera */
    const windMat = this.wind.material as THREE.PointsMaterial;
    if (this.windLife > 0.01 && !this.reduced) {
      active = true;
      this.windLife = Math.max(0, this.windLife - dt * (this.flight ? 0.25 : 1.6));
      windMat.opacity = this.windLife * 0.24;
      const posAttr = this.wind.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const camDir = new THREE.Vector3();
      this.camera.getWorldDirection(camDir);
      const speed = 7 + this.windLife * 13;
      for (let i = 0; i < arr.length; i += 3) {
        // stream toward + past the camera, slight swirl
        arr[i] -= camDir.x * speed * dt + Math.sin(t * 3 + i) * dt * 0.7;
        arr[i + 1] -= camDir.y * speed * dt - dt * 0.35;
        arr[i + 2] -= camDir.z * speed * dt + Math.cos(t * 2.6 + i) * dt * 0.7;
        const dx = arr[i] - this.camera.position.x;
        const dy = arr[i + 1] - this.camera.position.y;
        const dz = arr[i + 2] - this.camera.position.z;
        if (dx * dx + dy * dy + dz * dz > 64 || arr[i + 1] < 0.02 || arr[i + 1] > 3.6) {
          const ahead = 3 + Math.random() * 5;
          arr[i] = this.camera.position.x + camDir.x * ahead + (Math.random() - 0.5) * 5;
          arr[i + 1] = clamp(this.camera.position.y + camDir.y * ahead + (Math.random() - 0.5) * 2.6, 0.05, 3.4);
          arr[i + 2] = this.camera.position.z + camDir.z * ahead + (Math.random() - 0.5) * 5;
        }
      }
      posAttr.needsUpdate = true;
    } else if (windMat.opacity !== 0) {
      windMat.opacity = 0;
    }
    /* per-hotspot focus amount + signature animation */
    const idleLong = now - this.idleSince > 25000;
    for (const id of HOTSPOT_IDS) {
      const targetAmt = this.focusId === id ? 1 : this.hoverId === id ? 0.35 : 0;
      let amt = this.focusAmt.get(id) || 0;
      if (Math.abs(amt - targetAmt) > 0.002) {
        amt = lerp(amt, targetAmt, 1 - Math.pow(0.0018, dt));
        this.focusAmt.set(id, amt);
        active = true;
      }
      const g = this.groups.get(id);
      const base = this.basePos.get(id);
      if (g && base) {
        const lift = amt * 0.025;
        if (ANCHORS[id].lift === 'y') g.position.set(base.x, base.y + lift, base.z);
        else g.position.set(base.x, base.y, base.z + lift);
      }
      if (amt > 0.01 || id === 'skills' || id === 'world') {
        if (!idleLong || amt > 0.01) {
          const animating = this.animateHotspot(id, amt, t, dt);
          active = active || animating;
        }
      }
    }
    /* dust drift (high tier only) */
    if (this.dust.visible && !idleLong && !this.reduced) {
      this.dust.rotation.y = Math.sin(t * 0.05) * 0.02;
      this.dust.position.y = Math.sin(t * 0.3) * 0.03;
      active = true;
    }
    if (this.grainPass) this.grainPass.uniforms.uTime.value = t % 10;
    return active;
  }

  private animateHotspot(id: HotspotId, amt: number, t: number, dt: number): boolean {
    let active = amt > 0.01;
    switch (id) {
      case 'projects': {
        for (const sm of this.screenMats) {
          sm.emissive = ACCENT.clone();
          sm.emissiveIntensity = amt * (0.7 + Math.sin(t * 2.4) * 0.12);
        }
        this.cards.forEach((c, i) => {
          const m = c.material as THREE.MeshStandardMaterial;
          m.opacity = amt;
          c.scale.setScalar(0.6 + amt * 0.45);
          c.position.y = 1.52 + (i % 2) * 0.16 + Math.sin(t * 1.6 + i * 1.7) * 0.03 * amt + amt * 0.12;
          c.rotation.y = -0.35 + i * 0.3 + Math.sin(t * 0.9 + i) * 0.08 * amt;
          c.visible = amt > 0.02;
        });
        break;
      }
      case 'about': {
        const g = this.groups.get('about');
        if (g && !this.reduced) g.rotation.y = Math.sin(t * 0.9) * 0.38 * amt;
        if (this.photoCard) {
          const m = this.photoCard.material as THREE.MeshStandardMaterial;
          m.opacity = amt;
          this.photoCard.visible = amt > 0.02;
          this.photoCard.position.y = 1.05 + Math.sin(t * 1.4) * 0.025 * amt + amt * 0.1;
          this.photoCard.rotation.y = 0.5 + Math.sin(t * 0.8) * 0.1 * amt;
        }
        break;
      }
      case 'skills': {
        const idle = this.focusId !== 'skills';
        this.ledMats.forEach((m, i) => {
          const seq = idle
            ? (Math.floor(t * 1.4) % 8 === i ? 1.6 : 0.35)
            : (Math.floor(t * 7) % 8 === i ? 3.2 : 0.7 + amt);
          m.emissiveIntensity = lerp(m.emissiveIntensity, seq, 0.35);
        });
        if (this.accentMat) this.accentMat.emissiveIntensity = 0.55 + amt * (1.1 + Math.sin(t * 5) * 0.5);
        this.pulseDots.forEach((d, i) => {
          const m = d.material as THREE.MeshBasicMaterial;
          m.opacity = amt * 0.95;
          d.visible = amt > 0.02;
          const ph = (t * 0.55 + i / 3) % 1;
          d.position.y = 0.28 + ph * 1.42;
          d.position.x = -1.86 + Math.sin(ph * Math.PI * 2) * 0.05;
        });
        active = true; // LEDs always breathe (cheap, stops when idleLong via caller gate for amt=0)
        break;
      }
      case 'certificates': {
        if (this.certMat) {
          this.certMat.emissive = new THREE.Color(0xfff1d6);
          this.certMat.emissiveIntensity = amt * (0.35 + Math.sin(t * 2) * 0.1);
        }
        this.papers.forEach((p, i) => {
          const m = p.material as THREE.MeshStandardMaterial;
          m.opacity = amt;
          p.visible = amt > 0.02;
          p.position.z = -1.9 + amt * (0.22 + i * 0.07);
          p.position.y = 1.66 + Math.sin(t * 1.5 + i * 2.1) * 0.02 * amt + amt * 0.06;
          p.rotation.x = -amt * 0.18;
          p.rotation.z = (i - 1) * 0.09 * amt;
        });
        break;
      }
      case 'github': {
        this.books.forEach((b, i) => {
          const slide = clamp(amt * 1.4 - i * 0.12, 0, 1);
          b.position.x = (b.userData.baseX as number) + slide * 0.16;
          b.rotation.z = slide * (i === 4 ? -0.16 : 0.02);
          b.position.y = 0.62 + Math.sin(t * 1.8 + i) * 0.006 * amt;
        });
        break;
      }
      case 'contact': {
        if (this.door) this.door.rotation.y = amt * 0.95;
        if (this.doorGlow) {
          const m = this.doorGlow.material as THREE.MeshBasicMaterial;
          m.opacity = amt * (0.34 + Math.sin(t * 2.2) * 0.05);
          this.doorGlow.visible = amt > 0.02;
        }
        break;
      }
      case 'world': {
        if (this.curtain) {
          const sway = this.reduced ? 0 : Math.sin(t * 1.1) * (0.05 + amt * 0.16);
          this.curtain.rotation.y = sway;
          this.curtain.rotation.z = Math.sin(t * 0.8) * 0.03 * (0.4 + amt);
          const m = this.curtain.material as THREE.MeshStandardMaterial;
          m.opacity = 0.55 - amt * 0.2;
          m.emissiveIntensity = 0.18 + amt * 0.35;
        }
        if (this.shaft) {
          const m = this.shaft.material as THREE.MeshBasicMaterial;
          m.opacity = 0.05 + amt * 0.1;
        }
        active = true;
        break;
      }
    }
    void dt;
    return active;
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this.onResize);
    this.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.geometry?.dispose();
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        mats.forEach((m) => (m as THREE.Material)?.dispose());
      }
    });
    this.renderer.dispose();
  }
}
