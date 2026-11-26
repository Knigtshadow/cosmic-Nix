import { StudioNodeParams } from '@/store/useStudioStore';
import type { ClipEffect } from '@/types/core';
import { resolveEffectSpec } from '@/engine/EffectDefinitions';

/**
 * Hardware-Accelerated WebGL2 GLSL Multi-Pass Shader Pipeline.
 * Executes directly on the host GPU (e.g., NVIDIA GeForce RTX 5050 via ANGLE/D3D11/Vulkan),
 * mirroring After Effects' Mercury GPU `.csod` shaders:
 *   Pass 1 (optional): Glow Bloom extract + separable H/V blur + additive HDR composite
 *   Pass 2 (optional): Separable Gaussian Blur (when nodeParams.blur > 0.05)
 *   Pass 3 (master)  : Exposure / Contrast / Rec.709 Saturation / native sampler3D LUT /
 *                      ACES Filmic Tone Map / Radial Vignette / Deterministic Grain / Opacity
 *
 * Orientation guarantee: `UNPACK_FLIP_Y_WEBGL` is false and quad UV maps [-1,+1] -> [0,1],
 * so row 0 (top-down Canvas ImageData) renders to FBO row 0 and `readPixels` returns row 0
 * top-down without any extra CPU vertical flip copies.
 */

const VERT_SRC = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const BLUR_FRAG_SRC = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uTexelSize;
uniform vec2 uDir;
uniform float uSigma;
out vec4 fragColor;

void main() {
  vec2 stepUv = uTexelSize * uDir * max(0.35, uSigma * 0.35);
  // 9-tap normalized Gaussian weights
  const float w0 = 0.22702703;
  const float w1 = 0.19459459;
  const float w2 = 0.12162162;
  const float w3 = 0.05405405;
  const float w4 = 0.01621622;

  vec4 sum = texture(uTex, vUv) * w0;
  sum += (texture(uTex, clamp(vUv + stepUv * 1.0, 0.0, 1.0)) + texture(uTex, clamp(vUv - stepUv * 1.0, 0.0, 1.0))) * w1;
  sum += (texture(uTex, clamp(vUv + stepUv * 2.0, 0.0, 1.0)) + texture(uTex, clamp(vUv - stepUv * 2.0, 0.0, 1.0))) * w2;
  sum += (texture(uTex, clamp(vUv + stepUv * 3.0, 0.0, 1.0)) + texture(uTex, clamp(vUv - stepUv * 3.0, 0.0, 1.0))) * w3;
  sum += (texture(uTex, clamp(vUv + stepUv * 4.0, 0.0, 1.0)) + texture(uTex, clamp(vUv - stepUv * 4.0, 0.0, 1.0))) * w4;
  fragColor = sum;
}
`;

const BLOOM_EXTRACT_FRAG_SRC = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform float uThreshold;
out vec4 fragColor;

void main() {
  vec4 c = texture(uTex, vUv);
  float luma = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
  float excess = max(0.0, luma - uThreshold) / max(0.001, 1.0 - min(0.95, uThreshold));
  fragColor = vec4(c.rgb * excess, c.a);
}
`;

const BLOOM_COMP_FRAG_SRC = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uBaseTex;
uniform sampler2D uBloomTex;
uniform float uIntensity;
out vec4 fragColor;

void main() {
  vec4 base = texture(uBaseTex, vUv);
  vec4 bloom = texture(uBloomTex, vUv);
  fragColor = vec4(clamp(base.rgb + bloom.rgb * uIntensity, 0.0, 1.0), base.a);
}
`;

const COLOR_MASTER_FRAG_SRC = `#version 300 es
precision highp float;
precision highp sampler3D;
in vec2 vUv;
uniform sampler2D uTex;
uniform sampler3D uLutTex;
uniform float uExposure;
uniform float uContrast;
uniform float uSaturation;
uniform float uOpacity;
uniform float uVignette;
uniform float uGrain;
uniform float uFrameSeed;
uniform float uToneMapAces;
uniform float uHasLut;
uniform float uLutIntensity;
uniform float uLutSize;
uniform vec3 uLutDomainMin;
uniform vec3 uLutDomainMax;
out vec4 fragColor;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031 + uFrameSeed);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  vec4 px = texture(uTex, vUv);
  float expGain = exp2(uExposure);
  vec3 rgb = px.rgb * expGain;

  rgb = (rgb - 0.5) * uContrast + 0.5;

  float luma = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
  rgb = clamp(mix(vec3(luma), rgb, uSaturation), 0.0, 1.0);

  if (uHasLut > 0.5 && uLutSize >= 2.0) {
    vec3 norm = clamp((rgb - uLutDomainMin) / max(vec3(1e-4), uLutDomainMax - uLutDomainMin), 0.0, 1.0);
    float halfTexel = 0.5 / uLutSize;
    vec3 uvw = norm * ((uLutSize - 1.0) / uLutSize) + halfTexel;
    vec3 lutColor = texture(uLutTex, uvw).rgb;
    rgb = mix(rgb, lutColor, clamp(uLutIntensity, 0.0, 1.0));
  }

  if (uToneMapAces > 0.5) {
    vec3 x = max(rgb, 0.0);
    rgb = clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
  }

  if (uVignette > 0.001) {
    vec2 centered = vUv * 2.0 - 1.0;
    float dist = sqrt(dot(centered, centered) * 0.5);
    float t = clamp((dist - 0.3) / 0.7, 0.0, 1.0);
    float vig = 1.0 - uVignette * (t * t * (3.0 - 2.0 * t));
    rgb *= vig;
  }

  if (uGrain > 0.001) {
    float n = (hash12(gl_FragCoord.xy) * 2.0 - 1.0) * uGrain * 0.06;
    rgb = clamp(rgb + n, 0.0, 1.0);
  }

  float alpha = clamp(px.a * uOpacity, 0.0, 1.0);
  fragColor = vec4(rgb, alpha);
}
`;

const KEYING_FRAG_SRC = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec3 uKeyColor;
uniform float uMode; // 0 = chroma key, 1 = luma key
uniform float uTolerance;
uniform float uFeather;
uniform float uDespill;
uniform float uChoke;
uniform float uInvert;
out vec4 fragColor;

vec3 rgb2ycc(vec3 c) {
  float y  =  0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
  float cb = -0.168736 * c.r - 0.331264 * c.g + 0.5 * c.b;
  float cr =  0.5 * c.r - 0.418688 * c.g - 0.081312 * c.b;
  return vec3(y, cb, cr);
}

void main() {
  vec4 px = texture(uTex, vUv);
  vec3 c = px.rgb;
  float matte = 1.0;

  if (uMode > 0.5) {
    float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
    float thr = uTolerance;
    float fth = max(0.015, uFeather);
    matte = uInvert > 0.5
      ? 1.0 - smoothstep(thr - fth, thr + fth, luma)
      : smoothstep(thr - fth, thr + fth, luma);
  } else {
    vec3 pxYcc = rgb2ycc(c);
    vec3 keyYcc = rgb2ycc(uKeyColor);
    float chromaDist = length(pxYcc.yz - keyYcc.yz) * 1.45 + length(c - uKeyColor) * 0.25;
    float edge0 = max(0.01, uTolerance + uChoke * 0.15);
    float edge1 = edge0 + max(0.02, uFeather);
    matte = smoothstep(edge0, edge1, chromaDist);
    if (uInvert > 0.5) matte = 1.0 - matte;

    if (uDespill > 0.01) {
      if (uKeyColor.g >= uKeyColor.r && uKeyColor.g >= uKeyColor.b) {
        float limit = mix(max(c.r, c.b), 0.5 * (c.r + c.b), 0.55);
        if (c.g > limit) {
          c.g = mix(c.g, limit, uDespill);
        }
      } else if (uKeyColor.b >= uKeyColor.r && uKeyColor.b >= uKeyColor.g) {
        float limit = mix(max(c.r, c.g), 0.5 * (c.r + c.g), 0.55);
        if (c.b > limit) {
          c.b = mix(c.b, limit, uDespill);
        }
      } else {
        float limit = 0.5 * (c.g + c.b);
        if (c.r > limit) c.r = mix(c.r, limit, uDespill);
      }
    }
  }

  float outAlpha = clamp(px.a * matte, 0.0, 1.0);
  if (outAlpha < 0.004) {
    fragColor = vec4(0.0, 0.0, 0.0, 0.0);
  } else {
    fragColor = vec4(clamp(c, 0.0, 1.0), outAlpha);
  }
}
`;

