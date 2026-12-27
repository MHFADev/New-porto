/* Studio Lab Hilmi — Three.js engine for /ruang.
   One room, one viewport, no page scroll. Dramatic wind-zoom flights to
   hotspots, per-hotspot signature animations, three quality tiers with
   adaptive downgrade, render loop that sleeps when idle. */

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';

export type HotspotId =
  | 'projects' | 'about' | 'skills' | 'certificates' | 'github' | 'contact' | 'world';

export type QualityTier = 'high' | 'medium' | 'low';

export const HOTSPOT_IDS: HotspotId[] = [
  'about', 'projects', 'skills', 'certificates', 'github', 'contact', 'world',
];

export type StudioData = {
  lang: 'id' | 'en';
  profile: { name: string; role: string; about: string; email: string; location: string; photo?: string };
  projects: { title: string; category: string; tech: string[] }[];
  certs: { title: string; issuer: string; year: string }[];
  tech: string[];
  contrib: { total: number | null; cells: { level: number; week: number; day: number }[] } | null;
  world: { title: string; img: string }[];
  selectedProject: number;
};

type Callbacks = {
  onProgress: (pct: number) => void;
  onReady: () => void;
  onError: () => void;
  onHover: (id: HotspotId | null) => void;
  onSelect: (id: HotspotId | null) => void;
  onTier: (tier: QualityTier, fps: number) => void;
  onInfo: (id: HotspotId) => void;
  onScreenProject: (index: number) => void;
};

const ACCENT = new THREE.Color('#2f5fd0');

/* World-space anchor + focus distance per hotspot (model: room x -2.6..2.5,
   z -2.1..2.0, back wall -Z, left wall -X, camera from south-east). */
