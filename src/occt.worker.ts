import occtimportjs from 'occt-import-js';
import type { SceneNode, MeshData, ParseResult } from './types';

interface OcctMesh {
  name: string;
  color?: [number, number, number];
  attributes: {
    position: { array: number[] };
    normal?: { array: number[] };
  };
  index: { array: number[] };
  brep_faces?: Array<{ first: number; last: number; color?: [number, number, number] | null }>;
}

interface OcctNode {
  name: string;
  meshes: number[];
  children: OcctNode[];
}

interface OcctResult {
  success: boolean;
  root: OcctNode;
  meshes: OcctMesh[];
}

type OcctModule = {
  ReadStepFile: (data: Uint8Array, params: Record<string, unknown> | null) => OcctResult;
  ReadIgesFile: (data: Uint8Array, params: Record<string, unknown> | null) => OcctResult;
  ReadBrepFile: (data: Uint8Array, params: Record<string, unknown> | null) => OcctResult;
};

let occtPromise: Promise<OcctModule> | null = null;

function loadOcct(wasmUrl: string): Promise<OcctModule> {
  if (!occtPromise) {
    occtPromise = occtimportjs({ locateFile: () => wasmUrl }) as Promise<OcctModule>;
  }
  return occtPromise;
}

self.onmessage = async (event: MessageEvent) => {
  const { id, buffer, extension, linearDeflection, wasmUrl } = event.data as {
    id: number;
    buffer: ArrayBuffer;
    extension: string;
    linearDeflection: number;
    wasmUrl: string;
  };

  const post = (msg: Record<string, unknown>) => self.postMessage({ id, ...msg });

  try {
    post({ type: 'status', text: '正在加载 OpenCascade 几何内核…' });
    const occt = await loadOcct(wasmUrl);

    post({ type: 'status', text: '正在解析 B-Rep 曲面并生成网格…' });
    await new Promise((r) => setTimeout(r, 30)); // 让状态先渲染

    const bytes = new Uint8Array(buffer);
    const params = {
      linearUnit: 'millimeter',
      linearDeflectionType: 'bounding_box_ratio',
      linearDeflection,
      angularDeflection: 0.5,
    };

    const ext = extension.toLowerCase();
    let result: OcctResult;
    if (ext === 'iges' || ext === 'igs') {
      result = occt.ReadIgesFile(bytes, params);
    } else if (ext === 'brep') {
      result = occt.ReadBrepFile(bytes, params);
    } else {
      result = occt.ReadStepFile(bytes, params);
    }

    if (!result || !result.success) {
      post({ type: 'error', error: '几何内核未能解析该文件，可能是格式不受支持或文件已损坏。' });
      return;
    }

    const meshes: MeshData[] = [];
    const transferables: Transferable[] = [];

    result.meshes.forEach((m, idx) => {
      const pos = new Float32Array(m.attributes.position.array);
      const norm = m.attributes.normal ? new Float32Array(m.attributes.normal.array) : null;
      const indices = m.index?.array ? new Uint32Array(m.index.array) : null;
      const brepFaces = (m.brep_faces ?? []).map((f) => ({ first: f.first, last: f.last, color: f.color ?? null }));

      meshes.push({
        id: idx,
        name: m.name || `Mesh ${idx + 1}`,
        color: m.color ?? [0.72, 0.76, 0.82],
        positions: pos,
        normals: norm,
        indices,
        brepFaces,
      });
      transferables.push(pos.buffer);
      if (norm) transferables.push(norm.buffer);
      if (indices) transferables.push(indices.buffer);
    });

    let partCount = 0;
    let totalTriangles = 0;
    meshes.forEach((m) => {
      partCount += 1;
      totalTriangles += m.indices ? m.indices.length / 3 : m.positions.length / 9;
    });

    const toSceneNode = (node: OcctNode, path: string): SceneNode => {
      const nodePath = path ? `${path}/${node.name || 'node'}` : node.name || 'Root';
      return {
        name: node.name || '未命名节点',
        path: nodePath,
        meshIds: node.meshes ?? [],
        children: (node.children ?? []).map((c) => toSceneNode(c, nodePath)),
      };
    };

    const payload: ParseResult = {
      root: toSceneNode(result.root, ''),
      meshes,
      partCount,
      totalTriangles: Math.round(totalTriangles),
    };

    post({ type: 'done', payload });
  } catch (err) {
    post({ type: 'error', error: err instanceof Error ? err.message : String(err) });
  }
};
