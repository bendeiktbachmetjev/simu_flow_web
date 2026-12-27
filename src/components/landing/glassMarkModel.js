// The app icon as a glass object in WebGL. The mesh is built by
// tool/build_glass_mark.py. Loaded only when the section comes into view.
import { BufferAttribute, BufferGeometry, Mesh, PerspectiveCamera, Scene, ShaderMaterial, WebGLRenderer } from 'three';
import meshUrl from './glassMark.bin?url';

const VERTEX = /* glsl */ `
  attribute float strand;
  attribute float place;
  attribute float own;
  uniform float lit[5];
  varying vec3 vN;
  varying vec3 vV;
  varying vec3 vP;
  varying float vPlace;
  varying float vLit;
  void main() {
    vec4 eye = modelViewMatrix * vec4(position, 1.0);
    vN = normalize(normalMatrix * normal);
    vV = -eye.xyz;
    vP = position;
    vPlace = place;
    int s = int(strand + 0.5);
    vLit = s == 0 ? lit[0] : s == 1 ? lit[1] : s == 2 ? lit[2] : s == 3 ? lit[3] : lit[4];
    vLit *= own;
    gl_Position = projectionMatrix * eye;
  }
`;

// Colours are written as they look on screen (sRGB). Painted glass: dark cherry core, pale rim, a lamp above, light gathered on the
// side away from the lamp, and a brighter red towards the arrow.
const FRAGMENT = /* glsl */ `
  uniform float time;
  varying vec3 vN;
  varying vec3 vV;
  varying vec3 vP;
  varying float vPlace;
  varying float vLit;
  float band(float v, float from, float to, float soft) {
    return smoothstep(from - soft, from + soft, v) * (1.0 - smoothstep(to - soft, to + soft, v));
  }
  void main() {
    vec3 n = normalize(vN);
    vec3 v = normalize(vV);
    float facing = max(dot(n, v), 0.0);
    float rim = pow(1.0 - facing, 2.6);
    float along = smoothstep(-800.0, 820.0, vP.x);

    vec3 core = mix(vec3(0.4, 0.0, 0.18), vec3(0.6, 0.02, 0.2), smoothstep(0.0, 0.5, along));
    core = mix(core, vec3(0.92, 0.18, 0.24), smoothstep(0.55, 0.86, along));
    vec3 deep = core * mix(1.2, 0.74, facing);

    // Light that went through and gathers below.
    float below = pow(max(dot(n, normalize(vec3(0.15, -0.85, 0.35))), 0.0), 3.0);
    deep += mix(vec3(0.62, 0.05, 0.12), vec3(0.7, 0.3, 0.3), along) * below * 0.7;

    // Smoky, clearer glass where the strands meet.
    float joint = exp(-pow((vP.x - 60.0) / 210.0, 2.0)) * exp(-pow(vP.y / 210.0, 2.0));
    float swirl = 0.5 + 0.5 * sin(vP.x * 0.016 + vP.y * 0.026 + n.x * 3.2 + n.y * 2.0);
    deep = mix(deep, mix(vec3(0.5, 0.2, 0.28), vec3(0.86, 0.72, 0.76), swirl), joint * 0.42);

    // Two lamps seen in the surface.
    vec3 r = reflect(-v, n);
    float lamp = band(r.y, 0.62, 0.93, 0.05) * smoothstep(-0.95, 0.1, r.z + 0.6);
    float strip = band(r.y, -0.62, -0.36, 0.1) * 0.12;
    vec3 color = deep;
    color = mix(color, vec3(1.0, 0.86, 0.9), lamp * 0.5 + strip);
    color = mix(color, mix(vec3(0.86, 0.45, 0.58), vec3(1.0, 0.72, 0.74), along), rim * 0.9);

    // The chosen strand glows, and light runs from it to the arrow.
    float glow = vLit * (1.0 - smoothstep(0.4, 0.74, vPlace));
    color += vec3(0.42, 0.1, 0.14) * glow * (0.55 + 0.45 * facing);
    float run = fract(time * 0.32) * 1.5 - 0.2;
    float pulse = exp(-pow((vPlace - run) / 0.09, 2.0)) * vLit;
    // It comes out of the joint gradually: a hard start here shows as a line across the glass.
    float tip = exp(-pow((vP.x - mix(-100.0, 1500.0, run - 0.45)) / 170.0, 2.0)) * smoothstep(0.45, 0.6, run) * smoothstep(-60.0, 460.0, vP.x);
    color += vec3(1.0, 0.45, 0.5) * (pulse * (1.0 - smoothstep(0.5, 0.78, vPlace)) + tip * 0.6) * (0.25 + 0.6 * facing);

    gl_FragColor = vec4(color, 1.0);
  }
`;

const EYE = 5200;

export async function createGlassMark(canvas) {
  const data = await (await fetch(meshUrl)).arrayBuffer();
  const [vertices, indices] = new Uint32Array(data, 0, 2);
  let at = 8;
  const take = (Type, count) => {
    at += at % Type.BYTES_PER_ELEMENT;
    const part = new Type(data, at, count);
    at += part.byteLength;
    return part;
  };
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(Float32Array.from(take(Int16Array, vertices * 3)), 3));
  geometry.setAttribute('normal', new BufferAttribute(Float32Array.from(take(Int8Array, vertices * 3), (v) => v / 127), 3));
  geometry.setAttribute('strand', new BufferAttribute(Float32Array.from(take(Uint8Array, vertices)), 1));
  geometry.setAttribute('place', new BufferAttribute(Float32Array.from(take(Uint8Array, vertices), (v) => v / 255), 1));
  geometry.setAttribute('own', new BufferAttribute(Float32Array.from(take(Uint8Array, vertices), (v) => v / 255), 1));
  geometry.setIndex(new BufferAttribute(take(Uint16Array, indices), 1));

  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: { lit: { value: [0, 0, 0, 0, 0] }, time: { value: 0 } },
  });
  const mark = new Mesh(geometry, material);
  const scene = new Scene();
  scene.add(mark);
  const camera = new PerspectiveCamera(20, 1, 1000, 9000);
  camera.position.z = EYE;

  return {
    resize(width, height) {
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      // The mark is 1760 x 1210; keep all of it in view with some air.
      const tall = Math.max(1400, 1960 / camera.aspect);
      camera.fov = (2 * Math.atan(tall / 2 / EYE) * 180) / Math.PI;
      camera.updateProjectionMatrix();
    },
    render({ rx, ry, lit, time }) {
      mark.rotation.set(rx, ry, 0);
      material.uniforms.lit.value = lit;
      material.uniforms.time.value = time;
      renderer.render(scene, camera);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      renderer.dispose();
    },
  };
}
