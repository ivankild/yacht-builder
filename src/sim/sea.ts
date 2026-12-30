import * as THREE from 'three';
import type { SeaTrial } from '../domain/seatrial';
import { WAVES } from '../domain/waves';

export const SUN = new THREE.Vector3(-0.55, 0.62, -0.45).normalize();

const SKY = /* glsl */ `
uniform vec3 uSun;
uniform float uStorm;
vec3 skyColour(vec3 dir) {
  float h = clamp(dir.y, 0.0, 1.0);
  vec3 low = mix(vec3(0.66, 0.77, 0.82), vec3(0.40, 0.45, 0.48), uStorm);
  vec3 high = mix(vec3(0.13, 0.33, 0.58), vec3(0.15, 0.18, 0.21), uStorm);
  vec3 c = mix(low, high, pow(h, 0.55));
  float s = max(dot(dir, uSun), 0.0);
  return c + (1.0 - 0.85 * uStorm) * vec3(1.0, 0.88, 0.68) * (0.18 * pow(s, 12.0) + 0.5 * pow(s, 260.0));
}`;

/** Same surface as elevation() in domain/waves.ts; x east, y north, metres from the boat. */
const SURFACE = /* glsl */ `
#define WAVES ${WAVES}
uniform vec4 uWave[WAVES];   // amplitude, wave number, east, north
uniform float uPhase[WAVES];
/** Height, slope east, slope north, downward crest acceleration in g. Waves finer than the sampling distance fade out. */
vec4 surface(vec2 p, float sampling) {
  vec4 r = vec4(0.0);
  for (int i = 0; i < WAVES; i++) {
    vec4 w = uWave[i];
    float a = w.x * smoothstep(2.0, 6.0, 6.2832 / (w.y * max(sampling, 1e-3)));
    if (a < 1e-4) continue;
    float t = uPhase[i] + w.y * dot(w.zw, p);
    float e = 0.5 * a * w.y;
    r.x += a * (cos(t) + e * cos(2.0 * t));
    float s = -a * w.y * (sin(t) + 2.0 * e * sin(2.0 * t));
    r.yz += s * w.zw;
    r.w += a * w.y * cos(t);
  }
  return r;
}`;

const VERTEX = /* glsl */ `
${SURFACE}
varying vec3 vWorld;
void main() {
  vec3 p = position;
  p.y = surface(vec2(p.x, -p.z), length(p.xz) * 0.045).x;
  vWorld = p;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const FRAGMENT = /* glsl */ `
${SKY}
${SURFACE}
uniform vec2 uTravel;
uniform vec2 uHeading;
uniform vec4 uHull;     // length, beam, stem ahead of centre, speed
uniform float uWind;
uniform vec2 uWindTo;
uniform float uTime;
varying vec3 vWorld;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { return 0.55 * noise(p) + 0.3 * noise(p * 2.3 + 7.1) + 0.15 * noise(p * 5.1 + 3.7); }

