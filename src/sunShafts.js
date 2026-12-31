import * as THREE from 'three';

/**
 * Volumetric sunlight: the lit air behind each window pane.
 *
 * A pane swept along the sun's direction is a slanted box, so how much of it a
 * view ray crosses can be worked out exactly instead of being ray-marched. That
 * keeps it to one draw call and a few sums per pixel, cheap enough for a Quest.
 * Each beam is cut into slices along its length, so furniture standing in the
 * light hides only the air behind it.
 */
const SLICES = 6;
const MOTES = 110;
const HAZE = 0.21;
const PER_WINDOW = 4; // panes `panesOf` makes of one window

/**
 * @param panes  { x, y, z, width, height } middle of each pane, in the group's space
 * @param normal direction the windows face into the room
 * @param sun    direction the sunlight travels
 */
export function sunShafts(panes, normal, sun, color = 0xffe3b8) {
  const group = new THREE.Group();
  const up = new THREE.Vector3(0, 1, 0);
  const side = normal.clone().cross(up).normalize();
  // Scaled so that one unit along the beam is one metre into the room
  const beam = sun.clone().divideScalar(sun.dot(normal));
  const drop = -beam.y;

  const p = new THREE.Vector3();
  const beams = panes.map(pane => ({ pane, reach: (pane.y + pane.height / 2) / drop }));

  const cube = new THREE.BoxGeometry(1, 1, 1);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = cube.index;
  geometry.setAttribute('position', cube.attributes.position);
  const slot = items => new THREE.InstancedBufferAttribute(new Float32Array(panes.length * SLICES * items), items);
  const at = slot(3), size = slot(2), span = slot(3);
  geometry.setAttribute('at', at);
  geometry.setAttribute('size', size);
  geometry.setAttribute('span', span);
  // One beam for a whole window: a quarter of the layers, for a headset
  const whole = [];
  for (let i = 0; i < beams.length; i += PER_WINDOW) {
    const set = panes.slice(i, i + PER_WINDOW);
    const range = (at, half) => [Math.min(...set.map(q => at(q) - half(q))), Math.max(...set.map(q => at(q) + half(q)))];
    const [low, high] = range(q => q.y, q => q.height / 2);
    const [left, right] = range(q => side.x * q.x + side.z * q.z, q => q.width / 2);
    const middle = axis => set.reduce((sum, q) => sum + q[axis], 0) / set.length;
    const pane = { x: middle('x'), y: (low + high) / 2, z: middle('z'), width: right - left, height: high - low };
    whole.push({ pane, reach: high / drop });
  }
  const cut = (list, slices) => {
    let n = 0;
    list.forEach(({ pane, reach }) => {
      for (let i = 0; i < slices; i++, n++) {
        at.setXYZ(n, pane.x, pane.y, pane.z);
        size.setXY(n, pane.width / 2, pane.height / 2);
        span.setXYZ(n, (reach * i) / slices, (reach * (i + 1)) / slices, reach);
      }
    });
    at.needsUpdate = size.needsUpdate = span.needsUpdate = true;
    geometry.instanceCount = n;
  };
  cut(beams, SLICES);

  const uniforms = {
    beam: { value: beam }, side: { value: side }, normal0: { value: normal.clone() },
    color: { value: new THREE.Color(color) }, haze: { value: HAZE }, time: { value: 0 }
  };
  const air = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute vec3 at; attribute vec2 size; attribute vec3 span;
      uniform vec3 beam, side;
      varying vec3 vWorld; varying vec3 vAt; varying vec2 vSize; varying vec3 vSpan;
      void main() {
        vec3 q = position + 0.5;
        vec3 w = at + beam * mix(span.x, span.y, q.x) + vec3(0.0, position.y * 2.0 * size.y, 0.0) + side * position.z * 2.0 * size.x;
        vWorld = (modelMatrix * vec4(w, 1.0)).xyz;
        vAt = at; vSize = size; vSpan = span;
        gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 beam, side, normal0, color; uniform float haze;
      varying vec3 vWorld; varying vec3 vAt; varying vec2 vSize; varying vec3 vSpan;
      // Straighten the slanted beam into an upright box
      vec3 straighten(vec3 v) {
        float s = dot(v, normal0);
        vec3 q = v - beam * s;
        return vec3(s, q.y, dot(q, side));
      }
      void main() {
        vec3 ray = vWorld - cameraPosition;
        float far = length(ray);
        ray /= far;
        vec3 o = straighten(cameraPosition - vAt), d = straighten(ray);
        d += vec3(equal(d, vec3(0.0))) * 1e-5;
        vec3 lo = vec3(vSpan.x, -vSize.y, -vSize.x), hi = vec3(vSpan.y, vSize.y, vSize.x);
        vec3 a = (lo - o) / d, b = (hi - o) / d;
        vec3 n = min(a, b), f = max(a, b);
        float t0 = max(max(n.x, n.y), max(n.z, 0.0)), t1 = min(f.x, min(f.y, f.z));
        // Stop at the floor
        if (ray.y < 0.0) t1 = min(t1, -cameraPosition.y / ray.y);
        float through = max(t1 - t0, 0.0);
        float s = (o + d * (t0 + t1) * 0.5).x / vSpan.z;
        // Dust scatters forward: the beam is brightest when looking toward the sun
        float facing = 0.62 + 0.3 * pow(max(dot(ray, -normalize(beam)), 0.0), 3.0);
        float light = through * haze * facing * (1.0 - 0.75 * clamp(s, 0.0, 1.0));
        float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
        gl_FragColor = vec4(color * light + grain / 255.0, 1.0);
      }`
  }));
  air.renderOrder = 4;

  // Dust drifting through the light
  const seeds = [], origin = [], reachOf = [];
  for (let i = 0; i < MOTES; i++) {
    const { pane, reach } = beams[i % beams.length];
    p.set(pane.x, pane.y + (Math.random() - 0.5) * pane.height, pane.z).addScaledVector(side, (Math.random() - 0.5) * pane.width);
    origin.push(p.x, p.y, p.z);
    reachOf.push(Math.min(reach, p.y / drop));
    seeds.push(Math.random());
  }
  const dots = new THREE.BufferGeometry();
  dots.setAttribute('position', new THREE.Float32BufferAttribute(origin, 3));
  dots.setAttribute('reach', new THREE.Float32BufferAttribute(reachOf, 1));
  dots.setAttribute('seed', new THREE.Float32BufferAttribute(seeds, 1));
  const dust = new THREE.Points(dots, new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute float reach, seed; uniform float time; uniform vec3 beam; varying float vShine;
      void main() {
        float s = fract(seed * 7.31 + time * 0.006 * (0.5 + seed));
        vec3 w = position + beam * s * reach;
        w += vec3(sin(time * 0.21 + seed * 40.0), sin(time * 0.17 + seed * 90.0), cos(time * 0.19 + seed * 60.0)) * 0.05;
        vShine = sin(s * 3.1416) * (0.35 + 0.65 * abs(sin(time * 0.6 + seed * 50.0)));
        vec4 mv = modelViewMatrix * vec4(w, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(9.0 / -mv.z, 1.0, 4.0);
      }`,
    fragmentShader: `
      uniform vec3 color; varying float vShine;
      void main() {
        float a = smoothstep(0.5, 0.1, length(gl_PointCoord - 0.5)) * vShine * 0.4;
        gl_FragColor = vec4(color * a, 1.0);
      }`
  }));
  dust.renderOrder = 5;

  [air, dust].forEach(o => {
    o.frustumCulled = false;
    o.raycast = () => {};
    o.userData.noShadow = true;
    group.add(o);
  });
  /** Whole windows and no dust in a headset, where every overlapping layer costs. */
  group.userData.setQuality = high => {
    cut(high ? beams : whole, high ? SLICES : 2);
    group.userData.strength(1);
    dust.visible = high;
  };
  /** 1 is full sunlight in the air, 0 none. */
  group.userData.strength = s => {
    uniforms.haze.value = HAZE * s;
    group.visible = s > 0;
  };
  group.userData.tick = time => { uniforms.time.value = time % 10000; };
  return group;
}

/** Split a window into the panes left between its bars. */
export function panesOf(x, y, z, width, height, axis, transom = 0.18) {
  const bar = 0.06;
  const cut = height * transom;
  const rows = [[-height / 2, cut], [cut, height / 2]];
  return rows.flatMap(([low, high]) => [-1, 1].map(s => {
    const across = s * width / 4;
    return {
      x: x + (axis === 'x' ? across : 0), y: y + (low + high) / 2, z: z + (axis === 'z' ? across : 0),
      width: width / 2 - bar, height: high - low - bar
    };
  }));
}
