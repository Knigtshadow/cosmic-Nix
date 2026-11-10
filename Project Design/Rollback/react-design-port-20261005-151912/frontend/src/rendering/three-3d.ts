import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

export interface ThreeDNode {
  id: string;
  type: 'camera' | 'light' | 'mesh' | 'group';
  label: string;
  x: number;
  y: number;
  z: number;
  object: THREE.Object3D;
}

export interface ThreeDSceneConfig {
  backgroundColor: number;
  showGrid: boolean;
  showAxes: boolean;
  fov: number;
  near: number;
  far: number;
}

const DEFAULT_CONFIG: ThreeDSceneConfig = {
  backgroundColor: 0x0a0a0c,
  showGrid: true,
  showAxes: true,
  fov: 60,
  near: 0.1,
  far: 10000,
};

const NODE_COLORS: Record<string, number> = {
  camera: 0x32ADE6,
  light: 0xFFD60A,
  mesh: 0x0A84FF,
  group: 0x8E8E93,
};

export class ThreeDSceneManager {
  private container: HTMLElement | null = null;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer | null = null;
  private controls: THREE.OrbitControls | null = null;
  private nodes: Map<string, ThreeDNode> = new Map();
  private config: ThreeDSceneConfig;
  private animFrameId: number | null = null;
  private raycaster: THREE.Raycaster;
  private pointer: THREE.Vector2;
  private isPointerDown = false;
  private pointerStart: THREE.Vector2 | null = null;
  private interactionMode: 'none' | 'orbit' | 'pan' = 'none';

  constructor(config: Partial<ThreeDSceneConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(this.config.backgroundColor);

    const aspect = window.innerWidth / window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(
      this.config.fov,
      aspect,
      this.config.near,
      this.config.far,
    );
    this.camera.position.set(5000, 5000, 5000);
    this.camera.lookAt(0, 0, 0);

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
  }

  mount(container: HTMLElement): void {
    this.container = container;

    const dpr = window.devicePixelRatio || 1;
    const w = container.clientWidth;
    const h = container.clientHeight;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(dpr);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    // Labels layer (HTML overlay for node labels)
    const labelsDiv = document.createElement('div');
    labelsDiv.style.cssText = 'position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none;overflow:hidden;';
    labelsDiv.id = 'three-labels';
    container.appendChild(labelsDiv);

    // Camera
    this.camera.position.set(5000, 5000, 5000);
    this.camera.lookAt(0, 0, 0);

    // Controls
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.rotateSpeed = 0.5;
    this.controls.zoomSpeed = 1.5;
    this.controls.panSpeed = 1.0;
    this.controls.minDistance = 100;
    this.controls.maxDistance = 20000;
    this.controls.target.set(0, 0, 0);

    // Lighting
    const ambientLight = new THREE.AmbientLight(0x404060, 0.5);
    this.scene.add(ambientLight);

    const hemiLight = new THREE.HemisphereLight(0x87CEEB, 0x3a3a50, 0.8);
    this.scene.add(hemiLight);

    const mainLight = new THREE.DirectionalLight(0xffffff, 1.5);
    mainLight.position.set(5000, 8000, 5000);
    mainLight.castShadow = true;
    mainLight.shadow.mapSize.width = 2048;
    mainLight.shadow.mapSize.height = 2048;
    mainLight.shadow.camera.near = 1;
    mainLight.shadow.camera.far = 20000;
    mainLight.shadow.camera.left = -5000;
    mainLight.shadow.camera.right = 5000;
    mainLight.shadow.camera.top = 5000;
    mainLight.shadow.camera.bottom = -5000;
    this.scene.add(mainLight);

    const fillLight = new THREE.DirectionalLight(0x8888ff, 0.5);
    fillLight.position.set(-3000, 2000, -3000);
    this.scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xff8844, 0.3);
    rimLight.position.set(-2000, 1000, 6000);
    this.scene.add(rimLight);

