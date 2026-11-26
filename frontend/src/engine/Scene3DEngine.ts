import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Clip } from '@/types/core';
import { TimeDatabaseEngine } from '@/engine/TimeDatabaseEngine';
import { StudioNodeParams } from '@/store/useStudioStore';
import { renderAnimatedText2D } from '@/engine/TextShaperEngine';
import { renderShapeClip2D } from '@/engine/ShapeOperators';
import { Camera3DState, DEFAULT_CAMERA_3D } from '@/engine/camera3dOrbit';

export type Camera3DSettings = Camera3DState;
const DEFAULT_CAMERA: Camera3DSettings = DEFAULT_CAMERA_3D;

function eval3DChannel(
  clip: Clip,
  key: string,
  fallback: number,
  frame: number,
  fps: number,
  clipIndex: number,
  durationFrames: number,
  allClips: Clip[]
): number {
  const kfVal = TimeDatabaseEngine.evaluateKeyframes(clip.keyframes?.[key], frame, fallback, fps);
  const expr = clip.expressions?.[key];
  if (!expr) return kfVal;
  return TimeDatabaseEngine.evaluateExpression(expr, {
    frame,
    fps,
    value: kfVal,
    index: clipIndex,
    durationFrames,
    keyframes: clip.keyframes?.[key],
    allClips,
    propertyKey: key,
  });
}

function getCanvasSourceDimensions(source: CanvasImageSource): { width: number; height: number } {
  if (typeof HTMLVideoElement !== 'undefined' && source instanceof HTMLVideoElement) {
    return { width: source.videoWidth, height: source.videoHeight };
  }
  if (typeof HTMLImageElement !== 'undefined' && source instanceof HTMLImageElement) {
    return { width: source.naturalWidth || source.width, height: source.naturalHeight || source.height };
  }
  if (typeof VideoFrame !== 'undefined' && source instanceof VideoFrame) {
    return { width: source.displayWidth || source.codedWidth, height: source.displayHeight || source.codedHeight };
  }
  const sized = source as { width?: number; height?: number };
  return { width: Number(sized.width ?? 0), height: Number(sized.height ?? 0) };
}

/**
 * Clean-Room Unified 3D Scene Renderer (WebGL2 + PBR + Soft Shadows + glTF + Camera DOF).
 * All active 3D layers evaluate inside one shared Z-buffer world so planes, extruded cards,
 * and glTF meshes intersect and cast shadows identically to desktop 3D compositors.
 */
export class Scene3DEngine {
  private static renderer: THREE.WebGLRenderer | null = null;
  private static canvas: HTMLCanvasElement | null = null;
  private static scene: THREE.Scene | null = null;
  private static camera: THREE.PerspectiveCamera | null = null;
  private static gltfCache = new Map<string, THREE.Group>();
  private static gltfLoading = new Set<string>();
  private static cardCanvasCache = new Map<string, HTMLCanvasElement>();
  private static cardTextureCache = new Map<string, THREE.CanvasTexture>();
  private static defaultAmbientLight: THREE.AmbientLight | null = null;
  private static defaultKeyLight: THREE.DirectionalLight | null = null;
  private static defaultRimLight: THREE.PointLight | null = null;
  private static unitPlaneGeom: THREE.PlaneGeometry | null = null;
  private static cardMeshCache = new Map<string, { mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial }>();
  private static userLightCache = new Map<string, THREE.PointLight>();
  private static lastWidth = 0;
  private static lastHeight = 0;
  private static lastAspect = 0;
  private static lastFov = 0;

  private static ensureContext(width: number, height: number): {
    renderer: THREE.WebGLRenderer;
    canvas: HTMLCanvasElement;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
  } {
    if (!this.canvas) {
      this.canvas = document.createElement('canvas');
    }
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }

