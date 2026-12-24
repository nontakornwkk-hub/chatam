import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { TableKind } from '../../domain/table';

type Point = [number, number, number];
type Seat = [x: number, z: number];
type Model = {
  /** ความสูงของหน้าโต๊ะ ใช้วางป้ายและอาหาร */
  height: number;
  ring: [number, number];
  topColor: (pastel: string) => string;
  seats: (n: number) => Seat[];
  faceTo?: (seat: Seat) => Seat;
  chair?: (soft: THREE.Material) => THREE.Group;
  table: (g: THREE.Group, top: THREE.Material, seats: number, soft: THREE.Material) => void;
};

export const mat = (color: string, more: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.62, ...more });
export const box = (w: number, h: number, d: number, r = 0.08) => new RoundedBoxGeometry(w, h, d, 4, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
export const cyl = (top: number, bottom: number, h: number, sides = 32) => new THREE.CylinderGeometry(top, bottom, h, sides);
export function add(parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
/** แผ่นกลมขอบมน */
export function disc(radius: number, h: number) {
  const edge = h / 2;
  const points = [new THREE.Vector2(0, -edge)];
  for (let i = 0; i <= 8; i++) {
    const a = -Math.PI / 2 + (i / 8) * Math.PI;
    points.push(new THREE.Vector2(radius - edge + Math.cos(a) * edge, Math.sin(a) * edge));
  }
  points.push(new THREE.Vector2(0, edge));
  return new THREE.LatheGeometry(points, 56);
}

/** รวมชิ้นส่วนที่ใช้วัสดุเดียวกันเป็นชิ้นเดียว แท็บเล็ตจึงวาดเร็วขึ้น */
export function merge(group: THREE.Group): THREE.Group {
  group.updateMatrixWorld(true);
  const byMaterial = new Map<THREE.Material, THREE.BufferGeometry[]>();
  group.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const source = o.geometry as THREE.BufferGeometry;
    const g = source.index ? source.toNonIndexed() : source.clone();
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
    g.clearGroups();
    g.applyMatrix4(o.matrixWorld);
    source.dispose();
    const material = o.material as THREE.Material;
    byMaterial.set(material, [...(byMaterial.get(material) ?? []), g]);
  });
  const out = new THREE.Group();
  for (const [material, parts] of byMaterial) {
    add(out, mergeGeometries(parts), material);
    for (const p of parts) p.dispose();
  }
  return out;
}

export type Materials = ReturnType<typeof makeMaterials>;
export const makeMaterials = () => ({
  wood: mat('#e2b184'), woodDark: mat('#b97c4c'), cream: mat('#fffaf3'), ink: mat('#1d1a18', { roughness: 0.45 }), brand: mat('#f28a3c'),
  brown: mat('#5b3a24'), red: mat('#e75f4c'), fry: mat('#f8cd52'), leaf: mat('#7dbb84'), leafDark: mat('#5fa56d'), pot: mat('#f7e6d5'),
  frame: mat('#34343a', { roughness: 0.38, metalness: 0.35 }), cloth: mat('#3d3d44', { roughness: 0.95 }), arm: mat('#e0a56d', { roughness: 0.5 }),
  floor: mat('#fdebd8', { roughness: 0.9 }), floorEdge: mat('#f3d2b0'),
});

