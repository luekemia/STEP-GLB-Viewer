import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { ParseResult, RenderMode } from './types';

interface PartEntry {
  meshId: number;
  name: string;
  solid: THREE.Mesh;
  edges: THREE.LineSegments | null;
  baseColor: THREE.Color;
  isGltfMaterial: boolean;
  triangleCount: number;
  nodePaths: Set<string>;
  visible: boolean;
}

export class ModelScene {
  private container: HTMLElement;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(45, 1, 0.1, 10000);
  private renderer: THREE.WebGLRenderer;
  private controls: OrbitControls;
  private modelGroup = new THREE.Group();
  private grid = new THREE.GridHelper(200, 40, 0x3a4354, 0x232936);
  private axes = new THREE.AxesHelper(60);
  private parts = new Map<number, PartEntry>();
  private resizeObserver: ResizeObserver;
  private renderMode: RenderMode = 'solid';
  private overrideColor: THREE.Color | null = null;

  constructor(container: HTMLElement) {
    this.container = container;
    this.scene.background = new THREE.Color(0x12151c);

    this.camera.position.set(120, 90, 120);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    container.appendChild(this.renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.screenSpacePanning = true;

    const hemi = new THREE.HemisphereLight(0xffffff, 0x2a3040, 1.5);
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(1, 1.5, 1);
    const fill = new THREE.DirectionalLight(0xbfd4ff, 0.9);
    fill.position.set(-1, 0.4, -1);
    this.scene.add(hemi, key, fill, this.modelGroup);

    this.grid.position.y = 0;
    this.scene.add(this.grid, this.axes);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);
    this.handleResize();
    this.animate();
  }