const LAYER_COLOR_FRAG_SRC = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform float uOp; // 0=grade, 1=hueSat, 2=levels, 3=tint, 4=invert, 5=bw, 6=posterize, 7=threshold
uniform float uP0;
uniform float uP1;
uniform float uP2;
uniform float uP3;
uniform vec3 uColorA;
uniform vec3 uColorB;
out vec4 fragColor;

vec3 rgb2hsl(vec3 c) {
  float maxC = max(c.r, max(c.g, c.b));
  float minC = min(c.r, min(c.g, c.b));
  float l = 0.5 * (maxC + minC);
  float s = 0.0;
  float h = 0.0;
  float d = maxC - minC;
  if (d > 1e-5) {
    s = l > 0.5 ? d / max(1e-5, 2.0 - maxC - minC) : d / max(1e-5, maxC + minC);
    if (maxC == c.r) h = (c.g - c.b) / d + (c.g < c.b ? 6.0 : 0.0);
    else if (maxC == c.g) h = (c.b - c.r) / d + 2.0;
    else h = (c.r - c.g) / d + 4.0;
    h /= 6.0;
  }
  return vec3(h, s, l);
}

float hue2rgb(float p, float q, float t) {
  if (t < 0.0) t += 1.0;
  if (t > 1.0) t -= 1.0;
  if (t < 1.0 / 6.0) return p + (q - p) * 6.0 * t;
  if (t < 0.5) return q;
  if (t < 2.0 / 3.0) return p + (q - p) * (2.0 / 3.0 - t) * 6.0;
  return p;
}

vec3 hsl2rgb(vec3 hsl) {
  if (hsl.y <= 1e-5) return vec3(hsl.z);
  float q = hsl.z < 0.5 ? hsl.z * (1.0 + hsl.y) : hsl.z + hsl.y - hsl.z * hsl.y;
  float p = 2.0 * hsl.z - q;
  return vec3(
    hue2rgb(p, q, hsl.x + 1.0 / 3.0),
    hue2rgb(p, q, hsl.x),
    hue2rgb(p, q, hsl.x - 1.0 / 3.0)
  );
}