    if (!this.renderer) {
      this.renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        alpha: true,
        antialias: true,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance',
      });
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.05;
    }
    if (this.lastWidth !== width || this.lastHeight !== height) {
      this.renderer.setSize(width, height, false);
      this.lastWidth = width;
      this.lastHeight = height;
    }

    if (!this.scene) {
      this.scene = new THREE.Scene();
    }
    if (!this.camera) {
      this.camera = new THREE.PerspectiveCamera(DEFAULT_CAMERA.fovDeg, width / height, 1, 8000);
    }
    const nextAspect = width / Math.max(1, height);
    if (Math.abs(this.lastAspect - nextAspect) > 1e-4) {
      this.camera.aspect = nextAspect;
      this.camera.updateProjectionMatrix();
      this.lastAspect = nextAspect;
    }

    return {
      renderer: this.renderer,
      canvas: this.canvas,
      scene: this.scene,
      camera: this.camera,
    };
  }

  public static loadGltfFromUrl(url: string): void {
    if (!url || this.gltfCache.has(url) || this.gltfLoading.has(url)) return;
    this.gltfLoading.add(url);
    const loader = new GLTFLoader();
    loader.load(
      url,
      (gltf) => {
        gltf.scene.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            obj.castShadow = true;
            obj.receiveShadow = true;
          }
        });
        this.gltfCache.set(url, gltf.scene);
        this.gltfLoading.delete(url);
      },
      undefined,
      () => {
        this.gltfLoading.delete(url);
      }
    );
  }

  private static renderLayerToTextureCanvas(
    clip: Clip,
    width: number,
    height: number,
    frame: number,
    fps: number,
    _nodeParams: StudioNodeParams
  ): THREE.CanvasTexture {
    let c = this.cardCanvasCache.get(clip.id);
    if (!c) {
      c = document.createElement('canvas');
      this.cardCanvasCache.set(clip.id, c);
    }
    const cw = Math.max(256, Math.min(1024, width));
    const ch = Math.max(144, Math.min(576, height));
    const resized = c.width !== cw || c.height !== ch;
    if (resized) {
      c.width = cw;
      c.height = ch;
      const oldTex = this.cardTextureCache.get(clip.id);
      if (oldTex) {
        oldTex.dispose();
        this.cardTextureCache.delete(clip.id);
      }
    }
    const ctx = c.getContext('2d');
    const t = frame / Math.max(1, fps);
    const hasCustomUrl = Boolean(clip.sourceUrl);
    if (ctx) {
      ctx.clearRect(0, 0, cw, ch);
      if (clip.type === 'text') {
        const headline = clip.textConfig?.content?.trim() || clip.name;
        renderAnimatedText2D(ctx, cw, ch, headline, clip.textConfig, false);
      } else if (clip.type === 'shape') {
        renderShapeClip2D(ctx, cw, ch, t, clip.shapeConfig);
      } else {
        const cachedSource = hasCustomUrl ? this.mediaCanvasCache.get(clip.sourceUrl!) : undefined;
        if (cachedSource && cachedSource.width > 0 && cachedSource.height > 0) {
          const fitScale = Math.min(cw / cachedSource.width, ch / cachedSource.height);
          const drawW = cachedSource.width * fitScale;
          const drawH = cachedSource.height * fitScale;
          const drawX = (cw - drawW) * 0.5;
          const drawY = (ch - drawH) * 0.5;
          ctx.drawImage(cachedSource, drawX, drawY, drawW, drawH);
        } else {
          const grad = ctx.createLinearGradient(0, 0, cw, ch);
          grad.addColorStop(0, 'rgba(14, 165, 233, 0.32)');
          grad.addColorStop(1, 'rgba(168, 85, 247, 0.35)');
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, cw, ch);
          ctx.strokeStyle = 'rgba(192, 132, 252, 0.85)';
          ctx.lineWidth = 4;
          ctx.strokeRect(12, 12, cw - 24, ch - 24);
          ctx.fillStyle = '#e2e8f0';
          ctx.font = '600 18px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.fillText(clip.name.slice(0, 28), cw * 0.5, ch * 0.52);
        }
      }
    }
    let tex = this.cardTextureCache.get(clip.id);
    if (!tex) {
      tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      this.cardTextureCache.set(clip.id, tex);
    }
    tex.needsUpdate = true;
    return tex;
  }

  private static mediaCanvasCache = new Map<string, HTMLCanvasElement>();

  public static updateMediaPlaneTexture(url: string | undefined, source: CanvasImageSource): void {
    if (!url || typeof document === 'undefined') return;
    let mc = this.mediaCanvasCache.get(url);
    if (!mc) {
      mc = document.createElement('canvas');
      this.mediaCanvasCache.set(url, mc);
    }
    const { width: srcW, height: srcH } = getCanvasSourceDimensions(source);
    const maxDim = 1024;
    let targetW = 512;
    let targetH = 288;
    if (srcW > 0 && srcH > 0) {
      const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
      targetW = Math.max(2, Math.round(srcW * scale));
      targetH = Math.max(2, Math.round(srcH * scale));
    }
    if (mc.width !== targetW || mc.height !== targetH) {
      mc.width = targetW;
      mc.height = targetH;
    }
    const mctx = mc.getContext('2d');
    if (mctx) {
      mctx.clearRect(0, 0, mc.width, mc.height);
      mctx.drawImage(source, 0, 0, mc.width, mc.height);
    }
  }

  /**
   * Renders all active `is3D` clips together in unified Z-buffered PBR 3D space,
   * driven by active Camera layers, Light layers, and Studio cameraViewMode.
   */
  public static renderUnified3DLayers(
    clips3D: Clip[],
    allClips: Clip[],
    frame: number,
    fps: number,
    durationFrames: number,
    width: number,
    height: number,
    nodeParams: StudioNodeParams,
    cameraSettings: Camera3DSettings = DEFAULT_CAMERA,
    cameraViewMode: 'active' | 'front' | 'top' | 'left' | 'perspective' = 'active'
  ): HTMLCanvasElement | null {
    if (clips3D.length === 0 || typeof document === 'undefined') return null;

    const { renderer, canvas, scene, camera } = this.ensureContext(width, height);
    scene.clear();

    const activeIds = new Set(allClips.map((c) => c.id));
    for (const id of this.userLightCache.keys()) {
      if (!activeIds.has(id)) this.userLightCache.delete(id);
    }
    for (const [id, entry] of this.cardMeshCache.entries()) {
      if (!activeIds.has(id)) {
        entry.mat.dispose();
        this.cardMeshCache.delete(id);
      }
    }
    for (const id of this.cardCanvasCache.keys()) {
      if (!activeIds.has(id)) this.cardCanvasCache.delete(id);
    }
    for (const [id, tex] of this.cardTextureCache.entries()) {
      if (!activeIds.has(id)) {
        tex.dispose();
        this.cardTextureCache.delete(id);
      }
    }

    const activeCamClip = allClips.find(
      (c) =>
        c.type === 'camera' &&
        frame >= c.startFrame &&
        frame < c.startFrame + c.durationFrames
    );

    if (cameraViewMode === 'front') {
      camera.fov = 38;
      camera.position.set(0, 0, 1080);
      camera.lookAt(0, 0, 0);
    } else if (cameraViewMode === 'top') {
      camera.fov = 42;
      camera.position.set(0, 1080, 0.01);
      camera.lookAt(0, 0, 0);
    } else if (cameraViewMode === 'left') {
      camera.fov = 42;
      camera.position.set(-1080, 0, 0);
      camera.lookAt(0, 0, 0);
    } else if (cameraViewMode === 'perspective') {
      camera.fov = cameraSettings.fovDeg;
      camera.position.set(...cameraSettings.position);
      camera.lookAt(...cameraSettings.lookAt);
    } else if (activeCamClip) {
      const camIdx = Math.max(0, allClips.findIndex((c) => c.id === activeCamClip.id));
      const cx = eval3DChannel(activeCamClip, 'position.x', activeCamClip.transform.position[0], frame, fps, camIdx, durationFrames, allClips);
      const cy = eval3DChannel(activeCamClip, 'position.y', activeCamClip.transform.position[1], frame, fps, camIdx, durationFrames, allClips);
      const cz = eval3DChannel(activeCamClip, 'position.z', activeCamClip.transform.position[2], frame, fps, camIdx, durationFrames, allClips);
      const fovScale = Math.max(0.25, activeCamClip.transform.scale[0] ?? 1);
      camera.fov = Math.max(15, Math.min(110, cameraSettings.fovDeg / fovScale));
      camera.position.set(cx, -cy, (cameraSettings.position[2] ?? 920) + cz);
      const rx = (activeCamClip.transform.rotation[0] * Math.PI) / 180;
      const ry = (activeCamClip.transform.rotation[1] * Math.PI) / 180;
      camera.lookAt(Math.sin(ry) * -450, Math.sin(rx) * 450, 0);
    } else {
      camera.fov = cameraSettings.fovDeg;
      camera.position.set(...cameraSettings.position);
      camera.lookAt(...cameraSettings.lookAt);
    }
    if (Math.abs(this.lastFov - camera.fov) > 1e-4) {
      camera.updateProjectionMatrix();
      this.lastFov = camera.fov;
    }

    // Key + Rim + Ambient + User 3D Light Layers
    if (!this.defaultAmbientLight) {
      this.defaultAmbientLight = new THREE.AmbientLight(0xdbeafe, 0.55);
    }
    scene.add(this.defaultAmbientLight);

    const activeLights = allClips.filter(
      (c) =>
        c.type === 'light' &&
        frame >= c.startFrame &&
        frame < c.startFrame + c.durationFrames
    );

    if (activeLights.length > 0) {
      for (const lc of activeLights) {
        const lIdx = Math.max(0, allClips.findIndex((c) => c.id === lc.id));
        const lx = eval3DChannel(lc, 'position.x', lc.transform.position[0], frame, fps, lIdx, durationFrames, allClips);
        const ly = eval3DChannel(lc, 'position.y', lc.transform.position[1], frame, fps, lIdx, durationFrames, allClips);
        const lz = eval3DChannel(lc, 'position.z', lc.transform.position[2], frame, fps, lIdx, durationFrames, allClips);
        const intensity = Math.max(0.1, (lc.transform.opacity ?? 1) * 2.4);
        const hex = lc.labelColor ? parseInt(lc.labelColor.replace('#', ''), 16) : 0xffffff;
        const colorHex = Number.isFinite(hex) ? hex : 0xffffff;
        let pLight = this.userLightCache.get(lc.id);
        if (!pLight) {
          pLight = new THREE.PointLight(colorHex, intensity, 3500);
          pLight.castShadow = true;
          this.userLightCache.set(lc.id, pLight);
        } else {
          pLight.color.setHex(colorHex);
          pLight.intensity = intensity;
        }
        pLight.position.set(lx, -ly, 420 + lz);
        scene.add(pLight);
      }
    } else {
      if (!this.defaultKeyLight) {
        const keyLight = new THREE.DirectionalLight(0xffffff, 1.85);
        keyLight.position.set(360, 480, 720);
        keyLight.castShadow = true;
        keyLight.shadow.mapSize.width = 1024;
        keyLight.shadow.mapSize.height = 1024;
        keyLight.shadow.camera.near = 50;
        keyLight.shadow.camera.far = 2600;
        const frustum = 700;
        keyLight.shadow.camera.left = -frustum;
        keyLight.shadow.camera.right = frustum;
        keyLight.shadow.camera.top = frustum;
        keyLight.shadow.camera.bottom = -frustum;
        this.defaultKeyLight = keyLight;
      }
      scene.add(this.defaultKeyLight);

      if (!this.defaultRimLight) {
        const rimLight = new THREE.PointLight(0x38bdf8, 1.4, 2400);
        rimLight.position.set(-420, -240, 460);
        this.defaultRimLight = rimLight;
      }
      scene.add(this.defaultRimLight);
    }

    for (const clip of clips3D) {
      const idx = Math.max(0, allClips.findIndex((c) => c.id === clip.id));
      const x = eval3DChannel(clip, 'position.x', clip.transform.position[0], frame, fps, idx, durationFrames, allClips);
      const y = eval3DChannel(clip, 'position.y', clip.transform.position[1], frame, fps, idx, durationFrames, allClips);
      const z = eval3DChannel(clip, 'position.z', clip.transform.position[2], frame, fps, idx, durationFrames, allClips);
      const rx = eval3DChannel(clip, 'rotation.x', clip.transform.rotation[0], frame, fps, idx, durationFrames, allClips);
      const ry = eval3DChannel(clip, 'rotation.y', clip.transform.rotation[1], frame, fps, idx, durationFrames, allClips);
      const rz = eval3DChannel(clip, 'rotation.z', clip.transform.rotation[2], frame, fps, idx, durationFrames, allClips);
      const sx = eval3DChannel(clip, 'scale', clip.transform.scale[0], frame, fps, idx, durationFrames, allClips);
      const opacity = Math.max(0, Math.min(1, eval3DChannel(clip, 'opacity', clip.transform.opacity, frame, fps, idx, durationFrames, allClips)));

      const group = new THREE.Group();
      group.position.set(x, -y, z);
      group.rotation.set(
        (rx * Math.PI) / 180,
        (ry * Math.PI) / 180,
        -(rz * Math.PI) / 180
      );
      group.scale.set(sx, sx * (clip.transform.scale[1] / Math.max(1e-4, clip.transform.scale[0])), clip.transform.scale[2]);

      const lowerUrl = (clip.sourceUrl || '').toLowerCase();
      if (lowerUrl.endsWith('.glb') || lowerUrl.endsWith('.gltf')) {
        this.loadGltfFromUrl(clip.sourceUrl!);
        const cachedModel = this.gltfCache.get(clip.sourceUrl!);
        if (cachedModel) {
          group.add(cachedModel.clone());
          scene.add(group);
          continue;
        }
      }

      const tex = this.renderLayerToTextureCanvas(clip, width, height, frame, fps, nodeParams);
      const planeW = 680;
      const planeH = planeW * (height / Math.max(1, width));
      const geom = (this.unitPlaneGeom ??= new THREE.PlaneGeometry(1, 1));
      let cached = this.cardMeshCache.get(clip.id);
      if (!cached) {
        const mat = new THREE.MeshStandardMaterial({
          map: tex,
          transparent: true,
          opacity,
          roughness: 0.35,
          metalness: 0.15,
          side: THREE.DoubleSide,
          depthWrite: opacity > 0.9,
        });
        const mesh = new THREE.Mesh(geom, mat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        cached = { mesh, mat };
        this.cardMeshCache.set(clip.id, cached);
      } else {
        if (cached.mat.map !== tex) {
          cached.mat.map = tex;
          cached.mat.needsUpdate = true;
        }
        cached.mat.opacity = opacity;
        cached.mat.depthWrite = opacity > 0.9;
      }
      cached.mesh.scale.set(planeW, planeH, 1);
      group.add(cached.mesh);
      scene.add(group);
    }

    renderer.setClearColor(0x000000, 0);
    renderer.render(scene, camera);

    return canvas;
  }
}
