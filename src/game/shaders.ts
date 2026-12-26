import * as THREE from 'three';

/** Atmospheric Rayleigh sky dome with glowing sun disk & animated procedural fBM clouds */
export function createSkyDomeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.55, 0.72, 0.42).normalize() },
      uZenithColor: { value: new THREE.Color(0x2870c2) },
      uHorizonColor: { value: new THREE.Color(0x9fc8ed) },
      uSunColor: { value: new THREE.Color(0xfff0cc) },
      uCloudOpacity: { value: 0.48 },
      uCloudColor: { value: new THREE.Color(0xf0f4f8) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uZenithColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunColor;
      uniform float uCloudOpacity;
      uniform vec3 uCloudColor;
      varying vec3 vWorldDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p *= 2.03;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 col = mix(uHorizonColor, uZenithColor, pow(h, 0.58));

        // Soft natural golden-hour sun disk & gentle Mie scatter halo
        float sunAmt = max(dot(dir, normalize(uSunDir)), 0.0);
        col += uSunColor * pow(sunAmt, 16.0) * 0.2;
        col += uSunColor * pow(sunAmt, 220.0) * 0.65;

        // Animated procedural fBM cloud deck
        if (dir.y > 0.03) {
          vec2 cloudUv = dir.xz / (dir.y + 0.18) * 1.45 + vec2(uTime * 0.012, uTime * 0.005);
          float c = fbm(cloudUv);
          float cloudMask = smoothstep(0.47, 0.78, c) * smoothstep(0.03, 0.25, dir.y);
          vec3 shadedCloud = mix(uCloudColor * 0.72, uCloudColor * 0.96, pow(sunAmt, 2.0));
          col = mix(col, shadedCloud, cloudMask * uCloudOpacity);
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/** Realistic SSR-inspired Pool Water Shader with Fresnel rim reflection, fBM waves, sun glints & turbidity absorption */
export function createRealisticWaterMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uTurbidity: { value: 0.88 },
      uSunDir: { value: new THREE.Vector3(0.55, 0.72, 0.42).normalize() },
      uSkyZenith: { value: new THREE.Color(0x2870c2) },
      uSkyHorizon: { value: new THREE.Color(0x9fc8ed) },
      uCleanColor: { value: new THREE.Color(0x0693d1) },
      uMurkyColor: { value: new THREE.Color(0x355c32) },
      uFoamStrength: { value: 0.12 },
      uRainRipple: { value: 0.0 },
      uGlowColor: { value: new THREE.Color(0x38bdf8) },
      uGlowStrength: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uRainRipple;
      varying vec3 vWorldPos;
      varying vec2 vUv;
      varying float vWaveH;

      void main() {
        vUv = uv;
        vec3 p = position;
        float w1 = sin(p.x * 0.85 + uTime * 2.1) * 0.022;
        float w2 = cos(p.z * 0.75 - uTime * 1.75) * 0.018;
        float w3 = sin((p.x + p.z) * 1.45 + uTime * 2.9) * 0.011;
        float rw = sin((p.x * 4.5 + uTime * 9.0)) * cos((p.z * 4.5 - uTime * 7.5)) * 0.012 * uRainRipple;
        float h = w1 + w2 + w3 + rw;
        p.y += h;
        vWaveH = h;
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uTurbidity;
      uniform vec3 uSunDir;
      uniform vec3 uSkyZenith;
      uniform vec3 uSkyHorizon;
      uniform vec3 uCleanColor;
      uniform vec3 uMurkyColor;
      uniform float uFoamStrength;
      uniform float uRainRipple;
      uniform vec3 uGlowColor;
      uniform float uGlowStrength;

      varying vec3 vWorldPos;
      varying vec2 vUv;
      varying float vWaveH;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float waterHeight(vec2 p, float t) {
        float n1 = noise(p * 1.15 + vec2(t * 0.42, -t * 0.28));
        float n2 = noise(p * 2.45 - vec2(t * 0.65, t * 0.51));
        float n3 = noise(p * 5.2 + vec2(-t * 0.88, t * 0.72));
        float rain = 0.0;
        if (uRainRipple > 0.05) {
          float r1 = sin(length(fract(p * 0.65 + vec2(0.2, 0.7)) - 0.5) * 28.0 - t * 9.0);
          rain = r1 * 0.06 * uRainRipple;
        }
        return n1 * 0.55 + n2 * 0.3 + n3 * 0.15 + rain;
      }

      void main() {
        vec2 wp = vWorldPos.xz;
        float eps = 0.12;
        float hL = waterHeight(wp - vec2(eps, 0.0), uTime);
        float hR = waterHeight(wp + vec2(eps, 0.0), uTime);
        float hD = waterHeight(wp - vec2(0.0, eps), uTime);
        float hU = waterHeight(wp + vec2(0.0, eps), uTime);

        vec3 N = normalize(vec3((hL - hR) * (1.25 + uRainRipple * 0.8), 1.0, (hD - hU) * (1.25 + uRainRipple * 0.8)));
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);
        vec3 R = reflect(-V, N);

        // Schlick Fresnel rim reflection
        float ndotv = clamp(dot(N, V), 0.0, 1.0);
        float fresnel = 0.04 + 0.96 * pow(1.0 - ndotv, 3.6);

        // SSR-style analytical environment reflection: sky gradient + warm villa facade band + trees tint
        float skyH = clamp(R.y, 0.0, 1.0);
        vec3 envRefl = mix(uSkyHorizon, uSkyZenith, pow(skyH, 0.62));
        // Subtle warm stucco reflection toward -Z (villa side)
        float villaMask = smoothstep(-0.15, -0.65, R.z) * (1.0 - smoothstep(0.08, 0.42, R.y));
        envRefl = mix(envRefl, vec3(0.92, 0.87, 0.79), villaMask * 0.55);
        // Subtle green canopy reflection at low side angles
        float treeMask = (1.0 - smoothstep(0.0, 0.24, R.y)) * smoothstep(0.2, 0.8, abs(R.x));
        envRefl = mix(envRefl, vec3(0.32, 0.44, 0.26), treeMask * 0.28);

        // Crisp sun specular sparkle on ripples (balanced exposure)
        vec3 H = normalize(L + V);
        float spec = pow(max(dot(N, H), 0.0), mix(180.0, 42.0, uTurbidity));
        vec3 sunGlint = vec3(1.0, 0.93, 0.78) * spec * (0.9 - uTurbidity * 0.55);

        // Beer-Lambert murky-to-crystal water absorption
        vec3 baseWater = mix(uCleanColor, uMurkyColor, clamp(uTurbidity, 0.0, 1.0));
        // Add shimmering underwater light scatter & installed LED pool light glow
        baseWater += uGlowColor * uGlowStrength * (1.0 - uTurbidity * 0.6) * 0.42;

        // Subtle shoreline meniscus foam along all 4 pool edges
        float edgeDist = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
        float shoreLine = (1.0 - smoothstep(0.0, 0.045, edgeDist)) * (0.45 + 0.55 * noise(wp * 4.5 + uTime * 0.6));
        float scumTint = uTurbidity;
        vec3 edgeCol = mix(vec3(0.88, 0.96, 1.0), vec3(0.48, 0.62, 0.36), scumTint);

        // Combine water refraction tint + Fresnel SSR reflection + glints + shore foam
        vec3 color = mix(baseWater, envRefl, fresnel * (0.85 - uTurbidity * 0.35));
        color += sunGlint;
        color = mix(color, edgeCol, shoreLine * (0.28 + uFoamStrength));

        // Clean water is clear (sees sparkling mosaic tiles & caustics), murky water hides floor
        float alpha = mix(0.42, 0.84, uTurbidity) + fresnel * 0.28 + shoreLine * 0.22;
        alpha = clamp(alpha, 0.38, 0.92);

        gl_FragColor = vec4(color, alpha);
      }
    `,
  });
}

/** Soft volumetric god-ray sunbeam cone material for atmospheric sunlight */
export function createGodRayMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color(0xfff5dc) },
      uOpacity: { value: 0.06 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        float fadeY = smoothstep(0.0, 0.45, vUv.y) * smoothstep(1.0, 0.65, vUv.y);
        float rim = pow(abs(dot(vNormal, vViewDir)), 1.6);
        gl_FragColor = vec4(uColor, fadeY * rim * uOpacity);
      }
    `,
  });
}