void main() {
  vec4 px = texture(uTex, vUv);
  vec3 c = px.rgb;
  if (uOp < 0.5) {
    c = c * exp2(uP0);
    c = (c - 0.5) * uP1 + 0.5;
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = mix(vec3(l), c, uP2);
  } else if (uOp < 1.5) {
    vec3 hsl = rgb2hsl(c);
    hsl.x = fract(hsl.x + uP0 / 360.0);
    hsl.y = clamp(hsl.y * (1.0 + uP1 * 0.01), 0.0, 2.0);
    hsl.z = clamp(hsl.z + uP2 * 0.005, 0.0, 1.0);
    c = hsl2rgb(hsl);
  } else if (uOp < 2.5) {
    float bIn = clamp(uP0, 0.0, 0.95);
    float wIn = max(bIn + 0.02, uP1);
    c = clamp((c - bIn) / (wIn - bIn), 0.0, 1.0);
    float ig = 1.0 / max(0.1, uP2);
    c = pow(c, vec3(ig));
  } else if (uOp < 3.5) {
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    vec3 tinted = mix(uColorA, uColorB, l);
    c = mix(c, tinted, clamp(uP0, 0.0, 1.0));
  } else if (uOp < 4.5) {
    c = mix(1.0 - c, c, clamp(uP0, 0.0, 1.0));
  } else if (uOp < 5.5) {
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    l = (l - 0.5) * uP0 + 0.5;
    c = vec3(l);
  } else if (uOp < 6.5) {
    float lv = max(2.0, uP0);
    c = floor(clamp(c, 0.0, 1.0) * (lv - 0.001)) / (lv - 1.0);
  } else {
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = vec3(l >= uP0 ? 1.0 : 0.0);
  }
  fragColor = vec4(clamp(c, 0.0, 1.0), px.a);
}
`;

const LAYER_FX_FRAG_SRC = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uTexelSize;
uniform float uOp; // 0=copy..8=dropShadow, 9=ramp, 10=wipe, 11=fractal, 12=displace, 13=particles, 14=shatter, 15=waveWorld
uniform float uP0;
uniform float uP1;
uniform float uP2;
uniform float uTime;
uniform vec3 uColorA;
uniform vec3 uColorB;
out vec4 fragColor;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbmNoise(vec2 p) {
  float v = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 4; i++) {
    v += amp * valueNoise(p);
    p *= 2.04;
    amp *= 0.5;
  }
  return v;
}

void main() {
  if (uOp < 0.5) {
    fragColor = texture(uTex, vUv);
    return;
  }
  if (uOp < 1.5) {
    float k = uP0 * 0.01;
    vec4 center = texture(uTex, vUv);
    vec4 n = texture(uTex, clamp(vUv + vec2(0.0, uTexelSize.y), 0.0, 1.0));
    vec4 s = texture(uTex, clamp(vUv - vec2(0.0, uTexelSize.y), 0.0, 1.0));
    vec4 e = texture(uTex, clamp(vUv + vec2(uTexelSize.x, 0.0), 0.0, 1.0));
    vec4 w = texture(uTex, clamp(vUv - vec2(uTexelSize.x, 0.0), 0.0, 1.0));
    vec3 sharp = center.rgb * (1.0 + 4.0 * k) - (n.rgb + s.rgb + e.rgb + w.rgb) * k;
    fragColor = vec4(clamp(sharp, 0.0, 1.0), center.a);
    return;
  }
  if (uOp < 2.5) {
    vec2 centerVec = vUv - 0.5;
    float edgeWeight = mix(1.0, length(centerVec) * 2.0, clamp(uP1 * 0.01, 0.0, 1.0));
    vec2 shift = centerVec * uP0 * uTexelSize.x * 2.5 * edgeWeight;
    float r = texture(uTex, clamp(vUv + shift, 0.0, 1.0)).r;
    vec4 gPx = texture(uTex, vUv);
    float b = texture(uTex, clamp(vUv - shift, 0.0, 1.0)).b;
    fragColor = vec4(r, gPx.g, b, gPx.a);
    return;
  }
  if (uOp < 3.5) {
    vec2 stepUv = max(uTexelSize, vec2(uP0) * uTexelSize);
    vec2 snapped = floor(vUv / stepUv) * stepUv + 0.5 * stepUv;
    fragColor = texture(uTex, clamp(snapped, 0.0, 1.0));
    return;
  }
  if (uOp < 4.5) {
    float amp = uP0 * uTexelSize.x;
    float freq = 6.2831853 / max(8.0 * uTexelSize.y, uP1 * uTexelSize.y);
    float wave = sin(vUv.y * freq + uTime * uP2 * 2.5) * amp;
    fragColor = texture(uTex, clamp(vec2(vUv.x + wave, vUv.y), 0.0, 1.0));
    return;
  }
  if (uOp < 5.5) {
    vec2 d = vUv - 0.5;
    float r = length(d);
    float radMax = max(0.05, uP0 * 0.005);
    vec2 uv = vUv;
    if (r < radMax) {
      float pct = r / radMax;
      float k = uP1 * 0.01;
      float factor = k >= 0.0 ? mix(1.0, pct, k * 0.65) : mix(1.0, 1.0 / max(0.25, pct), -k * 0.35);
      uv = clamp(0.5 + d * factor, 0.0, 1.0);
    }
    fragColor = texture(uTex, uv);
    return;
  }
  if (uOp < 6.5) {
    vec3 tl = texture(uTex, clamp(vUv + vec2(-uTexelSize.x, uTexelSize.y), 0.0, 1.0)).rgb;
    vec3 tc = texture(uTex, clamp(vUv + vec2(0.0, uTexelSize.y), 0.0, 1.0)).rgb;
    vec3 tr = texture(uTex, clamp(vUv + vec2(uTexelSize.x, uTexelSize.y), 0.0, 1.0)).rgb;
    vec3 ml = texture(uTex, clamp(vUv + vec2(-uTexelSize.x, 0.0), 0.0, 1.0)).rgb;
    vec3 mc = texture(uTex, vUv).rgb;
    vec3 mr = texture(uTex, clamp(vUv + vec2(uTexelSize.x, 0.0), 0.0, 1.0)).rgb;
    vec3 bl = texture(uTex, clamp(vUv + vec2(-uTexelSize.x, -uTexelSize.y), 0.0, 1.0)).rgb;
    vec3 bc = texture(uTex, clamp(vUv + vec2(0.0, -uTexelSize.y), 0.0, 1.0)).rgb;
    vec3 br = texture(uTex, clamp(vUv + vec2(uTexelSize.x, -uTexelSize.y), 0.0, 1.0)).rgb;
    vec3 gx = -tl - 2.0 * ml - bl + tr + 2.0 * mr + br;
    vec3 gy = -tl - 2.0 * tc - tr + bl + 2.0 * bc + br;
    vec3 edges = clamp(1.0 - sqrt(gx * gx + gy * gy) * 1.4, 0.0, 1.0);
    float alpha = texture(uTex, vUv).a;
    fragColor = vec4(mix(edges, mc, clamp(uP0, 0.0, 1.0)), alpha);
    return;
  }
  if (uOp < 7.5) {
    float rad = radians(uP0);
    vec2 dir = vec2(cos(rad), sin(rad)) * uP1 * uTexelSize;
    vec4 acc = vec4(0.0);
    for (int i = -5; i <= 5; i++) {
      float t = float(i) / 5.0;
      acc += texture(uTex, clamp(vUv + dir * t, 0.0, 1.0));
    }
    fragColor = acc / 11.0;
    return;
  }
  // Drop shadow: uP0 = opacity(0..1), uP1 = offsetX(px), uP2 = offsetY(px), uTime = softness
  if (uOp < 8.5) {
    vec4 fg = texture(uTex, vUv);
    vec2 shUv = vUv - vec2(uP1 * uTexelSize.x, -uP2 * uTexelSize.y);
    float shA = 0.0;
    float radPx = max(0.5, uTime * 0.45);
    for (int ix = -1; ix <= 1; ix++) {
      for (int iy = -1; iy <= 1; iy++) {
        vec2 suv = shUv + vec2(float(ix), float(iy)) * uTexelSize * radPx;
        if (suv.x >= 0.0 && suv.x <= 1.0 && suv.y >= 0.0 && suv.y <= 1.0) {
          shA += texture(uTex, suv).a;
        }
      }
    }
    shA = (shA / 9.0) * clamp(uP0, 0.0, 1.0);
    vec3 outRgb = fg.rgb * fg.a + uColorA * shA * (1.0 - fg.a);
    float outA = fg.a + shA * (1.0 - fg.a);
    fragColor = vec4(outA > 0.001 ? outRgb / outA : vec3(0.0), clamp(outA, 0.0, 1.0));
    return;
  }
  if (uOp < 9.5) {
    // Gradient Ramp: uP0 = blendOriginal(0..1), uP1 = angleRad
    vec4 src = texture(uTex, vUv);
    vec2 d = vec2(cos(uP1), sin(uP1));
    float t = clamp(dot(vUv - 0.5, d) + 0.5, 0.0, 1.0);
    vec3 ramp = mix(uColorA, uColorB, t);
    fragColor = vec4(mix(ramp, src.rgb, clamp(uP0, 0.0, 1.0)), max(src.a, 1.0 - clamp(uP0, 0.0, 1.0)));
    return;
  }
  if (uOp < 10.5) {
    // Wipe Transition: uP0 = completion(0..1), uP1 = angleRad, uP2 = feather + radial flag
    vec4 src = texture(uTex, vUv);
    float isRadial = uP2 >= 2.0 ? 1.0 : 0.0;
    float feather = max(0.002, isRadial > 0.5 ? uP2 - 2.0 : uP2);
    float metric = isRadial > 0.5
      ? length(vUv - 0.5) * 1.42
      : clamp(dot(vUv - 0.5, vec2(cos(uP1), sin(uP1))) + 0.5, 0.0, 1.0);
    float mask = smoothstep(uP0 - feather, uP0 + feather, metric);
    fragColor = vec4(src.rgb, src.a * mask);
    return;
  }
  if (uOp < 11.5) {
    // Fractal Noise: uP0 = contrast, uP1 = scale, uP2 = blend(0..1)
    vec4 src = texture(uTex, vUv);
    float n = fbmNoise(vUv * max(1.0, uP1) + vec2(uTime * 0.25, uTime * 0.12));
    n = clamp((n - 0.5) * uP0 + 0.5, 0.0, 1.0);
    fragColor = vec4(mix(src.rgb, vec3(n), clamp(uP2, 0.0, 1.0)), src.a);
    return;
  }
  if (uOp < 12.5) {
    // Turbulent Displace: uP0 = amountPx, uP1 = scale, uP2 = evolutionSpeed
    float nx = fbmNoise(vUv * max(2.0, uP1 * 0.4) + vec2(uTime * uP2 * 0.4, 0.0)) - 0.5;
    float ny = fbmNoise(vUv * max(2.0, uP1 * 0.4) + vec2(5.2, 1.3 + uTime * uP2 * 0.4)) - 0.5;
    vec2 duv = vUv + vec2(nx, ny) * uP0 * uTexelSize * 2.0;
    fragColor = texture(uTex, clamp(duv, 0.0, 1.0));
    return;
  }
  if (uOp < 13.5) {
    // Particle Playground: uP0 = density, uP1 = speed, uP2 = size
    vec4 src = texture(uTex, vUv);
    vec3 glow = vec3(0.0);
    float cols = clamp(floor(8.0 + uP0 * 0.08), 8.0, 22.0);
    vec2 g = vUv * cols;
    vec2 cid = floor(g);
    vec2 f = fract(g);
    for (int ix = -1; ix <= 1; ix++) {
      for (int iy = -1; iy <= 1; iy++) {
        vec2 cell = cid + vec2(float(ix), float(iy));
        float h = hash21(cell);
        vec2 pos = vec2(0.5) + 0.35 * sin(uTime * (0.6 + h * 1.4) * (0.2 + uP1 * 0.02) + vec2(h * 6.28, h * 11.7));
        float d = length((f - vec2(float(ix), float(iy))) - pos);
        float rad = clamp(uP2 * 0.018, 0.04, 0.45);
        float spark = smoothstep(rad, 0.0, d);
        glow += mix(uColorA, uColorB, h) * spark;
      }
    }
    fragColor = vec4(clamp(src.rgb + glow, 0.0, 1.0), max(src.a, clamp(length(glow), 0.0, 1.0)));
    return;
  }
  if (uOp < 14.5) {
    // Shatter: uP0 = force(0..1), uP1 = shardGrid, uP2 = gravity
    float scale = max(4.0, uP1);
    vec2 g = vUv * scale;
    vec2 cid = floor(g);
    float h = hash21(cid);
    vec2 vel = vec2((h - 0.5) * 2.0, (fract(h * 17.3) - 0.35)) * uP0 * 0.25;
    float prog = fract(uTime * 0.35) * uP0;
    vec2 offset = vel * prog + vec2(0.0, uP2 * 0.002 * prog * prog);
    vec2 sampleUv = vUv - offset;
    if (sampleUv.x < 0.0 || sampleUv.x > 1.0 || sampleUv.y < 0.0 || sampleUv.y > 1.0) {
      fragColor = vec4(0.0);
    } else {
      fragColor = texture(uTex, sampleUv);
    }
    return;
  }
  // Wave World & Caustics: uP0 = amp(0..1), uP1 = freq, uP2 = damping
  float rCenter = length(vUv - 0.5);
  float att = exp(-rCenter * (1.0 + uP2 * 2.5));
  float ripple = sin(rCenter * uP1 * 6.2831853 - uTime * 4.5) * uP0 * 0.025 * att;
  vec2 waveUv = clamp(vUv + normalize(vUv - 0.5 + 1e-4) * ripple, 0.0, 1.0);
  vec4 wPx = texture(uTex, waveUv);
  float caustic = pow(max(0.0, cos(rCenter * uP1 * 6.2831853 - uTime * 4.5)), 6.0) * uP0 * att * 0.55;
  fragColor = vec4(clamp(wPx.rgb + uColorA * caustic, 0.0, 1.0), wPx.a);
}
`;

