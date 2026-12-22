import * as THREE from 'three';
import { LAPS } from '../config';
import { Track, isNight, SECRET_IN0, SECRET_IN1, type Fork, type TrackDef } from './track';
import { TRACKS } from './tracks';
import { World, THEMES } from './world';
import { Ship, BASE_SPEED } from './ship';
const BARRIERS_ON = false;
const INTRO_S = 3.6;
import { isTV, isTouch } from '../env';
import { GhostRecorder, loadGhost, saveGhost, ghostAt, ghostTimeAtS, type GhostLap } from './ghost';
import { SHIPS, setShipEnv, currentShipEnv, setShipRim, shipRim, type ShipDef } from './shipmodels';
import { ShipStudio } from './studio';
import { buildEnv, loadCityEnvPhoto, envUsesPhoto } from './envmap';
import { AiDriver, setPressLookup, type Difficulty } from './ai';
import { ItemSystem, type ItemId } from './items';
import { Hazards, type HazardKind } from './hazards';
import { Deep, addCaustics, deepU } from './deep';
import { Cryo, addFrost } from './cryo';
import { Mecha, addMechDetail } from './mecha';
import { ChromeSpire } from './spire';
import { NeonCity, addNeonRoad } from './neoncity';
import { secretWalls, secretAlleyDeco } from './secret';
import { EmberCanyon, addEmberRoad, addEmberRock } from './ember';
import { activateSpecial, aiWantsSpecial, needsRivals, specialOf, updateSpecial, type SpecialCtx, type SpecialId } from './specials';
import { ChaseCam } from './camera';
import { Ambient } from './ambient';
import { Weather, type WeatherMode } from './weather';
import { load, save } from '../storage';
import { Streaks, Sparks } from './fx';
import { Post } from './post';
import { RoadMirror } from './mirror';
import { PREVIEW, loadPreviewSky, loadEmberSky, loadCryoSky, loadPreviewRocks, loadPreviewCity, loadPreviewEmberRocks, loadPreviewMech, loadPreviewPillars, loadPreviewGate, loadPreviewArch, facadeMaterial, facadeSnow, neonEdges, type PreviewSky, type PreviewRocks, type PreviewCity, loadPreviewCell } from './preview';

export type GameState = 'menu' | 'countdown' | 'racing' | 'paused' | 'finished';
export type Quality = 'auto' | 'high' | 'low' | 'ultra';

export interface GameEvents {
  countdown(n: number): void;
  go(): void;
  lap(lapNo: number, lapMs: number, isBest: boolean): void;
  lastLap(): void;
  finish(totalMs: number, laps: number[], place: number): void;
  bump(): void;
  knockout(): void;
  respawn(): void;
  land(): void;
  itemGot(item: ItemId): void;
  itemUsed(item: ItemId): void;
  itemHit(item: ItemId): void;
  itemScored(item: ItemId): void;
  /** Spelaren träffades av en banfara. */
  hazard(kind: HazardKind): void;
  /** Press slog ner nära spelaren (0–1). */
  slam(k: number): void;
  /** En special tändes (player = spelarens egen). */
  special(id: SpecialId, player: boolean): void;
  /** Spelaren passerar en avfart: true = tog sidovägen. */
  route(side: boolean, fork: Fork): void;
  fell(): void;
  hitWall(): void;
  boost(pad?: boolean): void;
}

export interface Controls {
  steer(dt: number): number;
  boost(): boolean;
  brake(): boolean;
  /** Sant en gång per tryck på föremålsknappen. */
  item(): boolean;
  /** Sant en gång per tryck på specialknappen. */
  special?(): boolean;
}

export const FIELD = 8; // spelare + 7 datorstyrda
const GRID_SLOT_PLAYER = 5;

export interface Racer {
  ship: Ship;
  ai: AiDriver;
}

const LIVERIES: Array<Partial<ShipDef> & { number: string }> = [
  { base: '#e8eef8', stripe: '#ff3b2e', stripe2: '#16181f', accent: 0xff3b2e, glow: 0xff6a4a, number: '02' },
  { base: '#ffd23a', stripe: '#16181f', stripe2: '#ff2bd6', accent: 0xffd23a, glow: 0xffd23a, number: '11' },
  { base: '#3a7bff', stripe: '#e8f0ff', stripe2: '#19e6ff', accent: 0x19e6ff, glow: 0x6ab4ff, number: '19' },
  { base: '#16181f', stripe: '#b6ff2a', stripe2: '#e8f0ff', accent: 0xb6ff2a, glow: 0xb6ff2a, number: '31' },
  { base: '#8f4bff', stripe: '#e8f0ff', stripe2: '#ff9a1f', accent: 0xff9a1f, glow: 0xb48bff, number: '44' },
  { base: '#ff6a00', stripe: '#16181f', stripe2: '#e8f0ff', accent: 0xe8f0ff, glow: 0xff9a40, number: '57' },
  { base: '#19c9a0', stripe: '#0f2a22', stripe2: '#ffffff', accent: 0xffffff, glow: 0x6affd0, number: '69' },
];

export class Game {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  track: Track;
  world: World;
  items!: ItemSystem;
  hazards: Hazards | null = null;
  private deep: Deep | null = null;
  private cryo: Cryo | null = null;
  private mecha: Mecha | null = null;
  private spire: ChromeSpire | null = null;
  private spireTrack: unknown = null;
  private neonCity: NeonCity | null = null;
  private emberC: EmberCanyon | null = null;
  private hemi = new THREE.HemisphereLight();
  private sunLight = new THREE.DirectionalLight();
  private worldQuality: 'high' | 'low';
  readonly ship = new Ship();
  readonly rivals: Racer[] = [];
  difficulty: Difficulty = 'normal';
  finalPlace = 0;
  private bumpCd = 0;
  private showcase = false;
  private showT = 0;
  readonly cam = new ChaseCam();
  private streaks = new Streaks();
  private finishT = -1;
  weather!: Weather;
  private ambient: Ambient | null = null;
  private fogTmp = new THREE.Color();
  /** Grundvärden för dimma/ljus (från temat, eller förhandsversionens himmel). */
  private base = { fog: new THREE.Color(), near: 100, far: 1000, hemiI: 1, sunI: 1, bgI: 1 };
  private pvSky: PreviewSky | null = null;
  private pvEmberSky: PreviewSky | null = null;
  private pvCryoSky: PreviewSky | null = null;
  private pvRocks: PreviewRocks | null = null;
  private mirror = new RoadMirror();
  private mirrorHide: THREE.Object3D[] = [];
  private sparks = new Sparks();
  private sparkBurst = 0;
  private sparkTmp = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  private pvOn = false;
  /** Solskuggor utan HDR-himmel (Ember Canyon: låg skymningssol). */
  private pvShadow = false;
  private pvCity: PreviewCity | null = null;
  private pvEmber: PreviewRocks | null = null;
  private pvMech: Map<string, THREE.Mesh[]> | null = null;
  private pvPillars: Map<string, THREE.Mesh[]> | null = null;
  private pvGate: Map<string, THREE.Mesh[]> | null = null;
  private pvArch: Map<string, THREE.Mesh[]> | null = null;
  private pvCell: Map<string, THREE.Mesh[]> | null = null;
  private pvFacade: THREE.MeshStandardMaterial | null = null;
  private pvDir = new THREE.Vector3();
  private underK = 0;
  private underCol = new THREE.Color(0x06607a);
  private underDeep = new THREE.Color(0x02202e);
  private gloomCol = new THREE.Color(0x2c3442);
  private post: Post;
  state: GameState = 'menu';
  events: Partial<GameEvents> = {};
  controls: Controls = { steer: () => 0, boost: () => false, brake: () => false, item: () => false };
  onFrame: (dt: number) => void = () => {};

  // race
  clock = 0; // ms sedan nedräkning slutade
  raceStart = -1;
  lapStart = -1;
  lapTimes: number[] = [];
  bestLapMs = Infinity; // personligt bästa (sätts utifrån)
  lapIndex = -1; // -1 före startlinjen
  private countdownT = 0;
  private introT = 0;
  private lastCount = 4;
  private raf = 0;
  private lastT = 0;
  private running = false;

  // adaptiv upplösning
  private env: THREE.Texture | null = null;
  private pixelRatioCap: number;
  private pixelRatio: number;
  private ema = 16;
  private slowFor = 0;
  /** Antal varv i loppet (dagens utmaning kör 1). */
  laps = LAPS;
  /** Dagens utmaning: ingen manuell boost, ingen ghost. */
  noBoost = false;
  challengeMode = false;
  private rivalsStash: Racer[] = [];
  // ghost (bästa varvet som genomskinligt skepp)
  ghostOn = load<boolean>('ghostOn', false);
  ghostDelta: number | null = null; // ms: + = spelaren är efter ghosten
  private ghost: GhostLap | null = null;
  private ghostShip: Ship | null = null;
  private ghostShipId = '';
  private ghostRec = new GhostRecorder();
  private ghostP = new THREE.Vector3();
  private ghostQ = new THREE.Quaternion();
  private halfRate = false;
  private accDt = 0;
  private skipFrame = false;
  private fastFor = 0;
  private jit = 0;
  private postAutoOff = false;
  private okFor = 0;
  private quality: Quality = 'auto';

