import { ThreeDSceneManager } from './three-3d.ts';
import { Compositor } from './compositor.ts';

export interface CompositionLayer {
  id: string;
  type: string;
  label: string;
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  visible: boolean;
  opacity: number;
  is3D: boolean;
}

export class CompositionEngine {
  private compositor: Compositor;
  private threeScene: ThreeDSceneManager;
  private layers: Map<string, CompositionLayer> = new Map();
  private threeContainer: HTMLElement | null = null;
  private is3DMode: boolean = false;

  constructor(compositor: Compositor, threeScene: ThreeDSceneManager) {
    this.compositor = compositor;
    this.threeScene = threeScene;
  }

  mount3D(container: HTMLElement): void {
    this.threeContainer = container;
    this.threeScene.mount(container);
  }

  add3DNode(id: string, type: 'camera' | 'light' | 'mesh' | 'group', label: string, position: { x: number; y: number; z: number }): void {
    this.layers.set(id, { id, type: type === 'camera' ? 'camera' : type === 'light' ? 'light' : '3d_object', label, x: position.x, y: position.y, z: position.z, width: 1, height: 1, visible: true, opacity: 1, is3D: true });
    this.threeScene.registerNode(id, type, label, position);
  }

  removeLayer(id: string): void {
    this.layers.delete(id);
    this.threeScene.removeNode(id);
  }

  update3DPosition(id: string, x: number, y: number, z: number): void {
    const layer = this.layers.get(id);
    if (!layer || !layer.is3D) return;
    this.threeScene.updateNodePosition(id, { x, y, z });
  }

  toggle3DMode(): boolean {
    this.is3DMode = !this.is3DMode;
    if (this.threeContainer) {
      this.threeContainer.style.opacity = this.is3DMode ? '1' : '0';
      this.threeContainer.style.pointerEvents = this.is3DMode ? 'auto' : 'none';
    }
    return this.is3DMode;
  }

  isIn3DMode(): boolean { return this.is3DMode; }

  getAllLayers(): CompositionLayer[] { return Array.from(this.layers.values()); }
  get3DLayers(): CompositionLayer[] { return Array.from(this.layers.values()).filter(l => l.is3D); }
  get2DLayers(): CompositionLayer[] { return Array.from(this.layers.values()).filter(l => !l.is3D); }

  destroy(): void { this.threeScene.destroy(); this.layers.clear(); }
}