export interface WebGL2RendererInfo {
  available: boolean;
  renderer: string;
  vendor: string;
  webglVersion: string;
}

export interface WebGL2ProcessResult {
  ok: boolean;
  elapsedMs: number;
  renderer: string;
}

interface TargetSlot {
  tex: WebGLTexture;
  fbo: WebGLFramebuffer;
}

export class WebGL2EffectPipeline {
  private static canvas: HTMLCanvasElement | null = null;
  private static gl: WebGL2RenderingContext | null = null;
  private static initialized = false;
  private static initFailed = false;
  private static rendererName = 'Unknown GPU';
  private static vendorName = 'Unknown';
  private static webglVersion = 'WebGL2';

  private static vao: WebGLVertexArrayObject | null = null;
  private static vbo: WebGLBuffer | null = null;
  private static srcTex: WebGLTexture | null = null;
  private static dummyLutTex: WebGLTexture | null = null;
  private static lutTex: WebGLTexture | null = null;
  private static cachedLutRef: number[] | null = null;
  private static cachedLutSize = 0;

  private static colorProg: WebGLProgram | null = null;
  private static blurProg: WebGLProgram | null = null;
  private static bloomExtractProg: WebGLProgram | null = null;
  private static bloomCompProg: WebGLProgram | null = null;
  private static keyingProg: WebGLProgram | null = null;
  private static layerColorProg: WebGLProgram | null = null;
  private static layerFxProg: WebGLProgram | null = null;

  private static slotA: TargetSlot | null = null;
  private static slotB: TargetSlot | null = null;
  private static slotC: TargetSlot | null = null;
  private static allocWidth = 0;
  private static allocHeight = 0;
  private static uniformLocCache = new WeakMap<WebGLProgram, Map<string, WebGLUniformLocation | null>>();

  private static getUniformLocationCached(
    gl: WebGL2RenderingContext,
    prog: WebGLProgram,
    name: string
  ): WebGLUniformLocation | null {
    let map = this.uniformLocCache.get(prog);
    if (!map) {
      map = new Map<string, WebGLUniformLocation | null>();
      this.uniformLocCache.set(prog, map);
    }
    let loc = map.get(name);
    if (loc === undefined) {
      loc = gl.getUniformLocation(prog, name);
      map.set(name, loc);
    }
    return loc;
  }