void main() {
  vec2 p = vec2(vWorld.x, -vWorld.z);
  vec3 toEye = cameraPosition - vWorld;
  float dist = length(toEye);
  toEye /= dist;
  vec4 s = surface(p, dist * 0.004);
  vec2 ground = p + uTravel;

  // Wind ripples, too short for the wave train.
  vec2 drift = ground - uWindTo * uTime * 0.9;
  float ruffle = (0.05 + 0.011 * uWind) * exp(-dist / 160.0);
  vec2 tilt = vec2(0.0);
  for (int i = 0; i < 2; i++) {
    float k = i == 0 ? 0.9 : 2.7;
    float n0 = noise(drift * k);
    tilt += vec2(noise(drift * k + vec2(0.35, 0.0)) - n0, noise(drift * k + vec2(0.0, 0.35)) - n0);
  }
  vec2 slope = s.yz + tilt * ruffle * 5.0;
  vec3 n = normalize(vec3(-slope.x, 1.0, slope.y));

  float facing = max(dot(n, toEye), 0.0);
  float fresnel = 0.02 + 0.98 * pow(1.0 - facing, 5.0);
  vec3 bounce = reflect(-toEye, n);
  bounce.y = abs(bounce.y);
  vec3 sky = skyColour(normalize(bounce));
  vec3 deep = mix(vec3(0.008, 0.075, 0.105), vec3(0.02, 0.055, 0.065), uStorm);
  vec3 lit = mix(vec3(0.03, 0.24, 0.25), vec3(0.05, 0.14, 0.14), uStorm);
  // Light shines through steep crests.
  float thin = clamp(s.w * 1.7 + 0.25, 0.0, 1.0);
  vec3 body = mix(deep, lit, thin * 0.75) * (0.65 + 0.5 * max(dot(n, uSun), 0.0));
  vec3 colour = mix(body, sky, min(fresnel, 0.75));
  float glint = pow(max(dot(normalize(uSun + toEye), n), 0.0), 220.0);
  colour += (1.0 - uStorm) * vec3(1.0, 0.93, 0.8) * glint * 1.4;

  // Foam: breaking crests, wind-blown caps, bow wave and wake.
  float web = fbm(ground * 1.6 + 0.4 * tilt);
  float grain = fbm(ground * 4.5);
  float foam = smoothstep(0.26, 0.42, s.w + 0.12 * (web - 0.5)) * smoothstep(0.25, 0.6, web + 0.25);
  float caps = smoothstep(11.0, 45.0, uWind);
  foam = max(foam, caps * smoothstep(0.78 - 0.16 * caps, 0.9, web) * smoothstep(0.0, 0.16, s.w) * 0.8);
  float along = dot(p, uHeading);
  float across = abs(dot(p, vec2(uHeading.y, -uHeading.x)));
  float stern = uHull.z - uHull.x;
  float pace = clamp(uHull.w / 4.0, 0.0, 1.6);
  float x = clamp((along - stern) / uHull.x, 0.0, 1.0);
  float side = across - 0.46 * uHull.y * sqrt(max(1.0 - pow(max(2.0 * x - 0.9, 0.0) / 1.1, 2.0), 0.0));
  float skirt = along > stern - 0.2 && along < uHull.z ? exp(-max(side, 0.0) * 3.2 / (0.5 + 0.08 * uHull.x * x)) : 0.0;
  foam = max(foam, skirt * pace * smoothstep(0.35, 0.75, grain + 0.3 * x) * 0.9);
  float behind = stern - along;
  if (behind > 0.0) {
    float width = 0.36 * uHull.y + 0.09 * behind;
    float wake = smoothstep(width, width * 0.5, across) * exp(-behind / (3.0 + 9.0 * max(uHull.w, 0.0)));
    foam = max(foam, wake * min(pace, 1.0) * smoothstep(0.3, 0.75, grain + 0.18));
  }
  colour = mix(colour, mix(vec3(0.86, 0.91, 0.92), vec3(0.6, 0.65, 0.67), uStorm), clamp(foam, 0.0, 0.93));

  float haze = 1.0 - exp(-pow(dist / mix(900.0, 480.0, uStorm), 2.0));
  colour = mix(colour, skyColour(normalize(vec3(-toEye.x, 0.0, -toEye.z))), haze);
  gl_FragColor = vec4(colour, 1.0);
  #include <colorspace_fragment>
}`;

/** Sea surface and sky. The boat stays at the origin; the water moves past it. */
export class Sea {
  readonly group = new THREE.Group();
  private readonly uniforms = {
    uSun: { value: SUN },
    uStorm: { value: 0 },
    uWave: { value: Array.from({ length: WAVES }, () => new THREE.Vector4()) },
    uPhase: { value: new Array<number>(WAVES).fill(0) },
    uTravel: { value: new THREE.Vector2() },
    uHeading: { value: new THREE.Vector2(0, 1) },
    uHull: { value: new THREE.Vector4() },
    uWind: { value: 0 },
    uWindTo: { value: new THREE.Vector2() },
    uTime: { value: 0 },
  };

  constructor(private readonly loa: number, private readonly beam: number, private readonly xcg: number) {
    // Rings grow with distance: fine water at the boat, coarse at the horizon.
    const RINGS = 230;
    const SPOKES = 180;
    const pos: number[] = [0, 0, 0];
    const index: number[] = [];
    for (let j = 1; j <= RINGS; j++) {
      const r = 5 * (Math.exp((j / RINGS) * Math.log(1 + 2400 / 5)) - 1);
      for (let i = 0; i < SPOKES; i++) {
        const a = (i / SPOKES) * 2 * Math.PI;
        pos.push(r * Math.cos(a), 0, r * Math.sin(a));
        const next = (i + 1) % SPOKES;
        const b = 1 + (j - 1) * SPOKES;
        if (j === 1) index.push(0, b + next, b + i);
        else index.push(b - SPOKES + i, b - SPOKES + next, b + i, b + i, b - SPOKES + next, b + next);
      }
    }
    const water = new THREE.BufferGeometry();
    water.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    water.setIndex(index);
    const mesh = new THREE.Mesh(water, new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, side: THREE.DoubleSide }));
    mesh.frustumCulled = false;
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(2600, 32, 24),
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        side: THREE.BackSide,
        depthWrite: false,
        vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `${SKY}\nvarying vec3 vDir; void main() { gl_FragColor = vec4(skyColour(normalize(vDir)), 1.0);\n#include <colorspace_fragment>\n}`,
      }),
    );
    dome.renderOrder = -1;
    this.group.add(mesh, dome);
  }

  update(sim: SeaTrial, windKn: number, windTo: { east: number; north: number }, time: number, dt: number) {
    const u = this.uniforms;
    sim.waves.forEach((w, i) => {
      u.uWave.value[i].set(w.amplitude, w.k, w.east, w.north);
      u.uPhase.value[i] = w.phase;
    });
    u.uTravel.value.set(sim.east, sim.north);
    u.uHeading.value.set(Math.sin(sim.course), Math.cos(sim.course));
    u.uHull.value.set(this.loa, this.beam, this.xcg, sim.u);
    u.uWind.value += (windKn - u.uWind.value) * Math.min(1, dt);
    u.uWindTo.value.set(windTo.east, windTo.north);
    u.uStorm.value = THREE.MathUtils.smoothstep(u.uWind.value, 15, 48);
    u.uTime.value = time;
  }

  get storm() {
    return this.uniforms.uStorm.value;
  }

  dispose() {
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
  }
}
