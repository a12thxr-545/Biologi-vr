import * as THREE from 'three';
import { drawLabel, plain } from './icons.js';

/**
 * In-world buttons for the experiment tables. The HTML panel is not drawn in a
 * headset, so anything only it offers needs a button the controller can press.
 * `list` holds [label, onPress] pairs; returns the group, hidden until VR.
 */
export function addStationButtons(station, list) {
  const row = new THREE.Group();
  const width = 0.23;
  list.forEach(([label, press], i) => {
    const canvas = document.createElement('canvas');
    canvas.width = 384;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#132033';
    ctx.beginPath();
    ctx.roundRect(4, 4, 376, 120, 28);
    ctx.fill();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 44px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    drawLabel(ctx, label, 192, 66, 350);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const button = new THREE.Mesh(
      new THREE.PlaneGeometry(width - 0.015, 0.072),
      new THREE.MeshBasicMaterial({ map: texture, toneMapped: false, transparent: true })
    );
    // Along the front edge of the table, tipped up toward the student
    button.position.set((i - (list.length - 1) / 2) * width, 0.06, 0.53);
    button.rotation.x = -0.85;
    button.userData = { name: plain(label), stationButton: press };
    row.add(button);
    station.interactiveObjects.push(button);
  });
  row.visible = false;
  station.group.add(row);
  return row;
}