  private handleResize() {
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private animate = () => {
    requestAnimationFrame(this.animate);
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  };

  clearModel() {
    this.modelGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
        obj.geometry.userData.originalGeo?.dispose();
        obj.geometry.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => m.dispose());
      }
    });
    this.modelGroup.clear();
    this.parts.clear();
  }

  loadModel(result: ParseResult) {
    this.clearModel();

    // 建立 meshId -> 所属层级路径 的映射
    const meshToPaths = new Map<number, Set<string>>();
    const walk = (node: ParseResult['root']) => {
      node.meshIds.forEach((id) => {
        if (!meshToPaths.has(id)) meshToPaths.set(id, new Set());
        meshToPaths.get(id)!.add(node.path);
      });
      node.children.forEach(walk);
    };
    walk(result.root);

    result.meshes.forEach((data) => {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
      if (data.indices) geometry.setIndex(new THREE.BufferAttribute(data.indices, 1));
      if (data.normals && data.normals.length === data.positions.length) {
        geometry.setAttribute('normal', new THREE.BufferAttribute(data.normals, 3));
      } else {
        geometry.computeVertexNormals();
      }
      if (data.uvs && data.uvs.length * 3 === data.positions.length * 2) {
        geometry.setAttribute('uv', new THREE.BufferAttribute(data.uvs, 2));
      }
      geometry.computeBoundingSphere();

      const material = data.material
        ? data.material.clone()
        : new THREE.MeshStandardMaterial({
            color: new THREE.Color(data.color[0], data.color[1], data.color[2]),
            metalness: 0.15,
            roughness: 0.55,
            side: THREE.DoubleSide,
          });
      if ('side' in material && material.side === THREE.FrontSide && !data.material) {
        material.side = THREE.DoubleSide;
      }
      const solid = new THREE.Mesh(geometry, material);
      solid.name = data.name;
      solid.userData.meshId = data.id;
      if (material instanceof THREE.MeshStandardMaterial && material.map) {
        material.userData.originalMap = material.map;
      }

      const triangleCount = data.indices ? data.indices.length / 3 : data.positions.length / 9;
      // STL 等高密度网格不做边线提取，否则 EdgesGeometry 会消耗大量内存并卡死主线程
      const useEdges = !data.material && triangleCount <= 50000;
      const edges = useEdges
        ? new THREE.LineSegments(
            new THREE.EdgesGeometry(geometry, 25),
            new THREE.LineBasicMaterial({ color: 0x7cc4ff, transparent: true, opacity: 0.9 }),
          )
        : null;

      if (edges) this.modelGroup.add(solid, edges);
      else this.modelGroup.add(solid);
      this.parts.set(data.id, {
        meshId: data.id,
        name: data.name || `零件 ${data.id + 1}`,
        solid,
        edges,
        baseColor: 'color' in material ? (material.color as THREE.Color).clone() : new THREE.Color(1, 1, 1),
        isGltfMaterial: Boolean(data.material),
        triangleCount,
        nodePaths: meshToPaths.get(data.id) ?? new Set(),
        visible: true,
      });
    });

    this.setRenderMode(this.renderMode);
    this.fitToView();
    this.updateGroundGrid();
  }

  private updateGroundGrid() {
    if (this.parts.size === 0) return;
    const box = new THREE.Box3().setFromObject(this.modelGroup);
    const size = Math.max(box.getSize(new THREE.Vector3()).length(), 1e-4);
    const center = box.getCenter(new THREE.Vector3());
    this.grid.position.set(center.x, box.min.y, center.z);
    const gridSize = Math.max(size * 2, 1e-3);
    this.grid.scale.setScalar(gridSize / 200);
    this.axes.position.copy(this.grid.position);
    this.axes.scale.setScalar(size / 60);
  }

  fitToView(direction?: THREE.Vector3) {
    if (this.parts.size === 0) return;
    const box = new THREE.Box3().setFromObject(this.modelGroup);
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    const radius = Math.max(sphere.radius, 1e-4);
    const center = sphere.center;

    const dir = direction
      ? direction.clone().normalize()
      : new THREE.Vector3(1, 0.75, 1).normalize();

    const fov = (this.camera.fov * Math.PI) / 180;
    const dist = (radius / Math.sin(fov / 2)) * 1.15;
    this.camera.position.copy(center).add(dir.multiplyScalar(dist));
    this.camera.near = Math.max(dist / 1000, radius / 10000, 1e-6);
    this.camera.far = Math.max(dist * 100 + radius * 10, 10);
    this.camera.updateProjectionMatrix();

    this.controls.target.copy(center);
    this.controls.maxDistance = dist * 20;
    this.controls.minDistance = radius / 100;
    this.controls.update();
  }

  setView(view: 'iso' | 'front' | 'top' | 'side') {
    const map: Record<string, THREE.Vector3> = {
      iso: new THREE.Vector3(1, 0.75, 1),
      front: new THREE.Vector3(0, 0, 1),
      top: new THREE.Vector3(0, 1, 0),
      side: new THREE.Vector3(1, 0, 0),
    };
    this.fitToView(map[view]);
  }

  setPartVisible(meshId: number, visible: boolean) {
    const part = this.parts.get(meshId);
    if (!part) return;
    part.visible = visible;
    this.applyPartRenderMode(part);
  }

  setNodeVisibility(node: ParseResult['root'], visible: boolean) {
    node.meshIds.forEach((id) => this.setPartVisible(id, visible));
    node.children.forEach((c) => this.setNodeVisibility(c, visible));
  }

  isPartVisible(meshId: number) {
    return this.parts.get(meshId)?.visible ?? true;
  }

  getPartName(meshId: number) {
    return this.parts.get(meshId)?.name ?? `零件 ${meshId + 1}`;
  }

  restoreMaterials() {
    this.parts.forEach((part) => this.applyPartRenderMode(part));
  }

  private applyPartRenderMode(part: PartEntry) {
    const mat = part.solid.material as THREE.MeshStandardMaterial;
    const { visible, edges } = part;
    if (part.isGltfMaterial) {
      mat.wireframe = this.renderMode === 'wireframe';
      if ('color' in mat) {
        mat.color.copy(this.renderMode === 'wireframe' ? new THREE.Color(0x7cc4ff) : part.baseColor);
      }
      if ('map' in mat) {
        mat.map = this.renderMode === 'wireframe'
          ? null
          : ((mat.userData.originalMap as THREE.Texture | null | undefined) ?? mat.map);
      }
      part.solid.visible = visible;
      return;
    }
    if (edges) {
      mat.wireframe = false;
      part.solid.visible = visible && this.renderMode !== 'wireframe';
      edges.visible = visible;
      mat.color.copy(this.overrideColor ?? part.baseColor);
      (edges.material as THREE.LineBasicMaterial).color.set(
        this.renderMode === 'wireframe' ? 0x7cc4ff : 0x1b2230,
      );
      (edges.material as THREE.LineBasicMaterial).opacity = this.renderMode === 'wireframe' ? 0.95 : 0.6;
    } else {
      // 高密度网格：线框模式直接用三角形线框，叠加模式不画边线以免满屏黑线
      mat.wireframe = this.renderMode === 'wireframe';
      mat.color.copy(this.renderMode === 'wireframe' ? new THREE.Color(0x7cc4ff) : (this.overrideColor ?? part.baseColor));
      part.solid.visible = visible;
    }
  }

  setOverrideColor(hex: string | null) {
    this.overrideColor = hex ? new THREE.Color(hex) : null;
    this.parts.forEach((part) => this.applyPartRenderMode(part));
  }

  hasColoredMaterials(): boolean {
    return Array.from(this.parts.values()).some((p) => p.isGltfMaterial);
  }

  setRenderMode(mode: RenderMode) {
    this.renderMode = mode;
    this.parts.forEach((part) => this.applyPartRenderMode(part));
  }

  setGridVisible(v: boolean) { this.grid.visible = v; }
  setAxesVisible(v: boolean) { this.axes.visible = v; }

  getExportRoot(visibleOnly = false): THREE.Group {
    if (!visibleOnly) {
      const group = new THREE.Group();
      group.name = this.modelGroup.name || 'model';
      this.modelGroup.updateMatrixWorld(true);
      this.modelGroup.children.forEach((obj) => {
        const clone = obj.clone(true);
        clone.matrix.copy(obj.matrixWorld);
        clone.matrix.decompose(clone.position, clone.quaternion, clone.scale);
        group.add(clone);
      });
      this.resetWireframe(group);
      return group;
    }
    this.modelGroup.updateMatrixWorld(true);
    const group = new THREE.Group();
    group.name = this.modelGroup.name || 'model';
    this.modelGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.visible) {
        const geometry = obj.geometry.clone();
        const material = Array.isArray(obj.material)
          ? obj.material.map((m) => m.clone())
          : obj.material.clone();
        const clone = new THREE.Mesh(geometry, material);
        clone.name = obj.name;
        clone.matrix.copy(obj.matrixWorld);
        clone.matrix.decompose(clone.position, clone.quaternion, clone.scale);
        group.add(clone);
      }
    });
    this.resetWireframe(group);
    return group;
  }

  private resetWireframe(group: THREE.Group) {
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.visible = true;
        const part = this.parts.get(Number(obj.userData.meshId));
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        const cleaned = mats.map((m) => {
          const mat = m.clone();
          if ('wireframe' in mat) (mat as THREE.MeshStandardMaterial).wireframe = false;
          if (mat instanceof THREE.MeshStandardMaterial && part && !part.isGltfMaterial) {
            mat.color.copy(this.overrideColor ?? part.baseColor);
          }
          if (mat instanceof THREE.MeshStandardMaterial && mat.userData.originalMap) {
            mat.map = mat.userData.originalMap as THREE.Texture;
          }
          return mat;
        });
        obj.material = Array.isArray(obj.material) ? cleaned : cleaned[0];
      }
    });
  }

  setSmoothShading(enabled: boolean) {
    this.parts.forEach((part) => {
      const oldGeo = part.solid.geometry;
      if (enabled) {
        if (oldGeo.userData.originalGeo) return;
        oldGeo.userData.originalGeo = oldGeo.clone();
        const merged = mergeVertices(oldGeo, 1e-4);
        merged.computeVertexNormals();
        part.solid.geometry = merged;
      } else if (oldGeo.userData.originalGeo) {
        const original = oldGeo.userData.originalGeo as THREE.BufferGeometry;
        part.solid.geometry = original;
        oldGeo.dispose();
      }
      if (part.edges) {
        part.edges.geometry.dispose();
        part.edges.geometry = new THREE.EdgesGeometry(part.solid.geometry, 25);
      }
    });
  }

  screenshot() {
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL('image/png');
  }
}
