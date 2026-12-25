export const NOISE_GLSL = /* glsl */ `
vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x) { return mod289(((x * 34.0) + 1.0) * x); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289(i);
  vec4 p = permute(permute(permute(
      i.z + vec4(0.0, i1.z, i2.z, 1.0))
    + i.y + vec4(0.0, i1.y, i2.y, 1.0))
    + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x;
  p1 *= norm.y;
  p2 *= norm.z;
  p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}
`;

export const ORB_VERTEX = /* glsl */ `
uniform float uTime;
uniform float uEnergy;
uniform float uBass;
uniform float uAmp;

varying vec3 vNormalView;
varying vec3 vViewPos;
varying float vNoise;
varying vec3 vDir;

${NOISE_GLSL}

float fbm(vec3 p) {
  float value = 0.0;
  value += 0.56 * snoise(p);
  value += 0.28 * snoise(p * 2.03 + vec3(17.1, 3.4, 9.2));
  value += 0.15 * snoise(p * 4.07 + vec3(-8.3, 12.7, 4.1));
  return value;
}

float radiusAt(vec3 dir, out float n) {
  float t = uTime * 0.15;
  vec3 p = dir * 1.52 + vec3(0.0, t * 1.7, t * 0.35);
  float flow = fbm(p * 1.32 + vec3(t * 0.55, 0.0, -t * 0.4));
  float swell = 0.5 + 0.5 * sin(dir.y * 5.4 + flow * 3.5 - uTime * 0.72 + dir.x * 1.4);
  n = flow;
  float amp = uAmp + uEnergy * 0.23 + uBass * 0.14;
  float ridge = smoothstep(0.52, 1.0, swell) * 0.115;
  return 1.5 * (1.0 + flow * amp + ridge * (0.55 + uEnergy * 0.55));
}

void main() {
  vec3 dir = normalize(position);
  float n0;
  float r0 = radiusAt(dir, n0);
  vec3 p = dir * r0;

  vec3 helper = abs(dir.y) > 0.92 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
  vec3 t1 = normalize(cross(dir, helper));
  vec3 t2 = normalize(cross(dir, t1));
  float eps = 0.026;
  float na;
  float nb;
  vec3 d1 = normalize(dir + t1 * eps);
  vec3 d2 = normalize(dir + t2 * eps);
  vec3 p1 = d1 * radiusAt(d1, na);
  vec3 p2 = d2 * radiusAt(d2, nb);
  vec3 nrm = normalize(cross(p1 - p, p2 - p));
  if (dot(nrm, dir) < 0.0) nrm = -nrm;

  vNoise = n0;
  vDir = dir;
  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  vViewPos = -mvPosition.xyz;
  vNormalView = normalize(normalMatrix * nrm);
  gl_Position = projectionMatrix * mvPosition;
}
`;

export const ORB_FRAGMENT = /* glsl */ `
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform vec3 uColorC;
uniform vec3 uColorD;
uniform float uTime;
uniform float uEnergy;
uniform float uBass;

varying vec3 vNormalView;
varying vec3 vViewPos;
varying float vNoise;
varying vec3 vDir;

void main() {
  vec3 N = normalize(vNormalView);
  vec3 V = normalize(vViewPos);
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float fresnel = pow(1.0 - ndv, 2.35);
  float fresnelSoft = pow(1.0 - ndv, 1.2);
  float flow = vNoise;

  // Flow bands: saturated pools broken by thin bright seams.
  float phase = flow + N.y * 0.32 + N.x * 0.14 + sin(uTime * 0.16 + flow * 2.2) * 0.05;
  float t = clamp(0.47 + phase * 0.5, 0.0, 1.0);
  vec3 iri = mix(uColorB, uColorA, smoothstep(0.02, 0.46, t));
  iri = mix(iri, uColorD, smoothstep(0.34, 0.62, t) * 0.86);
  iri = mix(iri, uColorC, smoothstep(0.58, 0.86, t));

  // Deep liquid body: dark chrome pools with bands of pigment.
  float pool = smoothstep(-0.58, 0.42, phase);
  vec3 body = mix(vec3(0.008, 0.01, 0.026), iri, 0.05 + 0.68 * pool);
  body *= 0.4 + 0.72 * smoothstep(-0.95, 1.0, N.y * 0.72 - N.x * 0.3 + flow * 0.35);

  // Iridescent veins that follow the flow field.
  float vein = 0.5 + 0.5 * sin(flow * 9.5 + vDir.y * 4.4 + vDir.x * 2.2 + uTime * 0.38);
  vein = pow(vein, 9.0);
  vec3 veinColor = mix(uColorC, uColorD, smoothstep(-0.2, 0.5, flow));
  body += veinColor * vein * (0.58 + uEnergy * 0.38);

  // Soft inner glow and a thin chrome rim that catches the room palette.
  body += mix(uColorB, uColorA, 0.45) * smoothstep(0.25, 0.96, ndv) * (0.04 + 0.1 * pool);
  vec3 rim = mix(uColorA, uColorD, smoothstep(-0.3, 0.7, N.x * 0.6 + N.y * 0.4));
  rim = mix(rim, uColorC, smoothstep(0.25, 0.95, N.y * 0.5 + 0.5) * 0.45);
  body += rim * (fresnel * (1.2 + uEnergy * 0.45) + fresnelSoft * 0.05);

  // Three tight virtual studio lights keep the surface reading as liquid metal.
  vec3 L1 = normalize(vec3(-0.55, 0.82, 0.5));
  vec3 L2 = normalize(vec3(0.75, -0.2, 0.58));
  vec3 L3 = normalize(vec3(0.05, 0.3, 0.95));
  float s1 = pow(max(dot(N, normalize(L1 + V)), 0.0), 150.0);
  float s2 = pow(max(dot(N, normalize(L2 + V)), 0.0), 46.0);
  float s3 = pow(max(dot(N, normalize(L3 + V)), 0.0), 20.0);
  vec3 spec = vec3(1.0) * s1 * 1.85;
  spec += mix(uColorA, vec3(1.0), 0.55) * s2 * 0.58;
  spec += uColorC * s3 * 0.18;

  // Energy pulse.
  body += mix(uColorC, uColorA, 0.45) * uBass * 0.14 * smoothstep(-0.25, 0.8, flow);
  body += uColorA * uEnergy * 0.06;

  vec3 color = body + spec;
  gl_FragColor = vec4(color, 1.0);
}
`;

