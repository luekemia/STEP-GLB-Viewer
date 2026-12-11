import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { MeshData, ParseResult, SceneNode } from './types';

const gltfLoader = new GLTFLoader();

function toTriangles(geo: THREE.BufferGeometry): { positions: Float32Array; indices: Uint32Array | null } {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const positions = new Float32Array(pos.array);
  if (geo.index) {
    const idx = geo.index.array;
    const indices = idx instanceof Uint32Array
      ? new Uint32Array(idx)
      : new Uint32Array(idx);
    return { positions, indices };
  }
  return { positions, indices: null };
}

export async function parseGlb(buffer: ArrayBuffer, fileName: string): Promise<ParseResult> {
  const rootName = fileName.replace(/\.[^.]+$/, '');
  const gltf = await gltfLoader.parseAsync(buffer, '');
  const meshes: MeshData[] = [];
  const sourceToTarget = new Map<THREE.Mesh, number[]>();

  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const geo = obj.geometry;
    if (!geo.getAttribute('position')) return;

    // 剥离带世界变换的几何体，避免复杂节点矩阵导致包围盒和导出偏移
    const worldGeo = geo.clone();
    worldGeo.applyMatrix4(obj.matrixWorld);
    if (!worldGeo.getAttribute('normal')) worldGeo.computeVertexNormals();

    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const groups = (worldGeo as THREE.BufferGeometry).groups as THREE.BufferGeometry['groups'];
    const ids: number[] = [];

    if (mats.length === 1 && !groups.length) {
      const { positions, indices } = toTriangles(worldGeo);
      const id = meshes.length;
      const material = mats[0].clone();
      if ('map' in material && material.map) {
        (material.map as THREE.Texture).userData.originalMap = (material.map as THREE.Texture).source.data;
      }
      meshes.push({
        id,
        name: obj.name || `网格 ${id + 1}`,
        color: [1, 1, 1],
        positions,
        normals: worldGeo.getAttribute('normal') ? new Float32Array(worldGeo.getAttribute('normal').array) : null,
        uvs: worldGeo.getAttribute('uv') ? new Float32Array(worldGeo.getAttribute('uv').array) : null,
        indices,
        brepFaces: [],
        material,
      });
      ids.push(id);
    } else {
      // 多材质网格按 group 拆分，确保每个材质独立可显隐
      groups.forEach((group: THREE.BufferGeometry['groups'][number], gi: number) => {
        const mat = mats[group.materialIndex ?? 0] ?? mats[0];
        const subGeo = worldGeo.clone();
        subGeo.clearGroups();
        if (worldGeo.index) {
          const subIdx = worldGeo.index.array.slice(group.start, group.start + group.count);
          subGeo.setIndex(new THREE.BufferAttribute(new Uint32Array(subIdx), 1));
        } else {
          const fullPos = worldGeo.getAttribute('position').array as Float32Array;
          const subPos = fullPos.slice(group.start * 3, (group.start + group.count) * 3);
          subGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(subPos), 3));
          if (worldGeo.getAttribute('normal')) {
            const fullNorm = worldGeo.getAttribute('normal').array as Float32Array;
            subGeo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(fullNorm.slice(group.start * 3, (group.start + group.count) * 3)), 3));
          }
          if (worldGeo.getAttribute('uv')) {
            const fullUv = worldGeo.getAttribute('uv').array as Float32Array;
            subGeo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(fullUv.slice(group.start * 2, (group.start + group.count) * 2)), 2));
          }
        }
        const { positions, indices } = toTriangles(subGeo);
        const id = meshes.length;
        const subMat = mat.clone();
        if ('map' in subMat && subMat.map) {
          (subMat.map as THREE.Texture).userData.originalMap = (subMat.map as THREE.Texture).source.data;
        }
        meshes.push({
          id,
          name: `${obj.name || '网格'} · 材质 ${gi + 1}`,
          color: [1, 1, 1],
          positions,
          normals: subGeo.getAttribute('normal') ? new Float32Array(subGeo.getAttribute('normal').array) : null,
          uvs: subGeo.getAttribute('uv') ? new Float32Array(subGeo.getAttribute('uv').array) : null,
          indices,
          brepFaces: [],
          material: subMat,
        });
        ids.push(id);
        subGeo.dispose();
      });
    }
    worldGeo.dispose();
    sourceToTarget.set(obj, ids);
  });

  if (meshes.length === 0) {
    throw new Error('GLB 中未找到可渲染的三角网格');
  }

  const pathOf = new Map<THREE.Object3D, string>();
  const buildNode = (obj: THREE.Object3D): SceneNode => {
    const parentPath = obj.parent && pathOf.has(obj.parent) ? pathOf.get(obj.parent)! : '';
    const label = obj.name || (obj === gltf.scene ? rootName : obj.type);
    const path = parentPath ? `${parentPath}/${label}` : label;
    pathOf.set(obj, path);
    const meshIds = obj instanceof THREE.Mesh ? (sourceToTarget.get(obj) ?? []) : [];
    return {
      name: label,
      path,
      meshIds,
      children: obj.children.filter((c) => !(c instanceof THREE.Camera)).map(buildNode),
    };
  };

  const root = buildNode(gltf.scene);
  root.name = rootName;
  root.path = rootName;

  let totalTriangles = 0;
  meshes.forEach((m) => {
    totalTriangles += m.indices ? m.indices.length / 3 : m.positions.length / 9;
  });

  return {
    root,
    meshes,
    partCount: meshes.length,
    totalTriangles: Math.round(totalTriangles),
  };
}
