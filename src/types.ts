export interface BrepFace {
  first: number;
  last: number;
  color: [number, number, number] | null;
}

export interface MeshData {
  id: number;
  name: string;
  color: [number, number, number];
  positions: Float32Array;
  normals: Float32Array | null;
  uvs?: Float32Array | null;
  indices: Uint32Array | null;
  brepFaces: BrepFace[];
  material?: import('three').Material;
}

export interface SceneNode {
  name: string;
  path: string;
  meshIds: number[];
  children: SceneNode[];
}

export interface ParseResult {
  root: SceneNode;
  meshes: MeshData[];
  partCount: number;
  totalTriangles: number;
  dimensions?: string;
}

export type RenderMode = 'solid' | 'wireframe' | 'overlay';
