import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function getTriangle(triIndex: number, indices: THREE.BufferAttribute | null): readonly [number, number, number] {
  if (indices) {
    return [indices.getX(triIndex * 3), indices.getX(triIndex * 3 + 1), indices.getX(triIndex * 3 + 2)] as const;
  }
  return [triIndex * 3, triIndex * 3 + 1, triIndex * 3 + 2] as const;
}

/**
 * 将模型合并导出为标准二进制 STL（每三角面：12 个 float32 + 2 字节属性 = 50 字节）。
 * 不改动内存中的原始几何体，直接按世界变换矩阵写入 Float32Array。
 */
export function exportBinaryStl(root: THREE.Object3D): { blob: Blob; triangleCount: number } {
  root.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = [];
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.visible) meshes.push(obj);
  });

  let totalTriangles = 0;
  meshes.forEach((m) => {
    const pos = m.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (!pos) return;
    totalTriangles += m.geometry.index ? Math.floor(m.geometry.index.count / 3) : Math.floor(pos.count / 3);
  });

  if (totalTriangles === 0) throw new Error('没有可导出的可见网格');

  const buffer = new ArrayBuffer(84 + totalTriangles * 50);
  const view = new DataView(buffer);
  const header = new TextEncoder().encode('Exported by STEP / GLB Viewer (local, no upload)');
  new Uint8Array(buffer, 0, Math.min(header.length, 80)).set(header.subarray(0, 80));
  view.setUint32(80, totalTriangles, true);

  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();

  let offset = 84;
  meshes.forEach((mesh) => {
    const geo = mesh.geometry;
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const indices = geo.index;
    const triCount = indices ? Math.floor(indices.count / 3) : Math.floor(pos.count / 3);
    const mat = mesh.matrixWorld;

    for (let i = 0; i < triCount; i++) {
      const [ia, ib, ic] = getTriangle(i, indices);
      vA.fromBufferAttribute(pos, ia).applyMatrix4(mat);
      vB.fromBufferAttribute(pos, ib).applyMatrix4(mat);
      vC.fromBufferAttribute(pos, ic).applyMatrix4(mat);

      e1.subVectors(vB, vA);
      e2.subVectors(vC, vA);
      normal.crossVectors(e1, e2);
      if (normal.lengthSq() > 0) normal.normalize();

      view.setFloat32(offset, normal.x, true);
      view.setFloat32(offset + 4, normal.y, true);
      view.setFloat32(offset + 8, normal.z, true);
      view.setFloat32(offset + 12, vA.x, true);
      view.setFloat32(offset + 16, vA.y, true);
      view.setFloat32(offset + 20, vA.z, true);
      view.setFloat32(offset + 24, vB.x, true);
      view.setFloat32(offset + 28, vB.y, true);
      view.setFloat32(offset + 32, vB.z, true);
      view.setFloat32(offset + 36, vC.x, true);
      view.setFloat32(offset + 40, vC.y, true);
      view.setFloat32(offset + 44, vC.z, true);
      view.setUint16(offset + 48, 0, true);
      offset += 50;
    }
  });

  return { blob: new Blob([buffer], { type: 'model/stl' }), triangleCount: totalTriangles };
}

export function exportGlb(root: THREE.Object3D): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const exporter = new GLTFExporter();
    exporter.parse(
      root,
      (result) => {
        if (result instanceof ArrayBuffer) {
          resolve(new Blob([result], { type: 'model/gltf-binary' }));
        } else {
          resolve(new Blob([JSON.stringify(result)], { type: 'model/gltf+json' }));
        }
      },
      (err) => reject(err instanceof Error ? err : new Error(String(err))),
      { binary: true, onlyVisible: true },
    );
  });
}
