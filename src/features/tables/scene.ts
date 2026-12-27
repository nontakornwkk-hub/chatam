import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { floorSize, placeTables, settle, type Spot } from '../../domain/floor';
import { type ShopTable, TABLE_KINDS, type TableKind } from '../../domain/table';
import { pastelOf } from '../../ui/pastel';
import { add, box, counter, cup, cyl, fries, makeMaterials, makeModels, mat, merge, plant } from './furniture';

export type Food = 'fries' | 'cup';
export type View = { tables: ShopTable[]; selected: string | null; food: Map<string, Food[]> };
export type Thumbs = Record<TableKind, string>;
export type TableScene = { thumbs: Thumbs; update: (view: View) => void; dispose: () => void };

const ORANGE = new THREE.Color('#f28a3c');
const FROM = new THREE.Vector3(0.17, 0.9, 1).normalize();

/** ภาพร้าน 3 มิติใน host ป้ายชื่อโต๊ะเป็นปุ่ม data-chip ที่หน้าเว็บวาดเอง ที่นี่แค่ขยับตำแหน่งให้ตรงโต๊ะ */
export function createScene(host: HTMLElement, onPick: (id: string | null) => void, onMove?: (spots: Map<string, Spot>) => void): TableScene {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping;
  const canvas = renderer.domElement;
  canvas.style.cssText = 'position:absolute;inset:0;touch-action:none';
  host.prepend(canvas);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const surroundings = pmrem.fromScene(new RoomEnvironment(), 0.04);
  pmrem.dispose();
  scene.environment = surroundings.texture;
  scene.environmentIntensity = 0.32;
  const sun = new THREE.DirectionalLight('#fff1df', 3.1);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 5;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target, new THREE.HemisphereLight('#ffffff', '#ffd9b8', 0.45));

  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 160);
  const controls = new OrbitControls(camera, canvas);
  Object.assign(controls, { enablePan: false, enableZoom: false, enableDamping: !calm, minPolarAngle: 0.55, maxPolarAngle: 1.12, minAzimuthAngle: -0.75, maxAzimuthAngle: 0.75, rotateSpeed: 0.5 });

  // วาดเฉพาะช่วงที่มีอะไรขยับ เปิดหน้านี้ค้างไว้แท็บเล็ตจะได้ไม่ร้อนและไม่กินแบต
  let awakeUntil = 0;
  let dragging = false;
  let slowFrames = 0;
  const wake = () => { awakeUntil = performance.now() + 1200; };
  controls.addEventListener('start', () => { dragging = true; });
  controls.addEventListener('end', () => { dragging = false; wake(); });
  canvas.addEventListener('webglcontextrestored', wake);
  document.addEventListener('visibilitychange', wake);

  const materials = makeMaterials();
  const models = makeModels(materials);

  function furnish(kind: TableKind, seats: number, pastel: string) {
    const model = models[kind];
    const soft = mat(pastel, { roughness: 0.8 });
    const top = mat(model.topColor(pastel), { roughness: 0.45 });
    const [body, chairs] = [new THREE.Group(), new THREE.Group()];
    model.table(body, top, seats, soft);
    for (const seat of model.seats(seats)) {
      const chair = model.chair!(soft);
      const [x, z] = model.faceTo?.(seat) ?? [-seat[0], -seat[1]];
      chair.position.set(seat[0], 0, seat[1]);
      chair.rotation.y = Math.atan2(x, z);
      chairs.add(chair);
    }
    return { body: merge(body), chairs: merge(chairs), top, soft };
  }
  const drop = (group: THREE.Object3D) => {
    group.traverse((o) => { if (o instanceof THREE.Mesh) (o.geometry as THREE.BufferGeometry).dispose(); });
    group.clear();
  };

  function drawThumbs(): Thumbs {
    const lens = new THREE.PerspectiveCamera(24, 4 / 3, 0.1, 60);
    renderer.setSize(320, 240, false);
    return Object.fromEntries((Object.keys(TABLE_KINDS) as TableKind[]).map((kind) => {
      const made = furnish(kind, TABLE_KINDS[kind].max, '#fbd3d9');
      const g = new THREE.Group().add(made.body, made.chairs);
      scene.add(g);
      lens.position.set(0.55, 0.72, 1).normalize().multiplyScalar(kind === 'camp' || kind === 'picnic' ? 8.8 : 8.2).setY(lens.position.y + 0.55);
      lens.lookAt(0, 0.55, 0);
      renderer.render(scene, lens);
      const url = canvas.toDataURL();
      scene.remove(g);
      drop(made.body); drop(made.chairs); made.top.dispose(); made.soft.dispose();
      return [kind, url];
    })) as Thumbs;
  }

  /** ป้ายเลขโต๊ะ */
  function numberStand(name: string) {
    const c = document.createElement('canvas');
    [c.width, c.height] = [320, 400];
    const x = c.getContext('2d')!;
    x.fillStyle = '#fff'; x.fillRect(0, 0, 320, 400);
    x.fillStyle = '#f28a3c'; x.fillRect(0, 0, 320, 96);
    x.fillStyle = '#111'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = '700 48px Prompt, sans-serif'; x.fillText('โต๊ะ', 160, 54);
    let size = 220;
    do x.font = `700 ${size}px Prompt, sans-serif`; while (x.measureText(name).width > 280 && (size -= 10) > 30);
    x.fillText(name, 160, 255);
    const texture = new THREE.CanvasTexture(c);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    const face = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.5 });
    const g = new THREE.Group();
    const card = new THREE.Group();
    add(g, box(0.5, 0.07, 0.24, 0.03), materials.woodDark, 0, 0.035);
    add(card, box(0.5, 0.63, 0.035, 0.015), materials.cream);
    add(card, new THREE.PlaneGeometry(0.46, 0.575), face, 0, 0, 0.019).castShadow = false;
    card.position.y = 0.37;
    card.rotation.x = -0.2;
    g.add(card);
    g.position.z = 0.08;
    g.scale.setScalar(1.05);
    return { group: g, free: () => { drop(g); texture.dispose(); face.dispose(); } };
  }

  type Placed = {
    key: string; name: string; foodKey: string; height: number; base: THREE.Color; top: THREE.MeshStandardMaterial; soft: THREE.Material;
    root: THREE.Group; lift: THREE.Group; body: THREE.Group; chairs: THREE.Group; deck: THREE.Group; food: THREE.Group; stand: ReturnType<typeof numberStand>;
    ring: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>; hit: THREE.Mesh; chip: HTMLElement | null;
  };
  const placed = new Map<string, Placed>();
  const hidden = new THREE.MeshBasicMaterial({ visible: false });
  const world = new THREE.Group();
  scene.add(world);
  let view: View = { tables: [], selected: null, food: new Map() };

  function place(t: ShopTable): Placed {
    const key = `${t.kind}:${t.seats}`;
    let p = placed.get(t.id);
    if (!p) {
      const [root, lift, body, chairs, deck, food] = [new THREE.Group(), new THREE.Group(), new THREE.Group(), new THREE.Group(), new THREE.Group(), new THREE.Group()];
      const ring = new THREE.Mesh(new THREE.RingGeometry(1.72, 1.86, 80), new THREE.MeshBasicMaterial({ color: ORANGE, transparent: true, opacity: 0 }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.02;
      const hit = new THREE.Mesh(cyl(1.95, 1.95, 1.7, 20), hidden);
      hit.position.y = 0.85;
      hit.userData.id = t.id;
      const stand = numberStand(t.name);
      deck.add(stand.group, food);
      lift.add(body, deck);
      root.add(lift, chairs, ring, hit);
      world.add(root);
      p = { key: '', name: t.name, foodKey: '', height: 1, base: new THREE.Color(), top: mat('#fff'), soft: mat('#fff'), root, lift, body, chairs, deck, food, stand, ring, hit, chip: null };
      placed.set(t.id, p);
    }
    if (p.key !== key) {
      const model = models[t.kind];
      const made = furnish(t.kind, t.seats, pastelOf(t.id));
      drop(p.body); drop(p.chairs); p.top.dispose(); p.soft.dispose();
      p.body.add(made.body); p.chairs.add(made.chairs);
      Object.assign(p, { key, top: made.top, soft: made.soft, height: model.height, base: made.top.color.clone() });
      p.deck.position.y = model.height;
      p.ring.scale.set(...model.ring, 1);
    }
    if (p.name !== t.name) {
      p.stand.free();
      p.deck.remove(p.stand.group);
      p.stand = numberStand(t.name);
      p.deck.add(p.stand.group);
      p.name = t.name;
    }
    return p;
  }
  function serve(p: Placed, food: Food[]) {
    if (p.foodKey === food.join()) return;
    p.foodKey = food.join();
    drop(p.food);
    food.forEach((f, i) => {
      const thing = f === 'cup' ? cup(materials) : fries(materials);
      thing.position.set(i ? 0.48 : -0.48, 0, 0.1 + i * 0.1);
      thing.scale.setScalar(1.25);
      p.food.add(thing);
    });
  }

  const floor = new THREE.Group();
  const bar = counter(materials);
  const plants = [1.25, 1, 0.9].map((size) => { const g = plant(materials); g.scale.setScalar(size); return g; });
  world.add(floor, bar, ...plants);
  const home = new THREE.Vector3(0, 0.7, 0);
  const centre = home.clone();
  let floorKey = '';
  let screenKey = '';
  /** โต๊ะที่กำลังลาก กับตำแหน่งของทุกโต๊ะตอนนี้ */
  let drag: { id: string; grab: Spot; spots: Map<string, Spot> } | null = null;
  let far = 20;
  let distance = 20;

  function drawFloor(width: number, depth: number) {
    const key = `${width.toFixed(1)}:${depth.toFixed(1)}`;
    if (key === floorKey) return;
    floorKey = key;
    drop(floor);
    add(floor, box(width, 0.4, depth, 0.2), materials.floorEdge, 0, -0.22);
    add(floor, box(width - 0.3, 0.1, depth - 0.3, 0.05), materials.floor, 0, -0.05);
    floor.position.z = depth / 2;
    bar.position.z = 0.95;
    plants[0]!.position.set(-width / 2 + 0.75, 0, 0.8);
    plants[1]!.position.set(width / 2 - 0.75, 0, 0.75);
    plants[2]!.position.set(width / 2 - 0.6, 0, depth - 0.6);
    sun.target.position.set(0, 0, depth / 2);
    sun.position.set(-6, 12, depth / 2 + 7);
    const reach = Math.max(13, Math.hypot(width, depth) / 2 + 2);
    Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 60 });
    sun.shadow.camera.updateProjectionMatrix();
  }
  function arrange() {
    const [w, h] = [host.clientWidth, host.clientHeight];
    if (!w || !h) return;
    wake();
    const n = view.tables.length;
    const cols = Math.min(Math.max(n, 2), w / h < 0.95 ? 2 : n > 6 ? 4 : 3);
    const { spots, width, depth } = placeTables(drag ? view.tables.map((t) => ({ ...t, ...drag!.spots.get(t.id) })) : view.tables, cols);
    for (const [id, spot] of spots) placed.get(id)!.root.position.set(spot.x, 0, spot.z);
    drawFloor(width, depth);
    const screen = `${w}:${h}`;
    if (screen !== screenKey) renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (drag) return; // กล้องอยู่นิ่งระหว่างลาก
    const tan = Math.tan(THREE.MathUtils.degToRad(13));
    far = Math.max((width * (w / h < 0.95 ? 0.68 : 0.565)) / (tan * camera.aspect), (depth * 0.47) / tan) + 2;
    home.z = depth / 2 + 0.1;
    aim();
    if (screen === screenKey) return;
    screenKey = screen;
    controls.target.copy(centre);
    camera.position.copy(centre).addScaledVector(FROM, distance);
  }
  function aim() {
    const at = view.selected ? placed.get(view.selected)?.root.position : undefined;
    distance = at ? far * (view.tables.length > 2 ? 0.6 : 0.8) : far;
    centre.copy(home);
    if (at) centre.set(at.x * 0.85, 0.8, home.z + (at.z - home.z) * 0.85);
  }

  function update(next: View) {
    view = next;
    const ids = new Set(next.tables.map((t) => t.id));
    for (const [id, p] of placed) {
      if (ids.has(id)) continue;
      world.remove(p.root);
      p.stand.free(); drop(p.root); p.top.dispose(); p.soft.dispose(); p.ring.material.dispose();
      placed.delete(id);
    }
    for (const t of next.tables) {
      const p = place(t);
      serve(p, next.food.get(t.id) ?? []);
      p.chip = host.querySelector(`[data-chip="${CSS.escape(t.id)}"]`);
    }
    arrange();
  }

  const ray = new THREE.Raycaster();
  const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const touched = new THREE.Vector3();
  let down: { x: number; y: number; id: string | null } | null = null;
  const point = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), camera);
  };
  const tableAt = (e: PointerEvent): string | null => {
    const chip = (e.target as HTMLElement).closest<HTMLElement>('[data-chip]');
    if (chip) return chip.dataset.chip!;
    point(e);
    return (ray.intersectObjects([...placed.values()].map((p) => p.hit))[0]?.object.userData.id as string | undefined) ?? null;
  };
  const listening = new AbortController();
  const on = <K extends 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel'>(type: K, run: (e: PointerEvent) => void) =>
    host.addEventListener(type, run, { capture: true, signal: listening.signal });
  // รับก่อนตัวหมุนกล้อง แตะโดนโต๊ะคือจะลากโต๊ะ แตะพื้นคือหมุนดู
  on('pointerdown', (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    down = { x: e.clientX, y: e.clientY, id: tableAt(e) };
    controls.enabled = !(onMove && down.id);
  });
  on('pointermove', (e) => {
    if (!e.isPrimary || !down?.id || !onMove) return;
    if (!drag) {
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) <= 8) return;
      point(e);
      if (!ray.ray.intersectPlane(ground, touched)) return;
      const spots = new Map([...placed].map(([id, p]) => [id, { x: p.root.position.x, z: p.root.position.z }]));
      const from = spots.get(down.id);
      if (!from) return;
      drag = { id: down.id, grab: { x: from.x - touched.x, z: from.z - touched.z }, spots };
      dragging = true;
      host.setPointerCapture(e.pointerId); // ปล่อยนิ้วบนป้ายแล้วจะไม่นับเป็นการแตะเลือก
    }
    point(e);
    if (!ray.ray.intersectPlane(ground, touched)) return;
    const others = [...drag.spots].filter(([id]) => id !== drag!.id).map(([, s]) => s);
    const next = settle({ x: touched.x + drag.grab.x, z: touched.z + drag.grab.z }, others);
    if (!next) return;
    drag.spots.set(drag.id, next);
    placed.get(drag.id)?.root.position.set(next.x, 0, next.z);
    const size = floorSize(drag.spots.values());
    drawFloor(size.width, size.depth);
  });
  const release = () => {
    down = null;
    drag = null;
    dragging = false;
    controls.enabled = true;
  };
  on('pointerup', (e) => {
    if (!e.isPrimary || !down) return;
    const [start, moved] = [down, drag];
    release();
    if (moved) { wake(); onMove?.(moved.spots); }
    else if (e.target === canvas && Math.hypot(e.clientX - start.x, e.clientY - start.y) <= 8) onPick(start.id);
  });
  on('pointercancel', () => { release(); arrange(); });

  const spot = new THREE.Vector3();
  let last = performance.now();
  function frame() {
    const now = performance.now();
    const gap = now - last;
    last = now;
    if (!dragging && now > awakeUntil) { slowFrames = 0; return; }
    if (gap > 90 && ++slowFrames === 6) { // เครื่องช้า ลดความละเอียดและเงาเพื่อให้แตะแล้วตอบทันที
      renderer.setPixelRatio(1);
      sun.castShadow = false;
    }
    const step = calm ? 1 : 1 - Math.exp(-Math.min(gap / 1000, 0.4) * 5);
    const offset = camera.position.clone().sub(controls.target);
    const length = offset.length();
    controls.target.lerp(centre, step);
    camera.position.copy(controls.target).add(offset.setLength(length + (distance - length) * step));
    controls.update();
    for (const [id, p] of placed) {
      const on = id === view.selected || id === drag?.id;
      p.lift.position.y += ((on ? 0.16 : 0) - p.lift.position.y) * step;
      p.top.color.lerp(on ? ORANGE : p.base, step);
      p.ring.material.opacity += ((on ? 1 : 0) - p.ring.material.opacity) * step;
      if (!p.chip) continue;
      spot.copy(p.root.position).setY(p.height + 1.3 + p.lift.position.y).project(camera);
      p.chip.style.transform = `translate(-50%, -50%) translate(${((spot.x + 1) / 2) * host.clientWidth}px, ${((1 - spot.y) / 2) * host.clientHeight}px)`;
    }
    renderer.render(scene, camera);
  }

  world.visible = false;
  const thumbs = drawThumbs();
  world.visible = true;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const resize = new ResizeObserver(arrange);
  resize.observe(host);
  renderer.setAnimationLoop(frame);

  return {
    thumbs,
    update,
    dispose() {
      renderer.setAnimationLoop(null);
      document.removeEventListener('visibilitychange', wake);
      resize.disconnect();
      listening.abort();
      controls.dispose();
      for (const p of placed.values()) { p.stand.free(); p.top.dispose(); p.soft.dispose(); p.ring.material.dispose(); }
      drop(scene);
      for (const m of [...Object.values(materials), hidden]) m.dispose();
      surroundings.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