  private static compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
    const sh = gl.createShader(type);
    if (!sh) throw new Error('WebGL2EffectPipeline: unable to create shader');
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(sh) || 'unknown compile error';
      gl.deleteShader(sh);
      throw new Error(`WebGL2 shader compile failed: ${log}`);
    }
    return sh;
  }

  private static createProgram(gl: WebGL2RenderingContext, vsSrc: string, fsSrc: string): WebGLProgram {
    const vs = this.compileShader(gl, gl.VERTEX_SHADER, vsSrc);
    const fs = this.compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
    const prog = gl.createProgram();
    if (!prog) throw new Error('WebGL2EffectPipeline: unable to create program');
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(prog) || 'unknown link error';
      gl.deleteProgram(prog);
      throw new Error(`WebGL2 program link failed: ${log}`);
    }
    return prog;
  }

  private static createRenderTarget(gl: WebGL2RenderingContext, w: number, h: number): TargetSlot {
    const tex = gl.createTexture();
    const fbo = gl.createFramebuffer();
    if (!tex || !fbo) throw new Error('WebGL2EffectPipeline: failed allocating render target');
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);

    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { tex, fbo };
  }

  private static disposeTargets(gl: WebGL2RenderingContext): void {
    for (const s of [this.slotA, this.slotB, this.slotC]) {
      if (!s) continue;
      gl.deleteFramebuffer(s.fbo);
      gl.deleteTexture(s.tex);
    }
    this.slotA = null;
    this.slotB = null;
    this.slotC = null;
    this.allocWidth = 0;
    this.allocHeight = 0;
  }

  private static ensureInit(): WebGL2RenderingContext | null {
    if (this.initFailed || typeof document === 'undefined') return null;
    if (this.initialized && this.gl && !this.gl.isContextLost()) {
      return this.gl;
    }

    try {
      if (!this.canvas) {
        this.canvas = document.createElement('canvas');
        this.canvas.addEventListener('webglcontextlost', (e) => {
          e.preventDefault();
          this.initialized = false;
        });
      }

      const gl = this.canvas.getContext('webgl2', {
        alpha: true,
        premultipliedAlpha: false,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance',
        antialias: false,
        depth: false,
        stencil: false,
      });
      if (!gl) {
        this.initFailed = true;
        return null;
      }

      this.webglVersion = String(gl.getParameter(gl.VERSION) || 'WebGL2');
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      if (dbg) {
        this.rendererName = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || 'WebGL2 GPU');
        this.vendorName = String(gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) || 'GPU');
      } else {
        this.rendererName = String(gl.getParameter(gl.RENDERER) || 'WebGL2 GPU');
        this.vendorName = String(gl.getParameter(gl.VENDOR) || 'GPU');
      }

      this.colorProg = this.createProgram(gl, VERT_SRC, COLOR_MASTER_FRAG_SRC);
      this.blurProg = this.createProgram(gl, VERT_SRC, BLUR_FRAG_SRC);
      this.bloomExtractProg = this.createProgram(gl, VERT_SRC, BLOOM_EXTRACT_FRAG_SRC);
      this.bloomCompProg = this.createProgram(gl, VERT_SRC, BLOOM_COMP_FRAG_SRC);
      this.keyingProg = this.createProgram(gl, VERT_SRC, KEYING_FRAG_SRC);
      this.layerColorProg = this.createProgram(gl, VERT_SRC, LAYER_COLOR_FRAG_SRC);
      this.layerFxProg = this.createProgram(gl, VERT_SRC, LAYER_FX_FRAG_SRC);

      const vao = gl.createVertexArray();
      const vbo = gl.createBuffer();
      if (!vao || !vbo) throw new Error('WebGL2EffectPipeline: failed allocating VAO/VBO');
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
        gl.STATIC_DRAW
      );
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.bindVertexArray(null);
      this.vao = vao;
      this.vbo = vbo;

      const srcTex = gl.createTexture();
      if (!srcTex) throw new Error('WebGL2EffectPipeline: failed creating src texture');
      gl.bindTexture(gl.TEXTURE_2D, srcTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      this.srcTex = srcTex;

      const dummyLut = gl.createTexture();
      if (!dummyLut) throw new Error('WebGL2EffectPipeline: failed creating dummy 3D LUT');
      gl.bindTexture(gl.TEXTURE_3D, dummyLut);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
      gl.texImage3D(
        gl.TEXTURE_3D,
        0,
        gl.RGBA8,
        1,
        1,
        1,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        new Uint8Array([0, 0, 0, 255])
      );
      this.dummyLutTex = dummyLut;
      this.cachedLutRef = null;
      this.cachedLutSize = 0;

      this.gl = gl;
      this.initialized = true;
      return gl;
    } catch {
      this.initFailed = true;
      return null;
    }
  }

  private static ensureSize(gl: WebGL2RenderingContext, width: number, height: number): void {
    if (this.allocWidth === width && this.allocHeight === height && this.slotA && this.slotB && this.slotC) {
      return;
    }
    this.disposeTargets(gl);
    if (this.canvas) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    this.slotA = this.createRenderTarget(gl, width, height);
    this.slotB = this.createRenderTarget(gl, width, height);
    this.slotC = this.createRenderTarget(gl, width, height);
    this.allocWidth = width;
    this.allocHeight = height;
  }

  private static syncLutTexture(
    gl: WebGL2RenderingContext,
    lut: StudioNodeParams['lut3d']
  ): WebGLTexture {
    if (!lut || lut.size < 2 || !lut.data || lut.data.length < lut.size * lut.size * lut.size * 3) {
      return this.dummyLutTex!;
    }
    if (this.lutTex && this.cachedLutRef === lut.data && this.cachedLutSize === lut.size) {
      return this.lutTex;
    }
    if (!this.lutTex) {
      this.lutTex = gl.createTexture();
    }
    const tex = this.lutTex!;
    const N = lut.size;
    const total = N * N * N;
    const rgba8 = new Uint8Array(total * 4);
    for (let i = 0; i < total; i++) {
      const s = i * 3;
      const d = i * 4;
      rgba8[d] = Math.max(0, Math.min(255, Math.round((lut.data[s] ?? 0) * 255)));
      rgba8[d + 1] = Math.max(0, Math.min(255, Math.round((lut.data[s + 1] ?? 0) * 255)));
      rgba8[d + 2] = Math.max(0, Math.min(255, Math.round((lut.data[s + 2] ?? 0) * 255)));
      rgba8[d + 3] = 255;
    }
    gl.bindTexture(gl.TEXTURE_3D, tex);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, N, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, rgba8);
    this.cachedLutRef = lut.data;
    this.cachedLutSize = N;
    return tex;
  }

  public static isAvailable(): boolean {
    return this.ensureInit() !== null;
  }

  public static getRendererInfo(): WebGL2RendererInfo {
    const ok = this.ensureInit() !== null;
    return {
      available: ok,
      renderer: this.rendererName,
      vendor: this.vendorName,
      webglVersion: this.webglVersion,
    };
  }

  private static runPassesToTarget(
    gl: WebGL2RenderingContext,
    width: number,
    height: number,
    frameNumber: number,
    params: StudioNodeParams,
    finalTargetFbo: WebGLFramebuffer | null
  ): void {
    let activeTex: WebGLTexture = this.srcTex!;
    let readSlot: TargetSlot | null = null;
    const texelX = 1.0 / Math.max(1, width);
    const texelY = 1.0 / Math.max(1, height);

    const glowInt = params.glowIntensity ?? 0;
    if (glowInt > 0.01 && this.slotA && this.slotB && this.slotC) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.slotB.fbo);
      gl.useProgram(this.bloomExtractProg!);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, activeTex);
      gl.uniform1i(this.getUniformLocationCached(gl, this.bloomExtractProg!, 'uTex'), 0);
      gl.uniform1f(this.getUniformLocationCached(gl, this.bloomExtractProg!, 'uThreshold'), params.glowThreshold ?? 0.85);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.slotC.fbo);
      gl.useProgram(this.blurProg!);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.slotB.tex);
      gl.uniform1i(this.getUniformLocationCached(gl, this.blurProg!, 'uTex'), 0);
      gl.uniform2f(this.getUniformLocationCached(gl, this.blurProg!, 'uTexelSize'), texelX, texelY);
      gl.uniform2f(this.getUniformLocationCached(gl, this.blurProg!, 'uDir'), 1.0, 0.0);
      gl.uniform1f(this.getUniformLocationCached(gl, this.blurProg!, 'uSigma'), 6.0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.slotB.fbo);
      gl.bindTexture(gl.TEXTURE_2D, this.slotC.tex);
      gl.uniform2f(this.getUniformLocationCached(gl, this.blurProg!, 'uDir'), 0.0, 1.0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.slotA.fbo);
      gl.useProgram(this.bloomCompProg!);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, activeTex);
      gl.uniform1i(this.getUniformLocationCached(gl, this.bloomCompProg!, 'uBaseTex'), 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.slotB.tex);
      gl.uniform1i(this.getUniformLocationCached(gl, this.bloomCompProg!, 'uBloomTex'), 1);
      gl.uniform1f(this.getUniformLocationCached(gl, this.bloomCompProg!, 'uIntensity'), glowInt);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      activeTex = this.slotA.tex;
      readSlot = this.slotA;
    }

    const blurSigma = params.blur ?? 0;
    if (blurSigma > 0.05 && this.slotB && this.slotC) {
      gl.useProgram(this.blurProg!);
      gl.uniform1i(this.getUniformLocationCached(gl, this.blurProg!, 'uTex'), 0);
      gl.uniform2f(this.getUniformLocationCached(gl, this.blurProg!, 'uTexelSize'), texelX, texelY);
      gl.uniform1f(this.getUniformLocationCached(gl, this.blurProg!, 'uSigma'), blurSigma);

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.slotB.fbo);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, activeTex);
      gl.uniform2f(this.getUniformLocationCached(gl, this.blurProg!, 'uDir'), 1.0, 0.0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.slotC.fbo);
      gl.bindTexture(gl.TEXTURE_2D, this.slotB.tex);
      gl.uniform2f(this.getUniformLocationCached(gl, this.blurProg!, 'uDir'), 0.0, 1.0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      activeTex = this.slotC.tex;
      readSlot = this.slotC;
    }

    const chosenFbo =
      finalTargetFbo !== null
        ? finalTargetFbo
        : null;
    if (finalTargetFbo !== null) {
      // Avoid feedback loop if caller didn't pick a distinct slot
      const safeOut =
        readSlot === this.slotA ? this.slotB!.fbo : finalTargetFbo === this.srcTex ? this.slotA!.fbo : finalTargetFbo;
      gl.bindFramebuffer(gl.FRAMEBUFFER, safeOut);
    } else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, chosenFbo);
    }

    gl.useProgram(this.colorProg!);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, activeTex);
    gl.uniform1i(this.getUniformLocationCached(gl, this.colorProg!, 'uTex'), 0);

    const lut = params.lut3d;
    const lutTex = this.syncLutTexture(gl, lut);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_3D, lutTex);
    gl.uniform1i(this.getUniformLocationCached(gl, this.colorProg!, 'uLutTex'), 1);

    gl.uniform1f(this.getUniformLocationCached(gl, this.colorProg!, 'uExposure'), params.exposure);
    gl.uniform1f(this.getUniformLocationCached(gl, this.colorProg!, 'uContrast'), params.contrast);
    gl.uniform1f(this.getUniformLocationCached(gl, this.colorProg!, 'uSaturation'), params.saturation);
    gl.uniform1f(this.getUniformLocationCached(gl, this.colorProg!, 'uOpacity'), Math.max(0, Math.min(1, params.transform.opacity)));
    gl.uniform1f(this.getUniformLocationCached(gl, this.colorProg!, 'uVignette'), params.vignette);
    gl.uniform1f(this.getUniformLocationCached(gl, this.colorProg!, 'uGrain'), params.grain);
    gl.uniform1f(this.getUniformLocationCached(gl, this.colorProg!, 'uFrameSeed'), (frameNumber % 997) * 0.0137);
    gl.uniform1f(this.getUniformLocationCached(gl, this.colorProg!, 'uToneMapAces'), params.toneMapAces ? 1.0 : 0.0);

    const hasLut = Boolean(lut && lut.size >= 2 && lut.data?.length);
    gl.uniform1f(this.getUniformLocationCached(gl, this.colorProg!, 'uHasLut'), hasLut ? 1.0 : 0.0);
    gl.uniform1f(this.getUniformLocationCached(gl, this.colorProg!, 'uLutIntensity'), lut?.intensity ?? 1.0);
    gl.uniform1f(this.getUniformLocationCached(gl, this.colorProg!, 'uLutSize'), lut?.size ?? 1);
    const dMin = lut?.domainMin ?? [0, 0, 0];
    const dMax = lut?.domainMax ?? [1, 1, 1];
    gl.uniform3f(this.getUniformLocationCached(gl, this.colorProg!, 'uLutDomainMin'), dMin[0], dMin[1], dMin[2]);
    gl.uniform3f(this.getUniformLocationCached(gl, this.colorProg!, 'uLutDomainMax'), dMax[0], dMax[1], dMax[2]);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  /**
   * Zero-readback GPU presentation path: uploads a rasterized 2D canvas directly as a
   * WebGL2 texture (`UNPACK_FLIP_Y_WEBGL = true`), runs bloom/blur/color shaders into
   * the default canvas framebuffer, and returns an upright GPU `ImageBitmap`.
   */
  public static async renderCanvasToBitmap(
    sourceCanvas: HTMLCanvasElement,
    width: number,
    height: number,
    frameNumber: number,
    params: StudioNodeParams
  ): Promise<{ bitmap: ImageBitmap; elapsedMs: number; renderer: string } | null> {
    const t0 = performance.now();
    const gl = this.ensureInit();
    if (!gl || !this.canvas || !this.srcTex || !this.vao || !this.colorProg || !this.blurProg || !this.bloomExtractProg || !this.bloomCompProg) {
      return null;
    }

    try {
      this.ensureSize(gl, width, height);
      gl.viewport(0, 0, width, height);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.bindVertexArray(this.vao);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.srcTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, sourceCanvas);

      this.runPassesToTarget(gl, width, height, frameNumber, params, null);
      gl.bindVertexArray(null);

      const bitmap = await createImageBitmap(this.canvas);
      return {
        bitmap,
        elapsedMs: Number((performance.now() - t0).toFixed(2)),
        renderer: this.rendererName,
      };
    } catch {
      return null;
    }
  }

  public static processRGBA(
    pixels: Uint8Array | Uint8ClampedArray,
    width: number,
    height: number,
    frameNumber: number,
    params: StudioNodeParams
  ): WebGL2ProcessResult {
    const t0 = performance.now();
    const gl = this.ensureInit();
    if (!gl || !this.srcTex || !this.vao || !this.colorProg || !this.blurProg || !this.bloomExtractProg || !this.bloomCompProg || !this.slotA) {
      return { ok: false, elapsedMs: 0, renderer: this.rendererName };
    }

    try {
      this.ensureSize(gl, width, height);
      const uint8View =
        pixels instanceof Uint8Array
          ? pixels
          : new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength);

      gl.viewport(0, 0, width, height);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.bindVertexArray(this.vao);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.srcTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, uint8View);

      this.runPassesToTarget(gl, width, height, frameNumber, params, this.slotA.fbo);

      // Read graded pixels straight back from bound FBO into caller's RGBA buffer
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, uint8View);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindVertexArray(null);

      return {
        ok: true,
        elapsedMs: Number((performance.now() - t0).toFixed(2)),
        renderer: this.rendererName,
      };
    } catch {
      return { ok: false, elapsedMs: 0, renderer: this.rendererName };
    }
  }

  private static parseHexRgb(hex: string | undefined, fallback: [number, number, number]): [number, number, number] {
    if (!hex) return fallback;
    const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
    if (!m) return fallback;
    const n = parseInt(m[1], 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }

  /**
   * Executes an ordered stack of per-layer GPU GLSL effects (Keylight/Chroma Key, Luma Key,
   * Gaussian/Directional Blur, HDR Glow, Drop Shadow, Lumetri/HueSat/Levels/Tint/Invert/BW,
   * Chromatic Aberration, Mosaic, Wave Warp, Spherize, Sharpen, Vignette/Grain) directly on GPU FBOs,
   * painting back onto `targetCtx` without any CPU `readPixels` copy.
   */
  public static applyLayerEffectsToCanvas(
    sourceCanvas: HTMLCanvasElement,
    targetCtx: CanvasRenderingContext2D,
    width: number,
    height: number,
    frameNumber: number,
    effects: ClipEffect[]
  ): boolean {
    const gl = this.ensureInit();
    if (
      !gl ||
      !this.canvas ||
      !this.srcTex ||
      !this.vao ||
      !this.keyingProg ||
      !this.layerColorProg ||
      !this.layerFxProg ||
      !this.blurProg ||
      !this.bloomExtractProg ||
      !this.bloomCompProg
    ) {
      return false;
    }

    const activeEffects = effects.filter((e) => e.enabled && resolveEffectSpec(e.name).kernel !== 'ai-roto');
    if (activeEffects.length === 0) return false;

    try {
      this.ensureSize(gl, width, height);
      if (!this.slotA || !this.slotB || !this.slotC) return false;

      gl.viewport(0, 0, width, height);
      gl.disable(gl.BLEND);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.bindVertexArray(this.vao);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.srcTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, sourceCanvas);

      let activeTex: WebGLTexture = this.srcTex;
      let writeToA = true;
      const texelX = 1.0 / Math.max(1, width);
      const texelY = 1.0 / Math.max(1, height);

      const nextSlot = (): TargetSlot => {
        const s = writeToA ? this.slotA! : this.slotB!;
        writeToA = !writeToA;
        return s;
      };

      for (const fx of activeEffects) {
        const spec = resolveEffectSpec(fx.name);
        const p = fx.params || {};
        const cp = fx.colorParams || {};

        if (spec.kernel === 'keying-chroma' || spec.kernel === 'keying-luma') {
          const out = nextSlot();
          const keyRgb = this.parseHexRgb(cp.screenColor, [0, 0.69, 0.25]);
          gl.bindFramebuffer(gl.FRAMEBUFFER, out.fbo);
          gl.useProgram(this.keyingProg);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, activeTex);
          gl.uniform1i(this.getUniformLocationCached(gl, this.keyingProg, 'uTex'), 0);
          gl.uniform3f(this.getUniformLocationCached(gl, this.keyingProg, 'uKeyColor'), keyRgb[0], keyRgb[1], keyRgb[2]);
          gl.uniform1f(this.getUniformLocationCached(gl, this.keyingProg, 'uMode'), spec.kernel === 'keying-luma' ? 1.0 : 0.0);
          gl.uniform1f(
            this.getUniformLocationCached(gl, this.keyingProg, 'uTolerance'),
            spec.kernel === 'keying-luma' ? (p.threshold ?? 28) * 0.01 : (p.tolerance ?? 36) * 0.012
          );
          gl.uniform1f(this.getUniformLocationCached(gl, this.keyingProg, 'uFeather'), (p.feather ?? 14) * 0.01);
          gl.uniform1f(this.getUniformLocationCached(gl, this.keyingProg, 'uDespill'), (p.despill ?? 70) * 0.01);
          gl.uniform1f(this.getUniformLocationCached(gl, this.keyingProg, 'uChoke'), (p.choke ?? 0) * 0.01);
          gl.uniform1f(this.getUniformLocationCached(gl, this.keyingProg, 'uInvert'), (p.invertMatte ?? 0) >= 0.5 ? 1.0 : 0.0);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
          activeTex = out.tex;
        } else if (spec.kernel === 'blur-gaussian') {
          const sigma = Math.max(0.1, (p.blurriness ?? 14) * 0.45);
          const out1 = this.slotC;
          const out2 = nextSlot();
          gl.useProgram(this.blurProg);
          gl.uniform1i(this.getUniformLocationCached(gl, this.blurProg, 'uTex'), 0);
          gl.uniform2f(this.getUniformLocationCached(gl, this.blurProg, 'uTexelSize'), texelX, texelY);
          gl.uniform1f(this.getUniformLocationCached(gl, this.blurProg, 'uSigma'), sigma);

          gl.bindFramebuffer(gl.FRAMEBUFFER, out1.fbo);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, activeTex);
          gl.uniform2f(this.getUniformLocationCached(gl, this.blurProg, 'uDir'), 1.0, 0.0);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

          gl.bindFramebuffer(gl.FRAMEBUFFER, out2.fbo);
          gl.bindTexture(gl.TEXTURE_2D, out1.tex);
          gl.uniform2f(this.getUniformLocationCached(gl, this.blurProg, 'uDir'), 0.0, 1.0);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
          activeTex = out2.tex;
        } else if (spec.kernel === 'glow') {
          const thr = (p.threshold ?? 55) * 0.01;
          const sigma = Math.max(1.0, (p.radius ?? 24) * 0.35);
          const intensity = Math.max(0, p.intensity ?? 1.45);
          const outComp = nextSlot();

          gl.bindFramebuffer(gl.FRAMEBUFFER, this.slotC.fbo);
          gl.useProgram(this.bloomExtractProg);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, activeTex);
          gl.uniform1i(this.getUniformLocationCached(gl, this.bloomExtractProg, 'uTex'), 0);
          gl.uniform1f(this.getUniformLocationCached(gl, this.bloomExtractProg, 'uThreshold'), thr);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

          gl.useProgram(this.blurProg);
          gl.uniform1i(this.getUniformLocationCached(gl, this.blurProg, 'uTex'), 0);
          gl.uniform2f(this.getUniformLocationCached(gl, this.blurProg, 'uTexelSize'), texelX, texelY);
          gl.uniform1f(this.getUniformLocationCached(gl, this.blurProg, 'uSigma'), sigma);

          gl.bindFramebuffer(gl.FRAMEBUFFER, outComp.fbo);
          gl.bindTexture(gl.TEXTURE_2D, this.slotC.tex);
          gl.uniform2f(this.getUniformLocationCached(gl, this.blurProg, 'uDir'), 1.0, 0.0);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

          gl.bindFramebuffer(gl.FRAMEBUFFER, this.slotC.fbo);
          gl.bindTexture(gl.TEXTURE_2D, outComp.tex);
          gl.uniform2f(this.getUniformLocationCached(gl, this.blurProg, 'uDir'), 0.0, 1.0);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

          gl.bindFramebuffer(gl.FRAMEBUFFER, outComp.fbo);
          gl.useProgram(this.bloomCompProg);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, activeTex);
          gl.uniform1i(this.getUniformLocationCached(gl, this.bloomCompProg, 'uBaseTex'), 0);
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, this.slotC.tex);
          gl.uniform1i(this.getUniformLocationCached(gl, this.bloomCompProg, 'uBloomTex'), 1);
          gl.uniform1f(this.getUniformLocationCached(gl, this.bloomCompProg, 'uIntensity'), intensity);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
          activeTex = outComp.tex;
        } else if (
          spec.kernel === 'color-grade' ||
          spec.kernel === 'hue-sat' ||
          spec.kernel === 'levels' ||
          spec.kernel === 'tint' ||
          spec.kernel === 'invert' ||
          spec.kernel === 'bw' ||
          spec.kernel === 'posterize' ||
          spec.kernel === 'threshold'
        ) {
          const out = nextSlot();
          gl.bindFramebuffer(gl.FRAMEBUFFER, out.fbo);
          gl.useProgram(this.layerColorProg);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, activeTex);
          gl.uniform1i(this.getUniformLocationCached(gl, this.layerColorProg, 'uTex'), 0);

          const opMap: Record<string, number> = {
            'color-grade': 0,
            'hue-sat': 1,
            levels: 2,
            tint: 3,
            invert: 4,
            bw: 5,
            posterize: 6,
            threshold: 7,
          };
          const op = opMap[spec.kernel] ?? 0;
          gl.uniform1f(this.getUniformLocationCached(gl, this.layerColorProg, 'uOp'), op);

          let p0 = 0, p1 = 1, p2 = 1, p3 = 0;
          if (spec.kernel === 'color-grade') {
            p0 = p.exposure ?? 0.25;
            p1 = p.contrast ?? 1.18;
            p2 = p.saturation ?? 1.12;
          } else if (spec.kernel === 'hue-sat') {
            p0 = p.hue ?? 0;
            p1 = p.saturation ?? 30;
            p2 = p.lightness ?? 0;
          } else if (spec.kernel === 'levels') {
            p0 = (p.blackIn ?? 8) * 0.01;
            p1 = (p.whiteIn ?? 92) * 0.01;
            p2 = p.gamma ?? 1.0;
          } else if (spec.kernel === 'tint') {
            p0 = (p.amount ?? 85) * 0.01;
          } else if (spec.kernel === 'invert') {
            p0 = (p.blend ?? 0) * 0.01;
          } else if (spec.kernel === 'bw') {
            p0 = p.contrast ?? 1.2;
          } else if (spec.kernel === 'posterize') {
            p0 = p.levels ?? 6;
          } else if (spec.kernel === 'threshold') {
            p0 = (p.level ?? 50) * 0.01;
          }
          const cA = this.parseHexRgb(cp.mapBlack, [0.04, 0.02, 0.12]);
          const cB = this.parseHexRgb(cp.mapWhite, [0.75, 0.52, 0.99]);
          gl.uniform1f(this.getUniformLocationCached(gl, this.layerColorProg, 'uP0'), p0);
          gl.uniform1f(this.getUniformLocationCached(gl, this.layerColorProg, 'uP1'), p1);
          gl.uniform1f(this.getUniformLocationCached(gl, this.layerColorProg, 'uP2'), p2);
          gl.uniform1f(this.getUniformLocationCached(gl, this.layerColorProg, 'uP3'), p3);
          gl.uniform3f(this.getUniformLocationCached(gl, this.layerColorProg, 'uColorA'), cA[0], cA[1], cA[2]);
          gl.uniform3f(this.getUniformLocationCached(gl, this.layerColorProg, 'uColorB'), cB[0], cB[1], cB[2]);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
          activeTex = out.tex;
        } else if (spec.kernel === 'vignette' || spec.kernel === 'grain') {
          const out = nextSlot();
          gl.bindFramebuffer(gl.FRAMEBUFFER, out.fbo);
          gl.useProgram(this.colorProg!);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, activeTex);
          gl.uniform1i(this.getUniformLocationCached(gl, this.colorProg!, 'uTex'), 0);
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_3D, this.dummyLutTex!);
          gl.uniform1i(this.getUniformLocationCached(gl, this.colorProg!, 'uLutTex'), 1);
          gl.uniform1f(this.getUniformLocationCached(gl, this.colorProg!, 'uExposure'), 0);
          gl.uniform1f(this.getUniformLocationCached(gl, this.colorProg!, 'uContrast'), 1);
          gl.uniform1f(this.getUniformLocationCached(gl, this.colorProg!, 'uSaturation'), 1);
          gl.uniform1f(this.getUniformLocationCached(gl, this.colorProg!, 'uOpacity'), 1);
          gl.uniform1f(this.getUniformLocationCached(gl, this.colorProg!, 'uVignette'), spec.kernel === 'vignette' ? (p.vignette ?? 48) * 0.01 : 0);
          gl.uniform1f(this.getUniformLocationCached(gl, this.colorProg!, 'uGrain'), spec.kernel === 'grain' ? (p.grain ?? 32) * 0.015 : 0);
          gl.uniform1f(this.getUniformLocationCached(gl, this.colorProg!, 'uFrameSeed'), (frameNumber % 997) * 0.0137);
          gl.uniform1f(this.getUniformLocationCached(gl, this.colorProg!, 'uToneMapAces'), 0);
          gl.uniform1f(this.getUniformLocationCached(gl, this.colorProg!, 'uHasLut'), 0);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
          activeTex = out.tex;
        } else {
          const out = nextSlot();
          gl.bindFramebuffer(gl.FRAMEBUFFER, out.fbo);
          gl.useProgram(this.layerFxProg);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, activeTex);
          gl.uniform1i(this.getUniformLocationCached(gl, this.layerFxProg, 'uTex'), 0);
          gl.uniform2f(this.getUniformLocationCached(gl, this.layerFxProg, 'uTexelSize'), texelX, texelY);
          gl.uniform1f(this.getUniformLocationCached(gl, this.layerFxProg, 'uTime'), frameNumber / 30.0);

          const fxOpMap: Record<string, number> = {
            sharpen: 1,
            chromatic: 2,
            mosaic: 3,
            'wave-warp': 4,
            spherize: 5,
            'find-edges': 6,
            'blur-directional': 7,
            'drop-shadow': 8,
            'gradient-ramp': 9,
            wipe: 10,
            'fractal-noise': 11,
            displace: 12,
            particles: 13,
            shatter: 14,
            'wave-world': 15,
          };
          const op = fxOpMap[spec.kernel] ?? 1;
          gl.uniform1f(this.getUniformLocationCached(gl, this.layerFxProg, 'uOp'), op);

          let p0 = 0, p1 = 0, p2 = 1;
          let colA: [number, number, number] = [0, 0, 0];
          let colB: [number, number, number] = [0.66, 0.33, 0.97];
          if (spec.kernel === 'sharpen') {
            p0 = p.amount ?? 110;
          } else if (spec.kernel === 'chromatic') {
            p0 = p.intensity ?? 10;
            p1 = p.dispersion ?? 50;
          } else if (spec.kernel === 'mosaic') {
            p0 = p.blocks ?? 28;
          } else if (spec.kernel === 'wave-warp') {
            p0 = p.waveHeight ?? 14;
            p1 = p.waveWidth ?? 48;
            p2 = p.speed ?? 1.6;
          } else if (spec.kernel === 'spherize') {
            p0 = p.radius ?? 55;
            p1 = p.bulge ?? 45;
          } else if (spec.kernel === 'find-edges') {
            p0 = (p.blend ?? 0) * 0.01;
          } else if (spec.kernel === 'blur-directional') {
            p0 = p.angle ?? 0;
            p1 = p.length ?? 22;
          } else if (spec.kernel === 'drop-shadow') {
            const rad = ((p.direction ?? 135) * Math.PI) / 180;
            const dist = p.distance ?? 16;
            p0 = (p.opacity ?? 75) * 0.01;
            p1 = Math.cos(rad) * dist;
            p2 = Math.sin(rad) * dist;
            gl.uniform1f(this.getUniformLocationCached(gl, this.layerFxProg, 'uTime'), p.softness ?? 12);
            colA = this.parseHexRgb(cp.shadowColor, [0, 0, 0]);
          } else if (spec.kernel === 'gradient-ramp') {
            p0 = (p.blend ?? 35) * 0.01;
            p1 = ((p.angle ?? 45) * Math.PI) / 180;
            colA = this.parseHexRgb(cp.startColor, [0.12, 0.11, 0.29]);
            colB = this.parseHexRgb(cp.endColor, [0.66, 0.33, 0.97]);
          } else if (spec.kernel === 'wipe') {
            p0 = (p.completion ?? 28) * 0.01;
            p1 = ((p.angle ?? 45) * Math.PI) / 180;
            const fth = (p.feather ?? 12) * 0.005;
            p2 = (p.radial ?? 0) >= 0.5 ? 2.0 + fth : fth;
          } else if (spec.kernel === 'fractal-noise') {
            p0 = (p.contrast ?? 125) * 0.01;
            p1 = p.scale ?? 10;
            p2 = (p.blend ?? 65) * 0.01;
          } else if (spec.kernel === 'displace') {
            p0 = p.amount ?? 26;
            p1 = p.size ?? 18;
            p2 = p.evolution ?? 1.5;
          } else if (spec.kernel === 'particles') {
            p0 = p.birthRate ?? 85;
            p1 = p.velocity ?? 45;
            p2 = p.size ?? 9;
            colA = this.parseHexRgb(cp.colorA, [0.94, 0.67, 0.99]);
            colB = this.parseHexRgb(cp.colorB, [0.22, 0.74, 0.97]);
          } else if (spec.kernel === 'shatter') {
            p0 = (p.force ?? 40) * 0.01;
            p1 = p.repetitions ?? 12;
            p2 = p.gravity ?? 35;
          } else if (spec.kernel === 'wave-world') {
            p0 = (p.amplitude ?? 55) * 0.01;
            p1 = p.frequency ?? 14;
            p2 = (p.damping ?? 25) * 0.01;
            colA = this.parseHexRgb(cp.tint, [0.38, 0.65, 0.98]);
          }
          gl.uniform1f(this.getUniformLocationCached(gl, this.layerFxProg, 'uP0'), p0);
          gl.uniform1f(this.getUniformLocationCached(gl, this.layerFxProg, 'uP1'), p1);
          gl.uniform1f(this.getUniformLocationCached(gl, this.layerFxProg, 'uP2'), p2);
          gl.uniform3f(this.getUniformLocationCached(gl, this.layerFxProg, 'uColorA'), colA[0], colA[1], colA[2]);
          gl.uniform3f(this.getUniformLocationCached(gl, this.layerFxProg, 'uColorB'), colB[0], colB[1], colB[2]);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
          activeTex = out.tex;
        }
      }

      // Final blit from activeTex -> WebGL2 default framebuffer, then drawImage onto 2D targetCtx (zero readPixels!)
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(this.layerFxProg);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, activeTex);
      gl.uniform1i(this.getUniformLocationCached(gl, this.layerFxProg, 'uTex'), 0);
      gl.uniform1f(this.getUniformLocationCached(gl, this.layerFxProg, 'uOp'), 0.0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindVertexArray(null);

      targetCtx.save();
      targetCtx.setTransform(1, 0, 0, 1, 0, 0);
      targetCtx.clearRect(0, 0, width, height);
      targetCtx.drawImage(this.canvas, 0, 0, width, height);
      targetCtx.restore();
      return true;
    } catch {
      return false;
    }
  }
}

export default WebGL2EffectPipeline;