export const BG_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 1.0, 1.0);
}
`;

export const BG_FRAGMENT = /* glsl */ `
uniform vec2 uFocus;
uniform float uAspect;
uniform float uTime;
uniform float uEnergy;
uniform vec3 uBgInk;
uniform vec3 uBgA;
uniform vec3 uBgB;

varying vec2 vUv;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

void main() {
  vec2 uv = vUv;
  vec3 col = uBgInk;

  // A wide halo that follows the sculpture.
  vec2 p = (uv - uFocus) * vec2(uAspect, 1.0);
  float d = length(p);
  float breathe = 0.82 + 0.18 * sin(uTime * 0.22);
  col += uBgA * 0.42 * exp(-d * 2.15) * (0.7 + 0.3 * uEnergy) * breathe;
  float swirl = 0.5 + 0.5 * sin(p.x * 2.8 + p.y * 1.7 + uTime * 0.1);
  col += uBgB * 0.3 * exp(-d * 1.32) * (0.55 + 0.45 * swirl);

  // Distant pools of colour in opposite corners.
  vec2 q1 = (uv - vec2(0.06 + 0.03 * sin(uTime * 0.1), 0.94)) * vec2(uAspect, 1.0);
  col += uBgB * 0.27 * exp(-length(q1) * 3.0);
  vec2 q2 = (uv - vec2(0.95, 0.1 + 0.04 * cos(uTime * 0.08))) * vec2(uAspect, 1.0);
  col += uBgA * 0.18 * exp(-length(q2) * 3.2);

  // Subtle horizon lift.
  col += uBgB * 0.06 * smoothstep(0.95, 0.15, uv.y);
  col += uBgA * 0.05 * smoothstep(0.0, 0.7, uv.y) * smoothstep(1.0, 0.45, uv.y);

  // Vignette.
  vec2 vc = (uv - 0.5) * vec2(1.06, 1.0);
  float vig = smoothstep(0.95, 0.2, length(vc));
  col *= mix(0.3, 1.0, vig);

  // Dithering to keep the dark gradients silky.
  float dither = (hash21(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) / 255.0;
  col += dither;
  gl_FragColor = vec4(max(col, 0.0), 1.0);
}
`;

export const AURA_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const AURA_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uEnergy;
uniform vec3 uAuraA;
uniform vec3 uAuraB;
varying vec2 vUv;

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;
  float angle = atan(p.y, p.x);
  float swirl = 0.5 + 0.5 * sin(angle * 3.0 + r * 5.2 - uTime * 0.25 + sin(angle * 2.0 + uTime * 0.12) * 1.35);
  vec3 col = mix(uAuraA, uAuraB, swirl);
  float core = exp(-r * r * 3.8) * (0.34 + 0.14 * uEnergy);
  float ring = smoothstep(0.42, 0.64, r) * smoothstep(0.9, 0.68, r) * 0.11;
  float alpha = clamp(core + ring, 0.0, 1.0) * smoothstep(1.0, 0.7, r);
  gl_FragColor = vec4(col * alpha * 0.55, 1.0);
}
`;

export const PARTICLE_VERTEX = /* glsl */ `
uniform float uTime;
uniform float uPointScale;
uniform float uEnergy;
attribute float aSize;
attribute float aPhase;
attribute float aMix;
varying float vMix;
varying float vTwinkle;

void main() {
  vec3 p = position;
  float t = uTime;
  float ang = sin(t * 0.04 + aPhase * 3.0) * 0.045;
  float ca = cos(ang);
  float sa = sin(ang);
  p.xz = mat2(ca, -sa, sa, ca) * p.xz;
  p.y += sin(t * 0.22 + aPhase * 6.2831) * 0.16;

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float twinkle = 0.58 + 0.42 * sin(t * (0.45 + aMix * 1.1) + aPhase * 19.0);
  vTwinkle = twinkle;
  vMix = aMix;
  gl_PointSize = aSize * uPointScale * (1.0 + uEnergy * 0.45) * (7.5 / max(1.5, -mv.z));
}
`;

export const PARTICLE_FRAGMENT = /* glsl */ `
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform vec3 uColorC;
varying float vMix;
varying float vTwinkle;

void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  if (d > 0.5) discard;
  float core = smoothstep(0.5, 0.0, d);
  core = pow(core, 2.3);
  vec3 col = vMix < 0.5
    ? mix(uColorA, uColorB, smoothstep(0.0, 0.5, vMix))
    : mix(uColorB, uColorC, smoothstep(0.5, 1.0, vMix));
  gl_FragColor = vec4(col * core * vTwinkle * 1.25, 1.0);
}
`;