export function fries(m: Materials) {
  const g = new THREE.Group();
  add(g, cyl(0.17, 0.12, 0.26, 4), m.red, 0, 0.13).rotation.y = Math.PI / 4;
  const sticks: Point[] = [[-0.07, -0.05, 0.1], [0, -0.06, -0.05], [0.07, -0.03, -0.12], [-0.05, 0.04, 0.06], [0.05, 0.05, -0.08], [0, 0.02, 0.02]];
  sticks.forEach(([x, z, tilt], i) => { add(g, box(0.045, 0.3, 0.045, 0.01), m.fry, x, 0.29 + (i % 3) * 0.025, z).rotation.z = tilt; });
  return merge(g);
}
export function cup(m: Materials) {
  const g = new THREE.Group();
  add(g, cyl(0.12, 0.085, 0.3), m.brand, 0, 0.15);
  add(g, disc(0.137, 0.05), m.brown, 0, 0.32);
  add(g, cyl(0.012, 0.012, 0.24, 8), m.cream, 0.03, 0.43).rotation.z = -0.16;
  return merge(g);
}
export function plant(m: Materials) {
  const g = new THREE.Group();
  add(g, cyl(0.3, 0.22, 0.45), m.pot, 0, 0.225);
  for (let i = 0; i < 11; i++) {
    const leaf = new THREE.Group();
    add(leaf, new THREE.SphereGeometry(0.15, 16, 10), i % 2 ? m.leaf : m.leafDark, 0, 0.42).scale.set(0.85, 2.5, 0.3);
    leaf.position.y = 0.4;
    leaf.rotation.set(0, i * 2.4, 0.25 + (i % 4) * 0.2, 'YXZ');
    g.add(leaf);
  }
  return merge(g);
}
/** เคาน์เตอร์กับกันสาด */
export function counter(m: Materials) {
  const g = new THREE.Group();
  add(g, box(4.6, 1.05, 0.85, 0.12), m.cream, 0, 0.525);
  for (let i = 0; i < 9; i++) add(g, box(0.36, 0.74, 0.04, 0.02), i % 2 ? m.cream : m.brand, -1.92 + i * 0.48, 0.5, 0.43);
  add(g, box(4.85, 0.12, 1.05, 0.06), m.wood, 0, 1.1);
  for (const x of [-2.1, 2.1]) add(g, cyl(0.05, 0.05, 1.75, 16), m.woodDark, x, 1.95, -0.2);
  for (let i = 0; i < 10; i++) {
    const stripe = new THREE.Group();
    const material = i % 2 ? m.cream : m.brand;
    add(stripe, box(0.48, 0.06, 1.2, 0.02), material);
    add(stripe, cyl(0.24, 0.24, 0.06), material, 0, -0.05, 0.6).rotation.x = Math.PI / 2;
    stripe.position.set(-2.16 + i * 0.48, 2.82, 0.1);
    stripe.rotation.x = 0.36;
    g.add(stripe);
  }
  add(g, box(0.62, 0.44, 0.06, 0.04), m.ink, -1.2, 1.42, 0.05).rotation.x = -0.25;
  add(g, box(0.3, 0.06, 0.26, 0.03), m.ink, -1.2, 1.18);
  for (const [thing, x] of [[fries(m), 0.5], [cup(m), 1.15], [cup(m), 1.6]] as const) {
    thing.position.set(x, 1.16, 0.1);
    thing.scale.setScalar(1.35);
    g.add(thing);
  }
  return merge(g);
}

