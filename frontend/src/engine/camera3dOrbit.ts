import * as THREE from 'three';

export interface Camera3DState {
  fovDeg: number;
  position: [number, number, number];
  lookAt: [number, number, number];
  focusDistance: number;
  apertureBlur: number;
}

export const DEFAULT_CAMERA_3D: Camera3DState = {
  fovDeg: 42,
  position: [0, 0, 920],
  lookAt: [0, 0, 0],
  focusDistance: 920,
  apertureBlur: 0,
};

const WORLD_UP = new THREE.Vector3(0, 1, 0);
const MIN_RADIUS = 120;
const MAX_RADIUS = 6000;
const MIN_PHI = 0.08;
const MAX_PHI = Math.PI - 0.08;

/**
 * Orbits `cam.position` around `cam.lookAt` using Three.js Spherical coordinates.
 */
export function orbitCameraState(
  cam: Camera3DState,
  deltaAzimuthRad: number,
  deltaElevationRad: number
): Camera3DState {
  const target = new THREE.Vector3(...cam.lookAt);
  const offset = new THREE.Vector3(...cam.position).sub(target);
  if (offset.lengthSq() < 1e-4) offset.set(0, 0, DEFAULT_CAMERA_3D.position[2]);

  const spherical = new THREE.Spherical().setFromVector3(offset);
  spherical.theta -= deltaAzimuthRad;
  spherical.phi = Math.max(MIN_PHI, Math.min(MAX_PHI, spherical.phi - deltaElevationRad));
  spherical.makeSafe();

  const nextPos = target.clone().add(new THREE.Vector3().setFromSpherical(spherical));
  return {
    ...cam,
    position: [
      Math.round(nextPos.x * 100) / 100,
      Math.round(nextPos.y * 100) / 100,
      Math.round(nextPos.z * 100) / 100,
    ],
    focusDistance: Math.round(spherical.radius),
  };
}

/**
 * Pans both `cam.position` and `cam.lookAt` along the Three.js camera local XY plane.
 */
export function panCameraState(
  cam: Camera3DState,
  deltaScreenX: number,
  deltaScreenY: number,
  viewportHeight: number
): Camera3DState {
  const pos = new THREE.Vector3(...cam.position);
  const target = new THREE.Vector3(...cam.lookAt);
  const forward = target.clone().sub(pos);
  const distance = Math.max(MIN_RADIUS, forward.length());
  forward.normalize();

  const right = new THREE.Vector3().crossVectors(forward, WORLD_UP);
  if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
  right.normalize();
  const up = new THREE.Vector3().crossVectors(right, forward).normalize();

  const halfHeight = Math.tan(THREE.MathUtils.degToRad(cam.fovDeg * 0.5)) * distance;
  const worldPerPx = (2 * halfHeight) / Math.max(1, viewportHeight);

  const panVec = right
    .multiplyScalar(-deltaScreenX * worldPerPx)
    .add(up.multiplyScalar(deltaScreenY * worldPerPx));

  pos.add(panVec);
  target.add(panVec);

  return {
    ...cam,
    position: [
      Math.round(pos.x * 100) / 100,
      Math.round(pos.y * 100) / 100,
      Math.round(pos.z * 100) / 100,
    ],
    lookAt: [
      Math.round(target.x * 100) / 100,
      Math.round(target.y * 100) / 100,
      Math.round(target.z * 100) / 100,
    ],
  };
}

/**
 * Dollies `cam.position` along its view ray toward or away from `cam.lookAt`.
 * `zoomFactor < 1` moves closer; `zoomFactor > 1` moves farther away.
 */
export function zoomCameraState(cam: Camera3DState, zoomFactor: number): Camera3DState {
  const target = new THREE.Vector3(...cam.lookAt);
  const offset = new THREE.Vector3(...cam.position).sub(target);
  const currentDist = Math.max(MIN_RADIUS, offset.length());
  if (offset.lengthSq() < 1e-4) offset.set(0, 0, currentDist);

  const clampedFactor = Math.max(0.25, Math.min(4, zoomFactor));
  const nextDist = Math.max(MIN_RADIUS, Math.min(MAX_RADIUS, currentDist * clampedFactor));
  offset.setLength(nextDist);
  const nextPos = target.clone().add(offset);

  return {
    ...cam,
    position: [
      Math.round(nextPos.x * 100) / 100,
      Math.round(nextPos.y * 100) / 100,
      Math.round(nextPos.z * 100) / 100,
    ],
    focusDistance: Math.round(nextDist),
  };
}

/**
 * Projects a 3D world point through a Three.js PerspectiveCamera into 2D canvas pixels.
 * Returns null if the point lies behind the camera near plane.
 */
export function projectPointWithCamera3D(
  point3D: [number, number, number],
  cam: Camera3DState,
  width: number,
  height: number
): { x: number; y: number; depth: number } | null {
  const aspect = Math.max(0.01, width / Math.max(1, height));
  const camera = new THREE.PerspectiveCamera(cam.fovDeg, aspect, 1, 15000);
  camera.position.set(...cam.position);
  camera.lookAt(...cam.lookAt);
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();

  const v = new THREE.Vector3(point3D[0], point3D[1], point3D[2]).project(camera);
  if (v.z > 1 || v.z < -1) return null;
  return {
    x: (v.x * 0.5 + 0.5) * width,
    y: (-v.y * 0.5 + 0.5) * height,
    depth: v.z,
  };
}
