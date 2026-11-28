import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { assetById, drawParts, type DrawPart } from './assets';
import type { Site } from './model';

/**
 * The 3D view of a survey. Scene axes: x east, y up, z is minus north, in metres. Drawn the same
 * way as the Android app's 3D view: a ground plane, a marker at each point (lifted to its height),
 * a placeholder canopy for each plant sized from its planned footprint, and each placed asset from
 * the shared layout. Loaded on demand, so the plan and side view never wait for three.js.
 */

const FRAME_HEIGHT_PX = 420;
const MARKER_M = 0.12;
const MAX_DRAWN_PLANTS = 800;

/** Mounts the scene in `container` and returns a function that removes it. Throws when WebGL is missing. */
export function mountSurveyScene(container: HTMLElement, site: Site): () => void {
  const width = Math.max(container.clientWidth, 240);
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, FRAME_HEIGHT_PX);
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xeef2ec);
  scene.add(new THREE.AmbientLight(0xffffff, 0.7));
  const sun = new THREE.DirectionalLight(0xffffff, 0.8);
  sun.position.set(5, 12, 8);
  scene.add(sun);

  const frame = sceneFrame(site);
  const camera = new THREE.PerspectiveCamera(40, width / FRAME_HEIGHT_PX, 0.05, 500);
  camera.position.set(frame.centreX, frame.reach * 1.2, -frame.centreY + frame.reach * 1.6);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(frame.centreX, 0, -frame.centreY);
  controls.update();

  const built: (THREE.Mesh | THREE.LineSegments)[] = [];
  const groundMaterial = new THREE.MeshStandardMaterial({ color: 0xcdbb94 });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(frame.groundW, frame.groundD), groundMaterial);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(frame.centreX, -0.01, -frame.centreY);
  scene.add(ground);
  built.push(ground);

  const markerMaterial = new THREE.MeshStandardMaterial({ color: 0x2b6cb0 });
  for (const p of site.points) {
    const marker = new THREE.Mesh(new THREE.BoxGeometry(MARKER_M, MARKER_M, MARKER_M), markerMaterial);
    marker.position.set(p.x, (p.heightM ?? 0) + MARKER_M / 2, -p.y);
    scene.add(marker);
    built.push(marker);
  }

  const canopyMaterial = new THREE.MeshStandardMaterial({ color: 0x4e8f3a });
  for (const plant of site.plants.slice(0, MAX_DRAWN_PLANTS)) {
    const radius = Math.max(plant.footprintM / 2, 0.05);
    const canopy = new THREE.Mesh(new THREE.SphereGeometry(radius, 16, 10), canopyMaterial);
    canopy.position.set(plant.xM, radius, -plant.yM);
    scene.add(canopy);
    built.push(canopy);
  }

  const materials = new Map<number, THREE.MeshStandardMaterial>();
  for (const obj of site.placed) {
    const asset = assetById(obj.assetId);
    if (!asset) continue;
    for (const part of drawParts(asset, obj.yawDeg)) {
      const mesh = new THREE.Mesh(geometryFor(part), materialFor(part.color, materials));
      mesh.position.set(obj.eastM + part.x, obj.upM + part.y, -obj.northM + part.z);
      mesh.rotation.y = (part.rotationYDeg * Math.PI) / 180;
      scene.add(mesh);
      built.push(mesh);
    }
  }

  renderer.setAnimationLoop(() => {
    controls.update();
    renderer.render(scene, camera);
  });

  return () => {
    renderer.setAnimationLoop(null);
    controls.dispose();
    for (const object of built) {
      object.geometry.dispose();
    }
    groundMaterial.dispose();
    markerMaterial.dispose();
    canopyMaterial.dispose();
    for (const m of materials.values()) m.dispose();
    renderer.dispose();
    renderer.domElement.remove();
  };
}

function geometryFor(part: DrawPart): THREE.BufferGeometry {
  switch (part.shape) {
    case 'box':
      return new THREE.BoxGeometry(part.width, part.height, part.depth);
    case 'cylinder':
      return new THREE.CylinderGeometry(part.width / 2, part.width / 2, part.height, 24);
    case 'cone':
      return new THREE.ConeGeometry(part.width / 2, part.height, 24);
    case 'sphere':
      return new THREE.SphereGeometry(part.width / 2, 20, 12);
  }
}

function materialFor(color: number, cache: Map<number, THREE.MeshStandardMaterial>): THREE.MeshStandardMaterial {
  let material = cache.get(color);
  if (!material) {
    material = new THREE.MeshStandardMaterial({ color });
    cache.set(color, material);
  }
  return material;
}

/** Where the ground and camera sit, from the survey's points, plants and placed objects. */
export function sceneFrame(site: Site): { centreX: number; centreY: number; groundW: number; groundD: number; reach: number } {
  const xs = [...site.points.map((p) => p.x), ...site.plants.map((p) => p.xM), ...site.placed.map((o) => o.eastM)];
  const ys = [...site.points.map((p) => p.y), ...site.plants.map((p) => p.yM), ...site.placed.map((o) => o.northM)];
  if (xs.length === 0) return { centreX: 0, centreY: 0, groundW: 20, groundD: 20, reach: 10 };
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const w = Math.max(maxX - minX + 4, 4);
  const d = Math.max(maxY - minY + 4, 4);
  return {
    centreX: (minX + maxX) / 2,
    centreY: (minY + maxY) / 2,
    groundW: w,
    groundD: d,
    reach: Math.max(Math.max(w, d), 5),
  };
}