    // Grid
    if (this.config.showGrid) {
      const gridHelper = new THREE.GridHelper(10000, 40, 0x333355, 0x1a1a2e);
      gridHelper.position.y = -100;
      this.scene.add(gridHelper);
    }

    // Axes
    if (this.config.showAxes) {
      const axesHelper = new THREE.AxesHelper(2000);
      axesHelper.position.y = -99;
      this.scene.add(axesHelper);
    }

    // Ground plane (invisible, for shadows)
    const groundGeometry = new THREE.PlaneGeometry(15000, 15000);
    const groundMaterial = new THREE.ShadowMaterial({ opacity: 0.3 });
    const ground = new THREE.Mesh(groundGeometry, groundMaterial);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -100;
    ground.receiveShadow = true;
    this.scene.add(ground);

    // Event handlers
    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDown.bind(this));
    this.renderer.domElement.addEventListener('pointermove', this.onPointerMove.bind(this));
    this.renderer.domElement.addEventListener('pointerup', this.onPointerUp.bind(this));
    this.renderer.domElement.addEventListener('wheel', this.onWheel.bind(this), { passive: true });

    this.startRenderLoop();
  }

  private onPointerDown(e: PointerEvent): void {
    if (!this.renderer || !this.camera) return;

    if (e.button === 0) {
      this.isPointerDown = true;
      this.pointerStart = new THREE.Vector2(
        (e.clientX / this.container!.clientWidth) * 2 - 1,
        -(e.clientY / this.container!.clientHeight) * 2 + 1,
      );

      this.raycaster.setFromCamera(this.pointer, this.camera);
      const intersects = this.raycaster.intersectObjects(this.scene.children, true);

      if (intersects.length > 0) {
        let obj = intersects[0].object;
        while (obj.parent && !(obj.parent instanceof THREE.Scene)) {
          obj = obj.parent;
        }
        const nodeId = obj.userData?.nodeId;
        if (nodeId) {
          this.interactionMode = 'orbit';
          if (this.controls) this.controls.enabled = true;
          return;
        }
      }
    }

    if (e.button === 1 || e.ctrlKey || e.metaKey) {
      this.interactionMode = 'pan';
      if (this.controls) this.controls.enabled = false;
    }
  }

  private onPointerMove(e: PointerEvent): void {
    if (!this.renderer || !this.container) return;

    const x = (e.clientX / this.container.clientWidth) * 2 - 1;
    const y = -(e.clientY / this.container.clientHeight) * 2 + 1;
    this.pointer.set(x, y);

    // Update 3D node labels
    this.updateLabels();

    // Hover effects
    if (this.renderer.domElement.dataset.hoverNode) {
      this.renderer.domElement.dataset.hoverNode = '';
    }

    this.raycaster.setFromCamera(this.pointer, this.camera);
    const intersects = this.raycaster.intersectObjects(this.scene.children, true);

    if (intersects.length > 0 && this.isPointerDown) {
      let obj = intersects[0].object;
      while (obj.parent && !(obj.parent instanceof THREE.Scene)) {
        obj = obj.parent;
      }
      const nodeId = obj.userData?.nodeId;
      if (nodeId) {
        this.renderer.domElement.dataset.hoverNode = nodeId;
        const target = this.nodes.get(nodeId);
        if (target?.object.type === 'Mesh') {
          const mat = (target.object as THREE.Mesh).material;
          if (mat && Array.isArray(mat)) {
            mat.forEach(m => { if (m?.emissive) m.emissive.setHex(0x222244); });
          } else if (mat?.emissive) {
            mat.emissive.setHex(0x222244);
          }
        }
      }
    }
  }

  private onPointerUp(e: PointerEvent): void {
    this.isPointerDown = false;
    this.interactionMode = 'none';
    if (this.controls) this.controls.enabled = true;
  }

  private onWheel(e: WheelEvent): void {
    if (!this.renderer || !this.container) return;
    e.preventDefault();
    const delta = e.deltaY > 0 ? -0.1 : 0.1;
    const cam = this.camera as unknown as { zoom?: number };
    const currentZoom = cam.zoom ?? 1;
    const newZoom = Math.min(Math.max(0.2, currentZoom + delta), 5);
    cam.zoom = newZoom;
    this.camera.updateProjectionMatrix();
  }

  private updateLabels(): void {
    const labelsDiv = document.getElementById('three-labels');
    if (!labelsDiv) return;

    labelsDiv.innerHTML = '';
    this.nodes.forEach((node) => {
      if (node.object.type === 'Mesh' || node.object.type === 'Group' || node.type === 'camera' || node.type === 'light') {
        const pos = new THREE.Vector3();
        node.object.getWorldPosition(pos);

        const screenPos = pos.clone().project(this.camera);
        const x = (screenPos.x * 0.5 + 0.5) * this.container!.clientWidth;
        const y = (-screenPos.y * 0.5 + 0.5) * this.container!.clientHeight;

        if (screenPos.z < 1 && x > 0 && x < this.container!.clientWidth && y > 0 && y < this.container!.clientHeight) {
          const label = document.createElement('div');
          label.style.cssText = 'position:absolute;left:' + x + 'px;top:' + y + 'px;transform:translate(-50%,-50%);font-size:10px;font-weight:bold;color:#F5F5F7;text-shadow:0 1px 4px rgba(0,0,0,0.9);background:rgba(0,0,0,0.5);padding:2px 6px;border-radius:3px;border:1px solid rgba(255,255,255,0.1);white-space:nowrap;pointer-events:auto;cursor:pointer;';
          label.textContent = node.label;
          label.dataset.nodeId = node.id;
          label.addEventListener('click', ((e: Event) => {
            e.stopPropagation();
            const toast = document.getElementById('toast-msg');
            if (toast) toast.textContent = 'Selected 3D node: ' + node.label;
            const toastEl = document.getElementById('toast');
            if (toastEl) toastEl.classList.add('visible');
            setTimeout(() => { if (toastEl) toastEl.classList.remove('visible'); }, 2000);
            document.querySelectorAll('.workflow-node').forEach(n => n.classList.remove('selected'));
            const domNode = document.getElementById(node.id);
            if (domNode) domNode.classList.add('selected');
          }).bind(this));
          labelsDiv.appendChild(label);
        }
      }
    });
  }

  registerNode(id: string, type: 'camera' | 'light' | 'mesh' | 'group', label: string, position: { x: number; y: number; z: number } = { x: 0, y: 0, z: 0 }): void {
    if (this.nodes.has(id)) return;

    let object: THREE.Object3D;

    switch (type) {
      case 'camera': {
        const geo = new THREE.ConeGeometry(120, 80, 3);
        const mat = new THREE.MeshStandardMaterial({
          color: NODE_COLORS.camera,
          metalness: 0.6,
          roughness: 0.3,
          emissive: NODE_COLORS.camera,
          emissiveIntensity: 0.15,
        });
        const cone = new THREE.Mesh(geo, mat);
        cone.position.set(position.x, position.y, position.z);
        cone.castShadow = true;
        cone.userData = { nodeId: id, nodeType: 'camera' };
        const group = new THREE.Group();
        group.add(cone);
        const cylGeo = new THREE.CylinderGeometry(20, 20, 400, 8);
        const cylMat = new THREE.MeshBasicMaterial({ color: 0x444466, transparent: true, opacity: 0.15 });
        const cyl = new THREE.Mesh(cylGeo, cylMat);
        cyl.position.z = -200;
        group.add(cyl);
        this.scene.add(group);
        object = group;
        break;
      }
      case 'light': {
        const colors: number[] = [0xFFD60A, 0xFF8844, 0x44FF88];
        const color = colors[Math.floor(Math.random() * colors.length)];
        const geo = new THREE.SphereGeometry(80, 16, 16);
        const mat = new THREE.MeshStandardMaterial({
          color,
          emissive: color,
          emissiveIntensity: 0.8,
          metalness: 0.1,
          roughness: 0.2,
        });
        const sphere = new THREE.Mesh(geo, mat);
        sphere.position.set(position.x, position.y, position.z);
        sphere.castShadow = true;
        sphere.userData = { nodeId: id, nodeType: 'light' };
        const light = new THREE.PointLight(color, 2, 5000);
        light.position.copy(sphere.position);
        this.scene.add(light);
        const g = new THREE.Group();
        g.add(sphere);
        g.add(light);
        g.userData = { nodeId: id, nodeType: 'light' };
        this.scene.add(g);
        object = g;
        break;
      }
      case 'mesh':
      default: {
        const geo = new THREE.BoxGeometry(200, 200, 200);
        const mat = new THREE.MeshStandardMaterial({
          color: NODE_COLORS.mesh,
          metalness: 0.4,
          roughness: 0.4,
          emissive: NODE_COLORS.mesh,
          emissiveIntensity: 0.05,
        });
        object = new THREE.Mesh(geo, mat);
        object.position.set(position.x, position.y, position.z);
        object.castShadow = true;
        object.receiveShadow = true;
        object.userData = { nodeId: id, nodeType: 'mesh' };
        this.scene.add(object);
        break;
      }
    }

    this.nodes.set(id, {
      id,
      type,
      label,
      x: position.x,
      y: position.y,
      z: position.z,
      object,
    });
  }

  removeNode(id: string): void {
    const node = this.nodes.get(id);
    if (!node) return;
    this.scene.remove(node.object);
    this.nodes.delete(id);
  }

  updateNodePosition(id: string, position: { x: number; y: number; z: number }): void {
    const node = this.nodes.get(id);
    if (!node) return;
    node.object.position.set(position.x, position.y, position.z);
    if (node.object.type === 'Group') {
      node.object.children.forEach(child => {
        if (child instanceof THREE.PointLight) {
          child.position.copy(node.object.position);
        }
      });
    }
  }

  getNodePosition(id: string): { x: number; y: number; z: number } | null {
    const node = this.nodes.get(id);
    if (!node) return null;
    const pos = new THREE.Vector3();
    node.object.getWorldPosition(pos);
    return { x: pos.x, y: pos.y, z: pos.z };
  }

  setCameraPosition(x: number, y: number, z: number): void {
    this.camera.position.set(x, y, z);
    this.camera.lookAt(0, 0, 0);
    if (this.controls) this.controls.update();
  }

  focusOn(id: string): void {
    const node = this.nodes.get(id);
    if (!node) return;
    const pos = new THREE.Vector3();
    node.object.getWorldPosition(pos);
    if (this.controls) this.controls.target.copy(pos);
  }

  resize(): void {
    if (!this.renderer || !this.container) return;
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w === 0 || h === 0) return;
    this.renderer.setSize(w, h);
    const aspect = w / h;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  private startRenderLoop(): void {
    if (this.animFrameId !== null) return;
    const loop = () => {
      if (this.renderer && this.scene && this.camera) {
        if (this.controls) this.controls.update();
        this.renderer.render(this.scene, this.camera);
      }
      this.animFrameId = requestAnimationFrame(loop);
    };
    this.animFrameId = requestAnimationFrame(loop);
  }

  stopRenderLoop(): void {
    if (this.animFrameId !== null) {
      cancelAnimationFrame(this.animFrameId);
      this.animFrameId = null;
    }
  }

  destroy(): void {
    this.stopRenderLoop();
    if (this.renderer) {
      this.renderer.dispose();
      if (this.renderer.domElement.parentElement) {
        this.renderer.domElement.parentElement.removeChild(this.renderer.domElement);
      }
    }
    this.scene.clear();
    this.nodes.clear();
    this.container = null;
  }

  get sceneObject(): THREE.Scene { return this.scene; }
  get cameraObject(): THREE.PerspectiveCamera { return this.camera; }
  get controlsObject(): THREE.OrbitControls | null { return this.controls; }
  get rendererObject(): THREE.WebGLRenderer | null { return this.renderer; }
}