const ANCHORS: Record<HotspotId, { pos: THREE.Vector3; dist: number; lift: 'y' | 'z'; dir: THREE.Vector3 }> = {
  projects: { pos: new THREE.Vector3(1.13, 1.12, -1.72), dist: 2.55, lift: 'y', dir: new THREE.Vector3(0.16, 0.3, 1) },
  about: { pos: new THREE.Vector3(0.56, 0.8, -1.34), dist: 2.15, lift: 'y', dir: new THREE.Vector3(0.32, 0.78, 0.82) },
  skills: { pos: new THREE.Vector3(-1.74, 1.02, -1.52), dist: 3.15, lift: 'y', dir: new THREE.Vector3(0.58, 0.34, 1) },
  certificates: { pos: new THREE.Vector3(-0.56, 1.62, -1.95), dist: 2.65, lift: 'z', dir: new THREE.Vector3(0.14, 0.18, 1) },
  github: { pos: new THREE.Vector3(1.78, 1.04, -1.68), dist: 2.25, lift: 'y', dir: new THREE.Vector3(-0.28, 0.3, 1) },
  contact: { pos: new THREE.Vector3(-2.38, 1.05, 1.17), dist: 3.35, lift: 'y', dir: new THREE.Vector3(1, 0.3, 0.48) },
  world: { pos: new THREE.Vector3(1.25, 1.7, -1.98), dist: 3.25, lift: 'z', dir: new THREE.Vector3(0.08, 0.14, 1) },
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
  private curtain: THREE.Mesh | null = null;
  private curtainL: THREE.Mesh | null = null;
  private keyLight: THREE.DirectionalLight | null = null;
  private isMobile = false;
  private data: StudioData | null = null;
  private canvases = new Map<string, { c: HTMLCanvasElement; ctx: CanvasRenderingContext2D; tex: THREE.CanvasTexture }>();
  private screenMesh: THREE.Mesh | null = null;
  private terminalScreen: THREE.Mesh | null = null;
  private bookCoverPivot: THREE.Group | null = null;
  private bookPagePivots: THREE.Group[] = [];
  private bookPageTarget = 0;
  private bookPageAmt = 0;
  private serverDrawer: THREE.Mesh | null = null;
  private certPaper: THREE.Mesh | null = null;
  private phone: THREE.Group | null = null;
  private phoneBase = new THREE.Vector3();
  private plantLeaves: THREE.Group | null = null;
  private lampGlow: THREE.PointLight | null = null;
  private reflection: THREE.Object3D | null = null;
  private ssaoPass: { enabled: boolean } | null = null;
  private bokehPass: { enabled: boolean; uniforms: Record<string, { value: number }> } | null = null;
  private animStartAt = 0;
  private infoAt = 0;
  private infoSent = true;
  private pendingHomeAt = 0;
  private terminalView = 0;
  private visibleProjectStart = 0;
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
    this.isMobile = window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 820;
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
    this.keyLight = key;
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
    /* Procedural shader detail (world-space, model has no UVs): noise grain,
       roughness variation, micro bump normal perturbation, fresnel rim. */
    if (name !== 'screen' && name !== 'glass') {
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
            diffuseColor.rgb *= 0.95 + srN * 0.1;`)
          .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
            roughnessFactor = clamp(roughnessFactor + (srNoise(vWPos * 22.0) - 0.5) * 0.22, 0.05, 1.0);`)
          .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
            {
              float srB = srNoise(vWPos * 46.0);
              vec3 srPerturb = vec3(dFdx(srB), dFdy(srB), 0.0) * 0.55;
              normal = normalize(normal + (viewMatrix * vec4(srPerturb, 0.0)).xyz);
            }`)
          .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
            {
              vec3 srView = normalize(vViewPosition);
              float srFres = pow(1.0 - clamp(dot(normalize(normal), srView), 0.0, 1.0), 3.0);
              totalEmissiveRadiance += vec3(1.0, 0.9, 0.78) * srFres * 0.055;
            }`);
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
      // invisible tap proxy (bookshelf is decor now: GitHub lives on the desk terminal)
      if (id !== 'github') {
        const box = new THREE.Box3().setFromObject(g);
        const size = box.getSize(new THREE.Vector3()).add(new THREE.Vector3(0.16, 0.14, 0.16));
        const center = box.getCenter(new THREE.Vector3());
        const proxy = new THREE.Mesh(
          new THREE.BoxGeometry(size.x, size.y, size.z),
          new THREE.MeshBasicMaterial({ visible: false }),
        );
        proxy.position.copy(center);
        proxy.userData.hotspot = id;
        this.scene.add(proxy);
        this.proxies.push(proxy);
      }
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
    const mkProxy = (id: HotspotId, cx: number, cy: number, cz: number, sx: number, sy: number, sz: number) => {
      const proxy = new THREE.Mesh(
        new THREE.BoxGeometry(sx, sy, sz),
        new THREE.MeshBasicMaterial({ visible: false }),
      );
      proxy.position.set(cx, cy, cz);
      proxy.userData.hotspot = id;
      this.scene.add(proxy);
      this.proxies.push(proxy);
    };
    mkProxy('about', 0.56, 0.86, -1.34, 0.62, 0.34, 0.72); // the book
    mkProxy('github', 1.78, 1.06, -1.68, 0.72, 0.62, 0.5); // desk terminal
    mkProxy('projects', 1.13, 1.14, -1.72, 0.95, 0.62, 0.34); // main monitor
  }

  /* ---------- live-data canvas screens ---------- */

  private makeCanvas(key: string, w: number, h: number) {
    let entry = this.canvases.get(key);
    if (!entry) {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const ctx = c.getContext('2d')!;
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
      entry = { c, ctx, tex };
      this.canvases.set(key, entry);
    }
    return entry;
  }

  private rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
  }

  setData(data: StudioData) {
    this.data = data;
    this.drawAllScreens();
    this.wake();
  }

  setPhoto(url: string) {
    if (!url || !this.data) return;
    this.data.profile.photo = url;
    this.drawBook();
    this.wake();
  }

  private drawAllScreens() {
    this.drawMonitor();
    this.drawTerminal();
    this.drawBook();
    this.drawCert();
    this.drawRack();
    this.drawPhone();
    this.drawWindow();
  }

  private drawMonitor() {
    const { ctx, tex } = this.makeCanvas('monitor', 1024, 576);
    const d = this.data;
    const lang = d?.lang ?? 'id';
    ctx.fillStyle = '#10141c'; ctx.fillRect(0, 0, 1024, 576);
    ctx.fillStyle = '#171e2b'; ctx.fillRect(0, 0, 1024, 64);
    ['#ff5f57', '#febc2e', '#28c840'].forEach((col, i) => {
      ctx.fillStyle = col; ctx.beginPath(); ctx.arc(34 + i * 30, 32, 9, 0, 7); ctx.fill();
    });
    ctx.fillStyle = '#e8edf7'; ctx.font = '700 27px system-ui, sans-serif';
    ctx.fillText(lang === 'id' ? 'Proyek Hilmi' : "Hilmi's Projects", 140, 42);
    ctx.fillStyle = '#7f8ba3'; ctx.font = '600 21px system-ui, sans-serif';
    ctx.fillText(`${d?.projects.length ?? 13} ${lang === 'id' ? 'proyek publik' : 'public projects'}`, 760, 42);
    const projects = d?.projects ?? [];
    const sel = clamp(d?.selectedProject ?? 0, 0, Math.max(0, projects.length - 1));
    this.visibleProjectStart = clamp(sel - 3, 0, Math.max(0, projects.length - 7));
    const hues = ['#2f5fd0', '#7d8c6f', '#c96f4a', '#5b7fb8', '#8a6fb8', '#3f8f7a', '#b85b6e'];
    for (let row = 0; row < 7; row++) {
      const i = this.visibleProjectStart + row;
      const p = projects[i];
      const y = 84 + row * 68;
      if (!p) break;
      if (i === sel) { ctx.fillStyle = '#22365e'; this.rr(ctx, 18, y - 6, 988, 62, 14); ctx.fill(); }
      ctx.fillStyle = hues[i % hues.length];
      this.rr(ctx, 34, y + 2, 46, 46, 12); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = '800 22px system-ui, sans-serif';
      ctx.fillText(p.title.slice(0, 1), 49, y + 33);
      ctx.fillStyle = '#f2f5fb'; ctx.font = '700 25px system-ui, sans-serif';
      ctx.fillText(p.title, 102, y + 24);
      ctx.fillStyle = '#8fa0bb'; ctx.font = '500 19px system-ui, sans-serif';
      ctx.fillText(`${p.category} · ${p.tech.slice(0, 3).join(' · ')}`, 102, y + 49);
      ctx.fillStyle = i === sel ? '#9db9f2' : '#54627c'; ctx.font = '700 20px system-ui, sans-serif';
      ctx.fillText(i === sel ? '●' : '›', 962, y + 34);
    }
    tex.needsUpdate = true;
  }

  private drawTerminal() {
    const { ctx, tex } = this.makeCanvas('terminal', 768, 512);
    const d = this.data;
    ctx.fillStyle = '#0b100e'; ctx.fillRect(0, 0, 768, 512);
    ctx.fillStyle = '#131a17'; ctx.fillRect(0, 0, 768, 46);
    ctx.fillStyle = '#9fd8ae'; ctx.font = '700 20px ui-monospace, monospace';
    ctx.fillText('hilmi@studio: ~/github', 22, 30);
    ctx.fillStyle = '#5f7a68'; ctx.font = '600 17px ui-monospace, monospace';
    ctx.fillText(['[kontribusi]', '[repo]', '[terminal]'][this.terminalView], 560, 30);
    if (this.terminalView === 1) {
      ctx.font = '600 21px ui-monospace, monospace';
      (d?.projects ?? []).slice(0, 9).forEach((p, i) => {
        ctx.fillStyle = '#57d977';
        ctx.fillText('▸', 30, 92 + i * 44);
        ctx.fillStyle = '#d7e8dc';
        ctx.fillText(p.title, 62, 92 + i * 44);
        ctx.fillStyle = '#6f8a78'; ctx.font = '500 17px ui-monospace, monospace';
        ctx.fillText(p.tech[0] ?? '', 470, 92 + i * 44);
        ctx.font = '600 21px ui-monospace, monospace';
      });
    } else if (this.terminalView === 2) {
      ctx.font = '600 20px ui-monospace, monospace';
      const lines = [
        '$ whoami', 'MHFADev — IT Support × Full-Stack', '',
        '$ systemctl status lab', '● lab.service — active (running)', '',
        '$ git log --oneline -3',
        ...(d?.projects ?? []).slice(0, 3).map((p) => `  feat: ${p.title}`),
        '', '$ █',
      ];
      lines.forEach((line, i) => {
        ctx.fillStyle = line.startsWith('$') ? '#57d977' : '#c9d8ce';
        ctx.fillText(line, 30, 88 + i * 36);
      });
    } else {
      ctx.fillStyle = '#d7e8dc'; ctx.font = '800 34px system-ui, sans-serif';
      ctx.fillText('@MHFADev', 30, 96);
      ctx.fillStyle = '#8fb99b'; ctx.font = '600 20px system-ui, sans-serif';
      const total = d?.contrib?.total;
      ctx.fillText(total != null ? `${total.toLocaleString('id-ID')} kontribusi / tahun` : 'github.com/MHFADev', 30, 128);
      const cells = d?.contrib?.cells ?? [];
      const maxWeek = Math.max(52, ...cells.map((c) => c.week + 1));
      const cw = 690 / maxWeek;
      const cols = ['#1c2a20', '#274d33', '#2f7a45', '#3fae5c', '#57d977'];
      for (const cell of cells) {
        ctx.fillStyle = cols[clamp(cell.level, 0, 4)];
        this.rr(ctx, 30 + cell.week * cw, 164 + cell.day * 27, Math.max(4, cw - 2.5), 20, 4);
        ctx.fill();
      }
      if (!cells.length) {
        ctx.fillStyle = '#5f7a68'; ctx.font = '600 19px ui-monospace, monospace';
        ctx.fillText('$ memuat kontribusi…', 30, 220);
      }
    }
    tex.needsUpdate = true;
  }

  private drawBook() {
    const d = this.data;
    const lang = d?.lang ?? 'id';
    // cover
    {
      const { ctx, tex } = this.makeCanvas('book-cover', 512, 704);
      ctx.fillStyle = '#24457f'; ctx.fillRect(0, 0, 512, 704);
      ctx.fillStyle = '#2f5fd0'; ctx.fillRect(0, 0, 512, 190);
      ctx.fillStyle = '#fff'; ctx.font = '800 54px system-ui, sans-serif';
      ctx.fillText(lang === 'id' ? 'TENTANG' : 'ABOUT', 44, 96);
      ctx.fillText('HILMI', 44, 158);
      ctx.font = '600 27px system-ui, sans-serif'; ctx.fillStyle = '#c9d9f7';
      ctx.fillText('Studio Lab · XII TJKT', 44, 250);
      ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(256, 470, 92, 0, 7); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.font = '800 64px system-ui, sans-serif';
      ctx.fillText('H.', 218, 492);
      ctx.font = '600 23px system-ui, sans-serif'; ctx.fillStyle = '#c9d9f7';
      ctx.fillText(d?.profile.location ?? 'Kendari, ID', 44, 650);
      tex.needsUpdate = true;
    }
    // page 1: photo + name
    {
      const { ctx, tex } = this.makeCanvas('book-page1', 512, 704);
      ctx.fillStyle = '#fffdf6'; ctx.fillRect(0, 0, 512, 704);
      ctx.fillStyle = '#e9e2d2'; ctx.fillRect(44, 44, 424, 330);
      ctx.fillStyle = '#2f5fd0'; ctx.font = '800 92px system-ui, sans-serif';
      ctx.fillText('H.', 205, 250);
      ctx.fillStyle = '#1c1a17'; ctx.font = '800 39px system-ui, sans-serif';
      const name = d?.profile.name ?? 'M. Hilmi F.A.';
      ctx.fillText(name.length > 24 ? 'M. Hilmi F.A.' : name, 44, 448);
      ctx.fillStyle = '#2f5fd0'; ctx.font = '700 25px system-ui, sans-serif';
      ctx.fillText(d?.profile.role ?? 'IT Support & Full-Stack', 44, 492);
      ctx.fillStyle = '#6f675a'; ctx.font = '500 23px system-ui, sans-serif';
      ctx.fillText(d?.profile.location ?? '', 44, 540);
      ctx.fillText(lang === 'id' ? 'Siswa XII TJKT · Magang IT & ICT' : 'Grade 12 TJKT · IT & ICT Intern', 44, 578);
      tex.needsUpdate = true;
      const photo = d?.profile.photo;
      if (photo) {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          const scale = Math.max(424 / img.width, 330 / img.height);
          const w = img.width * scale; const h = img.height * scale;
          ctx.save();
          ctx.beginPath(); ctx.rect(44, 44, 424, 330); ctx.clip();
          ctx.drawImage(img, 44 + (424 - w) / 2, 44 + (330 - h) / 2, w, h);
          ctx.restore();
          tex.needsUpdate = true;
          this.wake();
        };
        img.src = photo;
      }
    }
    // page 2: about text
    {
      const { ctx, tex } = this.makeCanvas('book-page2', 512, 704);
      ctx.fillStyle = '#fffdf6'; ctx.fillRect(0, 0, 512, 704);
      ctx.fillStyle = '#2f5fd0'; ctx.font = '800 25px system-ui, sans-serif';
      ctx.fillText(lang === 'id' ? 'HALO, SAYA HILMI' : "HELLO, I'M HILMI", 44, 78);
      ctx.fillStyle = '#38332b'; ctx.font = '500 27px system-ui, sans-serif';
      const words = (d?.profile.about ?? '').split(/\s+/);
      let line = ''; let y = 140;
      for (const word of words) {
        if ((line + word).length > 26) { ctx.fillText(line, 44, y); y += 42; line = ''; }
        line += `${word} `;
        if (y > 560) break;
      }
      if (line && y <= 560) ctx.fillText(line, 44, y);
      ctx.fillStyle = '#8a8378'; ctx.font = '600 21px system-ui, sans-serif';
      ctx.fillText('mhilmi.my.id', 44, 650);
      tex.needsUpdate = true;
    }
  }

  private drawCert() {
    const { ctx, tex } = this.makeCanvas('cert', 640, 480);
    const d = this.data;
    const c = d?.certs[0];
    ctx.fillStyle = '#fffdf6'; ctx.fillRect(0, 0, 640, 480);
    ctx.strokeStyle = '#c9a86a'; ctx.lineWidth = 6; ctx.strokeRect(24, 24, 592, 432);
    ctx.strokeStyle = '#e4d5b4'; ctx.lineWidth = 2; ctx.strokeRect(40, 40, 560, 400);
    ctx.fillStyle = '#8a6d3b'; ctx.font = '800 25px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('SERTIFIKAT', 320, 104);
    ctx.fillStyle = '#1c1a17'; ctx.font = '800 40px system-ui, sans-serif';
    const title = c?.title ?? 'Generatif AI';
    ctx.fillText(title.length > 24 ? `${title.slice(0, 24)}…` : title, 320, 196);
    ctx.fillStyle = '#6f675a'; ctx.font = '600 25px system-ui, sans-serif';
    ctx.fillText([c?.issuer, c?.year].filter(Boolean).join(' · ') || 'CODEPOLITAN · 2026', 320, 248);
    ctx.fillStyle = '#38332b'; ctx.font = '700 27px system-ui, sans-serif';
    ctx.fillText(d?.profile.name ?? 'M. Hilmi F.A.', 320, 330);
    ctx.beginPath(); ctx.arc(320, 402, 30, 0, 7);
    ctx.fillStyle = '#c9a86a'; ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = '800 24px system-ui, sans-serif';
    ctx.fillText('★', 320, 411);
    ctx.textAlign = 'left';
    tex.needsUpdate = true;
  }

  private drawRack() {
    const { ctx, tex } = this.makeCanvas('rack', 512, 256);
    const d = this.data;
    ctx.fillStyle = '#0d1522'; ctx.fillRect(0, 0, 512, 256);
    ctx.fillStyle = '#57d977'; ctx.font = '700 24px ui-monospace, monospace';
    ctx.fillText('● LAB ONLINE', 26, 46);
    ctx.fillStyle = '#9db9f2'; ctx.font = '600 20px ui-monospace, monospace';
    (d?.tech ?? []).slice(0, 6).forEach((t, i) => {
      ctx.fillText(`▸ ${t}`, 26 + (i % 2) * 250, 100 + Math.floor(i / 2) * 44);
    });
    tex.needsUpdate = true;
  }

  private drawPhone() {
    const { ctx, tex } = this.makeCanvas('phone', 320, 640);
    const d = this.data;
    const grad = ctx.createLinearGradient(0, 0, 320, 640);
    grad.addColorStop(0, '#2f5fd0'); grad.addColorStop(1, '#7d5ba8');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, 320, 640);
    ctx.fillStyle = 'rgba(255,255,255,.92)'; ctx.textAlign = 'center';
    ctx.font = '800 58px system-ui, sans-serif';
    const now = new Date();
    ctx.fillText(`${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`, 160, 150);
    ctx.font = '600 22px system-ui, sans-serif';
    ctx.fillText(d?.profile.name ?? 'Hilmi', 160, 196);
    ctx.fillStyle = 'rgba(255,255,255,.22)';
    this.rr(ctx, 28, 300, 264, 92, 24); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = '700 21px system-ui, sans-serif';
    ctx.fillText('Instagram · @mieeeg0reng_', 160, 340);
    ctx.font = '500 18px system-ui, sans-serif';
    ctx.fillText(d?.profile.email ?? '', 160, 372);
    ctx.textAlign = 'left';
    tex.needsUpdate = true;
  }

  private drawWindow() {
    const { ctx, tex } = this.makeCanvas('window', 768, 640);
    const grad = ctx.createLinearGradient(0, 0, 0, 640);
    grad.addColorStop(0, '#f9dcb4'); grad.addColorStop(0.55, '#f4c08a'); grad.addColorStop(1, '#dd9a6b');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, 768, 640);
    ctx.fillStyle = '#fff3d6';
    ctx.beginPath(); ctx.arc(560, 190, 74, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(120,85,60,.38)';
    ctx.beginPath();
    ctx.moveTo(0, 640); ctx.lineTo(0, 470); ctx.lineTo(220, 380); ctx.lineTo(430, 470);
    ctx.lineTo(620, 400); ctx.lineTo(768, 460); ctx.lineTo(768, 640); ctx.closePath(); ctx.fill();
    tex.needsUpdate = true;
  }

  /* ---------- physical props added to the room ---------- */

  private std(color: number, rough = 0.7, metal = 0) {
    return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, envMapIntensity: 0.65 });
  }

  private buildExtras() {
    const add = (mesh: THREE.Mesh, parent: THREE.Object3D = this.extras) => {
      mesh.castShadow = true; mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    };
    const noShadow = (mesh: THREE.Mesh) => { mesh.castShadow = false; mesh.receiveShadow = false; return mesh; };

    /* main monitor screen = live project UI (existing physical screen mesh) */
    const screenNode = this.scene.getObjectByName('hotspot_projects_screen') as THREE.Mesh | undefined;
    if (screenNode) {
      this.screenMesh = screenNode;
      const { tex } = this.makeCanvas('monitor', 1024, 576);
      tex.center.set(0.5, 0.5);
      tex.rotation = Math.PI;
      tex.wrapS = THREE.RepeatWrapping;
      tex.repeat.x = -1;
      screenNode.material = new THREE.MeshStandardMaterial({
        map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.55, roughness: 0.18,
      });
    }

    /* --- THE BOOK on the desk (About) --- */
    const book = new THREE.Group();
    book.name = 'hotspot_about_book';
    book.position.set(0.6, 0.762, -1.3);
    book.scale.setScalar(0.68);
    book.rotation.y = -0.3;
    this.extras.add(book);
    const pagesBlock = add(new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.032, 0.45), this.std(0xfff6e6, 0.95)), book);
    pagesBlock.position.y = 0.016;
    const backCover = add(new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.008, 0.47), this.std(0x24457f, 0.55)), book);
    backCover.position.y = 0.004;
    // page 2 (revealed after flip), page 1, then cover — all hinged at the spine (left edge)
    const mkLeaf = (texKey: string, y: number) => {
      const pivot = new THREE.Group();
      pivot.position.set(-0.165, y, 0);
      book.add(pivot);
      const { tex } = this.makeCanvas(texKey, 512, 704);
      const leaf = new THREE.Mesh(
        new THREE.PlaneGeometry(0.33, 0.45),
        new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92, side: THREE.DoubleSide }),
      );
      leaf.rotation.x = -Math.PI / 2;
      leaf.position.x = 0.165;
      leaf.receiveShadow = true;
      pivot.add(leaf);
      return pivot;
    };
    const page2 = mkLeaf('book-page2', 0.034);
    const page1 = mkLeaf('book-page1', 0.037);
    this.bookPagePivots = [page1, page2];
    const coverPivot = new THREE.Group();
    coverPivot.position.set(-0.175, 0.042, 0);
    book.add(coverPivot);
    const { tex: coverTex } = this.makeCanvas('book-cover', 512, 704);
    const cover = new THREE.Mesh(
      new THREE.BoxGeometry(0.35, 0.007, 0.47),
      [
        this.std(0x24457f, 0.55), this.std(0x24457f, 0.55),
        new THREE.MeshStandardMaterial({ map: coverTex, roughness: 0.5 }),
        this.std(0x1d3a6e, 0.6), this.std(0x24457f, 0.55), this.std(0x24457f, 0.55),
      ],
    );
    cover.position.x = 0.175;
    cover.castShadow = true; cover.receiveShadow = true;
    coverPivot.add(cover);
    this.bookCoverPivot = coverPivot;

    /* --- second monitor = GitHub terminal, on the desk --- */
    const term = new THREE.Group();
    term.name = 'hotspot_github_terminal';
    term.position.set(1.87, 0.762, -1.83);
    term.rotation.y = -0.55;
    term.scale.setScalar(0.88);
    this.extras.add(term);
    const termFrame = add(new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.38, 0.03), this.std(0x1c1a17, 0.45, 0.3)), term);
    termFrame.position.y = 0.3;
    const { tex: termTex } = this.makeCanvas('terminal', 768, 512);
    this.terminalScreen = noShadow(new THREE.Mesh(
      new THREE.PlaneGeometry(0.54, 0.34),
      new THREE.MeshStandardMaterial({ map: termTex, emissive: 0xffffff, emissiveMap: termTex, emissiveIntensity: 0.75, roughness: 0.2 }),
    ));
    this.terminalScreen.position.set(0, 0.3, 0.017);
    term.add(this.terminalScreen);
    const termNeck = add(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, 0.03), this.std(0x3a3835, 0.4, 0.6)), term);
    termNeck.position.y = 0.07;
    const termFoot = add(new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.018, 0.16), this.std(0x3a3835, 0.4, 0.6)), term);
    termFoot.position.y = 0.009;

    /* keyboard + mouse in front of the main monitor */
    const kb = add(new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.022, 0.15), this.std(0xf2ede2, 0.6)));
    kb.position.set(1.13, 0.773, -1.36);
    const mouse = add(new THREE.Mesh(new THREE.SphereGeometry(0.035, 18, 12), this.std(0xf2ede2, 0.45)));
    mouse.scale.set(1, 0.55, 1.45);
    mouse.position.set(1.46, 0.78, -1.36);

    /* phone lying on the desk (Contact) */
    this.phone = new THREE.Group();
    this.phone.position.set(1.52, 0.768, -1.5);
    this.phone.rotation.y = 0.5;
    this.phoneBase.copy(this.phone.position);
    this.extras.add(this.phone);
    const phoneBody = add(new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.012, 0.17), this.std(0x1c1a17, 0.35, 0.4)), this.phone);
    phoneBody.position.y = 0.006;
    const { tex: phoneTex } = this.makeCanvas('phone', 320, 640);
    const phoneScreen = noShadow(new THREE.Mesh(
      new THREE.PlaneGeometry(0.078, 0.162),
      new THREE.MeshStandardMaterial({ map: phoneTex, emissive: 0xffffff, emissiveMap: phoneTex, emissiveIntensity: 0.5, roughness: 0.15 }),
    ));
    phoneScreen.rotation.x = -Math.PI / 2;
    phoneScreen.position.y = 0.013;
    this.phone.add(phoneScreen);

    /* mug + small plant + desk lamp (physical desk dressing) */
    const mug = add(new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.034, 0.09, 20), this.std(0xc96f4a, 0.5)));
    mug.position.set(0.94, 0.807, -1.42);
    const coffee = noShadow(new THREE.Mesh(new THREE.CircleGeometry(0.034, 20), this.std(0x3a2415, 0.25)));
    coffee.rotation.x = -Math.PI / 2;
    coffee.position.set(0.94, 0.848, -1.42);
    this.extras.add(coffee);
    const pot = add(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.04, 0.09, 16), this.std(0xe8e0d0, 0.8)));
    pot.position.set(0.4, 0.807, -1.78);
    this.plantLeaves = new THREE.Group();
    this.plantLeaves.position.set(0.4, 0.85, -1.78);
    this.extras.add(this.plantLeaves);
    for (let i = 0; i < 7; i++) {
      const leaf = add(new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.17, 6), this.std(0x5b7d4f, 0.9)), this.plantLeaves);
      const a = (i / 7) * Math.PI * 2;
      leaf.position.set(Math.cos(a) * 0.03, 0.07, Math.sin(a) * 0.03);
      leaf.rotation.set(Math.sin(a) * 0.5, 0, Math.cos(a) * 0.5);
    }
    const lampBase = add(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.025, 18), this.std(0x2f5fd0, 0.45, 0.3)));
    lampBase.position.set(0.42, 0.775, -1.86);
    const lampArm = add(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.42, 10), this.std(0x2f5fd0, 0.45, 0.3)));
    lampArm.position.set(0.47, 0.97, -1.86);
    lampArm.rotation.z = -0.35;
    const lampHead = add(new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.09, 20, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x2f5fd0, roughness: 0.45, metalness: 0.3, side: THREE.DoubleSide, emissive: 0xffd9a0, emissiveIntensity: 0.12 })));
    lampHead.position.set(0.56, 1.16, -1.86);
    lampHead.rotation.z = 0.7;
    this.lampGlow = new THREE.PointLight(0xffd9a0, 0, 2.2, 1.8);
    this.lampGlow.position.set(0.58, 1.12, -1.82);
    this.extras.add(this.lampGlow);

    /* --- server rack: physical LEDs, sliding unit, display, cable --- */
    for (let i = 0; i < 8; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0x10233f, emissive: ACCENT.clone(), emissiveIntensity: 0.4, roughness: 0.4,
      });
      this.ledMats.push(mat);
      const led = noShadow(new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.035, 0.014), mat));
      led.position.set(-2.04, 0.42 + i * 0.16, -1.288);
      this.extras.add(led);
    }
    this.serverDrawer = add(new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.17, 0.5), this.std(0x2c2f36, 0.45, 0.5)));
    this.serverDrawer.position.set(-1.74, 0.62, -1.56);
    const { tex: rackTex } = this.makeCanvas('rack', 512, 256);
    const rackScreen = noShadow(new THREE.Mesh(
      new THREE.PlaneGeometry(0.44, 0.22),
      new THREE.MeshStandardMaterial({ map: rackTex, emissive: 0xffffff, emissiveMap: rackTex, emissiveIntensity: 0.7, roughness: 0.2 }),
    ));
    rackScreen.position.set(-1.74, 1.52, -1.288);
    this.extras.add(rackScreen);
    const cableCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.42, 1.66, -1.3),
      new THREE.Vector3(-1.36, 1.1, -1.24),
      new THREE.Vector3(-1.44, 0.55, -1.28),
      new THREE.Vector3(-1.38, 0.12, -1.2),
    ]);
    const cable = add(new THREE.Mesh(
      new THREE.TubeGeometry(cableCurve, 32, 0.016, 8),
      this.std(0x2f5fd0, 0.55),
    ));
    cable.castShadow = false;
    for (let i = 0; i < 3; i++) {
      const dot = noShadow(new THREE.Mesh(
        new THREE.SphereGeometry(0.024, 10, 10),
        new THREE.MeshBasicMaterial({ color: 0x9db9f2, transparent: true, opacity: 0 }),
      ));
      dot.userData.curve = cableCurve;
      this.pulseDots.push(dot);
      this.extras.add(dot);
    }

    /* --- certificate paper inside its wall frame --- */
    const { tex: certTex } = this.makeCanvas('cert', 640, 480);
    this.certPaper = noShadow(new THREE.Mesh(
      new THREE.PlaneGeometry(0.6, 0.34),
      new THREE.MeshStandardMaterial({ map: certTex, roughness: 0.85, emissive: 0xfff6e6, emissiveMap: certTex, emissiveIntensity: 0.12 }),
    ));
    this.certPaper.position.set(-0.56, 1.62, -1.958);
    this.extras.add(this.certPaper);

    /* --- contact door glow --- */
    this.doorGlow = noShadow(new THREE.Mesh(
      new THREE.PlaneGeometry(0.9, 2.05),
      new THREE.MeshBasicMaterial({
        color: 0xffd9a0, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      }),
    ));
    this.doorGlow.position.set(-2.52, 1.03, 1.17);
    this.doorGlow.rotation.y = Math.PI / 2;
    this.extras.add(this.doorGlow);

    /* --- window: outside scene + two physical curtains + light shaft --- */
    const { tex: winTex } = this.makeCanvas('window', 768, 640);
    const outside = noShadow(new THREE.Mesh(
      new THREE.PlaneGeometry(1.9, 1.55),
      new THREE.MeshBasicMaterial({ map: winTex }),
    ));
    outside.position.set(1.25, 1.72, -2.09);
    this.extras.add(outside);
    const curtainMat = new THREE.MeshStandardMaterial({
      color: 0xf3ead9, roughness: 1, side: THREE.DoubleSide,
      emissive: 0xffe3c2, emissiveIntensity: 0.14,
    });
    const mkCurtain = (x: number) => {
      const geo = new THREE.PlaneGeometry(0.42, 1.62, 12, 1);
      const posAttr = geo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < posAttr.count; i++) {
        posAttr.setZ(i, Math.sin(posAttr.getX(i) * 26) * 0.035);
      }
      geo.computeVertexNormals();
      const m = add(new THREE.Mesh(geo, curtainMat));
      m.position.set(x, 1.72, -1.9);
      m.userData.baseX = x;
      return m;
    };
    this.curtainL = mkCurtain(0.52);
    this.curtain = mkCurtain(1.98);
    this.shaft = noShadow(new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 2.6),
      new THREE.MeshBasicMaterial({
        color: 0xffe3c2, transparent: true, opacity: 0.05,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      }),
    ));
    this.shaft.position.set(0.85, 1.15, -1.35);
    this.shaft.rotation.set(0.5, 0.25, 0.35);
    this.extras.add(this.shaft);

    /* glossy floor reflection (desktop high tier only) */
    try {
      const refl = new Reflector(new THREE.PlaneGeometry(3.6, 2.4), {
        clipBias: 0.003,
        textureWidth: 512,
        textureHeight: 512,
        color: 0x9a938a,
      });
      refl.rotation.x = -Math.PI / 2;
      refl.position.set(0, 0.006, -0.35);
      const rm = refl.material as THREE.ShaderMaterial;
      rm.transparent = true;
      rm.fragmentShader = rm.fragmentShader.replace(
        'gl_FragColor = vec4( blendOverlay( base.rgb, color ), 1.0 );',
        'gl_FragColor = vec4( blendOverlay( base.rgb, color ), 0.16 );',
      );
      refl.visible = false;
      this.reflection = refl;
      this.extras.add(refl);
    } catch { this.reflection = null; }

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
      const b = noShadow(new THREE.Mesh(
        new THREE.PlaneGeometry(w, d),
        new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, opacity: 0.5 }),
      ));
      b.rotation.x = -Math.PI / 2;
      b.position.set(x, 0.012, z);
      b.renderOrder = 1;
      this.extras.add(b);
    }
    this.drawAllScreens();
  }

  /* ---------- quality ---------- */

  private applyTier(notify = true) {
    const dprCap = this.tier === 'high' ? 2 : this.tier === 'medium' ? 1.5 : 1.25;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
    this.dust.visible = this.tier === 'high' && !this.isMobile;
    if (this.shaft) this.shaft.visible = this.tier !== 'low';
    if (this.bloomPass) this.bloomPass.enabled = this.tier !== 'low';
    if (this.ssaoPass) this.ssaoPass.enabled = this.tier === 'high' && !this.isMobile;
    if (this.bokehPass) this.bokehPass.enabled = this.tier === 'high' && !this.isMobile && !!this.focusId;
    if (this.reflection) this.reflection.visible = false; // planar mirror edge read as a rug; glossy floor + env carries it
    if (this.keyLight) {
      const size = this.tier === 'high' ? 2048 : 1024;
      if (this.keyLight.shadow.mapSize.x !== size) {
        this.keyLight.shadow.mapSize.set(size, size);
        this.keyLight.shadow.map?.dispose();
        this.keyLight.shadow.map = null;
      }
      this.keyLight.castShadow = this.tier !== 'low' || !this.isMobile;
    }
    if (this.tier !== 'low' && !this.composer) void this.setupComposer();
    this.resize();
    if (notify) this.cb.onTier(this.tier, 0);
    this.wake();
  }

  private async setupComposer() {
    try {
      const [{ EffectComposer }, { RenderPass }, { UnrealBloomPass }, { ShaderPass }, { OutputPass }, { BokehPass }] =
        await Promise.all([
          import('three/examples/jsm/postprocessing/EffectComposer.js'),
          import('three/examples/jsm/postprocessing/RenderPass.js'),
          import('three/examples/jsm/postprocessing/UnrealBloomPass.js'),
          import('three/examples/jsm/postprocessing/ShaderPass.js'),
          import('three/examples/jsm/postprocessing/OutputPass.js'),
          import('three/examples/jsm/postprocessing/BokehPass.js'),
        ]);
      if (this.disposed) return;
      const size = new THREE.Vector2();
      this.renderer.getSize(size);
      const rt = new THREE.WebGLRenderTarget(size.x, size.y, { samples: this.tier === 'high' ? 4 : 2 });
      const composer = new EffectComposer(this.renderer, rt);
      composer.addPass(new RenderPass(this.scene, this.camera));
      // AO is baked (contact blobs + shadow) — cheaper than SSAO and mobile-safe
      try {
        const bokeh = new BokehPass(this.scene, this.camera, {
          focus: 6.5, aperture: 0.00012, maxblur: 0.0045,
        });
        bokeh.enabled = false;
        composer.addPass(bokeh);
        this.bokehPass = bokeh as unknown as { enabled: boolean; uniforms: Record<string, { value: number }> };
      } catch { this.bokehPass = null; }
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
      this.isMobile = window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 820;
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
    // park far + high: the room sits blurred behind the intro overlay
    this.camera.position.copy(this.poseFromSpherical(home.az + 0.42, 0.66, home.radius * 1.75, home.target));
    this.camera.lookAt(home.target);
    this.introDone = false;
  }

  enter(id: HotspotId | null) {
    if (this.introDone && !id) return;
    this.introDone = true;
    if (id) { this.focus(id); return; }
    const home = this.homePose();
    if (this.reduced) {
      this.camera.position.copy(this.poseFromSpherical(home.az, home.polar, home.radius, home.target));
      this.target.copy(home.target);
      this.camera.lookAt(home.target);
      this.wake();
      return;
    }
    this.flight = {
      fromPos: this.camera.position.clone(),
      toPos: this.poseFromSpherical(home.az, home.polar, home.radius, home.target),
      fromTgt: this.target.clone(), toTgt: home.target.clone(),
      start: performance.now(), dur: 1450, dir: 1,
    };
    this.windLife = 1;
    this.wake();
  }

  skipIntro() {
    if (this.introDone || !this.flight) return;
    this.flight.start = performance.now() - this.flight.dur;
    this.wake();
  }

  focus(id: HotspotId | null, instant = false) {
    this.introDone = true;
    this.focusId = id;
    this.idleSince = performance.now();
    this.bookPageTarget = 0;
    if (this.bokehPass) this.bokehPass.enabled = this.tier === 'high' && !this.isMobile && !!id;
    const portrait = this.canvas.clientHeight > this.canvas.clientWidth;
    let toPos: THREE.Vector3;
    let toTgt: THREE.Vector3;
    if (id) {
      const a = ANCHORS[id];
      const dir = a.dir.clone().normalize();
      toTgt = a.pos.clone();
      if (portrait) toTgt.y -= 0.3; else toTgt.x += 0.42;
      toPos = a.pos.clone().add(dir.multiplyScalar(a.dist * (portrait ? 1.28 : 1)));
    } else {
      const home = this.homePose();
      this.azimuth = home.az; this.polar = home.polar; this.radius = home.radius;
      toTgt = home.target;
      toPos = this.poseFromSpherical(home.az, home.polar, home.radius, home.target);
    }
    const now = performance.now();
    if (this.reduced || instant) {
      this.flight = null;
      this.pendingHomeAt = 0;
      this.camera.position.copy(toPos);
      this.target.copy(toTgt);
      this.camera.lookAt(toTgt);
      this.animStartAt = now;
      this.infoAt = now;
      this.infoSent = !id;
      if (id) this.focusAmt.set(id, 1);
      this.wake();
      return;
    }
    if (id) {
      // stage 1 camera flight, stage 2 object animation, stage 3 info panel
      const dur = 1080;
      this.flight = {
        fromPos: this.camera.position.clone(), toPos,
        fromTgt: this.target.clone(), toTgt,
        start: now, dur, dir: 1,
      };
      this.pendingHomeAt = 0;
      this.animStartAt = now + dur * 0.82;
      this.infoAt = now + dur + 780;
      this.infoSent = false;
      this.windLife = 1;
    } else {
      // closing: object animation reverses first, then the camera flies home
      this.pendingHomeAt = now + 460;
      this.infoSent = true;
      this.flight = null;
    }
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

  /** Tap on a live screen / book while focused = deeper interaction. */
  private pickScreen(): boolean {
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const targets: THREE.Object3D[] = [];
    if (this.screenMesh) targets.push(this.screenMesh);
    if (this.terminalScreen) targets.push(this.terminalScreen);
    const hits = this.raycaster.intersectObjects(targets, false);
    if (!hits.length) return false;
    const hit = hits[0];
    if (hit.object === this.screenMesh && hit.uv) {
      const row = Math.floor((1 - hit.uv.y - 0.145) / 0.118);
      if (row >= 0 && row < 7) {
        const idx = this.visibleProjectStart + row;
        if (this.data && idx < this.data.projects.length) {
          this.cb.onScreenProject(idx);
          if (this.focusId !== 'projects') this.cb.onSelect('projects');
          return true;
        }
      }
      return false;
    }
    if (hit.object === this.terminalScreen) {
      this.terminalView = (this.terminalView + 1) % 3;
      this.drawTerminal();
      if (this.focusId !== 'github') this.cb.onSelect('github');
      this.wake();
      return true;
    }
    return false;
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
        if (this.pickScreen()) { this.idleSince = performance.now(); this.wake(); return; }
        const id = this.pick();
        if (id && id === this.focusId && id === 'about') {
          this.bookPageTarget = this.bookPageTarget >= 1 ? 0 : 1;
          this.wake();
          return;
        }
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
    /* staged sequence: info panel only after flight + object animation */
    if (!this.infoSent && this.focusId && now >= this.infoAt) {
      this.infoSent = true;
      this.cb.onInfo(this.focusId);
    }
    if (this.pendingHomeAt && now >= this.pendingHomeAt && !this.focusId) {
      this.pendingHomeAt = 0;
      const home = this.homePose();
      this.flight = {
        fromPos: this.camera.position.clone(),
        toPos: this.poseFromSpherical(home.az, home.polar, home.radius, home.target),
        fromTgt: this.target.clone(), toTgt: home.target.clone(),
        start: now, dur: 1000, dir: -1,
      };
      this.windLife = 1;
    }
    if (this.pendingHomeAt) active = true;
    /* flight with wind drama */
    if (this.flight) {
      active = true;
      const f = this.flight;
      const raw = clamp((now - f.start) / f.dur, 0, 1);
      const e = easeInOut(raw);
      const pos = f.fromPos.clone().lerp(f.toPos, e);
      pos.y += Math.sin(raw * Math.PI) * 0.34;
      const shake = this.reduced ? 0 : Math.sin(raw * Math.PI * 2) * 0.012 * (1 - raw) + (raw > 0.92 ? Math.sin((raw - 0.92) * 60) * 0.006 * (1 - raw) * 12 : 0);
      pos.x += shake; pos.y += shake * 0.6;
      this.camera.position.copy(pos);
      this.target.copy(f.fromTgt.clone().lerp(f.toTgt, e));
      this.camera.lookAt(this.target);
      this.camera.rotateZ(this.reduced ? 0 : Math.sin(raw * Math.PI) * 0.035 * f.dir);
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
      if (!this.focusId && !this.dragging && (Math.abs(this.velAz) > 0.0004 || Math.abs(this.velPolar) > 0.0004)) {
        const home = this.homePose();
        this.azimuth = clamp(this.azimuth + this.velAz, home.az - 0.61, home.az + 0.61);
        this.polar = clamp(this.polar + this.velPolar, 0.62, 1.22);
        this.velAz *= 0.92; this.velPolar *= 0.92;
        active = true;
      }
      if (!this.focusId && this.introDone) this.applyOrbitCamera();
      else if (this.focusId) this.camera.lookAt(this.target);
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
    /* per-hotspot focus amount: object animation starts after the flight */
    const idleLong = now - this.idleSince > 25000;
    const desktopIdle = !this.isMobile && !idleLong && !this.reduced;
    for (const id of HOTSPOT_IDS) {
      const stageReady = this.focusId !== id || now >= this.animStartAt;
      const targetAmt = this.focusId === id
        ? (stageReady ? 1 : 0)
        : this.hoverId === id ? 0.3 : 0;
      let amt = this.focusAmt.get(id) || 0;
      if (Math.abs(amt - targetAmt) > 0.002) {
        amt = lerp(amt, targetAmt, 1 - Math.pow(0.012, dt));
        if (Math.abs(amt - targetAmt) <= 0.002) amt = targetAmt;
        this.focusAmt.set(id, amt);
        active = true;
      }
      const g = this.groups.get(id);
      const base = this.basePos.get(id);
      if (g && base && id !== 'about' && id !== 'github' && id !== 'projects') {
        const lift = amt * 0.02;
        if (ANCHORS[id].lift === 'y') g.position.set(base.x, base.y + lift, base.z);
        else g.position.set(base.x, base.y, base.z + lift);
      }
      const shouldAnimate = amt > 0.01 || (desktopIdle && (id === 'skills' || id === 'world' || id === 'about' || id === 'projects'));
      if (shouldAnimate) {
        const animating = this.animateHotspot(id, amt, t, dt, desktopIdle);
        active = active || animating;
      }
    }
    /* book extra page flip (tap the open book) */
    if (Math.abs(this.bookPageAmt - this.bookPageTarget) > 0.002) {
      this.bookPageAmt = lerp(this.bookPageAmt, this.bookPageTarget, 1 - Math.pow(0.01, dt));
      active = true;
    }
    if (this.dust.visible && desktopIdle) {
      this.dust.rotation.y = Math.sin(t * 0.05) * 0.02;
      this.dust.position.y = Math.sin(t * 0.3) * 0.03;
      active = true;
    }
    if (this.plantLeaves && desktopIdle) {
      this.plantLeaves.rotation.z = Math.sin(t * 1.2) * 0.04;
      this.plantLeaves.rotation.x = Math.cos(t * 0.9) * 0.03;
      active = true;
    }
    if (this.grainPass) this.grainPass.uniforms.uTime.value = t % 10;
    if (!this.infoSent) active = true;
    return active;
  }

  private animateHotspot(id: HotspotId, amt: number, t: number, dt: number, desktopIdle: boolean): boolean {
    let active = amt > 0.01;
    const e = easeInOut(clamp(amt, 0, 1));
    switch (id) {
      case 'projects': {
        // the physical monitor wakes up; its screen already shows live data
        const sm = this.screenMesh?.material as THREE.MeshStandardMaterial | undefined;
        if (sm) {
          const idleGlow = desktopIdle && amt < 0.05 ? 0.42 + Math.sin(t * 1.6) * 0.05 : 0.4;
          sm.emissiveIntensity = idleGlow + e * 0.75;
        }
        for (const m of this.screenMats) {
          m.emissive = ACCENT.clone();
          m.emissiveIntensity = e * 0.5;
        }
        if (this.lampGlow) this.lampGlow.intensity = e * 2.4;
        break;
      }
      case 'about': {
        // chair turns a little; the physical book opens cover, then pages
        const g = this.groups.get('about');
        if (g && !this.reduced) {
          g.rotation.y = (desktopIdle && amt < 0.05 ? Math.sin(t * 0.5) * 0.07 : Math.sin(t * 0.8) * 0.1 * e) + e * 0.22;
        }
        if (this.bookCoverPivot) {
          const cover = clamp(e * 1.5, 0, 1);
          this.bookCoverPivot.rotation.z = easeInOut(cover) * 2.92;
        }
        const [page1, page2] = this.bookPagePivots;
        if (page1) {
          const flip = clamp((e - 0.45) * 1.8, 0, 1) * 0.16 + this.bookPageAmt * 0.84;
          page1.rotation.z = easeInOut(clamp(flip, 0, 1)) * 2.95;
        }
        if (page2) {
          const flip = clamp((e - 0.6) * 1.8, 0, 1) * 0.1;
          page2.rotation.z = easeInOut(flip) * 2.95;
        }
        if (this.lampGlow && this.focusId === 'about') this.lampGlow.intensity = e * 1.8;
        break;
      }
      case 'skills': {
        const idle = this.focusId !== 'skills';
        this.ledMats.forEach((m, i) => {
          const seq = idle
            ? (Math.floor(t * 1.4) % 8 === i ? 1.7 : 0.35)
            : (Math.floor(t * 7) % 8 === i ? 3.4 : 0.8 + e);
          m.emissiveIntensity = lerp(m.emissiveIntensity, seq, 0.35);
        });
        if (this.accentMat) this.accentMat.emissiveIntensity = 0.55 + e * (1.2 + Math.sin(t * 5) * 0.5);
        if (this.serverDrawer) {
          this.serverDrawer.position.z = -1.56 + e * 0.17;
        }
        this.pulseDots.forEach((d, i) => {
          const m = d.material as THREE.MeshBasicMaterial;
          m.opacity = e * 0.95;
          d.visible = e > 0.02;
          const curve = d.userData.curve as THREE.CatmullRomCurve3;
          const ph = (t * 0.32 + i / 3) % 1;
          d.position.copy(curve.getPoint(ph));
        });
        active = true;
        break;
      }
      case 'certificates': {
        const g = this.groups.get('certificates');
        if (g) g.rotation.x = -e * 0.055;
        if (this.certPaper) {
          this.certPaper.position.z = -1.958 + e * 0.035;
          const m = this.certPaper.material as THREE.MeshStandardMaterial;
          m.emissiveIntensity = 0.12 + e * (0.4 + Math.sin(t * 2.2) * 0.12);
        }
        if (this.certMat) {
          this.certMat.emissive = new THREE.Color(0xfff1d6);
          this.certMat.emissiveIntensity = e * 0.3;
        }
        break;
      }
      case 'github': {
        // terminal screen brightens; contribution cells already drawn from live data
        const tm = this.terminalScreen?.material as THREE.MeshStandardMaterial | undefined;
        if (tm) tm.emissiveIntensity = 0.55 + e * (0.65 + Math.sin(t * 2.6) * 0.06);
        break;
      }
      case 'contact': {
        if (this.door) this.door.rotation.y = e * 0.95;
        if (this.doorGlow) {
          const m = this.doorGlow.material as THREE.MeshBasicMaterial;
          m.opacity = e * (0.36 + Math.sin(t * 2.2) * 0.05);
          this.doorGlow.visible = e > 0.02;
        }
        if (this.phone) {
          const buzz = e > 0.55 && !this.reduced ? Math.sin(t * 46) * 0.0016 * e : 0;
          this.phone.position.set(this.phoneBase.x + buzz, this.phoneBase.y, this.phoneBase.z + buzz * 0.6);
          this.phone.rotation.y = 0.5 + (e > 0.55 ? Math.sin(t * 30) * 0.01 * e : 0);
        }
        break;
      }
      case 'world': {
        const sway = this.reduced ? 0 : Math.sin(t * 1.1) * (desktopIdle ? 0.035 : 0) ;
        if (this.curtain) {
          this.curtain.position.x = (this.curtain.userData.baseX as number) + e * 0.24;
          this.curtain.rotation.y = sway + e * 0.18;
          this.curtain.scale.x = 1 - e * 0.35;
        }
        if (this.curtainL) {
          this.curtainL.position.x = (this.curtainL.userData.baseX as number) - e * 0.24;
          this.curtainL.rotation.y = -sway - e * 0.18;
          this.curtainL.scale.x = 1 - e * 0.35;
        }
        if (this.shaft) {
          const m = this.shaft.material as THREE.MeshBasicMaterial;
          m.opacity = 0.028 + e * 0.07;
        }
        active = desktopIdle || e > 0.01;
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
