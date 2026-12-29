// v2/src/export/picture.js — The board as you see it now, as a picture or as a drawing made of shapes.
import * as THREE from 'three';

const MOST_SHAPES = 30000;

/** Every surface as flat shapes, the farthest first. Pictures and writing on cards come out as plain panels. */
export function svgOf(objects, camera, width, height, background = '#00000d') {
  const shapes = [], corners = [0, 1, 2].map(() => new THREE.Vector3());
  const side = new THREE.Vector3(), other = new THREE.Vector3(), colour = new THREE.Color();
  const light = new THREE.Vector3(0.4, 0.8, 0.45).normalize();
  camera.updateMatrixWorld();

  const add = (o, mesh) => {
    const material = [mesh.material].flat()[0], { index, attributes } = mesh.geometry;
    if (!material || material.visible === false || material.opacity === 0 || !attributes.position) return;
    // A picture has no one colour, and the glow around a globe would cover it.
    if (material.blending === THREE.AdditiveBlending) return;
    colour.set(material.map || !material.color ? o.color || '#38bdf8' : material.color);
    const opacity = material.transparent ? material.opacity : 1, mirrored = mesh.matrixWorld.determinant() < 0;
    const count = index ? index.count : attributes.position.count;
    for (let i = 0; i + 2 < count; i += 3) {
      corners.forEach((p, k) => mesh.getVertexPosition(index ? index.getX(i + k) : i + k, p).applyMatrix4(mesh.matrixWorld));
      side.subVectors(corners[1], corners[0]).cross(other.subVectors(corners[2], corners[0])).normalize();
      const bright = 0.55 + 0.45 * Math.abs(side.dot(light));
      const far = (corners[0].distanceTo(camera.position) + corners[1].distanceTo(camera.position) + corners[2].distanceTo(camera.position)) / 3;
      const at = corners.map(p => p.project(camera));
      if (at.some(p => p.z < -1 || p.z > 1) || ['x', 'y'].some(k => at.every(p => p[k] > 1) || at.every(p => p[k] < -1))) continue;
      const turn = (at[1].x - at[0].x) * (at[2].y - at[0].y) - (at[2].x - at[0].x) * (at[1].y - at[0].y);
      if (!turn || (material.side === THREE.FrontSide && turn < 0 !== mirrored) || (material.side === THREE.BackSide && turn > 0 !== mirrored)) continue;
      shapes.push({
        far, opacity, fill: `#${colour.clone().multiplyScalar(bright).getHexString()}`,
        points: at.map(p => `${((p.x + 1) / 2 * width).toFixed(1)},${((1 - p.y) / 2 * height).toFixed(1)}`).join(' ')
      });
    }
  };
  objects.forEach(o => { o.root.updateWorldMatrix(true, true); o.root.traverseVisible(n => { if (n.isMesh) add(o, n); }); });

  shapes.sort((a, b) => b.far - a.far);
  // A thin line in the same colour closes the gaps between neighbours.
  const drawn = shapes.slice(-MOST_SHAPES).map(s => `<path d="M${s.points}z" fill="${s.fill}" stroke="${s.fill}"${s.opacity < 1 ? ` opacity="${+s.opacity.toFixed(2)}"` : ''}/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" stroke-width=".4" stroke-linejoin="round"><rect width="100%" height="100%" fill="${background}"/>\n${drawn.join('\n')}\n</svg>`;
}

export function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
