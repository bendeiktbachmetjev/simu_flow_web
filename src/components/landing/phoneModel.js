// The phone's body in WebGL: metal frame, black glass, side buttons. The screen
// itself is HTML (see PhoneStage). Loaded only when a phone comes into view.
import {
  ACESFilmicToneMapping, Color, ExtrudeGeometry, Group, Matrix4, Mesh, MeshStandardMaterial,
  PerspectiveCamera, PMREMGenerator, Scene, Shape, ShapeGeometry, WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { PERSPECTIVE, SCREEN } from './sizes';

const BEZEL = 11;
const FRAME = 5;
const DEPTH = 40;

function roundedRect(w, h, r) {
  const s = new Shape();
  const [x, y] = [-w / 2, -h / 2];
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0);
  s.lineTo(x + w, y + h - r);
  s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2);
  s.lineTo(x + r, y + h);
  s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
  s.lineTo(x, y + r);
  s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5);
  return s;
}

export function createPhone(canvas) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  scene.environment = pmrem.fromScene(room, 0.03).texture;
  room.dispose();
  pmrem.dispose();

  const metal = new MeshStandardMaterial({ color: new Color('#a4406f'), metalness: 1, roughness: 0.24 });
  const glass = new MeshStandardMaterial({ color: new Color('#060405'), metalness: 0.2, roughness: 0.12 });

  const phone = new Group();
  const [w, h] = [SCREEN.width + 2 * BEZEL, SCREEN.height + 2 * BEZEL];
  const bevel = 7;
  const body = new ExtrudeGeometry(roundedRect(w + 2 * FRAME - 2 * bevel, h + 2 * FRAME - 2 * bevel, SCREEN.radius + BEZEL + FRAME - bevel), {
    depth: DEPTH - 2 * bevel, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 6, curveSegments: 28,
  });
  // The front of the body sits just behind z = 0, where the HTML screen lies.
  body.translate(0, 0, -DEPTH + bevel - 0.6);
  phone.add(new Mesh(body, metal));
  const front = new Mesh(new ShapeGeometry(roundedRect(w, h, SCREEN.radius + BEZEL), 28), glass);
  front.position.z = -0.3;
  phone.add(front);

  const button = (side, y, length) => {
    const g = new ExtrudeGeometry(roundedRect(length, 11, 5.5), {
      depth: 3, bevelThickness: 1.5, bevelSize: 1, bevelSegments: 3, curveSegments: 8,
    });
    g.rotateZ(Math.PI / 2);
    g.rotateY((side * Math.PI) / 2);
    const mesh = new Mesh(g, metal);
    mesh.position.set(side * (w / 2 + FRAME - 1), y, -DEPTH / 2);
    phone.add(mesh);
  };
  button(1, 130, 104);
  button(-1, 250, 34);
  button(-1, 172, 64);
  button(-1, 92, 64);

  phone.matrixAutoUpdate = false;
  scene.add(phone);
  const camera = new PerspectiveCamera(30, 1, 100, 6000);
  camera.position.z = PERSPECTIVE;

  return {
    resize(width, height) {
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.fov = (2 * Math.atan(height / 2 / PERSPECTIVE) * 180) / Math.PI;
      camera.updateProjectionMatrix();
    },
    render(matrix) {
      phone.matrix = new Matrix4().fromArray(matrix);
      renderer.render(scene, camera);
    },
    dispose() {
      scene.environment.dispose();
      phone.traverse((o) => o.geometry?.dispose());
      metal.dispose();
      glass.dispose();
      renderer.dispose();
    },
  };
}
