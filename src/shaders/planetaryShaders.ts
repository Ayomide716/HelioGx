import * as THREE from 'three';
import type { AtmosphereConfig, CloudConfig } from '../types.ts';

const FAST_SOLAR_NOISE_GLSL = /* glsl */ `
float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float vnoise3(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = hash31(i + vec3(0.0, 0.0, 0.0));
  float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash31(i + vec3(1.0, 1.0, 1.0));
  float nx00 = mix(n000, n100, f.x);
  float nx10 = mix(n010, n110, f.x);
  float nx01 = mix(n001, n101, f.x);
  float nx11 = mix(n011, n111, f.x);
  return mix(mix(nx00, nx10, f.y), mix(nx01, nx11, f.y), f.z);
}

float vfbm2(vec3 p) {
  return 0.62 * vnoise3(p) + 0.38 * vnoise3(p * 2.13 + 7.1);
}

float ridgeGranules(vec3 p) {
  float a = abs(vnoise3(p) - 0.5) * 2.0;
  float b = abs(vnoise3(p * 2.35 + 4.7) - 0.5) * 2.0;
  return 1.0 - clamp(a * 0.65 + b * 0.35, 0.0, 1.0);
}
`;

export function createSunSurfaceMaterial(diffuseMap: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uMap: { value: diffuseMap },
      uSpectrum: { value: 0 }, // 0=Visible, 1=304A, 2=171A, 3=Magnetogram
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormalDir;
      varying vec3 vViewDir;
      varying vec3 vLocalDir;

      void main() {
        vUv = uv;
        vec3 dir = normalize(position);
        vLocalDir = dir;

        // Subtle animated convective plasma boil along the radial limb
        float waveA = sin(dir.x * 18.0 + uTime * 2.2) * cos(dir.y * 16.0 - uTime * 1.7);
        float waveB = sin((dir.z + dir.y) * 27.0 + uTime * 3.1);
        float boil = (waveA * 0.6 + waveB * 0.4) * 0.0068;
        vec3 displaced = position + normal * boil;

        vec4 worldPos = modelMatrix * vec4(displaced, 1.0);
        vNormalDir = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform sampler2D uMap;
      uniform float uSpectrum;
      varying vec2 vUv;
      varying vec3 vNormalDir;
      varying vec3 vViewDir;
      varying vec3 vLocalDir;

      ${FAST_SOLAR_NOISE_GLSL}

      vec3 rotateYVec(vec3 v, float ang) {
        float s = sin(ang);
        float c = cos(ang);
        return vec3(v.x * c + v.z * s, v.y, -v.x * s + v.z * c);
      }

      void main() {
        vec3 dir = normalize(vLocalDir);
        float lat = dir.y; // [-1, 1] solar latitude sin
        float t = uTime;

        // Equatorial differential rotation: equator spins ~32% faster than poles
        float diffRate = 1.0 - 0.34 * lat * lat;
        float diffAng = (diffRate - 0.85) * t * 0.06;
        vec3 rotDir = rotateYVec(dir, diffAng);

        // Multi-scale convection granules + turbulent plasma drift
        float macroCell = vfbm2(rotDir * 5.6 + vec3(t * 0.045, -t * 0.03, t * 0.025));
        float gran = ridgeGranules(rotDir * 24.0 + vec3(-t * 0.09, t * 0.07, macroCell * 1.2));
        float fineGran = ridgeGranules(rotDir * 54.0 + vec3(t * 0.14, -t * 0.11, gran * 1.1));
        float granules = clamp(gran * 0.62 + fineGran * 0.38, 0.0, 1.0);

        // Realistic compact sunspot pores clustered in +/- 12-30 deg active belts (never giant continents)
        float activeBelt = exp(-pow((abs(lat) - 0.31) / 0.15, 2.0));
        float regionGate = smoothstep(0.58, 0.78, vnoise3(rotDir * 4.2 + vec3(1.3, 2.7, t * 0.008)));
        float poreNoise = vfbm2(rotDir * 26.0 + vec3(0.0, 3.1, t * 0.015));
        float spotMask = smoothstep(0.76, 0.85, poreNoise) * activeBelt * regionGate;
        float umbraMask = smoothstep(0.82, 0.89, poreNoise) * activeBelt * regionGate;
        float faculae = smoothstep(0.60, 0.74, poreNoise) * activeBelt * regionGate * (1.0 - spotMask);

        vec2 warpedUv = vUv + vec2(diffAng * 0.15915 + (macroCell - 0.5) * 0.012, (gran - 0.5) * 0.006);
        vec3 texCol = texture2D(uMap, warpedUv).rgb;

        float ndotv = clamp(dot(normalize(vNormalDir), normalize(vViewDir)), 0.0, 1.0);
        // Physical Eddington solar limb darkening + razor-thin crimson H-alpha chromosphere rim
        float limbDark = pow(ndotv, 0.46);
        float chromoRim = pow(1.0 - ndotv, 5.2);

        vec3 finalCol = vec3(1.0);

        if (uSpectrum < 0.5) {
          // 0: Visible Photosphere — blazing fiery solar gold-orange core to deep amber limb
          vec3 laneDark = vec3(0.82, 0.24, 0.02);
          vec3 cellMid = vec3(1.12, 0.56, 0.09);
          vec3 cellHot = vec3(1.42, 1.05, 0.46);
          vec3 umbraCol = vec3(0.12, 0.025, 0.005);
          vec3 penumbraCol = vec3(0.48, 0.14, 0.02);

          vec3 cellCol = mix(laneDark, cellHot, smoothstep(0.18, 0.9, granules));
          vec3 texWarm = texCol * vec3(1.25, 0.78, 0.36);
          vec3 base = mix(texWarm, cellCol, 0.58);
          base = mix(base, cellMid, 0.22 * (1.0 - limbDark));
          base = mix(base, penumbraCol, spotMask * 0.78);
          base = mix(base, umbraCol, umbraMask * 0.92);
          base += vec3(1.4, 1.15, 0.72) * faculae * (0.35 + 0.55 * (1.0 - limbDark));
          base *= 0.42 + 0.82 * limbDark;
          base += vec3(1.2, 0.2, 0.03) * chromoRim * 0.9;
          finalCol = base;
        } else if (uSpectrum < 1.5) {
          // 1: SDO AIA 304 A (He II, ~50,000 K Crimson Chromosphere)
          float network = pow(granules, 1.35);
          vec3 deepRed = vec3(0.24, 0.015, 0.005);
          vec3 crimson = vec3(0.98, 0.14, 0.03);
          vec3 plasmaFlare = vec3(1.45, 0.58, 0.16);
          vec3 base = mix(deepRed, crimson, smoothstep(0.25, 0.8, network * 0.75 + macroCell * 0.45));
          base = mix(base, plasmaFlare, clamp(faculae * 1.1 + spotMask * 0.8, 0.0, 1.0));
          base *= 0.52 + 0.65 * limbDark;
          base += vec3(1.3, 0.2, 0.08) * chromoRim * 1.1;
          finalCol = base;
        } else if (uSpectrum < 2.5) {
          // 2: SDO AIA 171 A (Fe IX, ~600,000 K Golden-Cyan EUV Corona)
          float euvLoops = ridgeGranules(rotDir * 11.0 + vec3(t * 0.05, -t * 0.06, poreNoise * 1.8));
          vec3 darkIron = vec3(0.14, 0.07, 0.02);
          vec3 euvGold = vec3(1.08, 0.64, 0.12);
          vec3 euvCyanHot = vec3(1.25, 1.32, 1.15);
          vec3 base = mix(darkIron, euvGold, smoothstep(0.2, 0.82, macroCell * 0.55 + euvLoops * 0.55));
          base = mix(base, euvCyanHot, clamp(faculae * 1.2 + spotMask * 0.85, 0.0, 1.0));
          base *= 0.55 + 0.62 * limbDark;
          base += vec3(1.15, 0.72, 0.22) * chromoRim * 1.15;
          finalCol = base;
        } else {
          // 3: SDO HMI Magnetogram (Magnetic Flux Polarity: White = North+, Black = South-)
          float polWave = vfbm2(rotDir * 14.0 + vec3(2.4, -1.7, t * 0.015));
          float bipole = (poreNoise - 0.5) * 2.2 + (polWave - 0.5) * 1.5;
          float polarity = smoothstep(-0.32, 0.32, bipole);
          float strength = smoothstep(0.1, 0.45, abs(bipole)) * (0.25 + 0.75 * activeBelt * (0.3 + 0.7 * regionGate));
          vec3 neutralGrey = vec3(0.46 + (granules - 0.5) * 0.12);
          vec3 polColor = mix(vec3(0.03, 0.04, 0.06), vec3(1.18, 1.2, 1.24), polarity);
          vec3 base = mix(neutralGrey, polColor, strength);
          base *= 0.68 + 0.35 * limbDark;
          base += vec3(0.2, 0.65, 0.95) * chromoRim * 0.55;
          finalCol = base;
        }

        gl_FragColor = vec4(finalCol, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    toneMapped: true,
  });
}

export function createSunCoronaMaterial(
  sunRadius = 3.4,
  coronaRadius = 3.4 * 1.85
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSunCenter: { value: new THREE.Vector3(0, 0, 0) },
      uSunRadius: { value: sunRadius },
      uCoronaRadius: { value: coronaRadius },
      uSpectrum: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;

      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunCenter;
      uniform float uSunRadius;
      uniform float uCoronaRadius;
      uniform float uSpectrum;
      varying vec3 vWorldPos;

      ${FAST_SOLAR_NOISE_GLSL}

      void main() {
        vec3 ro = cameraPosition - uSunCenter;
        vec3 rd = normalize(vWorldPos - cameraPosition);

        float tClosest = dot(-ro, rd);
        float b2 = max(0.0, dot(ro, ro) - tClosest * tClosest);
        float b = sqrt(b2);
        if (b >= uCoronaRadius) discard;

        // Exact chord through volumetric corona sphere
        float halfChord = sqrt(max(0.0, uCoronaRadius * uCoronaRadius - b2));
        float tNear = max(0.0, tClosest - halfChord);
        float tFar = tClosest + halfChord;
        if (tFar <= tNear) discard;

        if (b < uSunRadius) {
          float sunHalf = sqrt(max(0.0, uSunRadius * uSunRadius - b2));
          float tSun = tClosest - sunHalf;
          if (tSun > 0.0) {
            tFar = min(tFar, tSun);
          }
        }

        float span = max(0.0001, tFar - tNear);
        float radialRange = max(0.0001, uCoronaRadius - uSunRadius);

        vec3 accum = vec3(0.0);
        float totalDensity = 0.0;

        // 4 fast analytical volumetric steps along the ray chord
        for (int i = 0; i < 4; i++) {
          float fi = (float(i) + 0.5) * 0.25;
          vec3 p = ro + rd * (tNear + span * fi);
          float r = length(p);
          float h = clamp((r - uSunRadius) / radialRange, 0.0, 1.0);
          vec3 dir = p / max(r, 1e-5);

          float lat = abs(dir.y);
          float eqBias = 1.0 - smoothstep(0.15, 0.92, lat) * 0.45;
          float angle = atan(dir.z, dir.x);
          float streamer = 0.65 + 0.45 * vnoise3(vec3(cos(angle) * 3.8, dir.y * 4.5, sin(angle) * 3.8 + uTime * 0.16));
          float spicules = exp(-h * 20.0) * (0.65 + 0.55 * vnoise3(dir * 28.0 - vec3(uTime * 0.45)));

          float radialDecay = exp(-h * 5.6) * (1.0 - smoothstep(0.45, 0.96, h));
          float stepD = (radialDecay * eqBias * streamer + spicules * 0.52) * 0.28;

          vec3 colInner = vec3(1.0, 0.78, 0.34);
          vec3 colOuter = vec3(0.95, 0.28, 0.03);
          vec3 spiculeCol = vec3(1.0, 0.2, 0.06);
          if (uSpectrum > 0.5 && uSpectrum < 1.5) {
            colInner = vec3(1.0, 0.35, 0.12);
            colOuter = vec3(0.85, 0.08, 0.03);
            spiculeCol = vec3(1.0, 0.14, 0.12);
          } else if (uSpectrum >= 1.5 && uSpectrum < 2.5) {
            colInner = vec3(0.95, 0.92, 0.62);
            colOuter = vec3(0.28, 0.72, 0.95);
            spiculeCol = vec3(1.0, 0.74, 0.22);
          } else if (uSpectrum >= 2.5) {
            colInner = vec3(0.45, 0.68, 0.92);
            colOuter = vec3(0.18, 0.3, 0.52);
            spiculeCol = vec3(0.75, 0.85, 1.0);
          }

          vec3 stepCol = mix(colInner, colOuter, smoothstep(0.05, 0.62, h));
          stepCol = mix(stepCol, spiculeCol, clamp(spicules * 0.9, 0.0, 0.75));
          accum += stepCol * stepD;
          totalDensity += stepD;
        }

        // Exponential feathering well inside uCoronaRadius eliminates any spherical outer bubble edge
        float rNorm = clamp((b - uSunRadius) / radialRange, 0.0, 1.0);
        float outerFeather = pow(1.0 - rNorm, 3.2) * (1.0 - smoothstep(0.65, 0.98, rNorm));
        float alpha = clamp(totalDensity * outerFeather * 1.15, 0.0, 0.84);
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(accum * outerFeather * 1.12, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
}

export function createAtmosphereMaterial(
  config: AtmosphereConfig,
  planetRadius = 1.0
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uSunPos: { value: new THREE.Vector3(0, 0, 0) },
      uPlanetCenter: { value: new THREE.Vector3(0, 0, 0) },
      uPlanetRadius: { value: planetRadius },
      uAtmoRadius: { value: planetRadius * config.scale },
      uColor: { value: new THREE.Color(config.color) },
      uSunsetColor: { value: new THREE.Color(config.sunsetColor || config.color) },
      uIntensity: { value: config.intensity },
      uPower: { value: config.power },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;

      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunPos;
      uniform vec3 uPlanetCenter;
      uniform float uPlanetRadius;
      uniform float uAtmoRadius;
      uniform vec3 uColor;
      uniform vec3 uSunsetColor;
      uniform float uIntensity;
      uniform float uPower;
      varying vec3 vWorldPos;

      void main() {
        vec3 ro = cameraPosition - uPlanetCenter;
        vec3 rd = normalize(vWorldPos - cameraPosition);
        float camDist = length(ro);

        // Closest approach of view ray to planet center (exact optical limb tangent)
        float tClosest = dot(-ro, rd);
        float b2 = max(0.0, dot(ro, ro) - tClosest * tClosest);
        float b = sqrt(b2);

        float shellThickness = max(0.0001, uAtmoRadius - uPlanetRadius);
        float hNorm = clamp((b - uPlanetRadius) / shellThickness, 0.0, 1.0);

        // Smooth exponential decay from planet limb (1.0) down to 0.0 at outer boundary
        float limbFade = pow(1.0 - hNorm, max(1.6, uPower * 0.72));
        // Prevent any shell popping when camera dives very close to atmosphere
        float proximityFade = smoothstep(uAtmoRadius * 0.98, uAtmoRadius * 1.24, camDist);

        vec3 limbPos = ro + rd * tClosest;
        vec3 N = normalize(limbPos + vec3(1e-6));
        vec3 L = normalize(uSunPos - (uPlanetCenter + limbPos));

        float sunDot = dot(N, L);
        float dayFactor = smoothstep(-0.24, 0.45, sunDot);
        float twilight = exp(-pow((sunDot + 0.02) / 0.24, 2.0));

        vec3 scatterCol = mix(uColor, uSunsetColor, twilight * 0.58);
        float alpha = limbFade * proximityFade * (0.03 + 0.97 * dayFactor) * uIntensity * 0.72;
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(scatterCol * alpha, clamp(alpha, 0.0, 0.75));
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
  });
}

export function createCloudLayerMaterial(
  cloudMap: THREE.Texture,
  config: CloudConfig
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uCloudMap: { value: cloudMap },
      uSunPos: { value: new THREE.Vector3(0, 0, 0) },
      uTime: { value: 0 },
      uTint: { value: new THREE.Color(config.tint) },
      uOpacity: { value: config.opacity },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      varying vec3 vLocalPos;

      void main() {
        vUv = uv;
        vLocalPos = position;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uCloudMap;
      uniform vec3 uSunPos;
      uniform float uTime;
      uniform vec3 uTint;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      varying vec3 vLocalPos;

      ${FAST_SOLAR_NOISE_GLSL}

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunPos - vWorldPos);

        // Dual-layer animated cloud drift + directional relief shadow sampling
        vec2 uv1 = vUv + vec2(uTime * 0.004, 0.0);
        vec2 uv2 = vUv + vec2(-uTime * 0.0025, sin(uTime * 0.05) * 0.002);
        vec4 sample1 = texture2D(uCloudMap, uv1);
        vec4 sample2 = texture2D(uCloudMap, uv2);
        vec4 sampleSun = texture2D(uCloudMap, uv1 + vec2(0.0022, 0.0014));

        // Multiply alpha by luminance so RGBA PNGs (white RGB + alpha mask) stay clear in sky gaps
        // while opaque grayscale JPEGs (alpha = 1.0) use luminance directly.
        float luma1 = dot(sample1.rgb, vec3(0.299, 0.587, 0.114));
        float luma2 = dot(sample2.rgb, vec3(0.299, 0.587, 0.114));
        float density1 = sample1.a * luma1;
        float density2 = sample2.a * luma2;
        float densitySun = sampleSun.a * dot(sampleSun.rgb, vec3(0.299, 0.587, 0.114));
        float wisp = vnoise3(normalize(vLocalPos) * 9.0 + vec3(uTime * 0.05));
        float cloud = clamp(mix(density1, density2, 0.25) * (0.86 + 0.28 * wisp), 0.0, 1.0);

        float relief = clamp(0.86 + (density1 - densitySun) * 2.1, 0.55, 1.24);
        float ndotl = dot(N, L);
        float diffuse = smoothstep(-0.18, 0.38, ndotl);
        float terminator = exp(-pow((ndotl + 0.02) / 0.22, 2.0));
        float forwardScatter = pow(max(0.0, dot(-V, L)), 4.0) * (1.0 - cloud * 0.6) * 0.35;
        float rimFade = smoothstep(0.0, 0.24, dot(N, V));

        vec3 litColor =
          uTint * ((0.14 + 1.08 * diffuse) * relief + forwardScatter) +
          vec3(0.98, 0.52, 0.26) * terminator * 0.3;
        float alpha = smoothstep(0.16, 0.82, cloud) * uOpacity * (0.4 + 0.6 * rimFade);
        if (alpha < 0.015) discard;
        gl_FragColor = vec4(litColor, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
  });
}

export interface EarthMaterialMaps {
  dayMap: THREE.Texture;
  nightMap: THREE.Texture;
  normalMap: THREE.Texture;
  specularMap: THREE.Texture;
}

export function createEarthSurfaceMaterial(maps: EarthMaterialMaps): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uDayMap: { value: maps.dayMap },
      uNightMap: { value: maps.nightMap },
      uNormalMap: { value: maps.normalMap },
      uSpecularMap: { value: maps.specularMap },
      uSunPos: { value: new THREE.Vector3(0, 0, 0) },
      uMoonWorldPos: { value: new THREE.Vector3(9999, 0, 0) },
      uMoonRadius: { value: 0.23 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      void main() {
        vUv = uv;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uDayMap;
      uniform sampler2D uNightMap;
      uniform sampler2D uNormalMap;
      uniform sampler2D uSpecularMap;
      uniform vec3 uSunPos;
      uniform vec3 uMoonWorldPos;
      uniform float uMoonRadius;
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      // Perturb world normal using screen-space UV derivatives (guarded across equirectangular seam)
      vec3 perturbNormal(vec3 N, vec3 worldPos, vec2 uv) {
        vec3 mapN = texture2D(uNormalMap, uv).xyz * 2.0 - 1.0;
        mapN.xy *= 0.45;
        vec3 q0 = dFdx(worldPos);
        vec3 q1 = dFdy(worldPos);
        vec2 st0 = dFdx(uv);
        vec2 st1 = dFdy(uv);
        float det = st0.x * st1.y - st1.x * st0.y;
        if (abs(det) < 1e-8 || abs(st0.x) > 0.35 || abs(st1.x) > 0.35) return N;
        vec3 S = normalize((q0 * st1.y - q1 * st0.y) / det);
        vec3 T = normalize((-q0 * st1.x + q1 * st0.x) / det);
        mat3 tbn = mat3(S, T, N);
        return normalize(tbn * mapN);
      }

      void main() {
        vec3 baseN = normalize(vWorldNormal);
        vec3 N = perturbNormal(baseN, vWorldPos, vUv);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 toSun = uSunPos - vWorldPos;
        float dist = length(toSun);
        vec3 L = toSun / max(dist, 0.0001);

        // Analytical Moon umbra / penumbra solar eclipse shadow onto Earth's day side
        vec3 toMoon = uMoonWorldPos - vWorldPos;
        float projMoon = dot(toMoon, L);
        float eclipseFactor = 1.0;
        if (projMoon > 0.0 && projMoon < dist) {
          float perpDist = length(toMoon - L * projMoon);
          float umbraR = uMoonRadius * 0.55;
          float penumbraR = uMoonRadius * 1.45;
          eclipseFactor = mix(0.06, 1.0, smoothstep(umbraR, penumbraR, perpDist));
        }

        // Balanced solar irradiance so Earth oceans & continents stay vibrant at any scale
        float atten = clamp(22.0 / (8.0 + dist * 0.22), 0.92, 1.48);

        float ndotlRaw = dot(baseN, L);
        float ndotlBump = max(dot(N, L), 0.0);
        // Gentle wrap near terminator for realistic atmospheric forward scatter
        float dayDiffuse = clamp(ndotlBump * 0.92 + max(ndotlRaw + 0.06, 0.0) * 0.14, 0.0, 1.15);
        float dayMask = smoothstep(-0.14, 0.22, ndotlRaw) * eclipseFactor;
        float twilight = exp(-pow((ndotlRaw + 0.02) / 0.17, 2.0));

        vec3 dayTex = texture2D(uDayMap, vUv).rgb;
        vec3 nightTex = texture2D(uNightMap, vUv).rgb;
        float specMask = texture2D(uSpecularMap, vUv).r;

        // Ocean specular glint
        vec3 H = normalize(L + V);
        float spec = pow(max(dot(N, H), 0.0), 38.0) * specMask * dayMask * 0.65;

        // Crisp Rayleigh horizon sheen
        float fresnel = pow(clamp(1.0 - max(dot(baseN, V), 0.0), 0.0, 1.0), 3.2);
        vec3 atmosphereSheen = vec3(0.26, 0.62, 1.0) * fresnel * (0.14 + 0.86 * dayMask) * 0.68;

        // Dark-side city lights fade in smoothly across shadowed hemisphere
        float nightMask = smoothstep(0.06, -0.26, ndotlRaw);
        vec3 cityLights = nightTex * vec3(1.35, 1.02, 0.64) * nightMask * 1.45;

        vec3 ambientSpace = dayTex * vec3(0.085, 0.115, 0.18);
        vec3 dayLit = dayTex * (dayDiffuse * 1.55 * atten * eclipseFactor) + vec3(0.98, 0.48, 0.2) * twilight * 0.11;

        vec3 color = ambientSpace + dayLit + vec3(1.0, 0.97, 0.92) * spec + cityLights + atmosphereSheen;
        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

export function createSaturnRingMaterial(
  ringMap: THREE.Texture,
  saturnRadius: number
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uRingMap: { value: ringMap },
      uSunPos: { value: new THREE.Vector3(0, 0, 0) },
      uPlanetCenter: { value: new THREE.Vector3(0, 0, 0) },
      uPlanetRadius: { value: saturnRadius },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      void main() {
        vUv = uv;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uRingMap;
      uniform vec3 uSunPos;
      uniform vec3 uPlanetCenter;
      uniform float uPlanetRadius;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      void main() {
        vec4 ringSample = texture2D(uRingMap, vUv);
        float alpha = clamp(ringSample.a * 1.15, 0.0, 0.96);
        if (alpha < 0.015) discard;

        // Analytical ray-sphere shadow from Saturn onto its rings
        vec3 toSun = normalize(uSunPos - vWorldPos);
        vec3 oc = vWorldPos - uPlanetCenter;
        float b = dot(oc, toSun);
        float c = dot(oc, oc) - uPlanetRadius * uPlanetRadius;
        float disc = b * b - c;
        float shadow = 1.0;
        if (b < 0.0 && disc > 0.0) {
          float penumbra = clamp(sqrt(disc) / (uPlanetRadius * 0.14), 0.0, 1.0);
          shadow = mix(1.0, 0.18, penumbra);
        }

        // Preserve optical thickness at grazing angles so rings never vanish edge-on
        float grazing = abs(dot(normalize(vWorldNormal), normalize(cameraPosition - vWorldPos)));
        float edgeLift = mix(1.28, 1.0, smoothstep(0.0, 0.28, grazing));

        vec3 litRing = ringSample.rgb * 1.24 * (0.22 + 0.78 * shadow);
        gl_FragColor = vec4(litRing, clamp(alpha * edgeLift, 0.0, 0.98));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

export function createStarfieldSkyboxMaterial(milkyWayMap: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: milkyWayMap },
      uTime: { value: 0 },
      uOpacity: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vDir;

      void main() {
        vUv = uv;
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform float uTime;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vDir;

      void main() {
        vec3 tex = texture2D(uMap, vUv).rgb;
        float band = exp(-pow((vDir.y * 0.85 + vDir.x * 0.25) * 3.4, 2.0));
        vec3 nebulaTint = vec3(0.02, 0.038, 0.085) * band;
        vec3 col = tex * 0.88 + nebulaTint;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
    transparent: false,
  });
}

/**
 * Animated solar magnetic prominence flare loops with soft volumetric plasma edges.
 */
export function createSolarProminenceMaterial(seed = 0): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSeed: { value: seed },
      uSpectrum: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalDir;
      varying vec3 vViewDir;

      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vNormalDir = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uSeed;
      uniform float uSpectrum;
      varying vec2 vUv;
      varying vec3 vNormalDir;
      varying vec3 vViewDir;

      void main() {
        float archFade = sin(vUv.x * 3.14159265);
        float tubeSoft = pow(abs(dot(normalize(vNormalDir), normalize(vViewDir))), 1.35);
        float flowA = 0.5 + 0.5 * sin(vUv.x * 20.0 - uTime * 3.4 + uSeed * 6.28);
        float flowB = 0.5 + 0.5 * sin(vUv.x * 13.0 + uTime * 2.5 + uSeed * 4.1);
        float strands = 0.72 + 0.28 * sin(vUv.y * 12.56 + flowA * 2.5);
        float flareCycle = 0.65 + 0.35 * sin(uTime * 0.85 + uSeed * 5.0);
        float knot = pow(flowA * 0.6 + flowB * 0.4, 1.4);
        float alpha = pow(archFade, 1.15) * tubeSoft * (0.45 + 0.55 * knot) * strands * flareCycle * 0.92;
        if (alpha < 0.01) discard;

        vec3 baseCol = vec3(1.0, 0.32, 0.04);
        vec3 peakCol = vec3(1.0, 0.9, 0.48);
        if (uSpectrum > 0.5 && uSpectrum < 1.5) {
          baseCol = vec3(0.95, 0.1, 0.05);
          peakCol = vec3(1.0, 0.48, 0.22);
        } else if (uSpectrum >= 1.5 && uSpectrum < 2.5) {
          baseCol = vec3(0.94, 0.62, 0.15);
          peakCol = vec3(0.75, 0.96, 1.0);
        } else if (uSpectrum >= 2.5) {
          baseCol = vec3(0.28, 0.58, 0.95);
          peakCol = vec3(0.85, 0.55, 1.0);
          alpha *= 0.58;
        }

        vec3 col = mix(baseCol, peakCol, clamp(knot * 0.75 + archFade * 0.35, 0.0, 1.0));
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.95));
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
}

/**
 * 100% GPU-animated Parker-spiral solar wind embers streaming softly outward.
 */
export function createSolarWindParticlesMaterial(sunRadius = 3.4): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSunRadius: { value: sunRadius },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uSpectrum: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aDir;
      attribute float aPhase;
      attribute float aSpeed;
      uniform float uTime;
      uniform float uSunRadius;
      uniform float uPixelRatio;
      varying float vLife;

      void main() {
        float life = fract(aPhase + uTime * aSpeed);
        vLife = life;
        float r = uSunRadius * mix(1.06, 2.45, life * life * 0.4 + life * 0.6);

        float spiral = life * 0.42;
        float cs = cos(spiral);
        float sn = sin(spiral);
        vec3 dir = vec3(aDir.x * cs - aDir.z * sn, aDir.y, aDir.x * sn + aDir.z * cs);
        vec3 pos = dir * r;

        vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
        gl_PointSize = clamp((uSunRadius * 16.0 * uPixelRatio) / max(1.0, -mvPos.z), 1.5, 6.5);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uSpectrum;
      varying float vLife;

      void main() {
        vec2 c = gl_PointCoord * 2.0 - 1.0;
        float d2 = dot(c, c);
        if (d2 > 1.0) discard;
        float spark = pow(1.0 - d2, 2.8);
        float env = sin(clamp(vLife, 0.0, 1.0) * 3.14159265);

        vec3 col = vec3(1.0, 0.72, 0.28);
        if (uSpectrum > 0.5 && uSpectrum < 1.5) col = vec3(1.0, 0.32, 0.12);
        else if (uSpectrum >= 1.5 && uSpectrum < 2.5) col = vec3(0.75, 0.92, 1.0);
        else if (uSpectrum >= 2.5) col = vec3(0.62, 0.82, 1.0);

        gl_FragColor = vec4(col, spark * env * 0.46);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
}

/**
 * Eruptive 3D Coronal Mass Ejection (CME) magnetic shockwave rendered on a closed sphere
 * with smooth 3D angular cone feathering so there are zero sharp geometry edges.
 */
export function createCmeShockwaveMaterial(cycleOffset = 0): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uCycleOffset: { value: cycleOffset },
      uSpectrum: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vLocalDir;
      varying vec3 vNormalDir;
      varying vec3 vViewDir;

      void main() {
        vLocalDir = normalize(position);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vNormalDir = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uCycleOffset;
      uniform float uSpectrum;
      varying vec3 vLocalDir;
      varying vec3 vNormalDir;
      varying vec3 vViewDir;

      void main() {
        float phase = fract(uTime * 0.1 + uCycleOffset);
        if (phase > 0.72) discard;
        float t = phase / 0.72;
        float lifeFade = sin(t * 3.14159265) * (1.0 - t * 0.45);

        // Smooth angular Gaussian lobe around +X axis (zero open cap seams)
        float coneAlign = clamp(dot(normalize(vLocalDir), vec3(1.0, 0.0, 0.0)), 0.0, 1.0);
        float coneMask = pow(smoothstep(0.42, 0.98, coneAlign), 2.2);
        if (coneMask < 0.01) discard;

        // Subtle filament striations + soft edge fade
        float wave = 0.72 + 0.28 * sin(vLocalDir.y * 28.0 + vLocalDir.z * 22.0 + uTime * 3.5);
        float limb = pow(abs(dot(normalize(vNormalDir), normalize(vViewDir))), 0.65);
        float alpha = coneMask * wave * limb * lifeFade * 0.34;
        if (alpha < 0.004) discard;

        vec3 col = vec3(1.0, 0.64, 0.24);
        if (uSpectrum > 0.5 && uSpectrum < 1.5) col = vec3(1.0, 0.28, 0.14);
        else if (uSpectrum >= 1.5 && uSpectrum < 2.5) col = vec3(0.68, 0.92, 1.0);
        else if (uSpectrum >= 2.5) col = vec3(0.55, 0.76, 1.0);

        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
}

/**
 * Optical solar diffraction rays & wide-field HDR glow halo billboard.
 */
export function createSunGlareMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 1.0 },
      uSpectrum: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIntensity;
      uniform float uSpectrum;
      varying vec2 vUv;

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;

        float ang = atan(p.y, p.x);
        float edgeMask = pow(1.0 - smoothstep(0.3, 1.0, r), 1.6);
        float halo = exp(-r * 3.8) * 0.52 * edgeMask;
        float spikes6 = pow(abs(cos(ang * 3.0 + uTime * 0.04)), 14.0) * exp(-r * 3.4) * edgeMask;
        float streakH = pow(max(0.0, 1.0 - abs(p.y) * 9.5), 2.5) * exp(-abs(p.x) * 2.6) * edgeMask;
        float shimmer = 0.94 + 0.06 * sin(uTime * 1.8 + ang * 6.0);

        float alpha = (halo + (spikes6 * 0.34 + streakH * 0.22) * shimmer) * uIntensity;
        if (alpha < 0.004) discard;

        vec3 warmCol = vec3(1.0, 0.78, 0.36);
        vec3 outerTint = vec3(1.0, 0.42, 0.1);
        if (uSpectrum > 0.5 && uSpectrum < 1.5) {
          warmCol = vec3(1.0, 0.34, 0.14);
          outerTint = vec3(0.85, 0.1, 0.08);
        } else if (uSpectrum >= 1.5 && uSpectrum < 2.5) {
          warmCol = vec3(1.0, 0.88, 0.52);
          outerTint = vec3(0.35, 0.82, 1.0);
        } else if (uSpectrum >= 2.5) {
          warmCol = vec3(0.75, 0.88, 1.0);
          outerTint = vec3(0.32, 0.48, 0.75);
        }

        vec3 col = mix(warmCol, outerTint, smoothstep(0.15, 0.85, r));
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.88));
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
}

/**
 * Animated volumetric comet coma/ion/dust tail cone material.
 */
export function createCometTailMaterial(colorHex: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 1.0 },
      uColor: { value: new THREE.Color(colorHex) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalDir;
      varying vec3 vViewDir;

      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vNormalDir = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIntensity;
      uniform vec3 uColor;
      varying vec2 vUv;
      varying vec3 vNormalDir;
      varying vec3 vViewDir;

      void main() {
        // vUv.y = 1 near nucleus tip, 0 at far tail end on Three.js ConeGeometry
        float along = clamp(vUv.y, 0.0, 1.0);
        float streaks = 0.72 + 0.28 * sin(vUv.x * 40.0 + uTime * 2.4) * cos(vUv.y * 12.0 - uTime * 3.5);
        float edge = pow(abs(dot(normalize(vNormalDir), normalize(vViewDir))), 0.8);
        float alpha = pow(along, 1.7) * edge * streaks * uIntensity * 0.7;
        gl_FragColor = vec4(uColor * (0.9 + 0.5 * along), clamp(alpha, 0.0, 0.85));
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
}

/**
 * Volumetric-style rushing cloud/atmospheric streak tunnel for orbital entry & ascent transitions.
 */
export function createEntryStreaksMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uDirection: { value: 1.0 }, // +1 descending into atmosphere, -1 ascending to orbit
      uOpacity: { value: 0.0 },
      uColor: { value: new THREE.Color('#7dd3fc') },
      uVeilOpacity: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalDir;
      varying vec3 vViewDir;

      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vNormalDir = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uDirection;
      uniform float uOpacity;
      uniform vec3 uColor;
      uniform float uVeilOpacity;
      varying vec2 vUv;
      varying vec3 vNormalDir;
      varying vec3 vViewDir;

      ${FAST_SOLAR_NOISE_GLSL}

      void main() {
        float flow = uTime * 3.2 * uDirection;
        float angle = vUv.x * 6.2831853;
        vec3 samplePos = vec3(cos(angle) * 2.2, sin(angle) * 2.2, vUv.y * 5.0 - flow);
        float wispA = vnoise3(samplePos) * 2.0 - 1.0;
        float wispB = vnoise3(samplePos * 2.4 + vec3(0.0, 0.0, -flow * 1.4)) * 2.0 - 1.0;
        float cloud = smoothstep(0.05, 0.78, (wispA * 0.65 + wispB * 0.35) * 0.5 + 0.5);

        // Taper smoothly toward near/far cylinder caps so edges never pop
        float axialFade = sin(clamp(vUv.y, 0.0, 1.0) * 3.14159265);
        float streakAlpha = cloud * axialFade * uOpacity * 0.78;
        float totalAlpha = clamp(max(streakAlpha, uVeilOpacity), 0.0, 0.96);
        if (totalAlpha < 0.01) discard;

        vec3 col = mix(uColor * 0.78, vec3(1.0), cloud * 0.38);
        gl_FragColor = vec4(col, totalAlpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    side: THREE.BackSide,
  });
}

/**
 * Dedicated Mercury orbital/dive shader: multi-scale impact crater relief, bright radial ejecta rays,
 * lobate tectonic scarp ridges along the terminator, and airless Hapke-style regolith backscatter.
 */
export function createMercurySurfaceMaterial(diffuseMap: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uDayMap: { value: diffuseMap },
      uSunPos: { value: new THREE.Vector3(0, 0, 0) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vLocalDir;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      void main() {
        vUv = uv;
        vLocalDir = normalize(position);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uDayMap;
      uniform vec3 uSunPos;
      varying vec2 vUv;
      varying vec3 vLocalDir;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      ${FAST_SOLAR_NOISE_GLSL}

      // Multi-tier crater bowl + raised ejecta rim + lobate tectonic scarp relief field
      float mercuryHeight(vec3 p) {
        float c1 = abs(vnoise3(p * 7.5) - 0.5) * 2.0;
        float craterA = smoothstep(0.18, 0.78, c1) - smoothstep(0.0, 0.22, c1) * 0.65;
        float c2 = abs(vnoise3(p * 19.0 + 3.7) - 0.5) * 2.0;
        float craterB = smoothstep(0.2, 0.8, c2) - smoothstep(0.0, 0.24, c2) * 0.55;
        float micro = vnoise3(p * 42.0 + 9.1) * 0.35;
        // Lobate cooling fault scarps (sharp asymmetric ridge cliffs)
        float scarp = 1.0 - abs(vnoise3(p * 5.4 + 1.9) - 0.5) * 2.0;
        scarp = pow(clamp(scarp, 0.0, 1.0), 4.0) * 0.85;
        return craterA * 0.5 + craterB * 0.35 + micro + scarp;
      }

      // Radial bright silicate ejecta ray system around young impact centers
      float ejectaRays(vec3 dir, vec3 pole, float rayFreq, float extent) {
        float align = dot(dir, pole);
        if (align < extent) return 0.0;
        vec3 upRef = abs(pole.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
        vec3 t1 = normalize(cross(upRef, pole));
        vec3 t2 = cross(pole, t1);
        float ang = atan(dot(dir, t2), dot(dir, t1));
        float dist = acos(clamp(align, -1.0, 1.0));
        float rays = 0.5 + 0.5 * sin(ang * rayFreq + sin(ang * 5.0) * 1.4);
        float streakNoise = vnoise3(dir * 16.0);
        float rayMask = pow(rays, 3.2) * smoothstep(extent, 0.97, align) * (1.0 - smoothstep(0.95, 0.995, align));
        float halo = smoothstep(0.955, 0.992, align) * 0.65;
        return clamp((rayMask * (0.55 + 0.65 * streakNoise) + halo) * smoothstep(0.02, 0.4, dist), 0.0, 1.0);
      }

      void main() {
        vec3 dir = normalize(vLocalDir);
        vec3 Ngeom = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunPos - vWorldPos);

        // Analytical finite-difference normal perturbation in local coordinates transformed via tangent frame
        float eps = 0.012;
        float h0 = mercuryHeight(dir);
        float hx = mercuryHeight(normalize(dir + vec3(eps, 0.0, 0.0)));
        float hy = mercuryHeight(normalize(dir + vec3(0.0, eps, 0.0)));
        float hz = mercuryHeight(normalize(dir + vec3(0.0, 0.0, eps)));
        vec3 gradLocal = vec3(hx - h0, hy - h0, hz - h0) / eps;
        gradLocal -= dir * dot(gradLocal, dir);
        vec3 gradWorld = mat3(modelMatrix) * gradLocal;
        vec3 N = normalize(Ngeom - gradWorld * 0.085);

        vec3 baseTex = texture2D(uDayMap, vUv).rgb;
        // Caloris-like smooth volcanic plain darkening + bright silicate ejecta rays
        float basinPlain = smoothstep(0.42, 0.72, vfbm2(dir * 3.1 + vec3(2.2, -1.1, 0.7)));
        float raysA = ejectaRays(dir, normalize(vec3(0.62, 0.48, 0.62)), 11.0, 0.48);
        float raysB = ejectaRays(dir, normalize(vec3(-0.71, -0.34, 0.61)), 9.0, 0.56);
        float ejecta = clamp(raysA * 0.85 + raysB * 0.7, 0.0, 1.0);

        vec3 regolith = mix(baseTex * vec3(1.08, 1.04, 0.98), baseTex * vec3(0.84, 0.8, 0.76), basinPlain * 0.32);
        regolith = mix(regolith, vec3(0.88, 0.86, 0.83), ejecta * 0.38);
        // Subtle crater cavity darkening
        regolith *= 0.88 + clamp(h0 * 0.18, -0.1, 0.14);

        // Airless Lommel-Seeliger / Hapke regolith photometry: crisp terminator + opposition surge
        float ndotl = dot(N, L);
        float ndotv = max(0.08, dot(N, V));
        float geomTerminator = smoothstep(-0.04, 0.09, dot(Ngeom, L));
        float lommel = max(0.0, ndotl) / max(0.15, max(0.0, ndotl) + ndotv * 0.72);
        float diffuse = clamp(lommel * 1.48 * geomTerminator, 0.0, 1.25);

        // Dusty opposition backscatter surge when Sun is nearly behind viewer
        float phaseAlign = pow(max(0.0, dot(V, L)), 3.2);
        float opposition = 1.0 + phaseAlign * 0.28;

        // Faint ambient cosmic bounce on nightside so silhouette remains legible
        vec3 lit = regolith * (0.025 + diffuse * 1.18 * opposition);

        gl_FragColor = vec4(lit, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    toneMapped: true,
  });
}

/**
 * Mercury's faint anti-sunward golden-amber sodium exosphere tail driven by solar radiation pressure.
 */
export function createMercurySodiumTailMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0.75 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalDir;
      varying vec3 vViewDir;

      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vNormalDir = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIntensity;
      varying vec2 vUv;
      varying vec3 vNormalDir;
      varying vec3 vViewDir;

      void main() {
        // vUv.y = 1 near Mercury limb, 0 at far tail fadeout
        float along = clamp(vUv.y, 0.0, 1.0);
        float softStart = smoothstep(1.0, 0.82, along);
        float tailFade = pow(along, 1.85) * softStart;
        float edge = pow(abs(dot(normalize(vNormalDir), normalize(vViewDir))), 1.25);
        float shimmer = 0.88 + 0.12 * sin(vUv.y * 14.0 - uTime * 2.2 + vUv.x * 12.56);
        float alpha = tailFade * edge * shimmer * uIntensity * 0.24;
        if (alpha < 0.004) discard;

        vec3 sodiumCol = mix(vec3(0.92, 0.42, 0.08), vec3(1.0, 0.78, 0.28), along);
        gl_FragColor = vec4(sodiumCol, clamp(alpha, 0.0, 0.32));
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
}