/** เก้าอี้ทุกแบบหันหน้าไปทาง +z */
export function makeModels(m: Materials): Record<TableKind, Model> {
  const tube = (g: THREE.Group, points: Point[], r: number) =>
    add(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.25), 24, r, 8), m.frame);
  const rod = (g: THREE.Group, from: Point, to: Point, r: number, material: THREE.Material = m.frame) => {
    const [a, b] = [new THREE.Vector3(...from), new THREE.Vector3(...to)];
    const along = b.clone().sub(a);
    const mesh = add(g, cyl(r, r, along.length(), 10), material);
    mesh.position.copy(a).add(b).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.normalize());
  };

  function campChair() {
    const g = new THREE.Group();
    for (const side of [-1, 1]) {
      const x = side * 0.37;
      const inner = x * 0.94;
      tube(g, [[x, 0.74, 0.3], [x, 0.4, 0.35], [x, 0.07, 0.37], [x, 0.03, 0.27], [x, 0.03, -0.27], [x, 0.08, -0.37], [x, 0.46, -0.2]], 0.026);
      rod(g, [inner, 0.42, 0.3], [inner, 1.22, -0.5], 0.024);
      rod(g, [inner, 0.5, 0.3], [inner, 0.4, -0.26], 0.022);
      add(g, box(0.085, 0.055, 0.66, 0.027), m.arm, x, 0.775, 0.02);
    }
    add(g, box(0.66, 0.035, 0.58, 0.017), m.cloth, 0, 0.475, 0.02).rotation.x = -0.17;
    add(g, box(0.66, 0.56, 0.035, 0.017), m.cloth, 0, 0.95, -0.235).rotation.x = -0.765;
    tube(g, [[-0.35, 1.2, -0.48], [-0.2, 1.285, -0.565], [0, 1.31, -0.59], [0.2, 1.285, -0.565], [0.35, 1.2, -0.48]], 0.022);
    rod(g, [-0.37, 0.04, -0.2], [0.37, 0.04, -0.2], 0.02);
    return g;
  }
  function cafeChair(soft: THREE.Material) {
    const g = new THREE.Group();
    add(g, disc(0.34, 0.13), soft, 0, 0.52);
    const back = add(g, new THREE.TorusGeometry(0.31, 0.065, 12, 32, Math.PI * 0.95), soft, 0, 0.83);
    back.rotation.set(-Math.PI / 2, 0, Math.PI * 0.025);
    back.scale.z = 3.1;
    for (const x of [-0.2, 0.2]) for (const z of [-0.2, 0.2]) add(g, cyl(0.032, 0.022, 0.5, 12), m.woodDark, x, 0.25, z).rotation.set(-z * 0.4, 0, x * 0.4);
    for (const a of [0.35, 1.57, 2.79]) add(g, cyl(0.022, 0.022, 0.26, 10), m.woodDark, Math.cos(a) * 0.3, 0.68, -Math.sin(a) * 0.3);
    return g;
  }
  function woodChair(soft: THREE.Material) {
    const g = new THREE.Group();
    add(g, box(0.62, 0.07, 0.6, 0.03), m.wood, 0, 0.5);
    add(g, box(0.54, 0.07, 0.52, 0.035), soft, 0, 0.56);
    for (const x of [-0.26, 0.26]) {
      add(g, box(0.06, 0.5, 0.06, 0.02), m.wood, x, 0.25, 0.24);
      add(g, box(0.06, 1.12, 0.06, 0.02), m.wood, x, 0.56, -0.26);
    }
    for (const y of [0.78, 0.93, 1.07]) add(g, box(0.5, 0.075, 0.035, 0.015), m.wood, 0, y, -0.26);
    return g;
  }
  function stool(soft: THREE.Material) {
    const g = new THREE.Group();
    add(g, disc(0.27, 0.12), soft, 0, 0.98);
    for (let i = 0; i < 4; i++) {
      const [c, s] = [Math.cos((i + 0.5) * Math.PI / 2), Math.sin((i + 0.5) * Math.PI / 2)];
      rod(g, [c * 0.17, 0.94, s * 0.17], [c * 0.29, 0, s * 0.29], 0.024);
    }
    add(g, new THREE.TorusGeometry(0.255, 0.018, 8, 32), m.frame, 0, 0.32).rotation.x = Math.PI / 2;
    return g;
  }
  const around = (n: number, r: number): Seat[] => Array.from({ length: n }, (_, i) => {
    const a = (n === 3 ? Math.PI / 2 : Math.PI / 4) + (i / n) * Math.PI * 2;
    return [Math.cos(a) * r, Math.sin(a) * r];
  });
  /** นั่งด้านยาวให้ครบสี่ก่อน แล้วค่อยหัวท้าย */
  const longSides = (n: number): Seat[] => {
    const ends = Math.max(0, n - 4);
    const back = Math.ceil((n - ends) / 2);
    const row = (count: number, z: number): Seat[] => (count === 0 ? [] : count === 1 ? [[0, z]] : [[-0.52, z], [0.52, z]]);
    return [...row(back, -1), ...row(n - ends - back, 1), ...([[-1.62, 0], [1.62, 0]] as Seat[]).slice(0, ends)];
  };

  return {
    camp: {
      height: 0.86, ring: [1.24, 1.02], topColor: () => '#3a3a40', seats: longSides, chair: campChair, faceTo: ([x, z]) => (Math.abs(x) > 1.4 ? [-x, 0] : [0, -z]),
      table(g, top) {
        const [length, width, slats] = [2.3, 1.12, 17];
        for (let i = 0; i < slats; i++) add(g, box((length / slats) * 0.88, 0.05, width, 0.012), top, -length / 2 + (i + 0.5) * (length / slats), 0.835);
        for (const z of [-0.53, 0.53]) add(g, box(length, 0.06, 0.04, 0.012), m.frame, 0, 0.785, z);
        for (const z of [-0.42, 0.42]) {
          rod(g, [-0.92, 0.02, z], [0.78, 0.77, z], 0.028);
          rod(g, [0.92, 0.02, z * 0.9], [-0.78, 0.77, z * 0.9], 0.028);
        }
        for (const x of [-0.92, 0.92]) rod(g, [x, 0.03, -0.5], [x, 0.03, 0.5], 0.03);
        rod(g, [0, 0.4, -0.42], [0, 0.4, 0.42], 0.022);
      },
    },
    cafe: {
      height: 1.085, ring: [1, 1], topColor: (c) => c, seats: (n) => around(n, 1.26), chair: cafeChair,
      table(g, top) {
        add(g, disc(0.98, 0.13), top, 0, 1.02);
        add(g, disc(0.9, 0.07), m.wood, 0, 0.93);
        add(g, cyl(0.075, 0.1, 0.86, 24), m.woodDark, 0, 0.5);
        add(g, disc(0.46, 0.09), m.woodDark, 0, 0.06);
      },
    },
    square: {
      height: 1, ring: [1.02, 1.02], topColor: () => '#e9bd90', seats: (n) => ([[0, -1.1], [0, 1.1], [-1.1, 0], [1.1, 0]] as Seat[]).slice(0, n), chair: woodChair,
      table(g, top) {
        add(g, box(1.5, 0.1, 1.5, 0.045), top, 0, 0.95);
        add(g, box(1.3, 0.1, 1.3, 0.02), m.wood, 0, 0.86);
        for (const x of [-0.62, 0.62]) for (const z of [-0.62, 0.62]) add(g, box(0.1, 0.86, 0.1, 0.03), m.wood, x, 0.43, z);
      },
    },
    bar: {
      height: 1.42, ring: [0.82, 0.82], topColor: (c) => c, seats: (n) => around(n, 1), chair: stool,
      table(g, top) {
        add(g, disc(0.68, 0.1), top, 0, 1.37);
        add(g, cyl(0.05, 0.05, 1.32, 20), m.frame, 0, 0.68);
        add(g, disc(0.42, 0.06), m.frame, 0, 0.04);
      },
    },
    picnic: {
      height: 0.95, ring: [1.12, 0.98], topColor: () => '#dba673', seats: () => [],
      table(g, top, seats, soft) {
        for (let i = 0; i < 5; i++) add(g, box(2.4, 0.08, 0.2, 0.025), top, 0, 0.91, -0.44 + i * 0.22);
        for (const x of [-0.85, 0.85]) {
          for (const side of [-1, 1]) rod(g, [x, 0.87, side * 0.3], [x, 0.03, side * 0.85], 0.05, m.woodDark);
          add(g, box(0.09, 0.09, 2.2, 0.03), m.woodDark, x, 0.42);
        }
        for (const side of [-1, 1]) add(g, box(2.4, 0.08, 0.38, 0.03), m.wood, 0, 0.5, side);
        const back = Math.ceil(seats / 2);
        for (let i = 0; i < seats; i++) {
          const [index, row, z] = i < back ? [i, back, -1] : [i - back, seats - back, 1];
          add(g, box(0.56, 0.09, 0.34, 0.045), soft, (index - (row - 1) / 2) * 0.74, 0.575, z);
        }
      },
    },
  };
}
