/**
 * Cosmic Nix — Folder & Asset Organization Engine
 * Phase 4 — Project Panel, Folders & Organization
 *
 * AE capability: the Project panel organizes footage/assets into folders with
 * search, sorting, labeling, and selection. See `timeline-data-model.md`
 * (Folder: id/name/parentId/children; Footage: id/name/filePath/mediaType/...).
 *
 * Cosmic Nix implementation: an engine/UI-agnostic model + operations so the
 * capability is testable independent of the panel UI (which arrives in Phase 39).
 */

export type MediaType = 'video' | 'audio' | 'image' | 'image_sequence';

export interface Folder {
  id: string;
  name: string;
  parentId: string | null;     // null = root
  order: number;               // stable sort order within parent
  children: string[];          // child Folder ids
}

export interface Asset {
  id: string;
  name: string;                  // filename without extension
  mediaType: MediaType;
  filePath: string;              // absolute or relative path
  folderId: string | null;       // null = loose in root bin
  createdAt: number;             // Unix timestamp
}

export interface FolderSnapshot {
  folderCount: number;
  assetCount: number;
  label: string;
}

const _id = (): string => (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function')
  ? crypto.randomUUID()
  : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export class FolderEngine {
  private folders: Folder[] = [];
  private assets: Asset[] = [];

  constructor() {
    this._makeFolder('Project', null); // single root bin (_makeFolder pushes internally)
  }

  private _makeFolder(name: string, parentId: string | null): Folder {
    const order = this._childrenOf(parentId).length;
    const f: Folder = { id: _id(), name, parentId, order, children: [] };
    this.folders.push(f);
    if (parentId) {
      const parent = this.folders.find((x) => x.id === parentId);
      if (parent) parent.children.push(f.id);
    }
    return f;
  }

  private _childrenOf(parentId: string | null): Folder[] {
    return this.folders.filter((f) => f.parentId === parentId);
  }

  /** Create a sub-folder under parentId (or root). */
  createFolder(name: string, parentId: string | null = null): Folder {
    const parent = parentId ? this.folders.find((f) => f.id === parentId) : this.folders[0];
    if (!parent) throw new Error(`parent folder not found: ${String(parentId)}`);
    return this._makeFolder(name, parent.id);
  }

  /** Add an asset to a folder (or root bin if folderId null). */
  addAsset(asset: Omit<Asset, 'id' | 'createdAt'> & { folderId?: string | null }): Asset {
    const folderId = asset.folderId ?? null;
    if (folderId && !this.folders.find((f) => f.id === folderId))
      throw new Error(`target folder not found: ${folderId}`);
    const a: Asset = { id: _id(), name: asset.name, mediaType: asset.mediaType, filePath: asset.filePath, folderId, createdAt: Date.now() };
    this.assets.push(a);
    return a;
  }

  findFolder(id: string): Folder | undefined {
    return this.folders.find((f) => f.id === id);
  }

  moveAssetToFolder(assetId: string, folderId: string | null): void {
    const a = this.assets.find((a) => a.id === assetId);
    if (!a) throw new Error(`asset not found: ${assetId}`);
    if (folderId && !this.folders.find((f) => f.id === folderId))
      throw new Error(`target folder not found: ${folderId}`);
    a.folderId = folderId;
  }

  moveFolder(folderId: string, newParentId: string | null): void {
    const f = this.folders.find((x) => x.id === folderId);
    if (!f || f.parentId === newParentId) return;
    // guard against cycles
    if (newParentId) {
      let p: Folder | undefined = this.folders.find((x) => x.id === newParentId);
      while (p) {
        if (p.id === folderId) throw new Error('cannot move folder into its own descendant');
        p = p.parentId ? this.folders.find((x) => x.id === p!.parentId) : undefined;
      }
    }
    // detach from old parent
    if (f.parentId) {
      const old = this.folders.find((x) => x.id === f.parentId);
      if (old) old.children = old.children.filter((c) => c !== f.id);
    }
    f.parentId = newParentId;
    f.order = this._childrenOf(newParentId).length;
    if (newParentId) {
      const np = this.folders.find((x) => x.id === newParentId);
      if (np) np.children.push(f.id);
    }
  }

  /** Full-text search across folder + asset names (case-insensitive). */
  search(query: string): { folders: Folder[]; assets: Asset[] } {
    const q = query.toLowerCase();
    return {
      folders: this.folders.filter((f) => f.name.toLowerCase().includes(q)),
      assets: this.assets.filter((a) => a.name.toLowerCase().includes(q)),
    };
  }

  assetsInFolder(folderId: string | null): Asset[] {
    return this.assets.filter((a) => a.folderId === folderId);
  }

  snapshot(): FolderSnapshot {
    return { folderCount: this.folders.length, assetCount: this.assets.length, label: 'Project' };
  }
}

export const folderEngine = new FolderEngine();

/** Live snapshot for AI agents / introspection (Phase 45). */
export const getFolderSnapshot = (): FolderSnapshot => folderEngine.snapshot();
