import type { MeshData, ParseResult } from './types';

export interface MeshInspection {
  triangleCount: number;
  invalidVertices: number;
  degenerateTriangles: number;
  boundaryEdges: number;
  nonManifoldEdges: number;
  isWatertight: boolean;
}

function triangleIndices(mesh: MeshData): [number, number, number][] {
  const p = mesh.positions;
  if (mesh.indices) {
    const idx = mesh.indices;
    const out: [number, number, number][] = [];
    for (let i = 0; i + 2 < idx.length; i += 3) {
      out.push([idx[i], idx[i + 1], idx[i + 2]]);
    }
    return out;
  }
  const out: [number, number, number][] = [];
  const count = Math.floor(p.length / 9);
  for (let i = 0; i < count; i++) {
    out.push([i * 3, i * 3 + 1, i * 3 + 2]);
  }
  return out;
}

/**
 * 基础网格检查：坐标有效性、零面积退化三角形、边界开放边与非流形边。
 * 使用坐标量化合并顶点（1e-4 模型单位），避免 STL 独立顶点导致所有边都被误判为开放边。
 */
export function inspectMesh(mesh: MeshData): MeshInspection {
  const p = mesh.positions;
  let invalidVertices = 0;
  for (let i = 0; i < p.length; i++) {
    if (!Number.isFinite(p[i])) invalidVertices++;
  }

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < p.length; i += 3) {
    if (!Number.isFinite(p[i]) || !Number.isFinite(p[i + 1]) || !Number.isFinite(p[i + 2])) continue;
    if (p[i] < minX) minX = p[i];
    if (p[i] > maxX) maxX = p[i];
    if (p[i + 1] < minY) minY = p[i + 1];
    if (p[i + 1] > maxY) maxY = p[i + 1];
    if (p[i + 2] < minZ) minZ = p[i + 2];
    if (p[i + 2] > maxZ) maxZ = p[i + 2];
  }
  const extent = Math.max(maxX - minX, maxY - minY, maxZ - minZ, 1);
  const invTol = 1 / (extent * 1e-5);

  const keyOf = (vi: number) => {
    const i = vi * 3;
    return `${Math.round(p[i] * invTol)},${Math.round(p[i + 1] * invTol)},${Math.round(p[i + 2] * invTol)}`;
  };

  const edgeCounts = new Map<string, number>();
  let degenerateTriangles = 0;
  let triangleCount = 0;

  for (const [a, b, c] of triangleIndices(mesh)) {
    if (a * 3 + 2 >= p.length || b * 3 + 2 >= p.length || c * 3 + 2 >= p.length) {
      invalidVertices++;
      continue;
    }
    triangleCount++;
    const ka = keyOf(a);
    const kb = keyOf(b);
    const kc = keyOf(c);

    // 顶点重合或面积为 0 的退化三角形
    const abx = p[b * 3] - p[a * 3], aby = p[b * 3 + 1] - p[a * 3 + 1], abz = p[b * 3 + 2] - p[a * 3 + 2];
    const acx = p[c * 3] - p[a * 3], acy = p[c * 3 + 1] - p[a * 3 + 1], acz = p[c * 3 + 2] - p[a * 3 + 2];
    const cx = aby * acz - abz * acy;
    const cy = abz * acx - abx * acz;
    const cz = abx * acy - aby * acx;
    const area2 = Math.hypot(cx, cy, cz);
    if (ka === kb || kb === kc || ka === kc || area2 < extent * extent * 1e-12) {
      degenerateTriangles++;
      continue;
    }

    for (const [u, v] of [[ka, kb], [kb, kc], [kc, ka]]) {
      const key = u < v ? `${u}|${v}` : `${v}|${u}`;
      edgeCounts.set(key, (edgeCounts.get(key) ?? 0) + 1);
    }
  }

  let boundaryEdges = 0;
  let nonManifoldEdges = 0;
  edgeCounts.forEach((count) => {
    if (count === 1) boundaryEdges++;
    else if (count > 2) nonManifoldEdges++;
  });

  return {
    triangleCount,
    invalidVertices,
    degenerateTriangles,
    boundaryEdges,
    nonManifoldEdges,
    isWatertight: invalidVertices === 0 && boundaryEdges === 0 && nonManifoldEdges === 0,
  };
}

export function inspectModel(result: ParseResult): MeshInspection {
  const total = result.meshes.reduce<MeshInspection>(
    (acc, mesh) => {
      const r = inspectMesh(mesh);
      acc.triangleCount += r.triangleCount;
      acc.invalidVertices += r.invalidVertices;
      acc.degenerateTriangles += r.degenerateTriangles;
      acc.boundaryEdges += r.boundaryEdges;
      acc.nonManifoldEdges += r.nonManifoldEdges;
      return acc;
    },
    {
      triangleCount: 0,
      invalidVertices: 0,
      degenerateTriangles: 0,
      boundaryEdges: 0,
      nonManifoldEdges: 0,
      isWatertight: true,
    },
  );
  total.isWatertight =
    total.triangleCount > 0 &&
    total.invalidVertices === 0 &&
    total.boundaryEdges === 0 &&
    total.nonManifoldEdges === 0;
  return total;
}