  constructor(canvas: HTMLCanvasElement, def: TrackDef = TRACKS[0]) {
    this.ship.secretOk = true;
    const dpr = window.devicePixelRatio || 1;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: dpr < 2 || isTV, // TV: MSAA direkt på bildytan (billigt jämfört med efterbehandling) ger rena kanter
      alpha: false,
      stencil: false,
      powerPreference: 'high-performance',
    });
    this.post = new Post(this.renderer);
    this.pixelRatioCap = Math.min(dpr, 2);
    this.pixelRatio = this.pixelRatioCap;
    this.worldQuality = isTV ? 'low' : 'high';
    this.track = new Track(def);
    this.ghost = loadGhost(def.id);
    this.ghostRec.reset();
    this.world = new World(this.track, this.worldQuality);
    this.applyBarriers();
    this.scene.add(this.world.group);
    this.attachMirror();
    this.scene.add(this.hemi, this.sunLight);
    this.makeItems();
    this.weather = new Weather(this.worldQuality);
    this.weather.mode = load<WeatherMode>('weather', 'auto');
    this.scene.add(this.weather.spray);
    this.scene.add(this.weather.splashes);
    this.applyTheme();
    if (PREVIEW) {
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFShadowMap;
      const sc = this.sunLight.shadow;
      sc.mapSize.set(2048, 2048);
      sc.camera.left = -38; sc.camera.right = 38; sc.camera.top = 38; sc.camera.bottom = -38;
      sc.camera.near = 1; sc.camera.far = 420;
      sc.bias = -0.0004;
      sc.normalBias = 0.06;
      this.scene.add(this.sunLight.target);
      (window as unknown as { __g: unknown }).__g = this;
      // fotograferad nattstad i reflexerna: byts in i den befintliga miljötexturen när den laddats
      if (!location.search.includes('pvoff')) void loadCityEnvPhoto().then(() => {
        const old = this.env;
        if (!old || !envUsesPhoto(this.track.def.theme)) return;
        // byt miljön överallt där den gamla används (skepp, värld, banans egna delar)
        this.env = buildEnv(this.renderer, this.track.def.theme);
        setShipEnv(this.env);
        this.world.setEnv(this.env);
        const swap = (o: THREE.Object3D) => {
          const ms = (o as THREE.Mesh).material;
          for (const m of Array.isArray(ms) ? ms : ms ? [ms] : []) {
            const sm = m as THREE.MeshStandardMaterial;
            if (sm.envMap === old) { sm.envMap = this.env!; sm.needsUpdate = true; }
          }
        };
        this.scene.traverse(swap);
        for (const sh of this.allShips()) sh.group.traverse(swap);
        if (this.pvFacade?.envMap === old) this.pvFacade.envMap = this.env;
        old.dispose();
      });
      if (!location.search.includes('pvoff')) {
        // först det som alla banor delar och det den här banan behöver. Andra banors delar (t.ex. Sun Coasts
        // himmel) hämtas först när man byter till dem: allt på en gång tog så mycket minne att iOS stängde sidan
        const common = [loadPreviewCity(), loadPreviewPillars(), loadPreviewGate(), loadPreviewArch(), loadPreviewCell()] as const;
        void Promise.all([...common, this.themeKits()]).then(([c, pl, gt, ar, ce]) => {
          this.pvCity = c;
          this.pvPillars = pl;
          this.pvGate = gt;
          this.pvArch = ar;
          this.pvCell = ce;
          this.pvKitsOn = true;
          this.pvKitTried.add(this.track.def.theme);
          this.applyPreview();
        });
      }
    }

    this.scene.add(this.ship.group);
    this.scene.add(this.ship.underglow);
    this.scene.add(this.sparks.mesh);
    this.spawnRivals();
    this.scene.add(this.cam.camera);
    this.cam.camera.add(this.streaks.mesh);
    this.cam.camera.add(this.weather.rainLines);

    this.resetShip();
    this.resize();
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('orientationchange', () => setTimeout(() => this.resize(), 250));
  }

  /** Bygg om alla skeppsmodeller (efter att Blender-modeller laddats). */
  refreshShipModels(): void {
    for (const sh of this.allShips()) sh.setModel(sh.def);
  }

  private applyTheme(): void {
    const th = THEMES[this.track.def.theme];
    this.renderer.setClearColor(th.fog);
    this.scene.fog = new THREE.Fog(th.fog, th.near, th.far);
    this.scene.background = new THREE.Color(th.fog);
    this.hemi.color.setHex(th.hemiSky);
    this.hemi.groundColor.setHex(th.hemiGround);
    this.hemi.intensity = th.hemiI;
    this.sunLight.color.setHex(th.sun);
    this.sunLight.intensity = th.sunI;
    this.sunLight.position.set(...th.sunPos);
    this.post.setDay(!isNight(this.track.def.theme));
    this.post.setLook(this.track.def.theme);
    {
      const RIM: Record<string, [number, number]> = {
        night: [0x29e8ff, 0.35], day: [0xffb070, 0.22], dusk: [0xff6a3a, 0.35], cyber: [0x2affd0, 0.3],
        water: [0x2affd0, 0.3], ice: [0x9ad8ff, 0.3], mecha: [0xff7a2a, 0.3], tokyo: [0xff4fd8, 0.42],
      };
      const rim = RIM[this.track.def.theme] ?? RIM.night;
      setShipRim(rim[0], rim[1]);
    }
    this.post.halo = PREVIEW && this.track.def.theme === 'tokyo' ? 1 : 0;
    if (this.post.halo) {
      // klarare luft: mindre glöd från medelljusa ytor
      this.post.bloomK = 0.75;
      this.post.setThreshold(0.75);
    }
    this.base.fog.setHex(th.fog);
    this.base.near = th.near;
    this.base.far = th.far;
    this.base.hemiI = th.hemiI;
    this.base.sunI = th.sunI;
    {
      const th2 = this.track.def.theme;
      const dayLike = th2 === 'day' || th2 === 'dusk';
      // samma riktning som solen i världen (se World.buildCoast)
      this.post.sunDir = dayLike ? new THREE.Vector3(-0.5, th2 === 'dusk' ? 0.1 : 0.45, 0.55).normalize() : null;
      this.post.sunStrength = th2 === 'dusk' ? 1.3 : 1;
      this.post.setSunColor(th2 === 'dusk' ? 0xff9a50 : 0xfff0d0);
    }
    this.env?.dispose();
    this.env = buildEnv(this.renderer, this.track.def.theme);
    setShipEnv(this.env);
    this.world.setEnv(this.env);
    this.weather.begin(this.track.def.theme, true);
    if (this.ambient) this.scene.remove(this.ambient.group);
    this.ambient = new Ambient(this.track, this.track.def.theme, this.quality === 'ultra' ? 'ultra' : this.worldQuality);
    this.scene.add(this.ambient.group);
    this.applyPreview();
  }

  /** Allt banan behöver är på plats och förberett (shaders kompilerade, stora texturer uppladdade). */
  private pvReady = !PREVIEW;
  private pvHoldT = 0;
  private warmTok = 0;
  private pvKitsOn = false;
  private pvKitLoad: Promise<void> | null = null;
  private pvKitTried = new Set<string>();
  /** Laddar de förhandsdelar som banans tema behöver och som saknas (en hämtning i taget). */
  private themeKits(): Promise<void> {
    const th = this.track.def.theme;
    const jobs: Promise<void>[] = [];
    if (th === 'day') {
      if (!this.pvSky) jobs.push(loadPreviewSky(this.renderer).then((v) => void (this.pvSky = v)));
      if (!this.pvRocks) jobs.push(loadPreviewRocks().then((v) => void (this.pvRocks = v)));
    } else if (th === 'dusk' && !this.pvEmber) jobs.push(loadPreviewEmberRocks().then((v) => void (this.pvEmber = v)));
    else if (th === 'mecha' && !this.pvMech) jobs.push(loadPreviewMech().then((v) => void (this.pvMech = v)));
    return Promise.all(jobs).then(() => undefined);
  }
  private kitsMissing(): boolean {
    const th = this.track.def.theme;
    return th === 'day' ? !this.pvSky || !this.pvRocks : th === 'dusk' ? !this.pvEmber : th === 'mecha' ? !this.pvMech : false;
  }

  private applyPreview(): void {
    this.applyPreviewInner();
    if (!PREVIEW) return;
    if (this.pvKitsOn && this.kitsMissing() && !this.pvKitLoad && !this.pvKitTried.has(this.track.def.theme)) {
      this.pvKitTried.add(this.track.def.theme); // misslyckas en hämtning försöker vi inte om och om igen
      this.pvKitLoad = this.themeKits().then(() => {
        this.pvKitLoad = null;
        this.applyPreview(); // också om man hunnit byta bana: då startas den banans hämtning
      });
    }
    const th = this.track.def.theme;
    const done = th === 'day' ? !!this.pvSky : th === 'dusk' ? !!this.pvEmberSky : th === 'ice' ? !!this.pvCryoSky : th === 'mecha' ? !!this.pvMech : !!this.pvCity;
    if (done) this.warm();
  }

  /**
   * Förbered det som annars görs mitt i första ruta det syns: ladda upp stora texturer (himlar i 4k)
   * och kompilera shaders i bakgrunden. Annars fryser spelet en stund i början av banan.
   */
  private warm(): void {
    const tok = ++this.warmTok;
    const r = this.renderer;
    const seen = new Set<THREE.Texture>();
    const add = (t: unknown) => {
      const tx = t as THREE.Texture | null;
      if (!tx || !tx.isTexture || seen.has(tx) || (tx as THREE.Texture & { isRenderTargetTexture?: boolean }).isRenderTargetTexture) return;
      seen.add(tx);
      try { r.initTexture(tx); } catch { /* ignoreras */ }
    };
    add(this.scene.background);
    this.scene.traverse((o) => {
      const mat = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      for (const m of Array.isArray(mat) ? mat : mat ? [mat] : []) {
        for (const v of Object.values(m)) add(v);
        const u = (m as THREE.ShaderMaterial).uniforms;
        if (u) for (const k in u) add(u[k].value);
      }
    });
    const ok = () => { if (tok === this.warmTok) this.pvReady = true; };
    r.compileAsync(this.scene, this.cam.camera).then(ok, ok);
  }

  /** Förhandsversion: riktig himmel, sol med skuggor, dis och neon på Sun Coast. */
  private applyPreviewInner(): void {
    const sky = this.pvSky;
    this.pvOn = !!(PREVIEW && sky && this.track.def.theme === 'day');
    this.pvShadow = false;
    this.sunLight.castShadow = this.pvOn;
    const th = this.track.def.theme;
    this.world.setPillarKit(this.pvPillars);
    // hemliga vägens hologramvägg (i samma färg som räcket på den sidan)
    if (!this.world.group.userData.secret && this.track.forks.some((f) => f.secret)) {
      this.world.group.userData.secret = true;
      const fk = this.track.forks.find((f) => f.secret)!;
      this.world.group.add(secretWalls(this.track, fk.side < 0 ? 0xff2bd6 : 0x19e6ff), secretAlleyDeco(this.track));
    }
    if (PREVIEW) {
      const RC: Record<string, [number, number, number]> = {
        day: [0x19e6ff, 0xff2bd6, 0x2c2f38], dusk: [0xff3a6a, 0xffb020, 0x2a2328], water: [0x2affd0, 0xff2bd6, 0x10262c],
        ice: [0x19e6ff, 0xff5ae0, 0x2c3848], tokyo: [0xff3ab4, 0x29e8ff, 0x16121e], mecha: [0xff6a1a, 0xdfe9f4, 0x28282d], cyber: [0xff7a1a, 0x2affd0, 0x141e24],
      };
      const rc = RC[th] ?? [0xff2bd6, 0x19e6ff, 0x171a2e];
      this.world.previewRoad([rc[0], rc[1]], rc[2], th === 'tokyo', this.track.length, th === 'tokyo' ? 0 : th === 'dusk' ? 1 : th === 'day' ? 0.5 : 0.3);
      this.world.previewBarriers([rc[0], rc[1]]);
      this.world.previewGate(this.pvGate, rc[0]);
      this.world.previewArches(this.pvArch);
      this.world.previewTunnels(rc[0]);
      this.world.previewPads(th === 'ice' ? 0x7ad8ff : 0xffa830);
      this.items?.previewCells(this.pvCell, this.env ?? null);
    }
    if (PREVIEW && this.pvCity && th !== 'day' && th !== 'dusk') {
      this.pvFacade ??= facadeMaterial();
      this.pvFacade.color.setHex(th === 'ice' ? 0x3a4860 : th === 'water' ? 0x0c262c : th === 'mecha' ? 0x1c1a1c : 0x151a26);
      this.pvFacade.roughness = th === 'ice' ? 0.22 : 0.34;
      facadeSnow.value = th === 'ice' ? 1 : 0;
      this.pvFacade.envMap = this.env ?? null;
      if (th === 'mecha' && this.pvMech) this.world.previewMecha(this.pvMech, this.env ?? null);
      this.world.previewCity(this.pvCity, this.pvFacade, this.worldQuality === 'low' ? 'low' : 'high');
    }
    // The Deep: undervattensmiljö (ytan, glastunnel, strålar, kelp, maneter, kupoler, kaustik)
    if (this.deep && this.deep.track !== this.track) {
      this.scene.remove(this.deep.group);
      this.deep.dispose();
      this.deep = null;
    }
    deepU.cauK.value = 0;
    if (PREVIEW && th === 'water' && this.world.waterY !== null) {
      if (!this.deep) {
        this.deep = new Deep(this.track, this.world.waterY, this.worldQuality === 'low' ? 'low' : 'high', this.env ?? null);
        this.scene.add(this.deep.group);
        this.world.hideWaterPlane();
      }
      deepU.cauK.value = 1;
      for (const m of this.world.roadMaterials) addCaustics(m);
      if (this.pvFacade) addCaustics(this.pvFacade, 0.7);
    }
    // Cryo Circuit: norrsken, iskristaller, frusen sjö, frost och snöfall
    if (this.cryo && this.cryo.track !== this.track) {
      this.scene.remove(this.cryo.group);
      this.cryo.dispose();
      this.cryo = null;
    }
    if (PREVIEW && th === 'ice') {
      if (!this.cryo) {
        this.cryo = new Cryo(this.track, this.worldQuality === 'low' ? 'low' : 'high', this.env ?? null);
        this.scene.add(this.cryo.group);
      }
      for (const m of this.world.roadMaterials) addFrost(m);
      // fotograferad stjärnhimmel med Vintergatan bakom norrskenet; månens sken står där månljuset kommer ifrån
      const cs = this.pvCryoSky;
      if (cs) {
        this.world.previewSkyPhoto();
        this.base.bgI = 0.8 * cs.bgK;
        this.scene.background = cs.bg;
        this.scene.backgroundIntensity = this.base.bgI;
      } else if (!location.search.includes('pvoff')) {
        void loadCryoSky(this.renderer).then((s2) => {
          if (!s2 || this.pvCryoSky) return;
          this.pvCryoSky = s2;
          if (this.track.def.theme === 'ice') this.applyPreview();
        });
      }
      // kallt månljus: skeppens skuggor över den frostiga vägen
      this.pvShadow = this.quality !== 'low';
      this.sunLight.castShadow = this.pvShadow;
      if (this.pvShadow) {
        this.pvDir.set(-0.4, 0.62, 0.5).normalize();
        for (const o of this.mirrorHide) o.receiveShadow = true;
        for (const sh of this.allShips()) sh.group.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
      }
    }
    // Titan Works: robotdetaljer, smält metall, kranar, ugnar och gnistor
    if (this.mecha && this.mecha.track !== this.track) {
      this.scene.remove(this.mecha.group);
      this.mecha.dispose();
      this.mecha = null;
    }
    if (PREVIEW && th === 'mecha') {
      for (const a of this.world.mechArmor) addMechDetail(a.mat, a.kind);
      if (!this.mecha) {
        const fy = this.world.mechFloor ?? -220;
        const robots = this.world.mechPlaces.map((p) => ({ x: p.x, z: p.z }));
        this.mecha = new Mecha(this.track, fy, robots, this.worldQuality === 'low' ? 'low' : 'high', this.env ?? null);
        this.scene.add(this.mecha.group);
      }
    }
    // Chrome Spire: kromspira i stället för den gamla mörka pelaren, kromglans på fasaderna
    if (this.spire && this.spireTrack !== this.track) {
      this.scene.remove(this.spire.group);
      this.spire.dispose();
      this.spire = null;
    }
    if (PREVIEW && th === 'cyber' && this.world.spireInfo && !this.spire) {
      this.spire = new ChromeSpire(this.world.spireInfo, this.env ?? null);
      this.spireTrack = this.track;
      this.world.hideSpire();
      this.scene.add(this.spire.group);
    }
    // Neon City: kretskortsväg, holografisk måne, strålkastare och reklamluftskepp
    if (this.neonCity && this.neonCity.track !== this.track) {
      this.scene.remove(this.neonCity.group);
      this.neonCity.dispose();
      this.neonCity = null;
    }
    if (PREVIEW && th === 'night') {
      for (const m of this.world.roadMaterials) addNeonRoad(m);
      if (!this.neonCity) {
        this.neonCity = new NeonCity(this.track, this.worldQuality === 'low' ? 'low' : 'high', this.env ?? null);
        this.scene.add(this.neonCity.group);
      }
    }
    if (PREVIEW && th === 'cyber' && this.pvFacade) {
      this.pvFacade.metalness = 0.85;
      this.pvFacade.roughness = 0.2;
    } else if (this.pvFacade) this.pvFacade.metalness = 0.6;
    // Ember Canyon: värmesprickor i vägen, svävande glöd, skiktade klippor och en vulkan vid horisonten
    if (this.emberC && this.emberC.track !== this.track) {
      this.scene.remove(this.emberC.group);
      this.emberC.dispose();
      this.emberC = null;
    }
    if (PREVIEW && th === 'dusk') {
      for (const m of this.world.roadMaterials) addEmberRoad(m);
      if (this.pvEmber) for (const ms of this.pvEmber.values()) for (const mm of ms) addEmberRock(mm.material as THREE.MeshStandardMaterial);
      if (!this.emberC) {
        this.emberC = new EmberCanyon(this.track, this.worldQuality === 'low' ? 'low' : 'high', (this.scene.fog as THREE.Fog).color);
        this.scene.add(this.emberC.group);
      }
    }
    if (PREVIEW && sky && this.track.def.theme === 'dusk') {
      this.world.previewDusk(this.pvEmber);
      const es = this.pvEmberSky;
      if (es) {
        // fotograferad solnedgång i stället för den målade himlen (taffelbergen och vulkanen står kvar)
        this.world.previewSkyPhoto();
        this.base.bgI = 0.85 * es.bgK;
        this.scene.background = es.bg;
        this.scene.backgroundIntensity = this.base.bgI;
        // efterbehandlingens solskiva där fotots sol står, svagare (fotot har redan solglöd)
        this.post.sunDir = es.sunDir.clone();
        this.post.sunStrength = 0.7;
      } else if (!location.search.includes('pvoff')) {
        loadEmberSky(this.renderer).then((s2) => {
          if (!s2 || this.pvEmberSky) return;
          this.pvEmberSky = s2;
          if (this.track.def.theme === 'dusk') this.applyPreview();
        });
      }
      this.world.previewSea(0x12040a, 0.3, this.env ?? null, 0x2a0818);
      // låg skymningssol (samma håll som den målade solen): långa skuggor från skeppen över vägen
      this.pvShadow = this.quality !== 'low';
      this.sunLight.castShadow = this.pvShadow;
      if (this.pvShadow) {
        this.pvDir.set(-0.5, 0.3, 0.55).normalize();
        for (const o of this.mirrorHide) o.receiveShadow = true;
        for (const sh of this.allShips()) sh.group.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
      }
      if (!this.world.group.userData.neon) {
        this.world.group.userData.neon = true;
        for (const t of [this.track, ...this.track.forks.map((fk) => fk.track)]) this.world.group.add(neonEdges(t, [0xff3a6a, 0xffb020]));
      }
    }
    if (!this.pvOn || !sky) return;
    // kväll: himlen lite mörkare så att neonet bär stämningen
    const K = 0.55;
    this.base.bgI = K * sky.bgK;
    this.scene.background = sky.bg;
    this.scene.backgroundIntensity = K * sky.bgK;
    this.base.fog.copy(sky.horizon).multiplyScalar(K * 0.8);
    this.base.near = 40;
    this.base.far = 1300;
    const fog = this.scene.fog as THREE.Fog;
    fog.color.copy(this.base.fog);
    fog.near = this.base.near;
    fog.far = this.base.far;
    // blåviolett skuggljus, varm låg sol
    this.hemi.color.setHex(0x8a90c8);
    this.hemi.groundColor.setHex(0x4a3040);
    this.base.hemiI = this.hemi.intensity = 0.75;
    this.sunLight.color.setHex(0xffa860);
    this.base.sunI = this.sunLight.intensity = 3.2;
    // ljuset/skuggorna: lite högre än den synliga solen (annars blir skuggorna oändligt långa)
    this.pvDir.copy(sky.sunDir);
    this.pvDir.y = Math.max(this.pvDir.y, 0.3);
    this.pvDir.normalize();
    this.post.sunDir = sky.sunDir.clone();
    this.post.sunStrength = 0.45;
    this.post.setSunColor(0xffb070);
    setShipEnv(sky.env);
    this.world.setEnv(sky.env);
    this.world.previewLook(sky.horizon, sky.sunDir);
    if (this.pvRocks) this.world.previewRocks(this.pvRocks);
    if (!this.world.group.userData.neon) {
      this.world.group.userData.neon = true;
      for (const t of [this.track, ...this.track.forks.map((fk) => fk.track)]) this.world.group.add(neonEdges(t, [0x19e6ff, 0xff2bd6]));
    }
    for (const sh of this.allShips()) sh.group.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
  }

  private attachMirror(): void {
    const mats = this.world.roadMaterials;
    for (const m of mats) this.mirror.attach(m);
    this.mirrorHide = [];
    this.world.group.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && mats.includes((o as THREE.Mesh).material as THREE.MeshStandardMaterial)) this.mirrorHide.push(o);
    });
  }

  /** Blank/blöt väg: rita spegelbilden i vägbanans plan där spelaren är. */
  private renderMirror(f: { pos: THREE.Vector3; up: THREE.Vector3 }, cam: THREE.PerspectiveCamera): void {
    const night = isNight(this.track.def.theme);
    let k = this.quality === 'low' || isTV ? 0 : Math.min(0.85, this.weather.wet * 0.8 + (night ? (this.track.def.theme === 'tokyo' ? 0.42 : 0.32) : this.pvOn || (PREVIEW && this.track.def.theme === 'dusk') ? 0.22 : 0));
    // vid tunnelmynningarna speglar vägen portalen och tunnelväggen som en stor enfärgad yta: tona ned speglingen där
    const tn = this.track.tunnel;
    let portal = 1;
    if (tn) for (const e of tn) portal = Math.min(portal, Math.min(1, Math.max(0, (Math.abs(this.ship.prog - e) - 25) / 60)));
    k *= 0.15 + 0.85 * portal;
    this.mirror.uniforms.mirrorK.value = k;
    if (k < 0.01) return;
    cam.updateMatrixWorld();
    // skinnets tillbehör syns knappt i vägens spegling men kostar ritanrop: hoppa över dem där
    const skinG = this.ship.skinGroup;
    const skinVis = skinG?.visible ?? false;
    if (skinG) skinG.visible = false;
    this.mirror.render(this.renderer, this.scene, cam, f.pos, f.up, this.mirrorHide);
    if (skinG) skinG.visible = skinVis;
  }

  /** Skuggkameran följer spelarens skepp. */
  private previewFollow(): void {
    if (!this.pvOn && !this.pvShadow) return;
    const p = this.ship.group.position;
    this.sunLight.target.position.copy(p);
    this.sunLight.position.copy(p).addScaledVector(this.pvDir, 200);
  }

  private makeItems(): void {
    if (this.hazards) {
      this.scene.remove(this.hazards.group);
      this.hazards.dispose();
    }
    this.hazards = new Hazards(this.track, { waterY: this.world.waterY });
    const hz = this.hazards;
    setPressLookup(hz && hz.hasPresses ? (sh, d) => hz.pressAhead(sh, d) : null);
    if (this.hazards) {
      this.scene.add(this.hazards.group);
      this.hazards.onHit = (s, kind) => {
        if (s !== this.ship) return;
        if (kind === 'falls') this.weather.splash(14, true);
        this.cam.addShake(kind === 'ice' || kind === 'wind' ? 0.25 : kind === 'glitch' ? 0.6 : 1.2);
        this.events.hazard?.(kind);
      };
      this.hazards.onStrike = (near) => {
        this.weather.flash = Math.max(this.weather.flash, near ? 1 : 0.6);
        this.weather.onThunder(near ? 0.05 : 0.5, near ? 1 : 0.7);
        if (near) this.cam.addShake(0.5);
      };
      this.hazards.onSlam = (k) => {
        this.cam.addShake(0.6 * k);
        this.events.slam?.(k);
      };
    }
    if (this.items) this.scene.remove(this.items.group);
    this.items = new ItemSystem(this.track);
    this.scene.add(this.items.group);
    if (PREVIEW) this.items.previewCells(this.pvCell, this.env ?? null);
    this.items.events = {
      pickup: (s, id) => s === this.ship && this.events.itemGot?.(id),
      used: (s, id) => s === this.ship && this.events.itemUsed?.(id),
      hit: (s, id, owner) => {
        if (s === this.ship) {
          this.cam.addShake(1);
          this.events.itemHit?.(id);
        } else if (owner === this.ship) {
          this.cam.addShake(0.4);
          this.events.itemScored?.(id);
        }
      },
    };
  }

  private allShips(): Ship[] {
    return [this.ship, ...this.rivals.map((r) => r.ship)];
  }

  /** Byt bana: bygger om världen och lägger tillbaka alla skepp i menyläge. */
  loadTrack(def: TrackDef, force = false): void {
    if (def.id === this.track.def.id && !force) return;
    this.scene.remove(this.world.group);
    this.world.group.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose?.();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else mat?.dispose?.();
    });
    this.track = new Track(def);
    this.pvReady = !PREVIEW;
    this.world = new World(this.track, this.worldQuality);
    this.applyBarriers();
    this.scene.add(this.world.group);
    this.attachMirror();
    this.applyTheme();
    this.makeItems();
    this.lapTimes = [];
    this.toMenu();
  }

  setQuality(q: Quality): void {
    this.quality = q;
    // Max flyt: lättare värld (färre byggnader och sökljus) – byggs om direkt i menyn, annars vid nästa banbyte
    // moderna telefoner klarar full värld; bara om auto-läget tidigare fått stänga av effekterna (svag enhet) blir världen lättare
    const wq: 'high' | 'low' = q === 'ultra' ? 'high' : q === 'low' || isTV || (q === 'auto' && load<boolean>('perfLite', false)) ? 'low' : 'high';
    if (wq !== this.worldQuality) {
      this.worldQuality = wq;
      if (this.state === 'menu' && !this.showcase) this.loadTrack(this.track.def, true);
    }
    this.post.enabled = q !== 'low';
    this.postAutoOff = false;
    this.post.lite = isTV;
    // telefoner med skarp skärm (dpr 3) får full skärpa; auto-läget sänker själv om bildrutorna blir för långsamma
    this.pixelRatioCap = q === 'low' ? Math.min(window.devicePixelRatio, 1.25) : Math.min(window.devicePixelRatio || 1, 3);
    // TV: rendera aldrig mer än ca 720p och låt TV:n skala upp (en dongel orkar inte 1080p/4K med effekter)
    if (isTV) this.pixelRatioCap = Math.min(this.pixelRatioCap, 720 / Math.max(360, window.innerHeight));
    this.pixelRatio = q === 'low' ? this.pixelRatioCap : Math.min(this.pixelRatio, this.pixelRatioCap);
    // TV: börja på ca 480p och höj bara om det finns marginal (hellre mjukt än hackigt)
    if (isTV) this.pixelRatio = Math.min(this.pixelRatioCap, 480 / Math.max(360, window.innerHeight));
    // Overdrive: för datorer och kraftfulla telefoner – högre upplösning än skärmen (översampling på dator),
    // skarpare skuggor, längre sikt, mer trafik, skarpare speglingar och glöd. Sänks aldrig automatiskt.
    const ultra = q === 'ultra';
    this.post.ultra = ultra;
    this.mirror.scale = ultra ? 1 : 0.5;
    this.fogMul = ultra ? 1.5 : 1;
    if (ultra) {
      const dpr = window.devicePixelRatio || 1;
      // dator (dpr 1): 2× översampling; retina/telefon: full skärmupplösning
      this.pixelRatioCap = this.pixelRatio = Math.min(3, dpr < 1.5 ? dpr * 2 : dpr);
    }
    if (PREVIEW) {
      const sh = this.sunLight.shadow;
      // 4096² på telefon tar 64 MB grafikminne för nästan ingen synlig skillnad
      const ms = ultra && !isTouch ? 4096 : 2048, ext = ultra ? 60 : 38;
      if (sh.mapSize.x !== ms) {
        sh.mapSize.set(ms, ms);
        sh.map?.dispose();
        sh.map = null;
      }
      sh.camera.left = sh.camera.bottom = -ext;
      sh.camera.right = sh.camera.top = ext;
      sh.camera.updateProjectionMatrix();
      this.renderer.shadowMap.type = THREE.PCFShadowMap; // mjuk sedan r182 (PCFSoft är borttagen)
      this.renderer.shadowMap.needsUpdate = true;
    }
    if (this.ambient && (ultra || this.ambientUltra)) {
      this.scene.remove(this.ambient.group);
      this.ambient = new Ambient(this.track, this.track.def.theme, ultra ? 'ultra' : this.worldQuality);
      this.scene.add(this.ambient.group);
    }
    this.ambientUltra = ultra;
    this.resize();
  }
  private fogMul = 1;
  private ambientUltra = false;

  resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(w, h, false);
    const db = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.post.setSize(db.x, db.y);
    this.mirror.setSize(db.x, db.y);
    this.cam.camera.aspect = w / h;
    // smal skärm → större vertikalt FOV så banan inte känns klippt
    this.cam.fovBase = w / h < 1.5 ? 76 : 68;
    this.cam.camera.updateProjectionMatrix();
  }

  private spawnRivals(): void {
    LIVERIES.forEach((lv, i) => {
      const base = SHIPS[(i + 1) % SHIPS.length];
      const ship = new Ship({ ...base, ...lv } as ShipDef);
      this.scene.add(ship.group);
      this.scene.add(ship.underglow);
      this.rivals.push({ ship, ai: new AiDriver(this.difficulty, i + 1) });
    });
  }

  /** Skeppsvalsläge: skeppet står still och kameran kretsar runt det. */
  setShowcase(on: boolean): void {
    if (!on && !this.showcase) return;
    this.showcase = on;
    for (const r of this.rivals) {
      r.ship.group.visible = !on;
      r.ship.underglow.visible = !on;
    }
    this.cam.camera.clearViewOffset();
    this.ship.group.scale.setScalar(1);
    // fartstrecken uppdateras inte i skeppsvalet: göm dem, annars fryser de fast runt skeppet
    if (on) this.streaks.mesh.visible = false;
    if (on) {
      this.showT = 0;
      this.ship.reset(this.track.length * 0.02, 0);
      this.popShip();
    } else {
      this.leaveStudio();
      this.toMenu();
    }
  }

  /** Liten "pop" när ett skepp byts i showcase. */
  popShip(): void {
    this.showT = Math.min(this.showT, 0);
    this.popT = 0;
  }
  private popT = 1;

  private studio: ShipStudio | null = null;
  private studioPrevEnv: THREE.Texture | null = null;
  private studioDrops = Array.from({ length: 32 }, () => new THREE.Vector4());
  /** FÖRHANDSVERSION: skeppsvalet i en egen filmisk studio i stället för på banan. */
  private tickStudio(dt: number): void {
    if (!this.studio) this.studio = new ShipStudio(this.renderer);
    const st = this.studio;
    if (currentShipEnv() !== st.env) {
      this.studioPrevEnv = currentShipEnv();
      setShipEnv(st.env);
    }
    const e = 1 - Math.pow(1 - this.popT, 3);
    st.update(dt, this.ship.def, e, window.innerWidth, window.innerHeight, this.ship.look);
    const sun = this.post.sunDir, under = this.post.underwater, mb = this.post.motionBlur, bk = this.post.bloomK, hl = this.post.halo, rimK = shipRim.k.value;
    this.post.bloomK = 0.45;
    this.post.halo = 0;
    shipRim.k.value = 0;
    this.post.dirt = 0;
    this.post.sunDir = null;
    this.post.underwater = 0;
    this.post.motionBlur = 0;
    this.post.setWeather(this.studioDrops, st.camera.aspect, 0, 0);
    this.post.render(st.scene, st.camera, 0);
    this.post.sunDir = sun;
    this.post.underwater = under;
    this.post.motionBlur = mb;
    this.post.bloomK = bk;
    this.post.halo = hl;
    shipRim.k.value = rimK;
    this.post.dirt = 0.6;
    this.onFrame(dt);
  }
  private leaveStudio(): void {
    if (this.studio && currentShipEnv() === this.studio.env && this.studioPrevEnv) setShipEnv(this.studioPrevEnv);
  }

  private tickShowcase(dt: number): void {
    this.showT += dt;
    this.popT = Math.min(1, this.popT + dt / 0.45);
    if (PREVIEW) return this.tickStudio(dt);
    const ship = this.ship;
    ship.update(dt, this.track, 0, false, this.world.pads, { cruise: 0 });
    const e = 1 - Math.pow(1 - this.popT, 3);
    ship.group.scale.setScalar(0.55 + 0.45 * e);
    const f = ship.place(this.track);
    const c = ship.group.position.clone().addScaledVector(f.up, 0.9);
    const ang = 0.7 + this.showT * 0.5;
    const R = 17;
    const cam = this.cam.camera;
    cam.position
      .copy(c)
      .addScaledVector(f.right, Math.cos(ang) * R)
      .addScaledVector(f.tan, Math.sin(ang) * R)
      .addScaledVector(f.up, 4.2);
    cam.up.copy(f.up);
    cam.lookAt(c);
    cam.fov = 32;
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (w / h > 1.1) cam.setViewOffset(w, h, -w * 0.2, 0, w, h);
    else cam.setViewOffset(w, h, 0, h * 0.2, w, h);
    cam.updateProjectionMatrix();
    this.world.update(dt, cam.position);
    this.previewFollow();
    this.renderMirror(f, cam);
    this.post.render(this.scene, cam, 0);
    this.onFrame(dt);
  }

  private applyBarriers(): void {
    // Spärrarna är avstängda tills de har en rättvis, tydligt förvarnad form (slumpade block hinns inte med i hög fart).
    const lv = BARRIERS_ON ? (this.difficulty === 'easy' ? 0.3 : this.difficulty === 'normal' ? 0.75 : 1) : 0;
    this.track.barrierLevel = lv;
    this.world.setBarrierLevel(lv);
  }

  /** Slå av/på rivalerna (tidsjakt utan motståndare). Anropas i menyläge, före nedräkningen. */
  /** Falskt i tidsjakt, när man kör ensam på banan. */
  get hasRivals(): boolean {
    return this.rivals.length > 0;
  }

  /** Falskt när skeppets special inte har någon att verka på (tidsjakt). */
  get specialUseful(): boolean {
    return this.hasRivals || !needsRivals(this.ship);
  }

  setRivalsOn(on: boolean): void {
    if (!on && this.rivals.length) {
      this.rivalsStash = this.rivals.splice(0);
      for (const r of this.rivalsStash) {
        this.scene.remove(r.ship.group);
        this.scene.remove(r.ship.underglow);
      }
    } else if (on && this.rivalsStash.length) {
      this.rivals.push(...this.rivalsStash.splice(0));
      for (const r of this.rivals) {
        this.scene.add(r.ship.group);
        this.scene.add(r.ship.underglow);
      }
    } else return;
    this.makeItems();
    this.resetShip();
  }

  setDifficulty(d: Difficulty): void {
    this.difficulty = d;
    this.applyBarriers();
    this.rivals.forEach((r) => r.ai.setDifficulty(d));
  }

  /** Startuppställning: två och två, spelaren i bakre halvan. */
  private placeOnGrid(): void {
    const order = this.rivals.map((r) => r.ship);
    let slot = 0;
    const put = (ship: Ship) => {
      const row = Math.floor(slot / 2);
      ship.reset(-62 - row * 10, slot % 2 ? 4.5 : -4.5);
      slot++;
    };
    order.splice(GRID_SLOT_PLAYER, 0, this.ship);
    order.forEach(put);
    this.finalPlace = 0;
  }

  /** Spelarens placering just nu (1 = ledare). */
  get place(): number {
    if (this.finalPlace) return this.finalPlace;
    let p = 1;
    for (const r of this.rivals) if (r.ship.prog > this.ship.prog) p++;
    return p;
  }

  private resetShip(): void {
    this.placeOnGrid();
    this.clock = 0;
    this.raceStart = this.lapStart = -1;
    this.lapTimes = [];
    this.lapIndex = -1;
    this.items.reset(this.allShips());
    this.items.setOff(!this.hasRivals);
    this.ship.place(this.track);
    this.cam.snap();
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastT = performance.now();
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop);
      let dt = Math.min(0.05, (now - this.lastT) / 1000);
      this.lastT = now;
      if (this.halfRate) {
        // 30 bilder/s: rita varannan ruta (jämnare än hackiga 20–45) – fysiken får dubbelt steg
        this.accDt += dt;
        this.skipFrame = !this.skipFrame;
        if (this.skipFrame) return;
        dt = Math.min(0.066, this.accDt);
        this.accDt = 0;
      }
      this.tick(dt);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  // ---- tillståndsövergångar ----
  toMenu(): void {
    this.state = 'menu';
    this.ship.reset(this.track.length * 0.02);
    this.ship.speed = 100;
    this.rivals.forEach((r, i) => {
      r.ship.reset(this.track.length * (0.05 + (i + 1) * 0.11), (i % 2 ? 1 : -1) * 3);
      r.ship.speed = 120;
    });
    this.finalPlace = 0;
    this.cam.snap();
  }

  beginCountdown(): void {
    this.weather.raceStart();
    this.resetShip();
    this.state = 'countdown';
    this.countdownT = 3.2;
    this.pvHoldT = 0;
    this.introT = INTRO_S;
    this.lastCount = 4;
  }

  pause(): void {
    if (this.state === 'racing') this.state = 'paused';
  }

  resume(): void {
    if (this.state === 'paused') this.state = 'racing';
  }

  // ---- huvudloop ----
  private tick(dt: number): void {
    if (this.quality !== 'ultra') this.adapt(dt);
    if (this.showcase) {
      this.tickShowcase(dt);
      return;
    }
    const ship = this.ship;

    if (this.state === 'paused') {
      this.render(0);
      return;
    }
    if (PREVIEW) {
      const cd = this.state === 'countdown' && this.introT <= 0;
      this.world.setStartLights(cd ? Math.min(5, Math.ceil((3.2 - this.countdownT) / 0.62)) : 0, this.state === 'racing' && this.clock < 1800);
    }

    if (this.state === 'countdown' && this.introT > 0) {
      // intro: kameran svepar över startfältet innan nedräkningen
      this.introT -= dt;
      this.stepShip(ship, dt, 0, false, { drive: false });
      this.updateRivals(dt, false);
    } else if (this.state === 'countdown' && !this.pvReady && this.pvHoldT < 6) {
      // nedräkningen väntar tills banans grafik är förberedd (högst 6 s), så att loppet inte startar med ett frysryck
      this.pvHoldT += dt;
      this.stepShip(ship, dt, 0, false, { drive: false });
      this.updateRivals(dt, false);
    } else if (this.state === 'countdown') {
      this.countdownT -= dt;
      const n = Math.ceil(this.countdownT);
      if (n < this.lastCount && n >= 1) {
        this.lastCount = n;
        this.events.countdown?.(n);
      }
      if (this.countdownT <= 0) {
        this.state = 'racing';
        this.events.go?.();
      }
      this.stepShip(ship, dt, 0, false, { drive: false });
      this.updateRivals(dt, false);
    } else if (this.state === 'racing') {
      const prevS = ship.prog;
      this.lastSteer = this.controls.steer(dt);
      const r = this.stepShip(ship, dt, this.lastSteer, !this.noBoost && this.controls.boost(), { brake: this.controls.brake() });
      this.clock += dt * 1000;
      if (r.hitWall) {
        this.sparkBurst = ship.scrape || this.sparkBurst || 1;
        this.cam.addShake(1);
        this.events.hitWall?.();
      }
      if (r.padHit || r.boostStarted) {
        this.events.boost?.(r.padHit);
        this.weather.splash(2);
      }
      if (r.knockedOut) {
        this.cam.addShake(1.4);
        this.events.knockout?.();
      }
      if (r.respawned) this.events.respawn?.();
      if (r.landed) {
        this.weather.splash(5, true);
        this.cam.addShake(0.8);
        this.events.land?.();
      }
      if (r.fell) {
        this.cam.addShake(1);
        this.events.fell?.();
      }
      this.checkLines(prevS, dt);
      this.updateRivals(dt, true);
      this.collide(dt);
      const all = this.allShips();
      this.updateSpecials(dt, all, true);
      if (this.controls.item()) this.items.use(this.ship, all);
      this.items.update(dt, all, this.ship);
      this.hazards?.update(dt, all, this.ship, { rain: this.weather.rain, visible: this.weather.visible, theme: this.track.def.theme }, true);
    } else {
      // meny / efter mål: autopilot
      const cruise = this.state === 'finished' ? 95 : 105;
      this.stepShip(ship, dt, ship.autopilotSteer(), false, { cruise });
      this.updateRivals(dt, true);
      this.collide(dt);
    }
    this.render(dt);
  }

  private spCtx: SpecialCtx | null = null;
  private lastSteer = 0;
  /** Specialer: ladda alla skepp, spelarens knapp och datorns val. */
  private updateSpecials(dt: number, all: Ship[], racing: boolean): void {
    const L = this.track.length;
    const ctx = (this.spCtx ??= {
      ships: all,
      racing,
      ds: (a, b) => {
        const d = b.s - a.s;
        return a.fork ? d : ((((d + L / 2) % L) + L) % L) - L / 2;
      },
    });
    ctx.ships = all;
    ctx.racing = racing;
    for (const sh of all) updateSpecial(sh, dt, ctx);
    if (this.controls.special?.() && this.specialUseful && activateSpecial(this.ship, this.lastSteer)) this.events.special?.(specialOf(this.ship), true);
    for (const r of this.rivals) {
      const sh = r.ship;
      if (aiWantsSpecial(sh, ctx, !!this.items.threat(sh), dt) && activateSpecial(sh, sh.x > 0 ? -1 : 1)) this.events.special?.(specialOf(sh), false);
    }
  }

  /** Banan skeppet kör på just nu (huvudbanan eller en sidoväg). */
  private trackOf(sh: Ship): Track {
    return sh.fork ? sh.fork.track : this.track;
  }

  private padsOf(sh: Ship): ReadonlyArray<{ s: number; x: number }> {
    return sh.fork ? this.world.branchPads.get(sh.fork) ?? [] : this.world.pads;
  }

  /** Uppdaterar ett skepp på rätt bana och hanterar övergång vid delning/anslutning. */
  private stepShip(sh: Ship, dt: number, steer: number, boost: boolean, opts: Parameters<Ship['update']>[5] = {}): ReturnType<Ship['update']> {
    const prev = sh.s;
    const r = sh.update(dt, this.trackOf(sh), steer, boost, this.padsOf(sh), opts);
    const fk = sh.fork;
    if (fk) {
      // anslutning: sidovägens slut → tillbaka på huvudbanan
      if (sh.s >= fk.track.length - 0.5) {
        const ox = sh.x;
        const q = this.track.project(sh.group.position, sh.base + fk.sb + (sh.s - fk.track.length), 24);
        sh.s = q.s;
        sh.x = Math.max(-11, Math.min(11, q.x));
        sh.fork = null;
        if (sh === this.ship) this.cam.shiftLat(sh.x - ox);
      }
    } else if (sh.koT <= 0) {
      const L = this.track.length;
      const base = Math.floor(prev / L) * L;
      for (const f of this.track.forks) {
        // hemlig väg: bara spelaren, genom hologramväggen
        const enter = f.secret
          ? sh === this.ship && sh.s - base >= f.sa + SECRET_IN0 && sh.s - base <= f.sa + SECRET_IN1 && sh.x * f.side > this.track.halfAt(sh.s) - 1.1
          : prev < base + f.sa && sh.s >= base + f.sa && sh.x * f.side > 0;
        if (!f.secret && sh === this.ship && prev < base + f.sa && sh.s >= base + f.sa && sh.x * f.side <= 0) this.events.route?.(false, f);
        // delning: den som passerar avfarten i sidovägens fil hamnar på sidovägen
        if (enter) {
          sh.fork = f;
          if (sh === this.ship) this.events.route?.(true, f);
          sh.base = base;
          const hw = f.track.halfAt(0) - 1.5;
          const ox = sh.x;
          const q = f.track.project(sh.group.position, Math.max(0.05, sh.s - base - f.sa), f.secret ? 40 : 24);
          sh.s = Math.max(0.05, q.s);
          sh.x = Math.max(-hw, Math.min(hw, q.x));
          if (sh === this.ship) this.cam.shiftLat(sh.x - ox);
          break;
        }
      }
    }
    return r;
  }

  private updateRivals(dt: number, drive: boolean): void {
    const all = [this.ship, ...this.rivals.map((r) => r.ship)];
    for (const r of this.rivals) {
      if (!drive) {
        this.stepShip(r.ship, dt, 0, false, { drive: false });
        continue;
      }
      const o = r.ai.update(dt, r.ship, all, this.trackOf(r.ship), this.padsOf(r.ship), this.ship.prog);
      this.stepShip(r.ship, dt, o.steer, o.boost, { brake: o.brake, scale: o.scale });
    }
  }

  /** Skepp mot skepp: massbaserade sidoknuffar. Tung/bostande skepp knuffar hårt – nära kanten flyger den andre ur banan. */
  private collide(dt: number): void {
    const all = [this.ship, ...this.rivals.map((r) => r.ship)];
    this.bumpCd = Math.max(0, this.bumpCd - dt);
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        const a = all[i];
        const b = all[j];
        if (a.koT > 0 || b.koT > 0 || a.invuln > 0 || b.invuln > 0 || a.fork !== b.fork) continue;
        const L = this.trackOf(a).length;
        let ds = a.s - b.s;
        ds = ((((ds + L / 2) % L) + L) % L) - L / 2; // >0: a framför b
        if (Math.abs(ds) > 4.4) continue;
        const dx = a.x - b.x;
        const W = 3.9;
        if (Math.abs(dx) > W) continue;
        const side = dx === 0 ? (i % 2 ? 1 : -1) : Math.sign(dx);
        const push = (W - Math.abs(dx)) * 0.5;
        // överlappet delas efter vikt: det tunga skeppet flyttas minst
        const wa = (b.mass * b.spMass) / (a.mass * a.spMass + b.mass * b.spMass);
        a.x += side * push * 2 * wa;
        b.x -= side * push * 2 * (1 - wa);
        if (a.contactCd > 0 || b.contactCd > 0) continue;
        a.contactCd = b.contactCd = 0.4;
        const rear = ds >= 0 ? b : a;
        const front = ds >= 0 ? a : b;
        const ram = Math.max(0, rear.speed - front.speed);
        const lat = Math.abs(a.vx - b.vx);
        const I = 8 + ram * 0.1 + lat * 0.35 + (a.boosting ? 3 : 0) + (b.boosting ? 3 : 0);
        const am = a.mass * a.spMass, bm = b.mass * b.spMass;
        const tot = am + bm;
        const share = (m: number) => Math.min(1.45, Math.max(0.4, (2 * m) / tot));
        // murbräcka: den som rammar delar ut extra hårda knuffar
        a.bump(side * I * share(bm) * (b.spRam ? 1.8 : 1), 1);
        b.bump(-side * I * share(am) * (a.spRam ? 1.8 : 1), 1);
        // fartutbyte efter vikt: ett tungt skepp som kör in i ett lätt tappar lite, det lätta får en rejäl knuff framåt
        rear.speed *= 1 - 0.07 * ((2 * front.mass * front.spMass) / tot);
        front.speed += 4 * ((2 * rear.mass * rear.spMass) / tot);
        if (a === this.ship || b === this.ship) {
          this.cam.addShake(0.7);
          this.events.bump?.();
        }
      }
    }
  }

  private checkLines(prevS: number, dt: number): void {
    const L = this.track.length;
    const a = Math.floor(prevS / L);
    const b = Math.floor(this.ship.prog / L);
    if (b <= a) return;
    const into = (this.ship.prog - b * L) / Math.max(1, this.ship.speed); // s sedan linjen
    const tCross = this.clock - into * 1000;
    void dt;
    this.lapIndex = b;
    if (b === 0) {
      this.raceStart = this.lapStart = tCross;
      this.ghostRec.reset();
      return;
    }
    const lapMs = tCross - this.lapStart;
    this.finishGhostLap(lapMs);
    this.lapTimes.push(lapMs);
    this.lapStart = tCross;
    const isBest = lapMs < Math.min(this.bestLapMs, ...this.lapTimes.slice(0, -1));
    if (b >= this.laps) {
      this.state = 'finished';
      let place = 1;
      for (const r of this.rivals) if (r.ship.prog >= this.laps * L) place++;
      this.finalPlace = place;
      this.events.lap?.(b, lapMs, isBest);
      this.events.finish?.(tCross - this.raceStart, [...this.lapTimes], place);
    } else {
      this.events.lap?.(b, lapMs, isBest);
      if (b === this.laps - 1) this.events.lastLap?.();
    }
  }

  /** Ett varv klart: är det snabbare än sparad ghost blir det den nya ghosten. */
  private finishGhostLap(lapMs: number): void {
    const g = this.ghostRec.finish(lapMs, this.ship.def.id);
    this.ghostRec.reset();
    if (this.challengeMode) return;
    if (!g || (this.ghost && this.ghost.ms <= lapMs)) return;
    this.ghost = g;
    saveGhost(this.track.def.id, g);
  }

  /** Samplar spelaren och flyttar ghost-skeppet (anropas varje bildruta efter place()). */
  private updateGhost(): void {
    const racing = (this.state === 'racing' || this.state === 'paused') && this.lapStart >= 0;
    const t = this.currentLapMs;
    if (this.state === 'racing' && this.lapStart >= 0) this.ghostRec.sample(t, this.ship.group.position, this.ship.group.quaternion, this.ship.prog - this.lapIndex * this.track.length);
    const g = this.ghost;
    const show = racing && this.ghostOn && !this.challengeMode && !!g;
    this.ghostDelta = null;
    if (!show || !g) {
      if (this.ghostShip) this.ghostShip.group.visible = false;
      return;
    }
    if (!this.ghostShip || this.ghostShipId !== g.ship) this.makeGhostShip(g.ship);
    const gs = this.ghostShip!;
    const ok = ghostAt(g, t, this.ghostP, this.ghostQ);
    gs.group.visible = ok;
    if (ok) {
      gs.group.position.copy(this.ghostP);
      gs.group.quaternion.copy(this.ghostQ);
    }
    const gt = ghostTimeAtS(g, this.ship.prog - this.lapIndex * this.track.length);
    if (gt !== null) this.ghostDelta = t - gt;
  }

  private makeGhostShip(id: string): void {
    if (this.ghostShip) {
      this.scene.remove(this.ghostShip.group);
      this.ghostShip.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose?.());
    }
    const gs = new Ship(SHIPS.find((x) => x.id === id) ?? SHIPS[0]);
    gs.beam.visible = false;
    gs.shieldMesh.visible = false;
    gs.group.traverse((o) => {
      const m = o as THREE.Mesh;
      const fade = (mat: THREE.Material): THREE.Material => {
        const c = mat.clone();
        c.transparent = true;
        c.depthWrite = false;
        c.opacity = Math.min(1, c.opacity) * 0.38;
        return c;
      };
      if (m.material) m.material = Array.isArray(m.material) ? m.material.map(fade) : fade(m.material);
    });
    gs.group.renderOrder = 5;
    gs.group.visible = false;
    this.ghostShip = gs;
    this.ghostShipId = id;
    this.scene.add(gs.group);
  }

  setGhostOn(v: boolean): void {
    this.ghostOn = v;
    save('ghostOn', v);
    if (!v && this.ghostShip) this.ghostShip.group.visible = false;
  }

  get currentLapMs(): number {
    return this.lapStart < 0 ? 0 : Math.max(0, this.clock - this.lapStart);
  }
  get totalMs(): number {
    return this.raceStart < 0 ? 0 : Math.max(0, this.clock - this.raceStart);
  }
  get lapNumber(): number {
    return Math.min(this.laps, Math.max(1, this.lapIndex + 1));
  }

  private render(dt: number): void {
    const f = this.ship.place(this.trackOf(this.ship));
    for (const r of this.rivals) r.ship.place(this.trackOf(r.ship));
    // gnistor mot räcket
    {
      const sh = this.ship;
      const side = sh.scrape || this.sparkBurst;
      if (this.state === 'racing' && side && sh.airH < 1) {
        const [at, vel, out] = this.sparkTmp;
        at.copy(f.pos).addScaledVector(f.right, sh.x + side * 1.6).addScaledVector(f.up, 0.45);
        vel.copy(f.tan).multiplyScalar(sh.speed);
        out.copy(f.right).multiplyScalar(-side);
        if (this.sparkBurst) this.sparks.emit(48, at, vel, out, f.up, 1.4);
        if (sh.scrape) this.sparks.stream(dt, 150 + sh.speed * 0.6, at, vel, out, f.up);
      }
      this.sparkBurst = 0;
      this.sparks.update(dt, f.up, this.sparkTmp[1].copy(f.tan).multiplyScalar(sh.speed));
    }
    if (isTV && !this.showcase && this.state !== 'menu') {
      // TV: rivaler långt bort ritas inte alls, och deras underljus bara på nära håll
      const cp = this.cam.camera.position;
      for (const r of this.rivals) {
        const d2 = r.ship.group.position.distanceToSquared(cp);
        r.ship.group.visible = d2 < 240 * 240;
        if (d2 > 90 * 90) r.ship.underglow.visible = false;
        r.ship.setFar(d2 > 70 * 70);
      }
    }
    else if (isTV && !this.showcase) {
      for (const r of this.rivals) {
        r.ship.group.visible = true;
        r.ship.setFar(false);
      }
    }
    this.updateGhost();
    this.finishT = this.state === 'finished' ? (this.finishT < 0 ? 0 : this.finishT + dt) : -1;
    this.cam.update(dt, this.ship, this.trackOf(this.ship), f, this.state === 'menu' || this.state === 'finished', this.finishT, this.state === 'countdown' && this.introT > 0 ? 1 - this.introT / INTRO_S : -1, Math.max(...this.allShips().map((x) => x.s)));
    if (this.state === 'racing') this.track.barrierTime += dt;
    this.streaks.update(dt, this.ship.speed, this.ship.boostK);
    this.world.update(dt, this.cam.camera.position);
    this.updateWeather(dt);
    this.ambient?.update(dt);
    this.previewFollow();
    this.renderMirror(f, this.cam.camera);
    this.post.motionBlur = this.state === 'racing' ? Math.min(1, Math.max(0, (this.ship.speed / BASE_SPEED - 0.7) * 1.2) + this.ship.boostK * 0.5) : 0;
    this.post.glitch = this.ship.glitchT > 0 ? Math.min(1, this.ship.glitchT * 1.1) * (Math.random() < 0.25 ? 0.2 : 1) : 0;
    this.post.render(this.scene, this.cam.camera, this.ship.boostK);
    this.onFrame(dt);
  }

  private updateWeather(dt: number): void {
    const w = this.weather;
    const tn = this.track.tunnel;
    const s = this.ship.prog;
    const inTunnel = !!tn && s > tn[0] - 8 && s < tn[1] + 8;
    const ships = this.allShips();
    for (const sh of ships) sh.wet = w.wet;
    w.update(dt, this.cam.camera, this.ship.speed, ships, inTunnel, this.cam.camera.aspect);
        const v = w.visible;
    const fog = this.scene.fog as THREE.Fog;
    this.fogTmp.copy(this.base.fog).lerp(this.gloomCol, v * (isNight(this.track.def.theme) ? 0.45 : 0.6));
    // under vattenytan: tät turkos dimma
    const wy = this.world.waterY;
    const uw = wy === null ? 0 : Math.min(1, Math.max(0, (wy - this.cam.camera.position.y) / 3 + 0.5));
    this.underK += (uw - this.underK) * Math.min(1, dt * 8);
    if (this.underK > 0.001) {
      // djupare = mörkare och blåare vatten, så att ljusen lyser fram
      const depth = wy === null ? 0 : Math.min(1, Math.max(0, (wy - this.cam.camera.position.y) / 110));
      if (PREVIEW) this.underCol.setHex(0x0a5f78).lerp(this.underDeep, depth);
      this.fogTmp.lerp(this.underCol, this.underK);
    }
    fog.color.copy(this.fogTmp);
    fog.near = this.base.near * this.fogMul * (1 - 0.45 * v) * (1 - 0.95 * this.underK);
    fog.far = this.base.far * this.fogMul * (1 - 0.5 * v) * (1 - 0.78 * this.underK);
    this.post.underwater = this.underK;
    this.deep?.update(this.cam.camera.position, this.underK, this.fogTmp, this.renderer.getPixelRatio());
    this.cryo?.update(this.cam.camera.position, this.renderer.getPixelRatio(), w.rain);
    this.mecha?.update(dt, this.cam.camera.position, this.renderer.getPixelRatio());
    this.spire?.update(dt);
    this.neonCity?.update(dt, this.cam.camera.position);
    this.emberC?.update(this.cam.camera.position, this.renderer.getPixelRatio());
    if (this.scene.background instanceof THREE.Color) this.scene.background.copy(this.fogTmp);
    else this.scene.backgroundIntensity = this.base.bgI * (1 - 0.45 * v);
    this.renderer.setClearColor(this.fogTmp);
    this.hemi.intensity = this.base.hemiI * (1 - 0.3 * v) + w.flash * 2.2;
    this.sunLight.intensity = this.base.sunI * (1 - 0.55 * v);
    this.world.setWet(w.wet);
    this.world.setOvercast(v);
    this.post.setWeather(w.dropU, this.cam.camera.aspect, w.flash, v, w.dropV);
  }

  setWeatherMode(m: WeatherMode): void {
    this.weather.setMode(m);
    save('weather', m);
  }

  /** Sänker upplösningen om bildrutorna blir för långsamma, höjer när det finns marginal. */
  private adapt(dt: number): void {
    if (isTV) return this.adaptTV(dt);
    if (this.quality !== 'auto') return;
    const ms = dt * 1000;
    this.ema += (ms - this.ema) * 0.08;
    this.jit += (Math.abs(ms - this.ema) - this.jit) * 0.08;
    // telefonen har låst bildfrekvensen (t.ex. strömsparläge → jämna 30 fps): sänkt kvalitet hjälper inte, rör inget
    const locked = this.ema > 30 && this.ema < 36 && this.jit < 2.5;
    if (this.ema > 20.5 && !locked) {
      this.slowFor += dt;
      this.fastFor = 0;
    } else if (this.ema < 13) {
      this.fastFor += dt;
      this.slowFor = 0;
    } else {
      this.slowFor = this.fastFor = 0;
    }
    const floor = Math.max(1, Math.min(1.5, this.pixelRatioCap * 0.7));
    if (this.slowFor > 1.2 && this.pixelRatio > floor) {
      // först: lite lägre upplösning (effekterna – glöd, dropp, färg – är viktigare för känslan)
      this.pixelRatio = Math.max(floor, this.pixelRatio - 0.25);
      this.slowFor = 0;
      this.ema = 16;
      this.resize();
    } else if (this.slowFor > 2 && this.post.enabled && this.post.supported) {
      this.post.enabled = false;
      this.postAutoOff = true;
      // enheten orkar inte: nästa bana byggs med lättare värld
      save('perfLite', true);
      this.slowFor = 0;
      this.ema = 16;
    } else if (this.postAutoOff && (this.okFor += this.ema < 18 ? dt : -this.okFor) > 4) {
      // det flyter igen (60 fps): slå på effekterna igen
      this.post.enabled = true;
      this.postAutoOff = false;
      this.okFor = 0;
    } else if (this.fastFor > 6 && this.pixelRatio < this.pixelRatioCap) {
      this.pixelRatio = Math.min(this.pixelRatioCap, this.pixelRatio + 0.25);
      this.fastFor = 0;
      this.resize();
    }
  }


  /** TV/dongel: dynamisk upplösning (ner till ca 480p), därefter 30 bilder/s om det fortfarande hackar. */
  private adaptTV(dt: number): void {
    const target = this.halfRate ? 36 : 19; // ms per tick vi accepterar
    this.ema += (dt * 1000 - this.ema) * 0.08;
    const floor = Math.min(this.pixelRatioCap, 480 / Math.max(360, window.innerHeight));
    if (this.ema > target) {
      this.slowFor += dt;
      this.fastFor = 0;
    } else if (this.ema < target * 0.72) {
      this.fastFor += dt;
      this.slowFor = 0;
    } else this.slowFor = this.fastFor = 0;
    if (this.slowFor > 1.0) {
      this.slowFor = 0;
      this.ema = target * 0.85;
      if (this.pixelRatio > floor + 0.01) {
        this.pixelRatio = Math.max(floor, this.pixelRatio - this.pixelRatioCap * 0.12);
        this.resize();
      } else if (!this.halfRate) {
        this.halfRate = true;
        this.ema = 20;
      }
    } else if (this.fastFor > 7 && this.pixelRatio < this.pixelRatioCap) {
      this.fastFor = 0;
      this.pixelRatio = Math.min(this.pixelRatioCap, this.pixelRatio + this.pixelRatioCap * 0.06);
      this.resize();
    }
  }

  get speedKmh(): number {
    return this.ship.speed * 3.6;
  }
}
