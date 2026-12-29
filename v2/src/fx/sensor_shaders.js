// v2/src/fx/sensor_shaders.js — Military-Grade Sensor Vision Shaders ported from God's Eye View
// Supports FLIR Thermal (Ironbow / White-Hot / Black-Hot) and NVG Night Vision (P43 Phosphor Green, Vignette, Scintillation)

export const FLIRThermalShader = {
  name: 'FLIRThermalShader',
  uniforms: {
    tDiffuse: { value: null },
    time: { value: 0.0 },
    sensitivity: { value: 0.82 },
    bloom: { value: 0.35 },
    mode: { value: 0.0 },       // 0 = White-Hot, 1 = Black-Hot
    palette: { value: 1.0 },    // 0 = Monochrome FLIR, 1 = Ironbow Predator
    intensity: { value: 1.0 }
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float time;
    uniform float sensitivity;
    uniform float bloom;
    uniform float mode;
    uniform float palette;
    uniform float intensity;
    varying vec2 vUv;

    // Ironbow "Predator" thermal palette mapping (0.0 to 1.0)
    vec3 ironbow(float t) {
      t = clamp(t, 0.0, 1.0);
      const vec3 c0 = vec3(0.0, 0.0, 0.0);     // cold / black
      const vec3 c1 = vec3(0.13, 0.0, 0.30);   // deep purple
      const vec3 c2 = vec3(0.49, 0.0, 0.45);   // magenta
      const vec3 c3 = vec3(0.86, 0.10, 0.18);  // infrared red
      const vec3 c4 = vec3(1.0, 0.55, 0.0);    // thermal orange
      const vec3 c5 = vec3(1.0, 0.91, 0.32);   // radiant yellow
      const vec3 c6 = vec3(1.0, 1.0, 1.0);     // hot white
      float s = t * 6.0;
      if (s < 1.0) return mix(c0, c1, s);
      if (s < 2.0) return mix(c1, c2, s - 1.0);
      if (s < 3.0) return mix(c2, c3, s - 2.0);
      if (s < 4.0) return mix(c3, c4, s - 3.0);
      if (s < 5.0) return mix(c4, c5, s - 4.0);
      return mix(c5, c6, s - 5.0);
    }

    // Coherent drift noise for thermal sensor realism
    float hash(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    float valueNoise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      float a = hash(i);
      float b = hash(i + vec2(1.0, 0.0));
      float c = hash(i + vec2(0.0, 1.0));
      float d = hash(i + vec2(1.0, 1.0));
      return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
    }

    void main() {
      vec4 baseColor = texture2D(tDiffuse, vUv);
      if (intensity <= 0.001) {
        gl_FragColor = baseColor;
        return;
      }

      // 1. Perceived luminance mapping
      float lum = dot(baseColor.rgb, vec3(0.299, 0.587, 0.114));

      // 2. Temperature curve contrast mapping
      float temp = clamp((lum - 0.5 * (1.0 - sensitivity)) / max(sensitivity, 0.05), 0.0, 1.0);

      // 3. Sensor subtle temporal noise
      float driftNoise = (valueNoise(vUv * 320.0 + vec2(time * 0.15, -time * 0.1)) - 0.5) * 0.04;
      temp = clamp(temp + driftNoise, 0.0, 1.0);

      // 4. White-Hot vs Black-Hot inversion
      if (mode > 0.5) {
        temp = 1.0 - temp;
      }

      // 5. Thermal palette selection
      vec3 thermalColor;
      if (palette > 0.5) {
        thermalColor = ironbow(temp);
      } else {
        // Monochromatic FLIR
        thermalColor = vec3(temp);
      }

      // 6. Thermal bloom / hot-spot halo
      float hotGlow = smoothstep(0.7, 1.0, temp) * bloom * 0.45;
      thermalColor += vec3(hotGlow * 1.2, hotGlow * 0.8, hotGlow * 0.4);

      // 7. Subtle CRT thermal scanlines
      float scanline = sin(vUv.y * 700.0) * 0.035;
      thermalColor -= scanline;

      vec3 finalRgb = mix(baseColor.rgb, thermalColor, intensity);
      gl_FragColor = vec4(finalRgb, baseColor.a);
    }
  `
};

export const NVGNightVisionShader = {
  name: 'NVGNightVisionShader',
  uniforms: {
    tDiffuse: { value: null },
    time: { value: 0.0 },
    gain: { value: 0.1 },
    bloom: { value: 0.4 },
    scanlineStr: { value: 0.75 },
    pixelation: { value: 1.0 },
    intensity: { value: 1.0 }
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float time;
    uniform float gain;
    uniform float bloom;
    uniform float scanlineStr;
    uniform float pixelation;
    uniform float intensity;
    varying vec2 vUv;

    // Hash noise for scintillation
    float hash(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    // Optical barrel distortion of NVG lens
    vec2 barrelDistort(vec2 uv, float strength) {
      vec2 c = uv * 2.0 - 1.0;
      float r2 = dot(c, c);
      float distort = 1.0 + r2 * strength * 0.5 + r2 * r2 * strength * 0.15;
      c *= distort;
      return c * 0.5 + 0.5;
    }

    void main() {
      vec4 baseColor = texture2D(tDiffuse, vUv);
      if (intensity <= 0.001) {
        gl_FragColor = baseColor;
        return;
      }

      // 1. Barrel optical distortion
      vec2 uv = barrelDistort(vUv, 0.08);

      // 2. Sample color & compute luminance
      vec4 sampleCol = (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0)
        ? vec4(0.0)
        : texture2D(tDiffuse, uv);

      float lum = dot(sampleCol.rgb, vec3(0.299, 0.587, 0.114));

      // 3. P43 Phosphor Green spectral curve (Classic military night vision)
      const vec3 P43_PHOSPHOR = vec3(0.18, 0.98, 0.28);
      const vec3 P43_HIGHLIGHT = vec3(0.72, 1.0, 0.78);

      // Amplification with gain control
      float amplifiedLum = clamp(lum * (1.0 + gain * 2.2), 0.0, 1.0);
      vec3 nvgColor = mix(P43_PHOSPHOR * amplifiedLum, P43_HIGHLIGHT, pow(amplifiedLum, 3.5) * bloom);

      // 4. Scintillation noise (intensifier tube cathode emission)
      float noise = hash(uv * 400.0 + vec2(time * 65.0, -time * 50.0)) * 0.14;
      nvgColor += P43_PHOSPHOR * noise;

      // 5. Scanlines
      float scan = (sin(uv.y * 600.0) * 0.5 + 0.5) * scanlineStr * 0.12;
      nvgColor *= (1.0 - scan);

      // 6. Circular intensified optical tube vignette
      vec2 vignetteCoords = (vUv - 0.5) * vec2(1.0, 0.9);
      float dist = length(vignetteCoords) * 2.0;
      float vignette = smoothstep(1.15, 0.75, dist);
      nvgColor *= vignette;

      vec3 finalRgb = mix(baseColor.rgb, nvgColor, intensity);
      gl_FragColor = vec4(finalRgb, baseColor.a);
    }
  `
};
