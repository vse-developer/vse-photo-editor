/**
 * VSE Photo Editor — WebGL Shader & Canvas 2D Adjustment Engine
 *
 * Processes all Light (Exposure, Brightness, Contrast, Highlights, Shadows,
 * Whites, Blacks) and Color (Temperature, Tint, Vibrance, Saturation) edits
 * on the GPU using a WebGL fragment shader for smooth 60fps interaction on
 * mobile devices.
 *
 * Automatically falls back to an equivalent Canvas 2D pixel pipeline if WebGL
 * is unavailable or if a full-resolution export exceeds the GPU's
 * MAX_TEXTURE_SIZE limit.
 */

'use strict';

(function attachAdjustmentEngine(global) {
  const VERTEX_SHADER_SOURCE = `
    attribute vec2 aPosition;
    attribute vec2 aTexCoord;
    varying vec2 vTexCoord;

    void main() {
      gl_Position = vec4(aPosition, 0.0, 1.0);
      vTexCoord = aTexCoord;
    }
  `;

  const FRAGMENT_SHADER_SOURCE = `
    precision highp float;

    uniform sampler2D uTexture;
    varying vec2 vTexCoord;

    // Light uniforms (normalized -1.0 to +1.0)
    uniform float uBrightness;
    uniform float uContrast;
    uniform float uExposure;
    uniform float uHighlights;
    uniform float uShadows;
    uniform float uWhites;
    uniform float uBlacks;

    // Color uniforms (normalized -1.0 to +1.0)
    uniform float uTemperature;
    uniform float uTint;
    uniform float uVibrance;
    uniform float uSaturation;

    // HSL mixer uniforms: 8 bands (Red, Orange, Yellow, Green, Aqua, Blue, Purple, Magenta)
    // Each vec3 stores (hue / 100.0, sat / 100.0, lum / 100.0)
    uniform float uHasHsl;
    uniform vec3 uHslAdjust[8];

    // Tone Curve 256x4 lookup table texture (Row 0: RGB, Row 1: Red, Row 2: Green, Row 3: Blue)
    uniform float uHasCurve;
    uniform sampler2D uCurveLut;

    // Local Masks (maximum 8 local adjustments: Linear, Radial, Brush, and AI masks)
    uniform float uMaskCount;
    uniform float uAspect;
    uniform float uShowMaskIndex;
    uniform vec3 uShowMaskColor;
    uniform vec2 uTexelStep;
    uniform sampler2D uBrushAtlas;
    uniform vec4 uMaskGeom[8];   // Linear: (x1, y1, x2, y2), Radial: (cx, cy, rx, ry), Raster: (slot, halfTexelY, halfTexelX, 0)
    uniform vec4 uMaskExtra[8];  // (angle, featherNorm, invert, type: 0=linear, 1=radial, 2=raster)
    uniform vec3 uMaskAdjA[8];   // (exposure, contrast, highlights) normalized -1..1
    uniform vec3 uMaskAdjB[8];   // (shadows, temperature, saturation) normalized -1..1
    uniform vec3 uMaskAdjC[8];   // (tint, clarity, dehaze) normalized -1..1
    uniform vec3 uMaskAdjD[8];   // (sharpen, noise, visible [0|1]) normalized 0..1

    // Spot Removal (up to 20 spots, applied FIRST before all other adjustments)
    uniform float uSpotCount;
    uniform vec4 uSpotGeom[20];    // (x, y, sourceX, sourceY) in normalized photo UV (0..1, top-left origin)
    uniform vec3 uSpotParams[20];  // (radius, opacity [0..1], mode [0=heal, 1=clone])

    // Color Grading: Shadows, Midtones, Highlights & Global wheels
    // Each vec3 holds (hueNorm [0..1], satNorm [0..1], lumNorm [-1..1])
    uniform float uHasGrading;
    uniform vec3 uGradeShadows;
    uniform vec3 uGradeMidtones;
    uniform vec3 uGradeHighlights;
    uniform vec3 uGradeGlobal;
    uniform float uGradeBlending;  // 0..1
    uniform float uGradeBalance;   // -1..+1

    // Effects (Vignette & Grain) — applied in base pass ONLY when multi-pass Detail is inactive
    uniform float uApplyEffectsInBase;
    uniform float uHasVignette;
    uniform vec4 uVignetteParams;  // (amount -1..1, midpoint 0..1, roundness -1..1, feather 0..1)
    uniform vec3 uCropRow0;        // image UV -> cropped normalized UV row 0
    uniform vec3 uCropRow1;        // image UV -> cropped normalized UV row 1
    uniform float uCropAspect;     // crop width / crop height in pixels
    uniform float uHasGrain;
    uniform vec4 uGrainParams;     // (amount 0..1, size 0..1, roughness 0..1, seed 0..1000)
    uniform vec3 uGrainMetrics;    // (width, height, radiusScale)

    // Visible-region tile mapping for crisp zoomed-in rendering on mid-range devices
    uniform vec4 uTileRect;        // (u0, v0, uWidth, vHeight) in normalized full-photo UV [0..1]
    uniform float uHasOverviewTex;
    uniform sampler2D uOverviewTex;

    float getLuminance(vec3 c) {
      return dot(c, vec3(0.2126, 0.7152, 0.0722));
    }

    vec3 rgbToHsl(vec3 c) {
      float maxC = max(c.r, max(c.g, c.b));
      float minC = min(c.r, min(c.g, c.b));
      float d = maxC - minC;
      float l = (maxC + minC) * 0.5;
      float s = 0.0;
      float h = 0.0;

      if (d > 0.00001) {
        s = l > 0.5 ? d / max(0.00001, 2.0 - maxC - minC) : d / max(0.00001, maxC + minC);
        if (maxC == c.r) {
          h = (c.g - c.b) / d + (c.g < c.b ? 6.0 : 0.0);
        } else if (maxC == c.g) {
          h = (c.b - c.r) / d + 2.0;
        } else {
          h = (c.r - c.g) / d + 4.0;
        }
        h /= 6.0;
      }
      return vec3(h, s, l);
    }

    float hueToRgb(float p, float q, float t) {
      float tt = fract(t);
      if (tt < (1.0 / 6.0)) return p + (q - p) * 6.0 * tt;
      if (tt < 0.5) return q;
      if (tt < (2.0 / 3.0)) return p + (q - p) * ((2.0 / 3.0) - tt) * 6.0;
      return p;
    }

    vec3 hslToRgb(vec3 hsl) {
      float h = fract(hsl.x);
      float s = clamp(hsl.y, 0.0, 1.0);
      float l = clamp(hsl.z, 0.0, 1.0);
      if (s <= 0.00001) {
        return vec3(l);
      }
      float q = l < 0.5 ? l * (1.0 + s) : l + s - l * s;
      float p = 2.0 * l - q;
      return vec3(
        hueToRgb(p, q, h + (1.0 / 3.0)),
        hueToRgb(p, q, h),
        hueToRgb(p, q, h - (1.0 / 3.0))
      );
    }

    float computeMaskWeight(vec2 imgUv, vec4 geom, vec4 extra) {
      if (extra.w >= 1.5) {
        // Raster mask (Brush or AI mask): sample from 8-slot grayscale alpha atlas
        float slot = floor(geom.x + 0.5);
        float halfTexelY = geom.y;
        float halfTexelX = geom.z;
        float u = clamp(imgUv.x, halfTexelX, 1.0 - halfTexelX);
        float v = clamp(imgUv.y, 0.0, 1.0);
        float minBandV = slot / 8.0 + halfTexelY;
        float maxBandV = (slot + 1.0) / 8.0 - halfTexelY;
        float bandV = clamp((slot + v) / 8.0, minBandV, maxBandV);
        return texture2D(uBrushAtlas, vec2(u, bandV)).r;
      }

      vec2 p = vec2(imgUv.x * uAspect, imgUv.y);
      if (extra.w < 0.5) {
        // Linear gradient: full effect (1.0) at start handle, smooth fade to 0.0 at end handle
        vec2 a = vec2(geom.x * uAspect, geom.y);
        vec2 b = vec2(geom.z * uAspect, geom.w);
        vec2 ab = b - a;
        float lenSq = dot(ab, ab);
        if (lenSq < 0.000001) return 0.5;
        float t = clamp(dot(p - a, ab) / lenSq, 0.0, 1.0);
        return 1.0 - smoothstep(0.0, 1.0, t);
      } else {
        // Radial ellipse: centered at (cx, cy) with radii (rx, ry) and angle
        vec2 cPos = vec2(geom.x * uAspect, geom.y);
        vec2 d = p - cPos;
        float cosA = cos(extra.x);
        float sinA = sin(extra.x);
        vec2 localD = vec2(d.x * cosA + d.y * sinA, -d.x * sinA + d.y * cosA);
        float dist = length(vec2(localD.x / max(geom.z, 0.002), localD.y / max(geom.w, 0.002)));
        float featherNorm = clamp(extra.y, 0.0, 1.0);
        float inner = max(0.0, 1.0 - featherNorm * 0.985);
        float outer = max(inner + 0.015, 1.0);
        float w = 1.0 - smoothstep(inner, outer, dist);
        if (extra.z > 0.5) {
          w = 1.0 - w;
        }
        return w;
      }
    }

    vec3 applyMaskLocalAdjust(vec3 baseC, vec3 adjA, vec3 adjB, vec3 adjC, vec3 adjD, vec2 texUv) {
      vec3 c = baseC;
      // Exposure (-2 to +2 stops)
      if (adjA.x != 0.0) {
        c = clamp(c * exp2(adjA.x * 2.0), 0.0, 1.0);
      }
      // Contrast
      if (adjA.y != 0.0) {
        float cScaled = adjA.y * 160.0;
        float factor = (259.0 * (cScaled + 255.0)) / (255.0 * (259.0 - cScaled));
        c = clamp((c - 0.5) * factor + 0.5, 0.0, 1.0);
      }
      // Highlights & Shadows
      if (adjA.z != 0.0 || adjB.x != 0.0) {
        float lum = getLuminance(c);
        if (adjA.z != 0.0) {
          c += smoothstep(0.45, 0.95, lum) * adjA.z * 0.45;
        }
        if (adjB.x != 0.0) {
          c += (1.0 - smoothstep(0.05, 0.55, lum)) * adjB.x * 0.45;
        }
        c = clamp(c, 0.0, 1.0);
      }
      // Temperature & Tint
      if (adjB.y != 0.0 || adjC.x != 0.0) {
        c.r += adjB.y * 0.18 + adjC.x * 0.10;
        c.g += adjB.y * 0.03 - adjC.x * 0.16;
        c.b -= adjB.y * 0.18 - adjC.x * 0.10;
        c = clamp(c, 0.0, 1.0);
      }
      // Saturation
      if (adjB.z != 0.0) {
        float luma = getLuminance(c);
        c = clamp(mix(vec3(luma), c, 1.0 + adjB.z), 0.0, 1.0);
      }
      // Local Clarity, Dehaze, Sharpness & Noise Reduction
      if (abs(adjC.y) > 0.001 || abs(adjC.z) > 0.001 || adjD.x > 0.001 || adjD.y > 0.001) {
        vec3 origCenter = texture2D(uTexture, texUv).rgb;
        vec2 fStep = uTexelStep * 1.4;
        vec3 avgFine = (
          texture2D(uTexture, clamp(texUv + vec2(fStep.x, 0.0), 0.0, 1.0)).rgb +
          texture2D(uTexture, clamp(texUv - vec2(fStep.x, 0.0), 0.0, 1.0)).rgb +
          texture2D(uTexture, clamp(texUv + vec2(0.0, fStep.y), 0.0, 1.0)).rgb +
          texture2D(uTexture, clamp(texUv - vec2(0.0, fStep.y), 0.0, 1.0)).rgb
        ) * 0.25;
        vec2 wStep = uTexelStep * 4.0;
        vec3 avgWide = (
          texture2D(uTexture, clamp(texUv + vec2(wStep.x, wStep.y), 0.0, 1.0)).rgb +
          texture2D(uTexture, clamp(texUv + vec2(-wStep.x, wStep.y), 0.0, 1.0)).rgb +
          texture2D(uTexture, clamp(texUv + vec2(wStep.x, -wStep.y), 0.0, 1.0)).rgb +
          texture2D(uTexture, clamp(texUv - vec2(wStep.x, wStep.y), 0.0, 1.0)).rgb
        ) * 0.25;

        if (adjD.y > 0.001) {
          float yNow = getLuminance(c);
          float ySmooth = yNow + (getLuminance(avgFine) - getLuminance(origCenter));
          float diffY = abs(yNow - ySmooth);
          float nrW = clamp(adjD.y * 0.85 * exp(-(diffY * diffY) / 0.006), 0.0, 0.90);
          vec3 smoothedC = clamp(c + (avgFine - origCenter), 0.0, 1.0);
          c = mix(c, smoothedC, nrW);
        }
        if (abs(adjC.z) > 0.001) {
          if (adjC.z > 0.0) {
            float haze = mix(min(avgWide.r, min(avgWide.g, avgWide.b)), getLuminance(avgWide), 0.2);
            float t = max(0.28, 1.0 - adjC.z * 0.65 * clamp(haze * 1.1, 0.0, 1.0));
            c = clamp((c - vec3(0.92, 0.94, 0.97) * (1.0 - t)) / t, 0.0, 1.0);
          } else {
            c = clamp(mix(c, vec3(0.86, 0.89, 0.94), (-adjC.z) * 0.55), 0.0, 1.0);
          }
        }
        if (abs(adjC.y) > 0.001) {
          float lumC = getLuminance(c);
          float wMid = clamp(4.0 * lumC * (1.0 - lumC), 0.0, 1.0);
          vec3 hiWide = origCenter - avgWide;
          c = clamp(c + hiWide * (adjC.y * 0.72 * (0.25 + 0.75 * wMid)), 0.0, 1.0);
        }
        if (adjD.x > 0.001) {
          float lumDiff = getLuminance(origCenter - avgFine);
          c = clamp(c + vec3(clamp(lumDiff * adjD.x * 1.35, -0.35, 0.35)), 0.0, 1.0);
        }
      }
      return c;
    }

    vec3 sampleImageUv(vec2 globalImgUv) {
      vec2 tileImgUv = (globalImgUv - uTileRect.xy) / max(uTileRect.zw, vec2(0.0001));
      if (
        uHasOverviewTex > 0.5 &&
        (tileImgUv.x < 0.0 || tileImgUv.x > 1.0 || tileImgUv.y < 0.0 || tileImgUv.y > 1.0)
      ) {
        vec2 ov = clamp(globalImgUv, vec2(0.0), vec2(1.0));
        return texture2D(uOverviewTex, vec2(ov.x, 1.0 - ov.y)).rgb;
      }
      vec2 clampedTile = clamp(tileImgUv, vec2(0.0), vec2(1.0));
      return texture2D(uTexture, vec2(clampedTile.x, 1.0 - clampedTile.y)).rgb;
    }

    vec3 applySpotRemoval(vec3 baseC, vec2 imgUv) {
      vec3 c = baseC;
      for (int i = 0; i < 20; i++) {
        if (float(i) >= uSpotCount) break;
        vec4 geom = uSpotGeom[i];
        vec3 params = uSpotParams[i];
        float radius = max(0.002, params.x);
        float opacity = clamp(params.y, 0.0, 1.0);
        float mode = params.z;

        // Keep spots circular in pixel space regardless of image aspect ratio
        vec2 radUv = vec2(
          radius * min(1.0, 1.0 / max(0.001, uAspect)),
          radius * min(1.0, uAspect)
        );
        vec2 target = geom.xy;
        vec2 source = geom.zw;
        vec2 rel = (imgUv - target) / max(radUv, vec2(0.0001));
        float dist = length(rel);

        if (dist < 1.0 && opacity > 0.0001) {
          float edgeAlpha = 1.0 - smoothstep(0.45, 1.0, dist);
          float w = edgeAlpha * opacity;
          if (w > 0.0001) {
            vec2 srcUv = clamp(source + (imgUv - target), vec2(0.0), vec2(1.0));
            vec3 srcC = sampleImageUv(srcUv);
            vec3 replacement = srcC;

            if (mode < 0.5) {
              // Heal mode: extract high-frequency texture from source and blend onto
              // the target boundary's smooth surrounding colors and brightness
              vec2 sd = radUv * 0.42;
              vec2 sdDiag = sd * 0.70710678;
              vec3 srcBlur = srcC;
              srcBlur += sampleImageUv(srcUv + vec2(sd.x, 0.0));
              srcBlur += sampleImageUv(srcUv - vec2(sd.x, 0.0));
              srcBlur += sampleImageUv(srcUv + vec2(0.0, sd.y));
              srcBlur += sampleImageUv(srcUv - vec2(0.0, sd.y));
              srcBlur += sampleImageUv(srcUv + sdDiag);
              srcBlur += sampleImageUv(srcUv + vec2(-sdDiag.x, sdDiag.y));
              srcBlur += sampleImageUv(srcUv + vec2(sdDiag.x, -sdDiag.y));
              srcBlur += sampleImageUv(srcUv - sdDiag);
              srcBlur /= 9.0;
              vec3 srcDetail = srcC - srcBlur;

              vec3 ringSum = vec3(0.0);
              float weightSum = 0.0;
              for (int k = 0; k < 8; k++) {
                float ang = float(k) * 0.785398163;
                vec2 dir = vec2(cos(ang), sin(ang));
                vec2 ringUv = clamp(target + dir * 1.15 * radUv, vec2(0.0), vec2(1.0));
                vec2 diff = rel - dir * 1.15;
                float wk = 1.0 / (dot(diff, diff) + 0.08);
                ringSum += wk * sampleImageUv(ringUv);
                weightSum += wk;
              }
              vec3 targetBase = ringSum / max(weightSum, 0.0001);
              replacement = clamp(targetBase + srcDetail, 0.0, 1.0);
            }

            c = mix(c, replacement, w);
          }
        }
      }
      return c;
    }

    // Converts a Color Grading wheel (hue 0..1, sat 0..1) into a zero-luminance chroma vector
    vec3 wheelToChroma(float hueNorm, float satNorm) {
      if (satNorm <= 0.0001) return vec3(0.0);
      vec3 pureRgb = hslToRgb(vec3(fract(hueNorm), 1.0, 0.5));
      float yPure = getLuminance(pureRgb);
      return (pureRgb - vec3(yPure)) * satNorm;
    }

    vec3 applyColorGrading(vec3 c) {
      float lum = getLuminance(c);
      float pivot = clamp(0.5 - uGradeBalance * 0.25, 0.18, 0.82);
      float overlap = mix(0.08, 0.48, clamp(uGradeBlending, 0.0, 1.0));

      float wSh = 1.0 - smoothstep(clamp(pivot - overlap, 0.0, 0.96), clamp(pivot + overlap * 0.35, 0.04, 1.0), lum);
      float wHi = smoothstep(clamp(pivot - overlap * 0.35, 0.0, 0.96), clamp(pivot + overlap, 0.04, 1.0), lum);
      float wMid = clamp(4.0 * lum * (1.0 - lum) * mix(0.65, 1.25, clamp(uGradeBlending, 0.0, 1.0)), 0.0, 1.0);

      vec3 chromaShift =
        wSh * wheelToChroma(uGradeShadows.x, uGradeShadows.y) * 0.55 +
        wMid * wheelToChroma(uGradeMidtones.x, uGradeMidtones.y) * 0.55 +
        wHi * wheelToChroma(uGradeHighlights.x, uGradeHighlights.y) * 0.55 +
        wheelToChroma(uGradeGlobal.x, uGradeGlobal.y) * 0.55;

      float lumaShift =
        wSh * uGradeShadows.z * 0.28 +
        wMid * uGradeMidtones.z * 0.32 +
        wHi * uGradeHighlights.z * 0.28 +
        uGradeGlobal.z * 0.35;

      return clamp(c + chromaShift + vec3(lumaShift), 0.0, 1.0);
    }

    // Vignette aligned to the cropped, rotated & straightened frame
    vec3 applyVignetteEffect(vec3 c, vec2 imgUv) {
      vec2 dUv = imgUv - vec2(0.5);
      float cx = uCropRow0.x * dUv.x + uCropRow0.y * dUv.y + uCropRow0.z;
      float cy = uCropRow1.x * dUv.x + uCropRow1.y * dUv.y + uCropRow1.z;
      vec2 p = vec2(cx * 2.0 - 1.0, cy * 2.0 - 1.0);

      float roundness = clamp(uVignetteParams.z, -1.0, 1.0);
      float ar = clamp(uCropAspect, 0.25, 4.0);
      float sqrtAr = sqrt(ar);
      vec2 circP = vec2(p.x * sqrtAr, p.y / sqrtAr);
      vec2 vp = mix(p, circP, max(0.0, roundness));

      float minkP = roundness < 0.0 ? mix(2.0, 6.0, -roundness) : 2.0;
      float ax = max(0.0001, abs(vp.x));
      float ay = max(0.0001, abs(vp.y));
      float dist = pow(pow(ax, minkP) + pow(ay, minkP), 1.0 / minkP);

      float mid = 0.15 + 1.05 * clamp(uVignetteParams.y, 0.0, 1.0);
      float feather = 0.04 + 0.95 * clamp(uVignetteParams.w, 0.0, 1.0);
      float edgeStart = max(0.0, mid - feather * 0.55);
      float edgeEnd = max(edgeStart + 0.02, mid + feather * 0.75);
      float vigMask = smoothstep(edgeStart, edgeEnd, dist);

      float amount = uVignetteParams.x;
      if (amount < 0.0) {
        c *= mix(1.0, exp2(amount * 2.4), vigMask);
      } else {
        c = mix(c, vec3(1.0) - (vec3(1.0) - c) * exp2(-amount * 2.2), vigMask);
      }
      return clamp(c, 0.0, 1.0);
    }

    // Artifact-free GPU hash for fixed-seed organic film grain
    float grainHash21(vec2 p, float seed) {
      vec3 p3 = fract(
        vec3(p.x + seed * 0.37, p.y + seed * 0.73, p.x + seed * 0.19) *
        vec3(0.1031, 0.1030, 0.0973)
      );
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    float grainValueNoise(vec2 p, float seed) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      float a = grainHash21(i, seed);
      float b = grainHash21(i + vec2(1.0, 0.0), seed);
      float c = grainHash21(i + vec2(0.0, 1.0), seed);
      float d = grainHash21(i + vec2(1.0, 1.0), seed);
      return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
    }

    // Scale-invariant photographic grain stronger in mid-tones, softer in deep blacks & bright whites
    vec3 applyGrainEffect(vec3 c, vec2 imgUv) {
      vec2 refPx = vec2(imgUv.x * uGrainMetrics.x, imgUv.y * uGrainMetrics.y) / max(0.25, uGrainMetrics.z);
      float cellSize = mix(0.65, 3.8, clamp(uGrainParams.y, 0.0, 1.0));
      vec2 gCoord = refPx / cellSize;

      float seed = uGrainParams.w;
      float n1 = grainValueNoise(gCoord, seed) * 2.0 - 1.0;
      float n2 = grainValueNoise(gCoord * 2.07 + vec2(17.3, 31.7), seed + 13.0) * 2.0 - 1.0;
      float micro = grainHash21(floor(refPx) + vec2(5.1, 9.7), seed + 29.0) * 2.0 - 1.0;

      float rough = clamp(uGrainParams.z, 0.0, 1.0);
      float coarseVsRough = mix(n1, 0.55 * n1 + 0.35 * n2 + 0.25 * micro, rough);

      float lum = getLuminance(c);
      float midEnv = 0.22 + 0.78 * clamp(4.0 * lum * (1.0 - lum), 0.0, 1.0);
      float strength = clamp(uGrainParams.x, 0.0, 1.0) * 0.16 * midEnv;
      return clamp(c + vec3(coarseVsRough * strength), 0.0, 1.0);
    }

    void main() {
      vec4 texel = texture2D(uTexture, vTexCoord);
      vec3 c = texel.rgb;
      // Map tile pixel coordinates to global full-photo UV [0..1] (top-left origin)
      vec2 globalImgUv = uTileRect.xy + vec2(vTexCoord.x, 1.0 - vTexCoord.y) * uTileRect.zw;

      // 0. Spot Removal (Heal & Clone) — applied first before all tone/color edits
      if (uSpotCount > 0.5) {
        c = applySpotRemoval(c, globalImgUv);
      }

      // 1. Exposure (-2.0 to +2.0 EV stops)
      if (uExposure != 0.0) {
        c = clamp(c * exp2(uExposure * 2.0), 0.0, 1.0);
      }

      // 2. Brightness
      if (uBrightness != 0.0) {
        c = clamp(c + uBrightness * 0.45, 0.0, 1.0);
      }

      // 3. Contrast (centered at 0.5)
      if (uContrast != 0.0) {
        float cScaled = uContrast * 160.0;
        float factor = (259.0 * (cScaled + 255.0)) / (255.0 * (259.0 - cScaled));
        c = clamp((c - 0.5) * factor + 0.5, 0.0, 1.0);
      }

      // 4. Tone zones: Highlights, Shadows, Whites, Blacks
      if (uHighlights != 0.0 || uShadows != 0.0 || uWhites != 0.0 || uBlacks != 0.0) {
        float lum = getLuminance(c);

        if (uHighlights != 0.0) {
          float hiMask = smoothstep(0.45, 0.95, lum);
          c += hiMask * uHighlights * 0.45;
        }

        if (uShadows != 0.0) {
          float shMask = 1.0 - smoothstep(0.05, 0.55, lum);
          c += shMask * uShadows * 0.45;
        }

        if (uWhites != 0.0) {
          float whMask = smoothstep(0.55, 1.0, lum);
          c += whMask * uWhites * 0.40;
          if (uWhites > 0.0) {
            c *= (1.0 + uWhites * 0.12);
          }
        }

        if (uBlacks != 0.0) {
          float blMask = 1.0 - smoothstep(0.0, 0.45, lum);
          c += blMask * uBlacks * 0.35;
        }

        c = clamp(c, 0.0, 1.0);
      }

      // 5. White Balance: Temperature (blue <-> amber) & Tint (green <-> magenta)
      if (uTemperature != 0.0 || uTint != 0.0) {
        c.r += uTemperature * 0.18 + uTint * 0.10;
        c.g += uTemperature * 0.03 - uTint * 0.16;
        c.b -= uTemperature * 0.18 - uTint * 0.10;
        c = clamp(c, 0.0, 1.0);
      }

      // 6. Selective 8-Band HSL (Hue, Saturation, Luminance with smooth neighbor falloff)
      if (uHasHsl > 0.5) {
        vec3 hsl = rgbToHsl(c);
        float chromaGuard = smoothstep(0.0, 0.08, hsl.y);
        if (chromaGuard > 0.0001) {
          float hDeg = hsl.x * 360.0;

          // Piecewise smoothstep partition of unity around [0, 360) degrees:
          // Red(0), Orange(30), Yellow(60), Green(120), Aqua(180), Blue(240), Purple(275), Magenta(320)
          float wRed     = hDeg >= 320.0 ? smoothstep(320.0, 360.0, hDeg) : (1.0 - smoothstep(0.0, 30.0, hDeg));
          float wOrange  = smoothstep(0.0, 30.0, hDeg)   * (1.0 - smoothstep(30.0, 60.0, hDeg));
          float wYellow  = smoothstep(30.0, 60.0, hDeg)  * (1.0 - smoothstep(60.0, 120.0, hDeg));
          float wGreen   = smoothstep(60.0, 120.0, hDeg) * (1.0 - smoothstep(120.0, 180.0, hDeg));
          float wAqua    = smoothstep(120.0, 180.0, hDeg)* (1.0 - smoothstep(180.0, 240.0, hDeg));
          float wBlue    = smoothstep(180.0, 240.0, hDeg)* (1.0 - smoothstep(240.0, 275.0, hDeg));
          float wPurple  = smoothstep(240.0, 275.0, hDeg)* (1.0 - smoothstep(275.0, 320.0, hDeg));
          float wMagenta = smoothstep(275.0, 320.0, hDeg)* (1.0 - smoothstep(320.0, 360.0, hDeg));

          vec3 hslAdj =
            wRed     * uHslAdjust[0] +
            wOrange  * uHslAdjust[1] +
            wYellow  * uHslAdjust[2] +
            wGreen   * uHslAdjust[3] +
            wAqua    * uHslAdjust[4] +
            wBlue    * uHslAdjust[5] +
            wPurple  * uHslAdjust[6] +
            wMagenta * uHslAdjust[7];

          // Shift hue up to +/- 30 degrees smoothly
          hsl.x = fract(hsl.x + hslAdj.x * (30.0 / 360.0) * chromaGuard);
          // Scale saturation cleanly (-100% desaturates to 0, +100% doubles saturation)
          hsl.y = clamp(hsl.y * (1.0 + hslAdj.y * chromaGuard), 0.0, 1.0);
          // Adjust luminance with highlight/shadow protection near extremes
          float midToneScale = 1.0 - 0.5 * abs(2.0 * hsl.z - 1.0);
          hsl.z = clamp(hsl.z + hslAdj.z * 0.30 * chromaGuard * midToneScale, 0.0, 1.0);

          c = clamp(hslToRgb(hsl), 0.0, 1.0);
        }
      }

      // 7. Vibrance (smart saturation targeting muted colors)
      if (uVibrance != 0.0) {
        float luma = getLuminance(c);
        float maxC = max(c.r, max(c.g, c.b));
        float minC = min(c.r, min(c.g, c.b));
        float sat = maxC - minC;
        float skinProtect = uVibrance > 0.0
          ? (1.0 - 0.35 * clamp((c.r - c.b) * 2.0, 0.0, 1.0))
          : 1.0;
        float vibAmount = uVibrance * (1.0 - sat) * skinProtect;
        c = clamp(mix(vec3(luma), c, 1.0 + vibAmount * 0.9), 0.0, 1.0);
      }

      // 8. Saturation (uniform saturation)
      if (uSaturation != 0.0) {
        float luma = getLuminance(c);
        c = clamp(mix(vec3(luma), c, 1.0 + uSaturation), 0.0, 1.0);
      }

      // 9. Tone Curve (256-value lookup table texture per channel: R/G/B then master RGB)
      if (uHasCurve > 0.5) {
        float rU = (c.r * 255.0 + 0.5) / 256.0;
        float gU = (c.g * 255.0 + 0.5) / 256.0;
        float bU = (c.b * 255.0 + 0.5) / 256.0;

        float rCh = texture2D(uCurveLut, vec2(rU, 0.375)).r;
        float gCh = texture2D(uCurveLut, vec2(gU, 0.625)).g;
        float bCh = texture2D(uCurveLut, vec2(bU, 0.875)).b;

        c.r = texture2D(uCurveLut, vec2((rCh * 255.0 + 0.5) / 256.0, 0.125)).r;
        c.g = texture2D(uCurveLut, vec2((gCh * 255.0 + 0.5) / 256.0, 0.125)).g;
        c.b = texture2D(uCurveLut, vec2((bCh * 255.0 + 0.5) / 256.0, 0.125)).b;
        c = clamp(c, 0.0, 1.0);
      }

      // 10. Local Masks (up to 8 Linear, Radial, Brush, or AI masks)
      if (uMaskCount > 0.5) {
        for (int i = 0; i < 8; i++) {
          if (float(i) < uMaskCount) {
            float w = computeMaskWeight(globalImgUv, uMaskGeom[i], uMaskExtra[i]);
            vec3 aA = uMaskAdjA[i];
            vec3 aB = uMaskAdjB[i];
            vec3 aC = uMaskAdjC[i];
            vec3 aD = uMaskAdjD[i];
            bool isVisible = aD.z > 0.5;
            bool hasEdits =
              any(notEqual(aA, vec3(0.0))) ||
              any(notEqual(aB, vec3(0.0))) ||
              any(notEqual(aC, vec3(0.0))) ||
              aD.x > 0.0001 ||
              aD.y > 0.0001;
            if (isVisible && w > 0.0001 && hasEdits) {
              vec3 localC = applyMaskLocalAdjust(c, aA, aB, aC, aD, vTexCoord);
              c = mix(c, localC, w);
            }
            if (uShowMaskIndex >= -0.5 && abs(float(i) - uShowMaskIndex) < 0.25) {
              c = mix(c, uShowMaskColor, w * 0.52);
            }
          }
        }
      }

      // 11. Color Grading (Shadows, Midtones, Highlights & Global)
      if (uHasGrading > 0.5) {
        c = applyColorGrading(c);
      }

      // 12. Effects (Vignette + Film Grain) when single-pass base shader is the final output
      if (uApplyEffectsInBase > 0.5) {
        if (uHasVignette > 0.5) {
          c = applyVignetteEffect(c, globalImgUv);
        }
        if (uHasGrain > 0.5) {
          c = applyGrainEffect(c, globalImgUv);
        }
      }

      gl_FragColor = vec4(c, texel.a);
    }
  `;

  /**
   * Separable Gaussian blur fragment shader used in offscreen FBO horizontal and
   * vertical passes for Texture, Clarity, Dehaze, Sharpening, and Noise Reduction.
   */
  const BLUR_FRAGMENT_SHADER_SOURCE = `
    precision highp float;

    uniform sampler2D uTexture;
    uniform vec2 uTexelOffset;
    uniform float uFastBlur;
    varying vec2 vTexCoord;

    void main() {
      if (uFastBlur > 0.5) {
        // Lightweight 5-tap separable Gaussian used while dragging sliders
        vec4 sum = texture2D(uTexture, vTexCoord) * 0.382928;
        sum += texture2D(uTexture, clamp(vTexCoord + uTexelOffset * 1.0, 0.0, 1.0)) * 0.241732;
        sum += texture2D(uTexture, clamp(vTexCoord - uTexelOffset * 1.0, 0.0, 1.0)) * 0.241732;
        sum += texture2D(uTexture, clamp(vTexCoord + uTexelOffset * 2.0, 0.0, 1.0)) * 0.066804;
        sum += texture2D(uTexture, clamp(vTexCoord - uTexelOffset * 2.0, 0.0, 1.0)) * 0.066804;
        gl_FragColor = sum;
        return;
      }

      // Full-quality 13-tap symmetric Gaussian (sigma = 2.0)
      vec4 sum = texture2D(uTexture, vTexCoord) * 0.199100;
      sum += texture2D(uTexture, clamp(vTexCoord + uTexelOffset * 1.0, 0.0, 1.0)) * 0.176160;
      sum += texture2D(uTexture, clamp(vTexCoord - uTexelOffset * 1.0, 0.0, 1.0)) * 0.176160;
      sum += texture2D(uTexture, clamp(vTexCoord + uTexelOffset * 2.0, 0.0, 1.0)) * 0.121292;
      sum += texture2D(uTexture, clamp(vTexCoord - uTexelOffset * 2.0, 0.0, 1.0)) * 0.121292;
      sum += texture2D(uTexture, clamp(vTexCoord + uTexelOffset * 3.0, 0.0, 1.0)) * 0.064923;
      sum += texture2D(uTexture, clamp(vTexCoord - uTexelOffset * 3.0, 0.0, 1.0)) * 0.064923;
      sum += texture2D(uTexture, clamp(vTexCoord + uTexelOffset * 4.0, 0.0, 1.0)) * 0.027063;
      sum += texture2D(uTexture, clamp(vTexCoord - uTexelOffset * 4.0, 0.0, 1.0)) * 0.027063;
      sum += texture2D(uTexture, clamp(vTexCoord + uTexelOffset * 5.0, 0.0, 1.0)) * 0.008786;
      sum += texture2D(uTexture, clamp(vTexCoord - uTexelOffset * 5.0, 0.0, 1.0)) * 0.008786;
      sum += texture2D(uTexture, clamp(vTexCoord + uTexelOffset * 6.0, 0.0, 1.0)) * 0.002226;
      sum += texture2D(uTexture, clamp(vTexCoord - uTexelOffset * 6.0, 0.0, 1.0)) * 0.002226;
      gl_FragColor = sum;
    }
  `;

  /**
   * Detail composite fragment shader combining base pixels with fine and wide
   * Gaussian blur buffers for Color/Luminance NR, Dehaze, Clarity, Texture,
   * and Edge-Masked Sharpening.
   */
  const DETAIL_FRAGMENT_SHADER_SOURCE = `
    precision highp float;

    uniform sampler2D uBaseTex;
    uniform sampler2D uFineBlurTex;
    uniform sampler2D uWideBlurTex;
    uniform vec2 uTexelSize;

    uniform float uTexture;
    uniform float uClarity;
    uniform float uDehaze;
    uniform float uSharpenAmount;
    uniform float uSharpenDetail;
    uniform float uSharpenMasking;
    uniform float uNrLuminance;
    uniform float uNrColor;
    uniform float uFastMode;

    // Vignette & Grain applied after Detail passes so Sharpen/NR do not alter film grain or vignette falloff
    uniform float uHasVignette;
    uniform vec4 uVignetteParams;
    uniform vec3 uCropRow0;
    uniform vec3 uCropRow1;
    uniform float uCropAspect;
    uniform float uHasGrain;
    uniform vec4 uGrainParams;
    uniform vec3 uGrainMetrics;
    uniform vec4 uTileRect;

    varying vec2 vTexCoord;

    float getLuminance(vec3 c) {
      return dot(c, vec3(0.2126, 0.7152, 0.0722));
    }

    vec3 applyVignetteEffect(vec3 c, vec2 imgUv) {
      vec2 dUv = imgUv - vec2(0.5);
      float cx = uCropRow0.x * dUv.x + uCropRow0.y * dUv.y + uCropRow0.z;
      float cy = uCropRow1.x * dUv.x + uCropRow1.y * dUv.y + uCropRow1.z;
      vec2 p = vec2(cx * 2.0 - 1.0, cy * 2.0 - 1.0);

      float roundness = clamp(uVignetteParams.z, -1.0, 1.0);
      float ar = clamp(uCropAspect, 0.25, 4.0);
      float sqrtAr = sqrt(ar);
      vec2 circP = vec2(p.x * sqrtAr, p.y / sqrtAr);
      vec2 vp = mix(p, circP, max(0.0, roundness));

      float minkP = roundness < 0.0 ? mix(2.0, 6.0, -roundness) : 2.0;
      float ax = max(0.0001, abs(vp.x));
      float ay = max(0.0001, abs(vp.y));
      float dist = pow(pow(ax, minkP) + pow(ay, minkP), 1.0 / minkP);

      float mid = 0.15 + 1.05 * clamp(uVignetteParams.y, 0.0, 1.0);
      float feather = 0.04 + 0.95 * clamp(uVignetteParams.w, 0.0, 1.0);
      float edgeStart = max(0.0, mid - feather * 0.55);
      float edgeEnd = max(edgeStart + 0.02, mid + feather * 0.75);
      float vigMask = smoothstep(edgeStart, edgeEnd, dist);

      float amount = uVignetteParams.x;
      if (amount < 0.0) {
        c *= mix(1.0, exp2(amount * 2.4), vigMask);
      } else {
        c = mix(c, vec3(1.0) - (vec3(1.0) - c) * exp2(-amount * 2.2), vigMask);
      }
      return clamp(c, 0.0, 1.0);
    }

    float grainHash21(vec2 p, float seed) {
      vec3 p3 = fract(
        vec3(p.x + seed * 0.37, p.y + seed * 0.73, p.x + seed * 0.19) *
        vec3(0.1031, 0.1030, 0.0973)
      );
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    float grainValueNoise(vec2 p, float seed) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      float a = grainHash21(i, seed);
      float b = grainHash21(i + vec2(1.0, 0.0), seed);
      float c = grainHash21(i + vec2(0.0, 1.0), seed);
      float d = grainHash21(i + vec2(1.0, 1.0), seed);
      return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
    }

    vec3 applyGrainEffect(vec3 c, vec2 imgUv) {
      vec2 refPx = vec2(imgUv.x * uGrainMetrics.x, imgUv.y * uGrainMetrics.y) / max(0.25, uGrainMetrics.z);
      float cellSize = mix(0.65, 3.8, clamp(uGrainParams.y, 0.0, 1.0));
      vec2 gCoord = refPx / cellSize;

      float seed = uGrainParams.w;
      float n1 = grainValueNoise(gCoord, seed) * 2.0 - 1.0;
      float n2 = grainValueNoise(gCoord * 2.07 + vec2(17.3, 31.7), seed + 13.0) * 2.0 - 1.0;
      float micro = grainHash21(floor(refPx) + vec2(5.1, 9.7), seed + 29.0) * 2.0 - 1.0;

      float rough = clamp(uGrainParams.z, 0.0, 1.0);
      float coarseVsRough = mix(n1, 0.55 * n1 + 0.35 * n2 + 0.25 * micro, rough);

      float lum = getLuminance(c);
      float midEnv = 0.22 + 0.78 * clamp(4.0 * lum * (1.0 - lum), 0.0, 1.0);
      float strength = clamp(uGrainParams.x, 0.0, 1.0) * 0.16 * midEnv;
      return clamp(c + vec3(coarseVsRough * strength), 0.0, 1.0);
    }

    void main() {
      vec4 baseSample = texture2D(uBaseTex, vTexCoord);
      vec3 c = baseSample.rgb;
      vec3 fineBlur = texture2D(uFineBlurTex, vTexCoord).rgb;
      vec3 wideBlur = texture2D(uWideBlurTex, vTexCoord).rgb;

      // 1. Color Noise Reduction (smooths chrominance Cb/Cr while keeping luminance sharp)
      if (uNrColor > 0.001) {
        vec3 chromaRef = mix(fineBlur, wideBlur, 0.45);
        float yBase = getLuminance(c);
        float yRef = getLuminance(chromaRef);
        float edgeProtect = 1.0 - 0.5 * smoothstep(0.08, 0.34, abs(yBase - yRef));
        float nrCW = clamp(uNrColor * 0.90 * edgeProtect, 0.0, 0.95);

        float crBase = c.r - yBase;
        float cbBase = c.b - yBase;
        float crRef = chromaRef.r - yRef;
        float cbRef = chromaRef.b - yRef;

        float crNew = mix(crBase, crRef, nrCW);
        float cbNew = mix(cbBase, cbRef, nrCW);

        float rOut = yBase + crNew;
        float bOut = yBase + cbNew;
        float gOut = yBase - (0.2126 * crNew + 0.0722 * cbNew) / 0.7152;
        c = clamp(vec3(rOut, gOut, bOut), 0.0, 1.0);
      }

      // 2. Luminance Noise Reduction (edge-preserving smoothing on subtle grain fluctuations)
      if (uNrLuminance > 0.001) {
        float yCur = getLuminance(c);
        float ySmooth = getLuminance(fineBlur);
        float diff = yCur - ySmooth;
        float sigma = 0.025 + 0.095 * uNrLuminance;
        float bilateral = exp(-(diff * diff) / max(0.0001, 2.0 * sigma * sigma));
        float nrLW = clamp(uNrLuminance * 0.85 * bilateral, 0.0, 0.90);
        float yTarget = mix(yCur, ySmooth, nrLW);
        float deltaY = yTarget - yCur;
        c = clamp(c + vec3(deltaY), 0.0, 1.0);
      }

      // 3. Dehaze (removes atmospheric veil using smoothed dark-channel proxy or adds mist)
      if (uDehaze > 0.001) {
        float minWide = min(wideBlur.r, min(wideBlur.g, wideBlur.b));
        float lumWide = getLuminance(wideBlur);
        float hazeProxy = mix(minWide, lumWide, 0.15);
        float t = max(0.24, 1.0 - uDehaze * 0.68 * clamp(hazeProxy * 1.15, 0.0, 1.0));
        vec3 airlight = vec3(0.92, 0.94, 0.97);
        vec3 recovered = (c - airlight * (1.0 - t)) / t;
        float recLum = getLuminance(recovered);
        recovered = mix(vec3(recLum), recovered, 1.0 + uDehaze * 0.14);
        c = clamp(recovered, 0.0, 1.0);
      } else if (uDehaze < -0.001) {
        vec3 mist = mix(wideBlur, vec3(0.86, 0.89, 0.94), 0.55);
        c = clamp(mix(c, mist, (-uDehaze) * 0.58), 0.0, 1.0);
      }

      // 4. Clarity (mid-tone local contrast enhancement using wide Gaussian blur)
      if (abs(uClarity) > 0.001) {
        float lumC = getLuminance(c);
        float wMid = clamp(4.0 * lumC * (1.0 - lumC), 0.0, 1.0);
        vec3 hiWide = c - wideBlur;
        float clarityStrength = uClarity * 0.78 * (0.25 + 0.75 * wMid);
        c = clamp(c + hiWide * clarityStrength, 0.0, 1.0);
      }

      // 5. Texture (fine medium-high frequency surface boost/smoothing with halo limiter)
      if (abs(uTexture) > 0.001) {
        float yNow = getLuminance(c);
        float yFine = getLuminance(fineBlur);
        float haloGuard = 1.0 - 0.55 * smoothstep(0.14, 0.42, abs(yNow - yFine));
        vec3 hiFine = c - fineBlur;
        c = clamp(c + hiFine * (uTexture * 0.94 * haloGuard), 0.0, 1.0);
      }

      // 6. Sharpening (Amount, Radius via fineBlur, Detail micro-acutance, Edge Masking)
      if (uSharpenAmount > 0.001) {
        float yNow = getLuminance(c);
        float yFine = getLuminance(fineBlur);
        float usm = yNow - yFine;

        float laplacian = usm;
        float localGrad = abs(usm) * 1.4;

        if (uFastMode < 0.5) {
          float yN = getLuminance(texture2D(uBaseTex, clamp(vTexCoord + vec2(0.0, uTexelSize.y), 0.0, 1.0)).rgb);
          float yS = getLuminance(texture2D(uBaseTex, clamp(vTexCoord - vec2(0.0, uTexelSize.y), 0.0, 1.0)).rgb);
          float yE = getLuminance(texture2D(uBaseTex, clamp(vTexCoord + vec2(uTexelSize.x, 0.0), 0.0, 1.0)).rgb);
          float yW = getLuminance(texture2D(uBaseTex, clamp(vTexCoord - vec2(uTexelSize.x, 0.0), 0.0, 1.0)).rgb);
          float yBase = getLuminance(baseSample.rgb);
          laplacian = yBase - 0.25 * (yN + yS + yE + yW);
          localGrad = max(localGrad, max(abs(yN - yS), abs(yE - yW)));
        }

        float sharpSignal = mix(usm, mix(usm, laplacian * 1.35, 0.55), clamp(uSharpenDetail, 0.0, 1.0));
        float maskThresh = clamp(uSharpenMasking, 0.0, 1.0);
        float maskWeight = maskThresh > 0.005
          ? smoothstep(maskThresh * 0.05, maskThresh * 0.22 + 0.015, localGrad)
          : 1.0;

        float sharpDelta = clamp(sharpSignal * uSharpenAmount * 1.35 * maskWeight, -0.35, 0.35);
        c = clamp(c + vec3(sharpDelta), 0.0, 1.0);
      }

      // 7. Effects (Crop-aligned Vignette + Scale-invariant Film Grain in full-photo UVs)
      vec2 fxImgUv = uTileRect.xy + vec2(vTexCoord.x, 1.0 - vTexCoord.y) * uTileRect.zw;
      if (uHasVignette > 0.5) {
        c = applyVignetteEffect(c, fxImgUv);
      }
      if (uHasGrain > 0.5) {
        c = applyGrainEffect(c, fxImgUv);
      }

      gl_FragColor = vec4(c, baseSample.a);
    }
  `;

  const HSL_BAND_KEYS = [
    'red',
    'orange',
    'yellow',
    'green',
    'aqua',
    'blue',
    'purple',
    'magenta'
  ];

  function smoothstep(edge0, edge1, x) {
    const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
  }

  function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }

  function fract(x) {
    return x - Math.floor(x);
  }

  function rgbToHslJs(r, g, b) {
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const d = maxC - minC;
    const l = (maxC + minC) * 0.5;
    let s = 0;
    let h = 0;

    if (d > 0.00001) {
      s = l > 0.5
        ? d / Math.max(0.00001, 2.0 - maxC - minC)
        : d / Math.max(0.00001, maxC + minC);
      if (maxC === r) {
        h = (g - b) / d + (g < b ? 6.0 : 0.0);
      } else if (maxC === g) {
        h = (b - r) / d + 2.0;
      } else {
        h = (r - g) / d + 4.0;
      }
      h /= 6.0;
    }
    return [h, s, l];
  }

  function hueToRgbJs(p, q, t) {
    const tt = fract(t);
    if (tt < 1 / 6) return p + (q - p) * 6.0 * tt;
    if (tt < 0.5) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6.0;
    return p;
  }

  function hslToRgbJs(h, s, l) {
    const hh = fract(h);
    const ss = clamp01(s);
    const ll = clamp01(l);
    if (ss <= 0.00001) {
      return [ll, ll, ll];
    }
    const q = ll < 0.5 ? ll * (1.0 + ss) : ll + ss - ll * ss;
    const p = 2.0 * ll - q;
    return [
      hueToRgbJs(p, q, hh + 1 / 3),
      hueToRgbJs(p, q, hh),
      hueToRgbJs(p, q, hh - 1 / 3)
    ];
  }

  /**
   * Packs the 8-band HSL values from editState into a 24-float array and
   * returns whether any HSL adjustment is non-zero.
   */
  function packHslUniforms(editState, outArray) {
    const hsl = (editState && editState.hsl) || {};
    let hasHsl = false;
    for (let i = 0; i < HSL_BAND_KEYS.length; i += 1) {
      const band = hsl[HSL_BAND_KEYS[i]] || {};
      const hue = (band.hue || 0) / 100;
      const sat = (band.sat || 0) / 100;
      const lum = (band.lum || 0) / 100;
      if (hue !== 0 || sat !== 0 || lum !== 0) {
        hasHsl = true;
      }
      const base = i * 3;
      outArray[base] = hue;
      outArray[base + 1] = sat;
      outArray[base + 2] = lum;
    }
    return hasHsl;
  }

  const CURVE_CHANNELS = ['rgb', 'red', 'green', 'blue'];

  function createDefaultChannelCurve() {
    return [
      { x: 0, y: 0 },
      { x: 1, y: 1 }
    ];
  }

  function createDefaultCurves() {
    return {
      rgb: createDefaultChannelCurve(),
      red: createDefaultChannelCurve(),
      green: createDefaultChannelCurve(),
      blue: createDefaultChannelCurve()
    };
  }

  /**
   * Sanitizes, sorts, and clamps control points for one curve channel.
   * Ensures at least 2 endpoints at x=0 and x=1 and at most 8 points total.
   */
  function normalizeCurvePoints(points) {
    if (!Array.isArray(points) || points.length < 2) {
      return createDefaultChannelCurve();
    }

    const valid = points
      .filter((pt) => pt && typeof pt.x === 'number' && typeof pt.y === 'number' && Number.isFinite(pt.x) && Number.isFinite(pt.y))
      .map((pt) => ({
        x: clamp01(pt.x),
        y: clamp01(pt.y)
      }))
      .sort((a, b) => a.x - b.x)
      .slice(0, 8);

    if (valid.length < 2) {
      return createDefaultChannelCurve();
    }

    valid[0].x = 0;
    valid[valid.length - 1].x = 1;

    // Enforce strictly increasing x values for interior knots
    for (let i = 1; i < valid.length - 1; i += 1) {
      const minX = valid[i - 1].x + 0.005;
      const maxX = 1 - (valid.length - 1 - i) * 0.005;
      valid[i].x = Math.max(minX, Math.min(maxX, valid[i].x));
    }

    return valid;
  }

  function cloneCurves(curves) {
    const out = createDefaultCurves();
    if (!curves || typeof curves !== 'object') return out;
    CURVE_CHANNELS.forEach((ch) => {
      if (Array.isArray(curves[ch])) {
        out[ch] = normalizeCurvePoints(curves[ch]);
      }
    });
    return out;
  }

  function isChannelCurveIdentity(points) {
    if (!Array.isArray(points) || points.length !== 2) return false;
    return (
      Math.abs(points[0].x) < 1e-4 &&
      Math.abs(points[0].y) < 1e-4 &&
      Math.abs(points[1].x - 1) < 1e-4 &&
      Math.abs(points[1].y - 1) < 1e-4
    );
  }

  function hasAnyCurveEdits(curves) {
    if (!curves || typeof curves !== 'object') return false;
    return CURVE_CHANNELS.some((ch) => !isChannelCurveIdentity(curves[ch]));
  }

  /**
   * Computes monotone cubic Hermite spline (Fritsch-Carlson) tangents and
   * returns an evaluator function `f(x) -> y` clamped to [0, 1] with zero
   * overshoot.
   */
  function createMonotoneSplineEvaluator(rawPoints) {
    const pts = normalizeCurvePoints(rawPoints);
    const n = pts.length;

    if (n === 2) {
      const y0 = pts[0].y;
      const y1 = pts[1].y;
      return (x) => clamp01(y0 + (y1 - y0) * clamp01(x));
    }

    const dx = new Array(n - 1);
    const slopes = new Array(n - 1);
    for (let i = 0; i < n - 1; i += 1) {
      dx[i] = Math.max(1e-5, pts[i + 1].x - pts[i].x);
      slopes[i] = (pts[i + 1].y - pts[i].y) / dx[i];
    }

    const tangents = new Array(n);
    tangents[0] = slopes[0];
    tangents[n - 1] = slopes[n - 2];

    for (let i = 1; i < n - 1; i += 1) {
      const mPrev = slopes[i - 1];
      const mNext = slopes[i];
      if (mPrev * mNext <= 0) {
        tangents[i] = 0;
      } else {
        const w1 = 2 * dx[i] + dx[i - 1];
        const w2 = dx[i] + 2 * dx[i - 1];
        tangents[i] = (w1 + w2) / (w1 / mPrev + w2 / mNext);
      }
    }

    // Fritsch-Carlson overshoot guard so the spline never bows past knot bounds
    for (let i = 0; i < n - 1; i += 1) {
      const m = slopes[i];
      if (Math.abs(m) < 1e-7) {
        tangents[i] = 0;
        tangents[i + 1] = 0;
      } else {
        const alpha = tangents[i] / m;
        const beta = tangents[i + 1] / m;
        const sqSum = alpha * alpha + beta * beta;
        if (sqSum > 9) {
          const tau = 3 / Math.sqrt(sqSum);
          tangents[i] = tau * alpha * m;
          tangents[i + 1] = tau * beta * m;
        }
      }
    }

    return (rawX) => {
      const x = clamp01(rawX);
      if (x <= pts[0].x) return pts[0].y;
      if (x >= pts[n - 1].x) return pts[n - 1].y;

      let seg = 0;
      for (let i = 0; i < n - 1; i += 1) {
        if (x >= pts[i].x && x <= pts[i + 1].x) {
          seg = i;
          break;
        }
      }

      const h = dx[seg];
      const t = (x - pts[seg].x) / h;
      const t2 = t * t;
      const oneMinusT = 1 - t;
      const oneMinusT2 = oneMinusT * oneMinusT;

      const h00 = (1 + 2 * t) * oneMinusT2;
      const h10 = t * oneMinusT2;
      const h01 = t2 * (3 - 2 * t);
      const h11 = t2 * (t - 1);

      return clamp01(
        h00 * pts[seg].y +
        h10 * h * tangents[seg] +
        h01 * pts[seg + 1].y +
        h11 * h * tangents[seg + 1]
      );
    };
  }

  /**
   * Builds a 256-entry Uint8Array lookup table for a single curve channel.
   */
  function buildCurveLut(points, outBuffer) {
    const lut = outBuffer || new Uint8Array(256);
    const evaluate = createMonotoneSplineEvaluator(points);
    for (let i = 0; i < 256; i += 1) {
      lut[i] = Math.round(evaluate(i / 255) * 255);
    }
    return lut;
  }

  const MAX_MASKS = 8;
  const AI_MASK_TYPE_SET = new Set([
    'ai_subject',
    'ai_background',
    'ai_sky',
    'ai_people',
    'ai_skin',
    'ai_tap'
  ]);
  const AI_MASK_TITLE_MAP = {
    ai_subject: 'Subject',
    ai_background: 'Background',
    ai_sky: 'Sky',
    ai_people: 'People',
    ai_skin: 'Skin',
    ai_tap: 'Tap Selection'
  };

  function isAiMaskType(type) {
    return typeof type === 'string' && AI_MASK_TYPE_SET.has(type);
  }

  function isRasterMaskType(type) {
    return type === 'brush' || isAiMaskType(type);
  }

  const MASK_ADJUST_KEYS = [
    'exposure',
    'contrast',
    'highlights',
    'shadows',
    'temperature',
    'tint',
    'saturation',
    'clarity',
    'dehaze',
    'sharpen',
    'noise'
  ];

  function copyUint8Flexible(raw, expectedLen) {
    if (!raw || expectedLen <= 0) return new Uint8Array(expectedLen);
    if (raw instanceof Uint8Array && raw.length === expectedLen) {
      return new Uint8Array(raw);
    }
    if (ArrayBuffer.isView(raw) && raw.length === expectedLen) {
      return new Uint8Array(raw);
    }
    if (Array.isArray(raw) && raw.length === expectedLen) {
      return Uint8Array.from(raw);
    }
    if (typeof raw === 'object' && raw.length === expectedLen) {
      const restored = new Uint8Array(expectedLen);
      for (let k = 0; k < expectedLen; k += 1) {
        restored[k] = Number(raw[k]) || 0;
      }
      return restored;
    }
    return new Uint8Array(expectedLen);
  }

  function resolveValidMaskType(type) {
    if (type === 'radial' || type === 'brush' || isAiMaskType(type)) return type;
    return 'linear';
  }

  function createDefaultMask(type, id, brushDims) {
    const resolvedType = resolveValidMaskType(type);
    const defaultName =
      (brushDims && typeof brushDims.name === 'string' && brushDims.name.trim()) ||
      AI_MASK_TITLE_MAP[resolvedType] ||
      (resolvedType === 'radial' ? 'Radial' : resolvedType === 'brush' ? 'Brush' : 'Linear');
    const isVisible = brushDims && typeof brushDims.visible === 'boolean' ? brushDims.visible : true;
    const base = {
      id: id || `mask_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type: resolvedType,
      name: defaultName,
      visible: isVisible,
      exposure: 0,
      contrast: 0,
      highlights: 0,
      shadows: 0,
      temperature: 0,
      tint: 0,
      saturation: 0,
      clarity: 0,
      dehaze: 0,
      sharpen: 0,
      noise: 0
    };
    if (resolvedType === 'radial') {
      return {
        ...base,
        cx: 0.5,
        cy: 0.5,
        rx: 0.28,
        ry: 0.22,
        angle: 0,
        feather: 50,
        invert: false
      };
    }
    if (resolvedType === 'brush') {
      const rawW =
        brushDims && typeof brushDims.width === 'number' && Number.isFinite(brushDims.width)
          ? brushDims.width
          : brushDims && typeof brushDims.imageWidth === 'number' && Number.isFinite(brushDims.imageWidth)
            ? brushDims.imageWidth
            : 256;
      const rawH =
        brushDims && typeof brushDims.height === 'number' && Number.isFinite(brushDims.height)
          ? brushDims.height
          : brushDims && typeof brushDims.imageHeight === 'number' && Number.isFinite(brushDims.imageHeight)
            ? brushDims.imageHeight
            : 256;
      const mw = Math.max(16, Math.min(1024, Math.round(rawW)));
      const mh = Math.max(16, Math.min(1024, Math.round(rawH)));
      return {
        ...base,
        brushSize: 35,
        feather: 50,
        flow: 80,
        maskWidth: mw,
        maskHeight: mh,
        maskVersion: 0,
        maskData: new Uint8Array(mw * mh)
      };
    }
    if (isAiMaskType(resolvedType)) {
      const rawW =
        brushDims && typeof brushDims.width === 'number' && Number.isFinite(brushDims.width)
          ? brushDims.width
          : brushDims && typeof brushDims.imageWidth === 'number' && Number.isFinite(brushDims.imageWidth)
            ? brushDims.imageWidth
            : 256;
      const rawH =
        brushDims && typeof brushDims.height === 'number' && Number.isFinite(brushDims.height)
          ? brushDims.height
          : brushDims && typeof brushDims.imageHeight === 'number' && Number.isFinite(brushDims.imageHeight)
            ? brushDims.imageHeight
            : 256;
      const mw = Math.max(16, Math.min(1024, Math.round(rawW)));
      const mh = Math.max(16, Math.min(1024, Math.round(rawH)));
      return {
        ...base,
        brushSize: 32,
        feather: 10,
        smoothEdges: 12,
        invert: false,
        maskWidth: mw,
        maskHeight: mh,
        maskVersion: 0,
        maskData: new Uint8Array(mw * mh),
        baseData: new Uint8Array(mw * mh),
        personIndex: resolvedType === 'ai_people' ? 0 : undefined,
        tapPoints: resolvedType === 'ai_tap' ? [] : undefined
      };
    }
    return {
      ...base,
      x1: 0.5,
      y1: 0.2,
      x2: 0.5,
      y2: 0.8
    };
  }

  function sanitizeMask(mask, index) {
    if (!mask || typeof mask !== 'object') return null;
    const type = resolveValidMaskType(mask.type);
    const dims = isRasterMaskType(type)
      ? { width: mask.maskWidth, height: mask.maskHeight }
      : null;
    const def = createDefaultMask(
      type,
      typeof mask.id === 'string' && mask.id ? mask.id : `mask_${index}`,
      dims
    );
    if (typeof mask.name === 'string' && mask.name.trim()) {
      def.name = mask.name.trim().slice(0, 40);
    }
    def.visible = mask.visible !== false;
    MASK_ADJUST_KEYS.forEach((key) => {
      if (typeof mask[key] === 'number' && Number.isFinite(mask[key])) {
        const minV = key === 'sharpen' || key === 'noise' ? 0 : -100;
        def[key] = Math.max(minV, Math.min(100, mask[key]));
      }
    });
    if (type === 'radial') {
      if (typeof mask.cx === 'number' && Number.isFinite(mask.cx)) def.cx = mask.cx;
      if (typeof mask.cy === 'number' && Number.isFinite(mask.cy)) def.cy = mask.cy;
      if (typeof mask.rx === 'number' && Number.isFinite(mask.rx)) def.rx = Math.max(0.02, mask.rx);
      if (typeof mask.ry === 'number' && Number.isFinite(mask.ry)) def.ry = Math.max(0.02, mask.ry);
      if (typeof mask.angle === 'number' && Number.isFinite(mask.angle)) def.angle = mask.angle;
      if (typeof mask.feather === 'number' && Number.isFinite(mask.feather)) {
        def.feather = Math.max(0, Math.min(100, mask.feather));
      }
      def.invert = Boolean(mask.invert);
    } else if (type === 'brush') {
      if (typeof mask.brushSize === 'number' && Number.isFinite(mask.brushSize)) {
        def.brushSize = Math.max(5, Math.min(100, mask.brushSize));
      }
      if (typeof mask.feather === 'number' && Number.isFinite(mask.feather)) {
        def.feather = Math.max(0, Math.min(100, mask.feather));
      }
      if (typeof mask.flow === 'number' && Number.isFinite(mask.flow)) {
        def.flow = Math.max(1, Math.min(100, mask.flow));
      }
      if (typeof mask.maskVersion === 'number' && Number.isFinite(mask.maskVersion)) {
        def.maskVersion = mask.maskVersion;
      }
      const expectedLen = def.maskWidth * def.maskHeight;
      def.maskData = copyUint8Flexible(mask.maskData, expectedLen);
    } else if (isAiMaskType(type)) {
      if (typeof mask.brushSize === 'number' && Number.isFinite(mask.brushSize)) {
        def.brushSize = Math.max(5, Math.min(100, mask.brushSize));
      }
      if (typeof mask.feather === 'number' && Number.isFinite(mask.feather)) {
        def.feather = Math.max(0, Math.min(100, mask.feather));
      }
      if (typeof mask.smoothEdges === 'number' && Number.isFinite(mask.smoothEdges)) {
        def.smoothEdges = Math.max(0, Math.min(100, mask.smoothEdges));
      }
      def.invert = Boolean(mask.invert);
      if (typeof mask.maskVersion === 'number' && Number.isFinite(mask.maskVersion)) {
        def.maskVersion = mask.maskVersion;
      }
      const expectedLen = def.maskWidth * def.maskHeight;
      def.maskData = copyUint8Flexible(mask.maskData, expectedLen);
      def.baseData = mask.baseData
        ? copyUint8Flexible(mask.baseData, expectedLen)
        : new Uint8Array(def.maskData);
      if (mask.personLabels) {
        def.personLabels = copyUint8Flexible(mask.personLabels, expectedLen);
      }
      if (typeof mask.personCount === 'number' && Number.isFinite(mask.personCount)) {
        def.personCount = Math.max(0, Math.round(mask.personCount));
      }
      if (typeof mask.personIndex === 'number' && Number.isFinite(mask.personIndex)) {
        def.personIndex = Math.round(mask.personIndex);
      }
      if (Array.isArray(mask.tapPoints)) {
        def.tapPoints = mask.tapPoints
          .filter((pt) => pt && typeof pt.x === 'number' && typeof pt.y === 'number' && Number.isFinite(pt.x) && Number.isFinite(pt.y))
          .slice(0, 12)
          .map((pt) => ({ x: clamp01(pt.x), y: clamp01(pt.y) }));
      }
    } else {
      if (typeof mask.x1 === 'number' && Number.isFinite(mask.x1)) def.x1 = mask.x1;
      if (typeof mask.y1 === 'number' && Number.isFinite(mask.y1)) def.y1 = mask.y1;
      if (typeof mask.x2 === 'number' && Number.isFinite(mask.x2)) def.x2 = mask.x2;
      if (typeof mask.y2 === 'number' && Number.isFinite(mask.y2)) def.y2 = mask.y2;
    }
    return def;
  }

  function cloneMasks(masks) {
    if (!Array.isArray(masks)) return [];
    const out = [];
    for (let i = 0; i < masks.length && out.length < MAX_MASKS; i += 1) {
      const cleaned = sanitizeMask(masks[i], i);
      if (cleaned) out.push(cleaned);
    }
    return out;
  }

  function sampleBrushMaskBilinearJs(mask, u, v) {
    const mw = mask.maskWidth | 0;
    const mh = mask.maskHeight | 0;
    const data = mask.maskData;
    if (!data || mw <= 0 || mh <= 0 || data.length < mw * mh) return 0;

    const fx = Math.max(0, Math.min(mw - 1, u * mw - 0.5));
    const fy = Math.max(0, Math.min(mh - 1, v * mh - 0.5));
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const x1 = Math.min(mw - 1, x0 + 1);
    const y1 = Math.min(mh - 1, y0 + 1);
    const tx = fx - x0;
    const ty = fy - y0;

    const v00 = data[y0 * mw + x0];
    const v10 = data[y0 * mw + x1];
    const v01 = data[y1 * mw + x0];
    const v11 = data[y1 * mw + x1];

    const top = v00 + (v10 - v00) * tx;
    const bot = v01 + (v11 - v01) * tx;
    return (top + (bot - top) * ty) / 255;
  }

  function computeMaskWeightJs(u, v, aspect, mask) {
    if (isRasterMaskType(mask.type)) {
      return sampleBrushMaskBilinearJs(mask, u, v);
    }
    const px = u * aspect;
    const py = v;
    if (mask.type !== 'radial') {
      const ax = mask.x1 * aspect;
      const ay = mask.y1;
      const bx = mask.x2 * aspect;
      const by = mask.y2;
      const abx = bx - ax;
      const aby = by - ay;
      const lenSq = abx * abx + aby * aby;
      if (lenSq < 0.000001) return 0.5;
      const t = clamp01(((px - ax) * abx + (py - ay) * aby) / lenSq);
      return 1.0 - smoothstep(0.0, 1.0, t);
    }
    const dx = px - mask.cx * aspect;
    const dy = py - mask.cy;
    const cosA = Math.cos(mask.angle || 0);
    const sinA = Math.sin(mask.angle || 0);
    const lx = dx * cosA + dy * sinA;
    const ly = -dx * sinA + dy * cosA;
    const rx = Math.max(mask.rx || 0.25, 0.002);
    const ry = Math.max(mask.ry || 0.25, 0.002);
    const dist = Math.hypot(lx / rx, ly / ry);
    const featherNorm = clamp01((mask.feather ?? 50) / 100);
    const inner = Math.max(0.0, 1.0 - featherNorm * 0.985);
    const outer = Math.max(inner + 0.015, 1.0);
    let w = 1.0 - smoothstep(inner, outer, dist);
    if (mask.invert) {
      w = 1.0 - w;
    }
    return w;
  }

  function packMaskUniforms(editState, geomBuf, extraBuf, adjABuf, adjBBuf, adjCBuf, adjDBuf, atlasW, atlasH) {
    const masks = Array.isArray(editState && editState.masks) ? editState.masks : [];
    const count = Math.min(MAX_MASKS, masks.length);
    geomBuf.fill(0);
    extraBuf.fill(0);
    adjABuf.fill(0);
    adjBBuf.fill(0);
    adjCBuf.fill(0);
    adjDBuf.fill(0);

    let hasBrush = false;
    const halfTexelX = atlasW > 0 ? 0.5 / atlasW : 0;
    const halfTexelY = atlasH > 0 ? 0.5 / (atlasH * MAX_MASKS) : 0;

    for (let i = 0; i < count; i += 1) {
      const m = masks[i];
      if (!m) continue;
      const g4 = i * 4;
      const a3 = i * 3;
      if (isRasterMaskType(m.type)) {
        hasBrush = true;
        geomBuf[g4] = i;
        geomBuf[g4 + 1] = halfTexelY;
        geomBuf[g4 + 2] = halfTexelX;
        geomBuf[g4 + 3] = 0;
        extraBuf[g4] = 0;
        extraBuf[g4 + 1] = 0;
        extraBuf[g4 + 2] = 0;
        extraBuf[g4 + 3] = 2.0;
      } else if (m.type === 'radial') {
        geomBuf[g4] = m.cx ?? 0.5;
        geomBuf[g4 + 1] = m.cy ?? 0.5;
        geomBuf[g4 + 2] = Math.max(0.002, m.rx ?? 0.28);
        geomBuf[g4 + 3] = Math.max(0.002, m.ry ?? 0.22);
        extraBuf[g4] = m.angle || 0;
        extraBuf[g4 + 1] = clamp01((m.feather ?? 50) / 100);
        extraBuf[g4 + 2] = m.invert ? 1.0 : 0.0;
        extraBuf[g4 + 3] = 1.0;
      } else {
        geomBuf[g4] = m.x1 ?? 0.5;
        geomBuf[g4 + 1] = m.y1 ?? 0.2;
        geomBuf[g4 + 2] = m.x2 ?? 0.5;
        geomBuf[g4 + 3] = m.y2 ?? 0.8;
        extraBuf[g4] = 0;
        extraBuf[g4 + 1] = 0;
        extraBuf[g4 + 2] = 0;
        extraBuf[g4 + 3] = 0.0;
      }
      adjABuf[a3] = (m.exposure || 0) / 100;
      adjABuf[a3 + 1] = (m.contrast || 0) / 100;
      adjABuf[a3 + 2] = (m.highlights || 0) / 100;
      adjBBuf[a3] = (m.shadows || 0) / 100;
      adjBBuf[a3 + 1] = (m.temperature || 0) / 100;
      adjBBuf[a3 + 2] = (m.saturation || 0) / 100;
      adjCBuf[a3] = (m.tint || 0) / 100;
      adjCBuf[a3 + 1] = (m.clarity || 0) / 100;
      adjCBuf[a3 + 2] = (m.dehaze || 0) / 100;
      adjDBuf[a3] = Math.max(0, m.sharpen || 0) / 100;
      adjDBuf[a3 + 1] = Math.max(0, m.noise || 0) / 100;
      adjDBuf[a3 + 2] = m.visible === false ? 0.0 : 1.0;
    }
    return { count, hasBrush };
  }

  const MAX_SPOTS = 20;
  const SPOT_RADIUS_MIN = 0.004;
  const SPOT_RADIUS_MAX = 0.18;
  const DEFAULT_SPOT_SIZE = 35;

  function spotSizeToRadius(size) {
    const clamped = Math.max(5, Math.min(100, typeof size === 'number' && Number.isFinite(size) ? size : DEFAULT_SPOT_SIZE));
    return 0.006 + ((clamped - 5) / 95) * 0.094;
  }

  function spotRadiusToSize(radius) {
    const r = typeof radius === 'number' && Number.isFinite(radius) ? radius : spotSizeToRadius(DEFAULT_SPOT_SIZE);
    const clamped = Math.max(0.006, Math.min(0.10, r));
    return Math.round(5 + ((clamped - 0.006) / 0.094) * 95);
  }

  function createDefaultSpot(x, y, sourceX, sourceY, radius, opacity, mode) {
    return {
      x: clamp01(typeof x === 'number' && Number.isFinite(x) ? x : 0.5),
      y: clamp01(typeof y === 'number' && Number.isFinite(y) ? y : 0.5),
      sourceX: clamp01(typeof sourceX === 'number' && Number.isFinite(sourceX) ? sourceX : 0.5),
      sourceY: clamp01(typeof sourceY === 'number' && Number.isFinite(sourceY) ? sourceY : 0.5),
      radius: Math.max(SPOT_RADIUS_MIN, Math.min(SPOT_RADIUS_MAX, typeof radius === 'number' && Number.isFinite(radius) ? radius : spotSizeToRadius(DEFAULT_SPOT_SIZE))),
      opacity: Math.max(0, Math.min(100, typeof opacity === 'number' && Number.isFinite(opacity) ? opacity : 100)),
      mode: mode === 'clone' ? 'clone' : 'heal'
    };
  }

  function sanitizeSpot(spot) {
    if (!spot || typeof spot !== 'object') return null;
    if (typeof spot.x !== 'number' || typeof spot.y !== 'number' || !Number.isFinite(spot.x) || !Number.isFinite(spot.y)) {
      return null;
    }
    return createDefaultSpot(
      spot.x,
      spot.y,
      typeof spot.sourceX === 'number' && Number.isFinite(spot.sourceX) ? spot.sourceX : spot.x,
      typeof spot.sourceY === 'number' && Number.isFinite(spot.sourceY) ? spot.sourceY : spot.y,
      spot.radius,
      spot.opacity,
      spot.mode
    );
  }

  function cloneSpots(spots) {
    if (!Array.isArray(spots)) return [];
    const out = [];
    for (let i = 0; i < spots.length && out.length < MAX_SPOTS; i += 1) {
      const cleaned = sanitizeSpot(spots[i]);
      if (cleaned) out.push(cleaned);
    }
    return out;
  }

  function packSpotUniforms(editState, geomBuf, paramsBuf) {
    const spots = Array.isArray(editState && editState.spots) ? editState.spots : [];
    const count = Math.min(MAX_SPOTS, spots.length);
    geomBuf.fill(0);
    paramsBuf.fill(0);

    for (let i = 0; i < count; i += 1) {
      const s = spots[i];
      if (!s) continue;
      const g4 = i * 4;
      const p3 = i * 3;
      geomBuf[g4] = clamp01(s.x ?? 0.5);
      geomBuf[g4 + 1] = clamp01(s.y ?? 0.5);
      geomBuf[g4 + 2] = clamp01(s.sourceX ?? s.x ?? 0.5);
      geomBuf[g4 + 3] = clamp01(s.sourceY ?? s.y ?? 0.5);
      paramsBuf[p3] = Math.max(SPOT_RADIUS_MIN, Math.min(SPOT_RADIUS_MAX, s.radius ?? spotSizeToRadius(DEFAULT_SPOT_SIZE)));
      paramsBuf[p3 + 1] = clamp01((s.opacity ?? 100) / 100);
      paramsBuf[p3 + 2] = s.mode === 'clone' ? 1.0 : 0.0;
    }
    return count;
  }

  function sampleImageDataBilinear(srcData, width, height, u, v) {
    const cu = clamp01(u);
    const cv = clamp01(v);
    const fx = Math.max(0, Math.min(width - 1, cu * width - 0.5));
    const fy = Math.max(0, Math.min(height - 1, cv * height - 0.5));
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const x1 = Math.min(width - 1, x0 + 1);
    const y1 = Math.min(height - 1, y0 + 1);
    const tx = fx - x0;
    const ty = fy - y0;

    const i00 = (y0 * width + x0) * 4;
    const i10 = (y0 * width + x1) * 4;
    const i01 = (y1 * width + x0) * 4;
    const i11 = (y1 * width + x1) * 4;

    const rTop = srcData[i00] + (srcData[i10] - srcData[i00]) * tx;
    const rBot = srcData[i01] + (srcData[i11] - srcData[i01]) * tx;
    const gTop = srcData[i00 + 1] + (srcData[i10 + 1] - srcData[i00 + 1]) * tx;
    const gBot = srcData[i01 + 1] + (srcData[i11 + 1] - srcData[i01 + 1]) * tx;
    const bTop = srcData[i00 + 2] + (srcData[i10 + 2] - srcData[i00 + 2]) * tx;
    const bBot = srcData[i01 + 2] + (srcData[i11 + 2] - srcData[i01 + 2]) * tx;

    return [
      (rTop + (rBot - rTop) * ty) / 255,
      (gTop + (gBot - gTop) * ty) / 255,
      (bTop + (bBot - bTop) * ty) / 255
    ];
  }

  const RING_DIRS_8 = [];
  for (let k = 0; k < 8; k += 1) {
    const ang = k * 0.785398163;
    RING_DIRS_8.push([Math.cos(ang), Math.sin(ang)]);
  }

  function applySpotsCanvas2D(data, width, height, spots, tileRect, fullW, fullH) {
    if (!Array.isArray(spots) || spots.length === 0) return;
    const count = Math.min(MAX_SPOTS, spots.length);
    const orig = new Uint8ClampedArray(data);
    const tU0 = tileRect ? tileRect[0] : 0;
    const tV0 = tileRect ? tileRect[1] : 0;
    const tUW = tileRect ? Math.max(1e-5, tileRect[2]) : 1;
    const tVH = tileRect ? Math.max(1e-5, tileRect[3]) : 1;
    const refW = fullW || width;
    const refH = fullH || height;
    const aspect = refW / Math.max(1, refH);

    for (let sIdx = 0; sIdx < count; sIdx += 1) {
      const s = spots[sIdx];
      if (!s) continue;
      const opacity = clamp01((s.opacity ?? 100) / 100);
      if (opacity <= 0.0001) continue;

      const radius = Math.max(SPOT_RADIUS_MIN, Math.min(SPOT_RADIUS_MAX, s.radius ?? spotSizeToRadius(DEFAULT_SPOT_SIZE)));
      const radU = radius * Math.min(1, 1 / Math.max(0.001, aspect));
      const radV = radius * Math.min(1, aspect);
      const radPxX = Math.max(1, (radU / tUW) * width);
      const radPxY = Math.max(1, (radV / tVH) * height);
      const targetX = clamp01(s.x ?? 0.5);
      const targetY = clamp01(s.y ?? 0.5);
      const sourceX = clamp01(s.sourceX ?? targetX);
      const sourceY = clamp01(s.sourceY ?? targetY);
      const cxPx = ((targetX - tU0) / tUW) * width;
      const cyPx = ((targetY - tV0) / tVH) * height;
      const isClone = s.mode === 'clone';

      const minX = Math.max(0, Math.floor(cxPx - radPxX - 1));
      const maxX = Math.min(width - 1, Math.ceil(cxPx + radPxX + 1));
      const minY = Math.max(0, Math.floor(cyPx - radPxY - 1));
      const maxY = Math.min(height - 1, Math.ceil(cyPx + radPxY + 1));
      if (minX > maxX || minY > maxY) continue;

      const sampleGlobalBilinear = (gu, gv) => {
        const tileU = clamp01((gu - tU0) / tUW);
        const tileV = clamp01((gv - tV0) / tVH);
        return sampleImageDataBilinear(orig, width, height, tileU, tileV);
      };

      // Pre-sample the 8 target boundary colors once per spot in Heal mode
      let ringSamples = null;
      if (!isClone) {
        ringSamples = RING_DIRS_8.map(([dx, dy]) =>
          sampleGlobalBilinear(
            targetX + dx * 1.15 * radU,
            targetY + dy * 1.15 * radV
          )
        );
      }

      const sdX = radU * 0.42;
      const sdY = radV * 0.42;
      const sdDiagX = sdX * 0.70710678;
      const sdDiagY = sdY * 0.70710678;

      for (let py = minY; py <= maxY; py += 1) {
        const imgV = tV0 + ((py + 0.5) / height) * tVH;
        const relY = (imgV - targetY) / Math.max(0.0001, radV);
        const rowOff = py * width;
        for (let px = minX; px <= maxX; px += 1) {
          const imgU = tU0 + ((px + 0.5) / width) * tUW;
          const relX = (imgU - targetX) / Math.max(0.0001, radU);
          const dist = Math.hypot(relX, relY);
          if (dist >= 1.0) continue;

          const edgeAlpha = 1.0 - smoothstep(0.45, 1.0, dist);
          const w = edgeAlpha * opacity;
          if (w <= 0.0001) continue;

          const srcU = clamp01(sourceX + (imgU - targetX));
          const srcV = clamp01(sourceY + (imgV - targetY));
          const srcRgb = sampleGlobalBilinear(srcU, srcV);
          let repR = srcRgb[0];
          let repG = srcRgb[1];
          let repB = srcRgb[2];

          if (!isClone) {
            let bR = srcRgb[0];
            let bG = srcRgb[1];
            let bB = srcRgb[2];
            const taps = [
              [srcU + sdX, srcV],
              [srcU - sdX, srcV],
              [srcU, srcV + sdY],
              [srcU, srcV - sdY],
              [srcU + sdDiagX, srcV + sdDiagY],
              [srcU - sdDiagX, srcV + sdDiagY],
              [srcU + sdDiagX, srcV - sdDiagY],
              [srcU - sdDiagX, srcV - sdDiagY]
            ];
            for (let t = 0; t < 8; t += 1) {
              const sTap = sampleGlobalBilinear(taps[t][0], taps[t][1]);
              bR += sTap[0];
              bG += sTap[1];
              bB += sTap[2];
            }
            const detR = srcRgb[0] - bR / 9;
            const detG = srcRgb[1] - bG / 9;
            const detB = srcRgb[2] - bB / 9;

            let sumR = 0;
            let sumG = 0;
            let sumB = 0;
            let sumW = 0;
            for (let k = 0; k < 8; k += 1) {
              const ddx = relX - RING_DIRS_8[k][0] * 1.15;
              const ddy = relY - RING_DIRS_8[k][1] * 1.15;
              const wk = 1.0 / (ddx * ddx + ddy * ddy + 0.08);
              sumR += wk * ringSamples[k][0];
              sumG += wk * ringSamples[k][1];
              sumB += wk * ringSamples[k][2];
              sumW += wk;
            }
            const invW = 1 / Math.max(0.0001, sumW);
            repR = clamp01(sumR * invW + detR);
            repG = clamp01(sumG * invW + detG);
            repB = clamp01(sumB * invW + detB);
          }

          const idx = (rowOff + px) * 4;
          const curR = data[idx] / 255;
          const curG = data[idx + 1] / 255;
          const curB = data[idx + 2] / 255;
          data[idx] = Math.round(clamp01(curR + (repR - curR) * w) * 255);
          data[idx + 1] = Math.round(clamp01(curG + (repG - curG) * w) * 255);
          data[idx + 2] = Math.round(clamp01(curB + (repB - curB) * w) * 255);
        }
      }
    }
  }

  class AdjustmentEngine {
    constructor() {
      this.glCanvas = document.createElement('canvas');
      this.gl = null;
      this.program = null;
      this.blurProgram = null;
      this.detailProgram = null;
      this.texture = null;
      this.curveLutTexture = null;
      this.brushAtlasTexture = null;
      this.uniforms = {};
      this.blurUniforms = {};
      this.detailUniforms = {};
      this.fbos = {};
      this.maxTextureSize = 0;
      this.uploadedSource = null;
      this.uploadedWidth = 0;
      this.uploadedHeight = 0;
      this.uploadedCurveSignature = '';
      this.uploadedBrushSignature = '';
      this.brushAtlasWidth = 1;
      this.brushAtlasHeight = 1;
      this.brushAtlasBuffer = null;

      // Reusable buffer for 8-band HSL uniforms (8 colors * vec3)
      this.hslUniformBuffer = new Float32Array(24);

      // Reusable buffers for up to MAX_MASKS local masks
      this.maskGeomBuffer = new Float32Array(MAX_MASKS * 4);
      this.maskExtraBuffer = new Float32Array(MAX_MASKS * 4);
      this.maskAdjABuffer = new Float32Array(MAX_MASKS * 3);
      this.maskAdjBBuffer = new Float32Array(MAX_MASKS * 3);
      this.maskAdjCBuffer = new Float32Array(MAX_MASKS * 3);
      this.maskAdjDBuffer = new Float32Array(MAX_MASKS * 3);

      // Reusable buffers for up to 20 Spot Removal entries
      this.spotGeomBuffer = new Float32Array(MAX_SPOTS * 4);
      this.spotParamsBuffer = new Float32Array(MAX_SPOTS * 3);

      // Reusable 256x4 RGBA texture buffer and per-channel 256-entry LUTs
      this.curveTexBuffer = new Uint8Array(256 * 4 * 4);
      this.curveLuts = {
        rgb: new Uint8Array(256),
        red: new Uint8Array(256),
        green: new Uint8Array(256),
        blue: new Uint8Array(256)
      };

      // Reusable Canvas 2D fallback surface
      this.fallbackCanvas = document.createElement('canvas');
      this.fallbackCtx = this.fallbackCanvas.getContext('2d', { willReadFrequently: true });

      // Handle WebGL context loss/restore cleanly so switching photos or app backgrounding recovers
      this.bindContextLossHandlers();
      this.initWebGL();
    }

    bindContextLossHandlers() {
      if (!this.glCanvas || typeof this.glCanvas.addEventListener !== 'function') return;
      this.glCanvas.addEventListener('webglcontextlost', (event) => {
        if (event && typeof event.preventDefault === 'function') {
          event.preventDefault();
        }
        this.resetSourceCache();
        this.gl = null;
        this.program = null;
        this.blurProgram = null;
        this.detailProgram = null;
        this.texture = null;
        this.curveLutTexture = null;
        this.brushAtlasTexture = null;
        this.fbos = {};
      });
      this.glCanvas.addEventListener('webglcontextrestored', () => {
        this.initWebGL();
      });
    }

    initWebGL() {
      try {
        const ctxAttrs = {
          alpha: true,
          antialias: false,
          depth: false,
          stencil: false,
          preserveDrawingBuffer: true
        };
        // Prefer WebGL2 so non-power-of-two textures get hardware LINEAR_MIPMAP_LINEAR filtering;
        // existing GLSL ES 1.00 shaders remain 100% compatible in WebGL2.
        let gl = this.glCanvas.getContext('webgl2', ctxAttrs);
        this.isWebGL2 = Boolean(gl);
        if (!gl) {
          gl = this.glCanvas.getContext('webgl', ctxAttrs);
          this.isWebGL2 = false;
        }
        if (!gl) return;

        const vs = this.compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SOURCE);
        const fs = this.compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SOURCE);
        if (!vs || !fs) return;

        const program = gl.createProgram();
        gl.attachShader(program, vs);
        gl.attachShader(program, fs);
        gl.linkProgram(program);

        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
          console.warn('WebGL program link error:', gl.getProgramInfoLog(program));
          return;
        }

        gl.useProgram(program);

        // Full-screen quad vertices (x, y) and UVs (u, v)
        const quadBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
        gl.bufferData(
          gl.ARRAY_BUFFER,
          new Float32Array([
            -1, -1, 0, 0,
             1, -1, 1, 0,
            -1,  1, 0, 1,
            -1,  1, 0, 1,
             1, -1, 1, 0,
             1,  1, 1, 1
          ]),
          gl.STATIC_DRAW
        );

        const stride = 4 * Float32Array.BYTES_PER_ELEMENT;
        const posLoc = gl.getAttribLocation(program, 'aPosition');
        gl.enableVertexAttribArray(posLoc);
        gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, stride, 0);

        const texLoc = gl.getAttribLocation(program, 'aTexCoord');
        gl.enableVertexAttribArray(texLoc);
        gl.vertexAttribPointer(texLoc, 2, gl.FLOAT, false, stride, 2 * Float32Array.BYTES_PER_ELEMENT);

        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);

        const texture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

        // 256x4 LUT texture storing 256-value curves for RGB, Red, Green, Blue
        // Initialize immediately with an identity LUT so TEXTURE1 is always valid.
        const curveLutTexture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, curveLutTexture);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        const initLut = this.curveTexBuffer;
        for (let row = 0; row < 4; row += 1) {
          const rowOff = row * 256 * 4;
          for (let x = 0; x < 256; x += 1) {
            const px = rowOff + x * 4;
            initLut[px] = x;
            initLut[px + 1] = x;
            initLut[px + 2] = x;
            initLut[px + 3] = 255;
          }
        }
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 4, 0, gl.RGBA, gl.UNSIGNED_BYTE, initLut);

        // MAX_MASKS-slot LUMINANCE atlas storing low-res grayscale brush & AI mask textures
        const brushAtlasTexture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, brushAtlasTexture);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, 1, MAX_MASKS, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, new Uint8Array(MAX_MASKS));
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);

        // Optional overview texture for off-tile Spot source sampling when zoomed in
        const overviewTexture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, overviewTexture);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));

        const uniformNames = [
          'uTexture',
          'uBrightness', 'uContrast', 'uExposure',
          'uHighlights', 'uShadows', 'uWhites', 'uBlacks',
          'uTemperature', 'uTint', 'uVibrance', 'uSaturation',
          'uHasHsl',
          'uHasCurve', 'uCurveLut',
          'uMaskCount', 'uAspect', 'uShowMaskIndex', 'uShowMaskColor', 'uTexelStep', 'uBrushAtlas',
          'uSpotCount',
          'uHasGrading',
          'uGradeShadows', 'uGradeMidtones', 'uGradeHighlights', 'uGradeGlobal',
          'uGradeBlending', 'uGradeBalance',
          'uApplyEffectsInBase',
          'uHasVignette', 'uVignetteParams', 'uCropRow0', 'uCropRow1', 'uCropAspect',
          'uHasGrain', 'uGrainParams', 'uGrainMetrics',
          'uTileRect', 'uHasOverviewTex', 'uOverviewTex'
        ];
        uniformNames.forEach((name) => {
          this.uniforms[name] = gl.getUniformLocation(program, name);
        });
        this.uniforms.uHslAdjust =
          gl.getUniformLocation(program, 'uHslAdjust[0]') ||
          gl.getUniformLocation(program, 'uHslAdjust');
        this.uniforms.uMaskGeom =
          gl.getUniformLocation(program, 'uMaskGeom[0]') ||
          gl.getUniformLocation(program, 'uMaskGeom');
        this.uniforms.uMaskExtra =
          gl.getUniformLocation(program, 'uMaskExtra[0]') ||
          gl.getUniformLocation(program, 'uMaskExtra');
        this.uniforms.uMaskAdjA =
          gl.getUniformLocation(program, 'uMaskAdjA[0]') ||
          gl.getUniformLocation(program, 'uMaskAdjA');
        this.uniforms.uMaskAdjB =
          gl.getUniformLocation(program, 'uMaskAdjB[0]') ||
          gl.getUniformLocation(program, 'uMaskAdjB');
        this.uniforms.uMaskAdjC =
          gl.getUniformLocation(program, 'uMaskAdjC[0]') ||
          gl.getUniformLocation(program, 'uMaskAdjC');
        this.uniforms.uMaskAdjD =
          gl.getUniformLocation(program, 'uMaskAdjD[0]') ||
          gl.getUniformLocation(program, 'uMaskAdjD');
        this.uniforms.uSpotGeom =
          gl.getUniformLocation(program, 'uSpotGeom[0]') ||
          gl.getUniformLocation(program, 'uSpotGeom');
        this.uniforms.uSpotParams =
          gl.getUniformLocation(program, 'uSpotParams[0]') ||
          gl.getUniformLocation(program, 'uSpotParams');

        this.gl = gl;
        this.program = program;
        this.texture = texture;
        this.curveLutTexture = curveLutTexture;
        this.brushAtlasTexture = brushAtlasTexture;
        this.overviewTexture = overviewTexture;
        this.uploadedOverviewSource = null;
        this.uploadedOverviewWidth = 0;
        this.uploadedOverviewHeight = 0;
        this.maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 4096;

        // Compile multi-pass Blur & Detail composite programs for Presence, Sharpening & NR
        this.initDetailShaders(gl, vs);
      } catch (err) {
        console.warn('WebGL initialization failed, using Canvas 2D fallback:', err);
        this.gl = null;
      }
    }

    initDetailShaders(gl, sharedVs) {
      this.blurProgram = null;
      this.detailProgram = null;
      this.blurUniforms = {};
      this.detailUniforms = {};
      this.fbos = {};

      const blurFs = this.compileShader(gl, gl.FRAGMENT_SHADER, BLUR_FRAGMENT_SHADER_SOURCE);
      const detailFs = this.compileShader(gl, gl.FRAGMENT_SHADER, DETAIL_FRAGMENT_SHADER_SOURCE);
      if (!blurFs || !detailFs) return;

      const blurProg = gl.createProgram();
      gl.attachShader(blurProg, sharedVs);
      gl.attachShader(blurProg, blurFs);
      gl.linkProgram(blurProg);
      if (gl.getProgramParameter(blurProg, gl.LINK_STATUS)) {
        this.blurProgram = blurProg;
        this.blurUniforms = {
          uTexture: gl.getUniformLocation(blurProg, 'uTexture'),
          uTexelOffset: gl.getUniformLocation(blurProg, 'uTexelOffset'),
          uFastBlur: gl.getUniformLocation(blurProg, 'uFastBlur')
        };
      }

      const detailProg = gl.createProgram();
      gl.attachShader(detailProg, sharedVs);
      gl.attachShader(detailProg, detailFs);
      gl.linkProgram(detailProg);
      if (gl.getProgramParameter(detailProg, gl.LINK_STATUS)) {
        this.detailProgram = detailProg;
        [
          'uBaseTex', 'uFineBlurTex', 'uWideBlurTex', 'uTexelSize',
          'uTexture', 'uClarity', 'uDehaze',
          'uSharpenAmount', 'uSharpenDetail', 'uSharpenMasking',
          'uNrLuminance', 'uNrColor', 'uFastMode',
          'uHasVignette', 'uVignetteParams', 'uCropRow0', 'uCropRow1', 'uCropAspect',
          'uHasGrain', 'uGrainParams', 'uGrainMetrics', 'uTileRect'
        ].forEach((name) => {
          this.detailUniforms[name] = gl.getUniformLocation(detailProg, name);
        });
      }
    }

    compileShader(gl, type, source) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        console.warn('Shader compile error:', gl.getShaderInfoLog(shader));
        gl.deleteShader(shader);
        return null;
      }
      return shader;
    }

    /**
     * Checks whether WebGL is active and the source dimensions fit inside the
     * device's MAX_TEXTURE_SIZE.
     */
    canUseWebGLForSize(width, height) {
      return Boolean(
        this.gl &&
        !(typeof this.gl.isContextLost === 'function' && this.gl.isContextLost()) &&
        this.program &&
        this.texture &&
        width > 0 &&
        height > 0 &&
        width <= this.maxTextureSize &&
        height <= this.maxTextureSize
      );
    }

    /**
     * Invalidates any cached GPU texture upload when a new photo is opened.
     */
    resetSourceCache() {
      this.uploadedSource = null;
      this.uploadedWidth = 0;
      this.uploadedHeight = 0;
      this.uploadedOverviewSource = null;
      this.uploadedOverviewWidth = 0;
      this.uploadedOverviewHeight = 0;
      this.uploadedCurveSignature = '';
      this.uploadedBrushSignature = '';
    }

    /**
     * Releases GPU textures, brush buffers, and temporary canvas backing stores
     * when switching photos or between sequential batch exports.
     */
    releaseMemory() {
      this.resetSourceCache();
      this.brushAtlasBuffer = null;
      this.brushAtlasWidth = 1;
      this.brushAtlasHeight = 1;

      if (this.gl && !(typeof this.gl.isContextLost === 'function' && this.gl.isContextLost())) {
        try {
          const gl = this.gl;
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          if (this.texture) {
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, this.texture);
            gl.texImage2D(
              gl.TEXTURE_2D,
              0,
              gl.RGBA,
              1,
              1,
              0,
              gl.RGBA,
              gl.UNSIGNED_BYTE,
              new Uint8Array(4)
            );
          }
          if (this.overviewTexture) {
            gl.activeTexture(gl.TEXTURE3);
            gl.bindTexture(gl.TEXTURE_2D, this.overviewTexture);
            gl.texImage2D(
              gl.TEXTURE_2D,
              0,
              gl.RGBA,
              1,
              1,
              0,
              gl.RGBA,
              gl.UNSIGNED_BYTE,
              new Uint8Array(4)
            );
          }
          if (this.brushAtlasTexture) {
            gl.activeTexture(gl.TEXTURE2);
            gl.bindTexture(gl.TEXTURE_2D, this.brushAtlasTexture);
            gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
            gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
            gl.texImage2D(
              gl.TEXTURE_2D,
              0,
              gl.LUMINANCE,
              1,
              MAX_MASKS,
              0,
              gl.LUMINANCE,
              gl.UNSIGNED_BYTE,
              new Uint8Array(MAX_MASKS)
            );
            gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
          }
          // Shrink cached multi-pass FBO render targets to 1x1 to free GPU VRAM
          if (this.fbos) {
            Object.keys(this.fbos).forEach((key) => {
              const slot = this.fbos[key];
              if (slot && slot.tex && (slot.width > 1 || slot.height > 1)) {
                gl.activeTexture(gl.TEXTURE0);
                gl.bindTexture(gl.TEXTURE_2D, slot.tex);
                gl.texImage2D(
                  gl.TEXTURE_2D,
                  0,
                  gl.RGBA,
                  1,
                  1,
                  0,
                  gl.RGBA,
                  gl.UNSIGNED_BYTE,
                  null
                );
                slot.width = 1;
                slot.height = 1;
              }
            });
          }
        } catch (_) {
          // Ignore cleanup errors if context is unavailable
        }
      }
      if (this.glCanvas) {
        this.glCanvas.width = 1;
        this.glCanvas.height = 1;
      }
      if (this.fallbackCanvas) {
        this.fallbackCanvas.width = 1;
        this.fallbackCanvas.height = 1;
      }
    }

    /**
     * Checks whether any Detail panel adjustment (Presence, Sharpening, NR) is active.
     */
    hasActiveDetailEdits(state) {
      if (!state || typeof state !== 'object') return false;
      return (
        Math.abs(state.texture || 0) > 0.001 ||
        Math.abs(state.clarity || 0) > 0.001 ||
        Math.abs(state.dehaze || 0) > 0.001 ||
        (state.sharpenAmount || 0) > 0.001 ||
        (state.nrLuminance || 0) > 0.001 ||
        (state.nrColor || 0) > 0.001
      );
    }

    canUseMipmapsForSize(width, height) {
      if (!(width > 0 && height > 0)) return false;
      if (this.isWebGL2) return true;
      const isPot = (n) => (n & (n - 1)) === 0;
      return isPot(width) && isPot(height);
    }

    /**
     * Enforces smooth LINEAR (plus LINEAR_MIPMAP_LINEAR when valid) filtering
     * and CLAMP_TO_EDGE wrapping on photo textures—never gl.NEAREST.
     */
    configurePhotoTextureSampling(tex, width, height, generateMips = true) {
      const gl = this.gl;
      if (!gl || !tex) return;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      if (generateMips && this.canUseMipmapsForSize(width, height)) {
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      } else {
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      }
    }

    /**
     * Allocates or resizes an offscreen RGBA framebuffer + LINEAR-filtered texture.
     */
    ensureFbo(name, width, height) {
      const gl = this.gl;
      const w = Math.max(1, width | 0);
      const h = Math.max(1, height | 0);
      let slot = this.fbos[name];
      if (!slot) {
        const tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

        const fbo = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
        slot = { fbo, tex, width: 0, height: 0 };
        this.fbos[name] = slot;
      }
      if (slot.width !== w || slot.height !== h) {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, slot.tex);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        slot.width = w;
        slot.height = h;
      }
      return slot;
    }

    /**
     * Executes a separable horizontal + vertical Gaussian blur pass using ping-pong FBOs.
     */
    runSeparableBlurPass(srcTex, dstName, tempName, passW, passH, stepPx, fastBlur) {
      const gl = this.gl;
      const tempSlot = this.ensureFbo(tempName, passW, passH);
      const dstSlot = this.ensureFbo(dstName, passW, passH);

      gl.useProgram(this.blurProgram);
      gl.viewport(0, 0, passW, passH);
      gl.uniform1f(this.blurUniforms.uFastBlur, fastBlur ? 1.0 : 0.0);

      // Pass A: Horizontal blur
      gl.bindFramebuffer(gl.FRAMEBUFFER, tempSlot.fbo);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, srcTex);
      gl.uniform1i(this.blurUniforms.uTexture, 0);
      gl.uniform2f(this.blurUniforms.uTexelOffset, stepPx / passW, 0.0);
      gl.drawArrays(gl.TRIANGLES, 0, 6);

      // Pass B: Vertical blur
      gl.bindFramebuffer(gl.FRAMEBUFFER, dstSlot.fbo);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tempSlot.tex);
      gl.uniform2f(this.blurUniforms.uTexelOffset, 0.0, stepPx / passH);
      gl.drawArrays(gl.TRIANGLES, 0, 6);

      return dstSlot;
    }

    /**
     * Applies all Light & Color values in `editState` non-destructively to
     * `source` (HTMLCanvasElement or HTMLImageElement) and returns a canvas
     * containing the adjusted pixels.
     *
     * @param {HTMLCanvasElement|HTMLImageElement} source
     * @param {number} width
     * @param {number} height
     * @param {object} editState
     * @returns {HTMLCanvasElement}
     */
    process(source, width, height, editState, options) {
      if (this.canUseWebGLForSize(width, height)) {
        try {
          return this.processWithWebGL(source, width, height, editState, options);
        } catch (err) {
          console.warn('WebGL render error, falling back to Canvas 2D:', err);
          this.resetSourceCache();
        }
      }
      return this.processWithCanvas2D(source, width, height, editState, options);
    }

    processWithWebGL(source, width, height, editState, options) {
      const gl = this.gl;
      const safeState = editState && typeof editState === 'object' ? editState : {};
      const safeNorm = (v) => (typeof v === 'number' && Number.isFinite(v) ? v / 100 : 0);

      if (this.glCanvas.width !== width || this.glCanvas.height !== height) {
        this.glCanvas.width = width;
        this.glCanvas.height = height;
      }

      const useDetail =
        this.hasActiveDetailEdits(safeState) &&
        Boolean(this.blurProgram && this.detailProgram);

      const baseFbo = useDetail ? this.ensureFbo('base', width, height) : null;
      gl.bindFramebuffer(gl.FRAMEBUFFER, baseFbo ? baseFbo.fbo : null);
      gl.viewport(0, 0, width, height);
      gl.useProgram(this.program);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.texture);

      const tileRect =
        options && Array.isArray(options.tileRect) && options.tileRect.length === 4
          ? options.tileRect
          : [0, 0, 1, 1];
      const fullW = (options && typeof options.fullWidth === 'number' && options.fullWidth > 0)
        ? options.fullWidth
        : width;
      const fullH = (options && typeof options.fullHeight === 'number' && options.fullHeight > 0)
        ? options.fullHeight
        : height;
      const isSubTile =
        Math.abs(tileRect[0]) > 1e-5 ||
        Math.abs(tileRect[1]) > 1e-5 ||
        Math.abs(tileRect[2] - 1) > 1e-5 ||
        Math.abs(tileRect[3] - 1) > 1e-5;

      // Upload image/canvas/pixel texture when source or dirty ROI content changes.
      // Always enforce straight alpha, top-to-bottom flip for DOM/top-left sources,
      // byte alignment = 1, and smooth LINEAR / mipmap filtering.
      if (
        (options && options.sourceDirty) ||
        this.uploadedSource !== source ||
        this.uploadedWidth !== width ||
        this.uploadedHeight !== height
      ) {
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);

        if (source && ArrayBuffer.isView(source.data)) {
          const rgba = normalizeToRgba8(source.data, width, height, {
            channels: source.channels || 4,
            rowStride: source.rowStride || 0,
            planar: Boolean(source.planar),
            invertGray: Boolean(source.invertGray)
          });
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
        } else if (typeof ImageData !== 'undefined' && source instanceof ImageData) {
          const rgba = new Uint8Array(source.data.buffer, source.data.byteOffset, source.data.byteLength);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, source.width, source.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
        } else if (typeof ImageBitmap !== 'undefined' && source instanceof ImageBitmap) {
          // Android Chrome / WebView ignores gl.UNPACK_FLIP_Y_WEBGL for ImageBitmap uploads,
          // which caused full-res exports (using ImageBitmap) to render upside down while the
          // HTMLCanvasElement preview was upright. Drawing to a scratch 2D canvas normalizes
          // the upload so UNPACK_FLIP_Y_WEBGL flips Y consistently across all formats.
          const tmpCanvas = document.createElement('canvas');
          tmpCanvas.width = width;
          tmpCanvas.height = height;
          const tmpCtx = tmpCanvas.getContext('2d');
          if (!tmpCtx) {
            tmpCanvas.width = 0;
            tmpCanvas.height = 0;
            throw new Error('Could not allocate 2D canvas for ImageBitmap WebGL texture upload.');
          }
          try {
            tmpCtx.imageSmoothingEnabled = false;
            tmpCtx.drawImage(source, 0, 0, width, height);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, tmpCanvas);
          } finally {
            tmpCanvas.width = 0;
            tmpCanvas.height = 0;
          }
        } else {
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
        }

        this.configurePhotoTextureSampling(this.texture, width, height, true);
        this.uploadedSource = source;
        this.uploadedWidth = width;
        this.uploadedHeight = height;
      }

      gl.uniform1i(this.uniforms.uTexture, 0);
      if (this.uniforms.uTileRect) {
        gl.uniform4f(this.uniforms.uTileRect, tileRect[0], tileRect[1], tileRect[2], tileRect[3]);
      }
      gl.uniform1f(this.uniforms.uBrightness, safeNorm(safeState.brightness));
      gl.uniform1f(this.uniforms.uContrast, safeNorm(safeState.contrast));
      gl.uniform1f(this.uniforms.uExposure, safeNorm(safeState.exposure));
      gl.uniform1f(this.uniforms.uHighlights, safeNorm(safeState.highlights));
      gl.uniform1f(this.uniforms.uShadows, safeNorm(safeState.shadows));
      gl.uniform1f(this.uniforms.uWhites, safeNorm(safeState.whites));
      gl.uniform1f(this.uniforms.uBlacks, safeNorm(safeState.blacks));
      gl.uniform1f(this.uniforms.uTemperature, safeNorm(safeState.temperature));
      gl.uniform1f(this.uniforms.uTint, safeNorm(safeState.tint));
      gl.uniform1f(this.uniforms.uVibrance, safeNorm(safeState.vibrance));
      gl.uniform1f(this.uniforms.uSaturation, safeNorm(safeState.saturation));

      const hasHsl = packHslUniforms(safeState, this.hslUniformBuffer);
      gl.uniform1f(this.uniforms.uHasHsl, hasHsl ? 1.0 : 0.0);
      if (this.uniforms.uHslAdjust) {
        gl.uniform3fv(this.uniforms.uHslAdjust, this.hslUniformBuffer);
      }

      const curves = safeState.curve || null;
      const hasCurve = hasAnyCurveEdits(curves);
      gl.uniform1f(this.uniforms.uHasCurve, hasCurve ? 1.0 : 0.0);
      if (this.curveLutTexture) {
        if (hasCurve) {
          const signature = JSON.stringify(curves);
          if (this.uploadedCurveSignature !== signature) {
            this.uploadCurveLutTexture(curves);
            this.uploadedCurveSignature = signature;
          }
        }
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, this.curveLutTexture);
        gl.uniform1i(this.uniforms.uCurveLut, 1);
      }

      const masks = Array.isArray(safeState.masks)
        ? safeState.masks.slice(0, MAX_MASKS)
        : [];
      const hasBrushMasks = masks.some((m) => m && isRasterMaskType(m.type));
      if (hasBrushMasks && this.brushAtlasTexture) {
        this.ensureBrushAtlasUploaded(masks);
      }
      if (this.brushAtlasTexture) {
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, this.brushAtlasTexture);
        gl.uniform1i(this.uniforms.uBrushAtlas, 2);
      }

      const { count: maskCount } = packMaskUniforms(
        safeState,
        this.maskGeomBuffer,
        this.maskExtraBuffer,
        this.maskAdjABuffer,
        this.maskAdjBBuffer,
        this.maskAdjCBuffer,
        this.maskAdjDBuffer,
        this.brushAtlasWidth,
        this.brushAtlasHeight
      );
      const showMaskIndex =
        options && typeof options.showMaskIndex === 'number'
          ? options.showMaskIndex
          : -1;
      const shownMask = showMaskIndex >= 0 && showMaskIndex < masks.length ? masks[showMaskIndex] : null;
      const showMaskColor =
        options && Array.isArray(options.showMaskColor) && options.showMaskColor.length === 3
          ? options.showMaskColor
          : shownMask && isAiMaskType(shownMask.type)
            ? [0.18, 0.769, 0.714] // Teal #2EC4B6 overlay for AI masks
            : [0.95, 0.14, 0.14];
      gl.uniform1f(this.uniforms.uMaskCount, maskCount);
      gl.uniform1f(this.uniforms.uAspect, fullW / Math.max(1, fullH));
      gl.uniform1f(this.uniforms.uShowMaskIndex, showMaskIndex);
      if (this.uniforms.uShowMaskColor) {
        gl.uniform3f(this.uniforms.uShowMaskColor, showMaskColor[0], showMaskColor[1], showMaskColor[2]);
      }
      if (this.uniforms.uTexelStep) {
        gl.uniform2f(this.uniforms.uTexelStep, 1 / Math.max(1, width), 1 / Math.max(1, height));
      }
      if (maskCount > 0) {
        if (this.uniforms.uMaskGeom) gl.uniform4fv(this.uniforms.uMaskGeom, this.maskGeomBuffer);
        if (this.uniforms.uMaskExtra) gl.uniform4fv(this.uniforms.uMaskExtra, this.maskExtraBuffer);
        if (this.uniforms.uMaskAdjA) gl.uniform3fv(this.uniforms.uMaskAdjA, this.maskAdjABuffer);
        if (this.uniforms.uMaskAdjB) gl.uniform3fv(this.uniforms.uMaskAdjB, this.maskAdjBBuffer);
        if (this.uniforms.uMaskAdjC) gl.uniform3fv(this.uniforms.uMaskAdjC, this.maskAdjCBuffer);
        if (this.uniforms.uMaskAdjD) gl.uniform3fv(this.uniforms.uMaskAdjD, this.maskAdjDBuffer);
      }

      const spotCount = packSpotUniforms(
        safeState,
        this.spotGeomBuffer,
        this.spotParamsBuffer
      );
      if (this.uniforms.uSpotCount) {
        gl.uniform1f(this.uniforms.uSpotCount, spotCount);
      }
      if (spotCount > 0) {
        if (this.uniforms.uSpotGeom) gl.uniform4fv(this.uniforms.uSpotGeom, this.spotGeomBuffer);
        if (this.uniforms.uSpotParams) gl.uniform3fv(this.uniforms.uSpotParams, this.spotParamsBuffer);
      }

      // Bind overview texture when rendering a zoomed sub-tile with spots whose source may be offscreen
      const overviewSource = options && options.overviewSource ? options.overviewSource : null;
      const useOverviewFallback = Boolean(isSubTile && spotCount > 0 && overviewSource && this.overviewTexture);
      if (this.uniforms.uHasOverviewTex) {
        gl.uniform1f(this.uniforms.uHasOverviewTex, useOverviewFallback ? 1.0 : 0.0);
      }
      if (this.overviewTexture) {
        gl.activeTexture(gl.TEXTURE3);
        gl.bindTexture(gl.TEXTURE_2D, this.overviewTexture);
        if (useOverviewFallback) {
          const ovW = overviewSource.width || 0;
          const ovH = overviewSource.height || 0;
          if (
            this.uploadedOverviewSource !== overviewSource ||
            this.uploadedOverviewWidth !== ovW ||
            this.uploadedOverviewHeight !== ovH
          ) {
            gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
            gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
            gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
            if (typeof ImageBitmap !== 'undefined' && overviewSource instanceof ImageBitmap) {
              const tmpOvCanvas = document.createElement('canvas');
              tmpOvCanvas.width = ovW;
              tmpOvCanvas.height = ovH;
              const tmpOvCtx = tmpOvCanvas.getContext('2d');
              if (tmpOvCtx) {
                try {
                  tmpOvCtx.imageSmoothingEnabled = false;
                  tmpOvCtx.drawImage(overviewSource, 0, 0, ovW, ovH);
                  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, tmpOvCanvas);
                } finally {
                  tmpOvCanvas.width = 0;
                  tmpOvCanvas.height = 0;
                }
              } else {
                tmpOvCanvas.width = 0;
                tmpOvCanvas.height = 0;
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, overviewSource);
              }
            } else {
              gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, overviewSource);
            }
            this.configurePhotoTextureSampling(this.overviewTexture, ovW, ovH, true);
            this.uploadedOverviewSource = overviewSource;
            this.uploadedOverviewWidth = ovW;
            this.uploadedOverviewHeight = ovH;
          }
        }
        if (this.uniforms.uOverviewTex) {
          gl.uniform1i(this.uniforms.uOverviewTex, 3);
        }
      }

      // Color Grading uniforms
      const gradingInfo = extractGradingParams(safeState);
      if (this.uniforms.uHasGrading) {
        gl.uniform1f(this.uniforms.uHasGrading, gradingInfo.active ? 1.0 : 0.0);
      }
      if (gradingInfo.active) {
        gl.uniform3fv(this.uniforms.uGradeShadows, gradingInfo.shadows);
        gl.uniform3fv(this.uniforms.uGradeMidtones, gradingInfo.midtones);
        gl.uniform3fv(this.uniforms.uGradeHighlights, gradingInfo.highlights);
        gl.uniform3fv(this.uniforms.uGradeGlobal, gradingInfo.global);
        gl.uniform1f(this.uniforms.uGradeBlending, gradingInfo.blending);
        gl.uniform1f(this.uniforms.uGradeBalance, gradingInfo.balance);
      }

      const radiusScale = Math.max(
        0.1,
        options && typeof options.detailRadiusScale === 'number' && Number.isFinite(options.detailRadiusScale)
          ? options.detailRadiusScale
          : 1.0
      );
      const effectsInfo = extractEffectsParams(safeState, fullW, fullH, radiusScale);

      // Apply Vignette & Grain inside the base shader ONLY when multi-pass Detail is skipped
      if (this.uniforms.uApplyEffectsInBase) {
        gl.uniform1f(this.uniforms.uApplyEffectsInBase, useDetail ? 0.0 : 1.0);
      }
      if (!useDetail) {
        uploadEffectsUniforms(gl, this.uniforms, effectsInfo);
      }

      gl.drawArrays(gl.TRIANGLES, 0, 6);
      if (!useDetail) {
        return this.glCanvas;
      }

      // Multi-pass separable Gaussian blur + Detail composite (scaled for Export vs Preview)
      const fastPreview = Boolean(options && options.fastPreview);

      const sharpenAmt = typeof safeState.sharpenAmount === 'number' ? Math.max(0, Math.min(150, safeState.sharpenAmount)) : 0;
      const sharpenRad = typeof safeState.sharpenRadius === 'number' ? Math.max(0.5, Math.min(3.0, safeState.sharpenRadius)) : 1.0;
      const sharpenDet = typeof safeState.sharpenDetail === 'number' ? Math.max(0, Math.min(100, safeState.sharpenDetail)) : 25;
      const sharpenMask = typeof safeState.sharpenMasking === 'number' ? Math.max(0, Math.min(100, safeState.sharpenMasking)) : 0;
      const nrLum = typeof safeState.nrLuminance === 'number' ? Math.max(0, Math.min(100, safeState.nrLuminance)) : 0;
      const nrCol = typeof safeState.nrColor === 'number' ? Math.max(0, Math.min(100, safeState.nrColor)) : 0;

      // Fine blur serves Sharpening (scaled by sharpenRadius), Texture, and Noise Reduction
      const fineSigmaPx = Math.max(0.35, (sharpenAmt > 0 ? sharpenRad : 1.4) * radiusScale);
      const finePassScale = fastPreview ? 0.5 : (fineSigmaPx > 2.6 ? 0.5 : 1.0);
      const fineW = Math.max(1, Math.round(width * finePassScale));
      const fineH = Math.max(1, Math.round(height * finePassScale));
      const fineStepPx = Math.max(0.25, Math.min(2.2, (fineSigmaPx * finePassScale) / 2.0));
      let fineSlot = this.runSeparableBlurPass(
        baseFbo.tex,
        'fineA',
        'fineB',
        fineW,
        fineH,
        fineStepPx,
        fastPreview
      );
      // Extra full-quality Gaussian refinement pass when exporting large high-res photos
      if (!fastPreview && fineSigmaPx > 2.2) {
        fineSlot = this.runSeparableBlurPass(
          fineSlot.tex,
          'fineA',
          'fineB',
          fineW,
          fineH,
          fineStepPx,
          false
        );
      }

      // Wide blur serves Clarity midtone local contrast & Dehaze veil estimation (~18px @ 1280px ref)
      const wideTargetDivisor = Math.max(1.0, 4.0 * radiusScale);
      const wideW = Math.max(1, Math.min(width, Math.min(512, Math.round(width / wideTargetDivisor))));
      const wideH = Math.max(1, Math.min(height, Math.min(512, Math.round(height / wideTargetDivisor))));
      const wideSlot = this.runSeparableBlurPass(
        baseFbo.tex,
        'wideA',
        'wideB',
        wideW,
        wideH,
        fastPreview ? 1.5 : 2.1,
        fastPreview
      );

      // Final Detail + Effects composite pass directly onto default framebuffer (`this.glCanvas`)
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, width, height);
      gl.useProgram(this.detailProgram);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, baseFbo.tex);
      gl.uniform1i(this.detailUniforms.uBaseTex, 0);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, fineSlot.tex);
      gl.uniform1i(this.detailUniforms.uFineBlurTex, 1);

      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, wideSlot.tex);
      gl.uniform1i(this.detailUniforms.uWideBlurTex, 2);

      gl.uniform2f(this.detailUniforms.uTexelSize, radiusScale / width, radiusScale / height);
      gl.uniform1f(this.detailUniforms.uTexture, safeNorm(safeState.texture));
      gl.uniform1f(this.detailUniforms.uClarity, safeNorm(safeState.clarity));
      gl.uniform1f(this.detailUniforms.uDehaze, safeNorm(safeState.dehaze));
      gl.uniform1f(this.detailUniforms.uSharpenAmount, sharpenAmt / 100);
      gl.uniform1f(this.detailUniforms.uSharpenDetail, sharpenDet / 100);
      gl.uniform1f(this.detailUniforms.uSharpenMasking, sharpenMask / 100);
      gl.uniform1f(this.detailUniforms.uNrLuminance, nrLum / 100);
      gl.uniform1f(this.detailUniforms.uNrColor, nrCol / 100);
      gl.uniform1f(this.detailUniforms.uFastMode, fastPreview ? 1.0 : 0.0);

      if (this.detailUniforms.uTileRect) {
        gl.uniform4f(this.detailUniforms.uTileRect, tileRect[0], tileRect[1], tileRect[2], tileRect[3]);
      }
      uploadEffectsUniforms(gl, this.detailUniforms, effectsInfo);

      gl.drawArrays(gl.TRIANGLES, 0, 6);
      return this.glCanvas;
    }

    /**
     * Packs up to 5 low-resolution grayscale brush mask textures into a single
     * 5-row WebGL LUMINANCE atlas and uploads only when a stroke or restore
     * changes any brush mask version.
     */
    ensureBrushAtlasUploaded(masks) {
      let atlasW = 1;
      let atlasH = 1;
      let sigParts = [];

      for (let i = 0; i < masks.length; i += 1) {
        const m = masks[i];
        if (!m || !isRasterMaskType(m.type)) continue;
        atlasW = Math.max(atlasW, m.maskWidth || 1);
        atlasH = Math.max(atlasH, m.maskHeight || 1);
        sigParts.push(`${i}:${m.id}:${m.maskWidth}x${m.maskHeight}:${m.maskVersion || 0}`);
      }

      const signature = `${atlasW}x${atlasH}|${sigParts.join(',')}`;
      if (this.uploadedBrushSignature === signature) {
        return;
      }

      const totalAtlasH = atlasH * MAX_MASKS;
      const neededLen = atlasW * totalAtlasH;
      if (!this.brushAtlasBuffer || this.brushAtlasBuffer.length !== neededLen) {
        this.brushAtlasBuffer = new Uint8Array(neededLen);
      } else {
        this.brushAtlasBuffer.fill(0);
      }

      const buf = this.brushAtlasBuffer;
      for (let i = 0; i < masks.length; i += 1) {
        const m = masks[i];
        if (!m || !isRasterMaskType(m.type) || !m.maskData) continue;
        const mw = m.maskWidth | 0;
        const mh = m.maskHeight | 0;
        const slotOffset = i * atlasW * atlasH;
        if (mw === atlasW && mh === atlasH && m.maskData.length === atlasW * atlasH) {
          buf.set(m.maskData, slotOffset);
        } else if (mw > 0 && mh > 0) {
          for (let y = 0; y < atlasH; y += 1) {
            const v = (y + 0.5) / atlasH;
            const sy = Math.min(mh - 1, Math.floor(v * mh));
            for (let x = 0; x < atlasW; x += 1) {
              const u = (x + 0.5) / atlasW;
              const sx = Math.min(mw - 1, Math.floor(u * mw));
              buf[slotOffset + y * atlasW + x] = m.maskData[sy * mw + sx] || 0;
            }
          }
        }
      }

      const gl = this.gl;
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, this.brushAtlasTexture);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.LUMINANCE,
        atlasW,
        totalAtlasH,
        0,
        gl.LUMINANCE,
        gl.UNSIGNED_BYTE,
        buf
      );

      this.brushAtlasWidth = atlasW;
      this.brushAtlasHeight = atlasH;
      this.uploadedBrushSignature = signature;
    }

    /**
     * Generates 256-entry lookup tables for RGB, Red, Green, and Blue curves
     * and uploads them as a 256x4 RGBA WebGL texture.
     */
    uploadCurveLutTexture(curves) {
      const gl = this.gl;
      buildCurveLut(curves.rgb, this.curveLuts.rgb);
      buildCurveLut(curves.red, this.curveLuts.red);
      buildCurveLut(curves.green, this.curveLuts.green);
      buildCurveLut(curves.blue, this.curveLuts.blue);

      const rows = [
        this.curveLuts.rgb,
        this.curveLuts.red,
        this.curveLuts.green,
        this.curveLuts.blue
      ];
      const tex = this.curveTexBuffer;
      for (let row = 0; row < 4; row += 1) {
        const lut = rows[row];
        const rowOffset = row * 256 * 4;
        for (let x = 0; x < 256; x += 1) {
          const val = lut[x];
          const px = rowOffset + x * 4;
          tex[px] = val;
          tex[px + 1] = val;
          tex[px + 2] = val;
          tex[px + 3] = 255;
        }
      }

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.curveLutTexture);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        256,
        4,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        tex
      );
    }

    /**
     * Software Canvas 2D fallback implementing the exact same adjustment math as
     * the WebGL fragment shader.
     */
    processWithCanvas2D(source, width, height, editState, options) {
      try {
        const safeState = editState && typeof editState === 'object' ? editState : {};
        const safeNorm = (v) => (typeof v === 'number' && Number.isFinite(v) ? v / 100 : 0);

        if (this.fallbackCanvas.width !== width || this.fallbackCanvas.height !== height) {
          this.fallbackCanvas.width = width;
          this.fallbackCanvas.height = height;
        }

        const ctx = this.fallbackCtx;
        if (!ctx) return source;
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(source, 0, 0, width, height);

      const uBrightness = safeNorm(safeState.brightness);
      const uContrast = safeNorm(safeState.contrast);
      const uExposure = safeNorm(safeState.exposure);
      const uHighlights = safeNorm(safeState.highlights);
      const uShadows = safeNorm(safeState.shadows);
      const uWhites = safeNorm(safeState.whites);
      const uBlacks = safeNorm(safeState.blacks);
      const uTemperature = safeNorm(safeState.temperature);
      const uTint = safeNorm(safeState.tint);
      const uVibrance = safeNorm(safeState.vibrance);
      const uSaturation = safeNorm(safeState.saturation);

      const exposureMul = uExposure !== 0 ? Math.pow(2, uExposure * 2.0) : 1.0;
      const contrastScaled = uContrast * 160.0;
      const contrastFactor =
        uContrast !== 0
          ? (259.0 * (contrastScaled + 255.0)) / (255.0 * (259.0 - contrastScaled))
          : 1.0;

      const hasTones =
        uHighlights !== 0 || uShadows !== 0 || uWhites !== 0 || uBlacks !== 0;
      const hasWhiteBalance = uTemperature !== 0 || uTint !== 0;
      const hslArray = this.hslUniformBuffer;
      const hasHsl = packHslUniforms(safeState, hslArray);
      const curves = safeState.curve || null;
      const hasCurve = hasAnyCurveEdits(curves);
      let curveFinalR = null;
      let curveFinalG = null;
      let curveFinalB = null;
      if (hasCurve) {
        buildCurveLut(curves.rgb, this.curveLuts.rgb);
        buildCurveLut(curves.red, this.curveLuts.red);
        buildCurveLut(curves.green, this.curveLuts.green);
        buildCurveLut(curves.blue, this.curveLuts.blue);
        curveFinalR = new Uint8Array(256);
        curveFinalG = new Uint8Array(256);
        curveFinalB = new Uint8Array(256);
        for (let k = 0; k < 256; k += 1) {
          curveFinalR[k] = this.curveLuts.rgb[this.curveLuts.red[k]];
          curveFinalG[k] = this.curveLuts.rgb[this.curveLuts.green[k]];
          curveFinalB[k] = this.curveLuts.rgb[this.curveLuts.blue[k]];
        }
      }

      const tileRect =
        options && Array.isArray(options.tileRect) && options.tileRect.length === 4
          ? options.tileRect
          : [0, 0, 1, 1];
      const fullW = (options && typeof options.fullWidth === 'number' && options.fullWidth > 0)
        ? options.fullWidth
        : width;
      const fullH = (options && typeof options.fullHeight === 'number' && options.fullHeight > 0)
        ? options.fullHeight
        : height;

      const masks = Array.isArray(safeState.masks)
        ? safeState.masks.filter(Boolean).slice(0, MAX_MASKS)
        : [];
      const maskCount = masks.length;
      const aspect = fullW / Math.max(1, fullH);
      const showMaskIndex =
        options && typeof options.showMaskIndex === 'number'
          ? options.showMaskIndex
          : -1;
      const maskParams = masks.map((m) => {
        const exp = safeNorm(m.exposure);
        const con = safeNorm(m.contrast);
        const hi = safeNorm(m.highlights);
        const sh = safeNorm(m.shadows);
        const temp = safeNorm(m.temperature);
        const tint = safeNorm(m.tint);
        const sat = safeNorm(m.saturation);
        const clarity = safeNorm(m.clarity);
        const dehaze = safeNorm(m.dehaze);
        const sharpen = Math.max(0, safeNorm(m.sharpen));
        const noise = Math.max(0, safeNorm(m.noise));
        const cs = con * 160.0;
        const visible = m.visible !== false;
        const hasAny =
          visible &&
          (exp !== 0 ||
            con !== 0 ||
            hi !== 0 ||
            sh !== 0 ||
            temp !== 0 ||
            tint !== 0 ||
            sat !== 0 ||
            clarity !== 0 ||
            dehaze !== 0 ||
            sharpen > 0 ||
            noise > 0);
        return {
          mask: m,
          visible,
          exp,
          expMul: exp !== 0 ? Math.pow(2, exp * 2.0) : 1.0,
          con,
          conFactor: con !== 0 ? (259.0 * (cs + 255.0)) / (255.0 * (259.0 - cs)) : 1.0,
          hi,
          sh,
          temp,
          tint,
          sat,
          clarity,
          dehaze,
          sharpen,
          noise,
          needNeighbors: visible && (clarity !== 0 || dehaze !== 0 || sharpen > 0 || noise > 0),
          hasAny
        };
      });

      const imgData = ctx.getImageData(0, 0, width, height);
      const data = imgData.data;

      // 0. Spot Removal (Heal & Clone) — applied FIRST before all tone/color edits
      if (Array.isArray(safeState.spots) && safeState.spots.length > 0) {
        applySpotsCanvas2D(data, width, height, safeState.spots, tileRect, fullW, fullH);
      }

      const needLocalNeighbors = maskParams.some((mp) => mp.needNeighbors);
      const srcCopyForMasks = needLocalNeighbors ? new Uint8ClampedArray(data) : null;

      for (let i = 0; i < data.length; i += 4) {
        let r = data[i] / 255;
        let g = data[i + 1] / 255;
        let b = data[i + 2] / 255;

        if (uExposure !== 0) {
          r = clamp01(r * exposureMul);
          g = clamp01(g * exposureMul);
          b = clamp01(b * exposureMul);
        }

        if (uBrightness !== 0) {
          const offset = uBrightness * 0.45;
          r = clamp01(r + offset);
          g = clamp01(g + offset);
          b = clamp01(b + offset);
        }

        if (uContrast !== 0) {
          r = clamp01((r - 0.5) * contrastFactor + 0.5);
          g = clamp01((g - 0.5) * contrastFactor + 0.5);
          b = clamp01((b - 0.5) * contrastFactor + 0.5);
        }

        if (hasTones) {
          const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          let delta = 0;
          if (uHighlights !== 0) {
            delta += smoothstep(0.45, 0.95, lum) * uHighlights * 0.45;
          }
          if (uShadows !== 0) {
            delta += (1.0 - smoothstep(0.05, 0.55, lum)) * uShadows * 0.45;
          }
          if (uWhites !== 0) {
            delta += smoothstep(0.55, 1.0, lum) * uWhites * 0.40;
          }
          if (uBlacks !== 0) {
            delta += (1.0 - smoothstep(0.0, 0.45, lum)) * uBlacks * 0.35;
          }
          const whiteScale = uWhites > 0 ? 1.0 + uWhites * 0.12 : 1.0;
          r = clamp01((r + delta) * whiteScale);
          g = clamp01((g + delta) * whiteScale);
          b = clamp01((b + delta) * whiteScale);
        }

        if (hasWhiteBalance) {
          r = clamp01(r + uTemperature * 0.18 + uTint * 0.10);
          g = clamp01(g + uTemperature * 0.03 - uTint * 0.16);
          b = clamp01(b - uTemperature * 0.18 + uTint * 0.10);
        }

        if (hasHsl) {
          const hsl = rgbToHslJs(r, g, b);
          const chromaGuard = smoothstep(0.0, 0.08, hsl[1]);
          if (chromaGuard > 0.0001) {
            const hDeg = hsl[0] * 360.0;

            const wRed = hDeg >= 320.0
              ? smoothstep(320.0, 360.0, hDeg)
              : 1.0 - smoothstep(0.0, 30.0, hDeg);
            const wOrange = smoothstep(0.0, 30.0, hDeg) * (1.0 - smoothstep(30.0, 60.0, hDeg));
            const wYellow = smoothstep(30.0, 60.0, hDeg) * (1.0 - smoothstep(60.0, 120.0, hDeg));
            const wGreen = smoothstep(60.0, 120.0, hDeg) * (1.0 - smoothstep(120.0, 180.0, hDeg));
            const wAqua = smoothstep(120.0, 180.0, hDeg) * (1.0 - smoothstep(180.0, 240.0, hDeg));
            const wBlue = smoothstep(180.0, 240.0, hDeg) * (1.0 - smoothstep(240.0, 275.0, hDeg));
            const wPurple = smoothstep(240.0, 275.0, hDeg) * (1.0 - smoothstep(275.0, 320.0, hDeg));
            const wMagenta = smoothstep(275.0, 320.0, hDeg) * (1.0 - smoothstep(320.0, 360.0, hDeg));

            const weights = [wRed, wOrange, wYellow, wGreen, wAqua, wBlue, wPurple, wMagenta];
            let adjHue = 0;
            let adjSat = 0;
            let adjLum = 0;
            for (let k = 0; k < 8; k += 1) {
              const wk = weights[k];
              if (wk > 0) {
                const base = k * 3;
                adjHue += wk * hslArray[base];
                adjSat += wk * hslArray[base + 1];
                adjLum += wk * hslArray[base + 2];
              }
            }

            const newH = fract(hsl[0] + adjHue * (30.0 / 360.0) * chromaGuard);
            const newS = clamp01(hsl[1] * (1.0 + adjSat * chromaGuard));
            const midToneScale = 1.0 - 0.5 * Math.abs(2.0 * hsl[2] - 1.0);
            const newL = clamp01(hsl[2] + adjLum * 0.30 * chromaGuard * midToneScale);

            const converted = hslToRgbJs(newH, newS, newL);
            r = clamp01(converted[0]);
            g = clamp01(converted[1]);
            b = clamp01(converted[2]);
          }
        }

        if (uVibrance !== 0) {
          const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          const maxC = Math.max(r, g, b);
          const minC = Math.min(r, g, b);
          const sat = maxC - minC;
          const skinProtect =
            uVibrance > 0
              ? 1.0 - 0.35 * clamp01((r - b) * 2.0)
              : 1.0;
          const vibMix = 1.0 + uVibrance * (1.0 - sat) * skinProtect * 0.9;
          r = clamp01(luma + (r - luma) * vibMix);
          g = clamp01(luma + (g - luma) * vibMix);
          b = clamp01(luma + (b - luma) * vibMix);
        }

        if (uSaturation !== 0) {
          const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          const satMix = 1.0 + uSaturation;
          r = clamp01(luma + (r - luma) * satMix);
          g = clamp01(luma + (g - luma) * satMix);
          b = clamp01(luma + (b - luma) * satMix);
        }

        if (hasCurve) {
          r = curveFinalR[Math.round(r * 255)] / 255;
          g = curveFinalG[Math.round(g * 255)] / 255;
          b = curveFinalB[Math.round(b * 255)] / 255;
        }

        if (maskCount > 0) {
          const pxIdx = i >> 2;
          const pxX = pxIdx % width;
          const pxY = (pxIdx - pxX) / width;
          const imgU = tileRect[0] + ((pxX + 0.5) / width) * tileRect[2];
          const imgV = tileRect[1] + ((pxY + 0.5) / height) * tileRect[3];

          let avgFineR = 0;
          let avgFineG = 0;
          let avgFineB = 0;
          let avgWideR = 0;
          let avgWideG = 0;
          let avgWideB = 0;
          let origCR = 0;
          let origCG = 0;
          let origCB = 0;
          if (srcCopyForMasks) {
            origCR = srcCopyForMasks[i] / 255;
            origCG = srcCopyForMasks[i + 1] / 255;
            origCB = srcCopyForMasks[i + 2] / 255;
            const sAt = (sx, sy) => {
              const cx = Math.max(0, Math.min(width - 1, sx));
              const cy = Math.max(0, Math.min(height - 1, sy));
              const si = (cy * width + cx) * 4;
              return [srcCopyForMasks[si] / 255, srcCopyForMasks[si + 1] / 255, srcCopyForMasks[si + 2] / 255];
            };
            const n1 = sAt(pxX + 1, pxY);
            const n2 = sAt(pxX - 1, pxY);
            const n3 = sAt(pxX, pxY + 1);
            const n4 = sAt(pxX, pxY - 1);
            avgFineR = (n1[0] + n2[0] + n3[0] + n4[0]) * 0.25;
            avgFineG = (n1[1] + n2[1] + n3[1] + n4[1]) * 0.25;
            avgFineB = (n1[2] + n2[2] + n3[2] + n4[2]) * 0.25;

            const w1 = sAt(pxX + 4, pxY + 4);
            const w2 = sAt(pxX - 4, pxY + 4);
            const w3 = sAt(pxX + 4, pxY - 4);
            const w4 = sAt(pxX - 4, pxY - 4);
            avgWideR = (w1[0] + w2[0] + w3[0] + w4[0]) * 0.25;
            avgWideG = (w1[1] + w2[1] + w3[1] + w4[1]) * 0.25;
            avgWideB = (w1[2] + w2[2] + w3[2] + w4[2]) * 0.25;
          }

          for (let mIdx = 0; mIdx < maskCount; mIdx += 1) {
            const mp = maskParams[mIdx];
            if (!mp.hasAny && mIdx !== showMaskIndex) continue;
            const w = computeMaskWeightJs(imgU, imgV, aspect, mp.mask);
            if (w > 0.0001 && mp.hasAny) {
              let lr = r;
              let lg = g;
              let lb = b;
              if (mp.exp !== 0) {
                lr = clamp01(lr * mp.expMul);
                lg = clamp01(lg * mp.expMul);
                lb = clamp01(lb * mp.expMul);
              }
              if (mp.con !== 0) {
                lr = clamp01((lr - 0.5) * mp.conFactor + 0.5);
                lg = clamp01((lg - 0.5) * mp.conFactor + 0.5);
                lb = clamp01((lb - 0.5) * mp.conFactor + 0.5);
              }
              if (mp.hi !== 0 || mp.sh !== 0) {
                const lum = 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
                let delta = 0;
                if (mp.hi !== 0) delta += smoothstep(0.45, 0.95, lum) * mp.hi * 0.45;
                if (mp.sh !== 0) delta += (1.0 - smoothstep(0.05, 0.55, lum)) * mp.sh * 0.45;
                lr = clamp01(lr + delta);
                lg = clamp01(lg + delta);
                lb = clamp01(lb + delta);
              }
              if (mp.temp !== 0 || mp.tint !== 0) {
                lr = clamp01(lr + mp.temp * 0.18 + mp.tint * 0.10);
                lg = clamp01(lg + mp.temp * 0.03 - mp.tint * 0.16);
                lb = clamp01(lb - mp.temp * 0.18 + mp.tint * 0.10);
              }
              if (mp.sat !== 0) {
                const luma = 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
                const satMix = 1.0 + mp.sat;
                lr = clamp01(luma + (lr - luma) * satMix);
                lg = clamp01(luma + (lg - luma) * satMix);
                lb = clamp01(luma + (lb - luma) * satMix);
              }
              if (mp.needNeighbors) {
                if (mp.noise > 0.001) {
                  const yNow = 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
                  const ySmooth = yNow + (0.2126 * (avgFineR - origCR) + 0.7152 * (avgFineG - origCG) + 0.0722 * (avgFineB - origCB));
                  const diffY = Math.abs(yNow - ySmooth);
                  const nrW = clamp01(mp.noise * 0.85 * Math.exp(-(diffY * diffY) / 0.006));
                  const smR = clamp01(lr + (avgFineR - origCR));
                  const smG = clamp01(lg + (avgFineG - origCG));
                  const smB = clamp01(lb + (avgFineB - origCB));
                  lr = lr + (smR - lr) * nrW;
                  lg = lg + (smG - lg) * nrW;
                  lb = lb + (smB - lb) * nrW;
                }
                if (mp.dehaze > 0.001) {
                  const lumWide = 0.2126 * avgWideR + 0.7152 * avgWideG + 0.0722 * avgWideB;
                  const minWide = Math.min(avgWideR, avgWideG, avgWideB);
                  const haze = minWide * 0.8 + lumWide * 0.2;
                  const t = Math.max(0.28, 1.0 - mp.dehaze * 0.65 * clamp01(haze * 1.1));
                  lr = clamp01((lr - 0.92 * (1.0 - t)) / t);
                  lg = clamp01((lg - 0.94 * (1.0 - t)) / t);
                  lb = clamp01((lb - 0.97 * (1.0 - t)) / t);
                } else if (mp.dehaze < -0.001) {
                  const k = -mp.dehaze * 0.55;
                  lr = clamp01(lr + (0.86 - lr) * k);
                  lg = clamp01(lg + (0.89 - lg) * k);
                  lb = clamp01(lb + (0.94 - lb) * k);
                }
                if (mp.clarity !== 0) {
                  const lumC = 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
                  const wMid = clamp01(4.0 * lumC * (1.0 - lumC));
                  const strength = mp.clarity * 0.72 * (0.25 + 0.75 * wMid);
                  lr = clamp01(lr + (origCR - avgWideR) * strength);
                  lg = clamp01(lg + (origCG - avgWideG) * strength);
                  lb = clamp01(lb + (origCB - avgWideB) * strength);
                }
                if (mp.sharpen > 0.001) {
                  const lumDiff = 0.2126 * (origCR - avgFineR) + 0.7152 * (origCG - avgFineG) + 0.0722 * (origCB - avgFineB);
                  const sDelta = Math.max(-0.35, Math.min(0.35, lumDiff * mp.sharpen * 1.35));
                  lr = clamp01(lr + sDelta);
                  lg = clamp01(lg + sDelta);
                  lb = clamp01(lb + sDelta);
                }
              }
              r = r + (lr - r) * w;
              g = g + (lg - g) * w;
              b = b + (lb - b) * w;
            }
            if (mIdx === showMaskIndex) {
              const overlayMix = w * 0.52;
              const isAi = isAiMaskType(mp.mask.type);
              const ovR = isAi ? 0.18 : 0.95;
              const ovG = isAi ? 0.769 : 0.14;
              const ovB = isAi ? 0.714 : 0.14;
              r = r + (ovR - r) * overlayMix;
              g = g + (ovG - g) * overlayMix;
              b = b + (ovB - b) * overlayMix;
            }
          }
        }

        data[i] = Math.round(r * 255);
        data[i + 1] = Math.round(g * 255);
        data[i + 2] = Math.round(b * 255);
      }

      // 10.5 Color Grading (Shadows, Midtones, Highlights & Global)
      const gradingInfo = extractGradingParams(safeState);
      if (gradingInfo.active) {
        applyColorGradingCanvas2D(data, width, height, gradingInfo);
      }

      // 11. Detail Tools (Presence, Sharpening & Noise Reduction) in Canvas 2D fallback
      if (this.hasActiveDetailEdits(safeState)) {
        applyDetailToolsCanvas2D(data, width, height, safeState, options);
      }

      // 12. Effects (crop-aligned Vignette + scale-invariant Grain)
      const radiusScale = Math.max(
        0.1,
        options && typeof options.detailRadiusScale === 'number' && Number.isFinite(options.detailRadiusScale)
          ? options.detailRadiusScale
          : 1.0
      );
      const effectsInfo = extractEffectsParams(safeState, fullW, fullH, radiusScale);
      if (effectsInfo.hasVignette || effectsInfo.hasGrain) {
        applyEffectsCanvas2D(data, width, height, effectsInfo, tileRect);
      }

      ctx.putImageData(imgData, 0, 0);
      return this.fallbackCanvas;
      } catch (err) {
        throw new Error((err && err.message) || 'Image processing failed on this device.');
      }
    }
  }

  /**
   * Computes a fast separable Gaussian blur into a Float32Array RGB buffer `[R,G,B,...]`
   * matching the WebGL separable blur behavior for Texture, Clarity, Dehaze, Sharpen & NR.
   */
  function gaussianBlurRgbBuffer2D(srcBytes, width, height, sigmaPx, downsampleScale) {
    const scale = Math.max(0.08, Math.min(1.0, downsampleScale || 1.0));
    const dw = Math.max(1, Math.round(width * scale));
    const dh = Math.max(1, Math.round(height * scale));

    const down = new Float32Array(dw * dh * 3);
    for (let y = 0; y < dh; y += 1) {
      const sy = Math.min(height - 1, Math.floor(((y + 0.5) / dh) * height));
      for (let x = 0; x < dw; x += 1) {
        const sx = Math.min(width - 1, Math.floor(((x + 0.5) / dw) * width));
        const si = (sy * width + sx) * 4;
        const di = (y * dw + x) * 3;
        down[di] = srcBytes[si] / 255;
        down[di + 1] = srcBytes[si + 1] / 255;
        down[di + 2] = srcBytes[si + 2] / 255;
      }
    }

    const scaledSigma = Math.max(0.5, sigmaPx * scale);
    const radius = Math.max(1, Math.min(10, Math.ceil(scaledSigma * 2.2)));
    const kernel = new Float32Array(radius * 2 + 1);
    let kSum = 0;
    const denom = 2 * scaledSigma * scaledSigma;
    for (let k = -radius; k <= radius; k += 1) {
      const w = Math.exp(-(k * k) / denom);
      kernel[k + radius] = w;
      kSum += w;
    }
    for (let k = 0; k < kernel.length; k += 1) {
      kernel[k] /= kSum;
    }

    const horiz = new Float32Array(dw * dh * 3);
    for (let y = 0; y < dh; y += 1) {
      const rowOff = y * dw;
      for (let x = 0; x < dw; x += 1) {
        let ar = 0;
        let ag = 0;
        let ab = 0;
        for (let k = -radius; k <= radius; k += 1) {
          const sx = x + k < 0 ? 0 : x + k >= dw ? dw - 1 : x + k;
          const idx = (rowOff + sx) * 3;
          const w = kernel[k + radius];
          ar += down[idx] * w;
          ag += down[idx + 1] * w;
          ab += down[idx + 2] * w;
        }
        const di = (rowOff + x) * 3;
        horiz[di] = ar;
        horiz[di + 1] = ag;
        horiz[di + 2] = ab;
      }
    }

    const vert = new Float32Array(dw * dh * 3);
    for (let y = 0; y < dh; y += 1) {
      for (let x = 0; x < dw; x += 1) {
        let ar = 0;
        let ag = 0;
        let ab = 0;
        for (let k = -radius; k <= radius; k += 1) {
          const sy = y + k < 0 ? 0 : y + k >= dh ? dh - 1 : y + k;
          const idx = (sy * dw + x) * 3;
          const w = kernel[k + radius];
          ar += horiz[idx] * w;
          ag += horiz[idx + 1] * w;
          ab += horiz[idx + 2] * w;
        }
        const di = (y * dw + x) * 3;
        vert[di] = ar;
        vert[di + 1] = ag;
        vert[di + 2] = ab;
      }
    }

    return { buf: vert, width: dw, height: dh };
  }

  function sampleBlurBuffer2D(blurObj, x, y, fullW, fullH) {
    const fx = Math.max(0, Math.min(blurObj.width - 1, ((x + 0.5) / fullW) * blurObj.width - 0.5));
    const fy = Math.max(0, Math.min(blurObj.height - 1, ((y + 0.5) / fullH) * blurObj.height - 0.5));
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const x1 = Math.min(blurObj.width - 1, x0 + 1);
    const y1 = Math.min(blurObj.height - 1, y0 + 1);
    const tx = fx - x0;
    const ty = fy - y0;

    const b = blurObj.buf;
    const i00 = (y0 * blurObj.width + x0) * 3;
    const i10 = (y0 * blurObj.width + x1) * 3;
    const i01 = (y1 * blurObj.width + x0) * 3;
    const i11 = (y1 * blurObj.width + x1) * 3;

    const r = (b[i00] + (b[i10] - b[i00]) * tx) + ((b[i01] + (b[i11] - b[i01]) * tx) - (b[i00] + (b[i10] - b[i00]) * tx)) * ty;
    const g = (b[i00 + 1] + (b[i10 + 1] - b[i00 + 1]) * tx) + ((b[i01 + 1] + (b[i11 + 1] - b[i01 + 1]) * tx) - (b[i00 + 1] + (b[i10 + 1] - b[i00 + 1]) * tx)) * ty;
    const bl = (b[i00 + 2] + (b[i10 + 2] - b[i00 + 2]) * tx) + ((b[i01 + 2] + (b[i11 + 2] - b[i01 + 2]) * tx) - (b[i00 + 2] + (b[i10 + 2] - b[i00 + 2]) * tx)) * ty;
    return [r, g, bl];
  }

  /**
   * Canvas 2D software implementation of Presence (Texture, Clarity, Dehaze),
   * Sharpening (Amount, Radius, Detail, Masking), and Noise Reduction (Luminance, Color).
   */
  function applyDetailToolsCanvas2D(data, width, height, safeState, options) {
    const fastPreview = Boolean(options && options.fastPreview);
    const radiusScale = Math.max(
      0.1,
      options && typeof options.detailRadiusScale === 'number' && Number.isFinite(options.detailRadiusScale)
        ? options.detailRadiusScale
        : 1.0
    );

    const texAmt = (typeof safeState.texture === 'number' ? safeState.texture : 0) / 100;
    const clarAmt = (typeof safeState.clarity === 'number' ? safeState.clarity : 0) / 100;
    const dehazeAmt = (typeof safeState.dehaze === 'number' ? safeState.dehaze : 0) / 100;
    const sharpAmt = Math.max(0, Math.min(150, typeof safeState.sharpenAmount === 'number' ? safeState.sharpenAmount : 0)) / 100;
    const sharpRad = Math.max(0.5, Math.min(3.0, typeof safeState.sharpenRadius === 'number' ? safeState.sharpenRadius : 1.0));
    const sharpDet = Math.max(0, Math.min(100, typeof safeState.sharpenDetail === 'number' ? safeState.sharpenDetail : 25)) / 100;
    const sharpMask = Math.max(0, Math.min(100, typeof safeState.sharpenMasking === 'number' ? safeState.sharpenMasking : 0)) / 100;
    const nrLum = Math.max(0, Math.min(100, typeof safeState.nrLuminance === 'number' ? safeState.nrLuminance : 0)) / 100;
    const nrCol = Math.max(0, Math.min(100, typeof safeState.nrColor === 'number' ? safeState.nrColor : 0)) / 100;

    const orig = new Uint8ClampedArray(data);
    const fineSigma = (sharpAmt > 0 ? sharpRad : 1.4) * radiusScale;
    const fineScale = fastPreview ? 0.5 : (fineSigma > 2.6 ? 0.5 : 1.0);
    const fineBlur = gaussianBlurRgbBuffer2D(orig, width, height, fineSigma, fineScale);

    const needWide = Math.abs(clarAmt) > 0.001 || Math.abs(dehazeAmt) > 0.001 || nrCol > 0.001;
    const wideScale = Math.min(0.28, 512 / Math.max(width, height, 1));
    const wideBlur = needWide
      ? gaussianBlurRgbBuffer2D(orig, width, height, 18.0 * radiusScale, wideScale)
      : fineBlur;

    const lapStep = Math.max(1, Math.round(radiusScale));
    const getOrigLum = (px, py) => {
      const cx = px < 0 ? 0 : px >= width ? width - 1 : px;
      const cy = py < 0 ? 0 : py >= height ? height - 1 : py;
      const idx = (cy * width + cx) * 4;
      return (0.2126 * orig[idx] + 0.7152 * orig[idx + 1] + 0.0722 * orig[idx + 2]) / 255;
    };

    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const idx = (y * width + x) * 4;
        let r = orig[idx] / 255;
        let g = orig[idx + 1] / 255;
        let b = orig[idx + 2] / 255;
        const baseY = 0.2126 * r + 0.7152 * g + 0.0722 * b;

        const fb = sampleBlurBuffer2D(fineBlur, x, y, width, height);
        const wb = needWide ? sampleBlurBuffer2D(wideBlur, x, y, width, height) : fb;

        // 1. Color Noise Reduction
        if (nrCol > 0.001) {
          const refR = fb[0] + (wb[0] - fb[0]) * 0.45;
          const refG = fb[1] + (wb[1] - fb[1]) * 0.45;
          const refB = fb[2] + (wb[2] - fb[2]) * 0.45;
          const yRef = 0.2126 * refR + 0.7152 * refG + 0.0722 * refB;
          const edgeProtect = 1.0 - 0.5 * smoothstep(0.08, 0.34, Math.abs(baseY - yRef));
          const wC = Math.min(0.95, nrCol * 0.90 * edgeProtect);
          const crNew = (r - baseY) + ((refR - yRef) - (r - baseY)) * wC;
          const cbNew = (b - baseY) + ((refB - yRef) - (b - baseY)) * wC;
          r = clamp01(baseY + crNew);
          b = clamp01(baseY + cbNew);
          g = clamp01(baseY - (0.2126 * crNew + 0.0722 * cbNew) / 0.7152);
        }

        // 2. Luminance Noise Reduction
        if (nrLum > 0.001) {
          const yCur = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          const ySmooth = 0.2126 * fb[0] + 0.7152 * fb[1] + 0.0722 * fb[2];
          const diff = yCur - ySmooth;
          const sigma = 0.025 + 0.095 * nrLum;
          const bilateral = Math.exp(-(diff * diff) / Math.max(0.0001, 2.0 * sigma * sigma));
          const wL = Math.min(0.90, nrLum * 0.85 * bilateral);
          const dY = (ySmooth - yCur) * wL;
          r = clamp01(r + dY);
          g = clamp01(g + dY);
          b = clamp01(b + dY);
        }

        // 3. Dehaze
        if (dehazeAmt > 0.001) {
          const minW = Math.min(wb[0], wb[1], wb[2]);
          const lumW = 0.2126 * wb[0] + 0.7152 * wb[1] + 0.0722 * wb[2];
          const proxy = minW * 0.85 + lumW * 0.15;
          const t = Math.max(0.24, 1.0 - dehazeAmt * 0.68 * clamp01(proxy * 1.15));
          const invT = 1.0 / t;
          const veil = 1.0 - t;
          let recR = (r - 0.92 * veil) * invT;
          let recG = (g - 0.94 * veil) * invT;
          let recB = (b - 0.97 * veil) * invT;
          const recLum = 0.2126 * recR + 0.7152 * recG + 0.0722 * recB;
          const satGain = 1.0 + dehazeAmt * 0.14;
          r = clamp01(recLum + (recR - recLum) * satGain);
          g = clamp01(recLum + (recG - recLum) * satGain);
          b = clamp01(recLum + (recB - recLum) * satGain);
        } else if (dehazeAmt < -0.001) {
          const mistR = wb[0] + (0.86 - wb[0]) * 0.55;
          const mistG = wb[1] + (0.89 - wb[1]) * 0.55;
          const mistB = wb[2] + (0.94 - wb[2]) * 0.55;
          const mixW = (-dehazeAmt) * 0.58;
          r = clamp01(r + (mistR - r) * mixW);
          g = clamp01(g + (mistG - g) * mixW);
          b = clamp01(b + (mistB - b) * mixW);
        }

        // 4. Clarity
        if (Math.abs(clarAmt) > 0.001) {
          const lumC = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          const wMid = clamp01(4.0 * lumC * (1.0 - lumC));
          const str = clarAmt * 0.78 * (0.25 + 0.75 * wMid);
          r = clamp01(r + (r - wb[0]) * str);
          g = clamp01(g + (g - wb[1]) * str);
          b = clamp01(b + (b - wb[2]) * str);
        }

        // 5. Texture
        if (Math.abs(texAmt) > 0.001) {
          const yNow = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          const yFine = 0.2126 * fb[0] + 0.7152 * fb[1] + 0.0722 * fb[2];
          const haloGuard = 1.0 - 0.55 * smoothstep(0.14, 0.42, Math.abs(yNow - yFine));
          const str = texAmt * 0.94 * haloGuard;
          r = clamp01(r + (r - fb[0]) * str);
          g = clamp01(g + (g - fb[1]) * str);
          b = clamp01(b + (b - fb[2]) * str);
        }

        // 6. Sharpening
        if (sharpAmt > 0.001) {
          const yNow = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          const yFine = 0.2126 * fb[0] + 0.7152 * fb[1] + 0.0722 * fb[2];
          const usm = yNow - yFine;
          let laplacian = usm;
          let localGrad = Math.abs(usm) * 1.4;

          if (!fastPreview) {
            const yN = getOrigLum(x, y - lapStep);
            const yS = getOrigLum(x, y + lapStep);
            const yE = getOrigLum(x + lapStep, y);
            const yW = getOrigLum(x - lapStep, y);
            laplacian = baseY - 0.25 * (yN + yS + yE + yW);
            localGrad = Math.max(localGrad, Math.abs(yN - yS), Math.abs(yE - yW));
          }

          const lapMix = usm + (laplacian * 1.35 - usm) * 0.55;
          const sharpSignal = usm + (lapMix - usm) * sharpDet;
          const maskWeight = sharpMask > 0.005
            ? smoothstep(sharpMask * 0.05, sharpMask * 0.22 + 0.015, localGrad)
            : 1.0;

          const delta = Math.max(-0.35, Math.min(0.35, sharpSignal * sharpAmt * 1.35 * maskWeight));
          r = clamp01(r + delta);
          g = clamp01(g + delta);
          b = clamp01(b + delta);
        }

        data[idx] = Math.round(r * 255);
        data[idx + 1] = Math.round(g * 255);
        data[idx + 2] = Math.round(b * 255);
      }
    }
  }

  /**
   * Packs Color Grading parameters (4 wheels + Blending + Balance) cleanly for GPU/CPU.
   */
  function extractGradingParams(safeState) {
    const g = (safeState && safeState.grading) || {};
    const packWheel = (w) => {
      const obj = w && typeof w === 'object' ? w : {};
      const hueDeg = typeof obj.hue === 'number' && Number.isFinite(obj.hue) ? ((obj.hue % 360) + 360) % 360 : 0;
      const sat = typeof obj.sat === 'number' && Number.isFinite(obj.sat) ? Math.max(0, Math.min(100, obj.sat)) : 0;
      const lum = typeof obj.lum === 'number' && Number.isFinite(obj.lum) ? Math.max(-100, Math.min(100, obj.lum)) : 0;
      return new Float32Array([hueDeg / 360, sat / 100, lum / 100]);
    };

    const shadows = packWheel(g.shadows);
    const midtones = packWheel(g.midtones);
    const highlights = packWheel(g.highlights);
    const global = packWheel(g.global);
    const blending = typeof g.blending === 'number' && Number.isFinite(g.blending)
      ? Math.max(0, Math.min(100, g.blending)) / 100
      : 0.5;
    const balance = typeof g.balance === 'number' && Number.isFinite(g.balance)
      ? Math.max(-100, Math.min(100, g.balance)) / 100
      : 0;

    const isWheelActive = (arr) => arr[1] > 0.0005 || Math.abs(arr[2]) > 0.0005;
    const active =
      isWheelActive(shadows) ||
      isWheelActive(midtones) ||
      isWheelActive(highlights) ||
      isWheelActive(global);

    return { active, shadows, midtones, highlights, global, blending, balance };
  }

  /**
   * Builds the affine transform mapping image UVs to cropped output UVs plus
   * Vignette & Grain parameters for both WebGL and Canvas 2D.
   */
  function extractEffectsParams(safeState, width, height, radiusScale) {
    const vigAmount = typeof safeState.vignetteAmount === 'number' && Number.isFinite(safeState.vignetteAmount)
      ? Math.max(-100, Math.min(100, safeState.vignetteAmount)) / 100
      : 0;
    const vigMid = typeof safeState.vignetteMidpoint === 'number' && Number.isFinite(safeState.vignetteMidpoint)
      ? Math.max(0, Math.min(100, safeState.vignetteMidpoint)) / 100
      : 0.5;
    const vigRound = typeof safeState.vignetteRoundness === 'number' && Number.isFinite(safeState.vignetteRoundness)
      ? Math.max(-100, Math.min(100, safeState.vignetteRoundness)) / 100
      : 0;
    const vigFeather = typeof safeState.vignetteFeather === 'number' && Number.isFinite(safeState.vignetteFeather)
      ? Math.max(0, Math.min(100, safeState.vignetteFeather)) / 100
      : 0.5;

    const grainAmt = typeof safeState.grainAmount === 'number' && Number.isFinite(safeState.grainAmount)
      ? Math.max(0, Math.min(100, safeState.grainAmount)) / 100
      : 0;
    const grainSize = typeof safeState.grainSize === 'number' && Number.isFinite(safeState.grainSize)
      ? Math.max(0, Math.min(100, safeState.grainSize)) / 100
      : 0.25;
    const grainRough = typeof safeState.grainRoughness === 'number' && Number.isFinite(safeState.grainRoughness)
      ? Math.max(0, Math.min(100, safeState.grainRoughness)) / 100
      : 0.5;
    // Fixed per-photo seed folded into [1, 999] so float math stays exact on mobile GPUs
    const rawSeed = typeof safeState.grainSeed === 'number' && Number.isFinite(safeState.grainSeed)
      ? Math.abs(Math.floor(safeState.grainSeed))
      : 137;
    const seed = (rawSeed % 997) + 1;

    const rot = typeof safeState.rotation === 'number' && Number.isFinite(safeState.rotation) ? safeState.rotation : 0;
    const straighten = typeof safeState.straighten === 'number' && Number.isFinite(safeState.straighten) ? safeState.straighten : 0;
    const orientedW = Math.abs(rot) % 180 === 90 ? height : width;
    const orientedH = Math.abs(rot) % 180 === 90 ? width : height;

    let fillScale = 1;
    if (straighten) {
      const rad = (Math.abs(straighten) * Math.PI) / 180;
      const cAbs = Math.abs(Math.cos(rad));
      const sAbs = Math.abs(Math.sin(rad));
      fillScale = Math.max(
        cAbs + (orientedH / Math.max(1, orientedW)) * sAbs,
        (orientedW / Math.max(1, orientedH)) * sAbs + cAbs
      );
    }

    const crop = (safeState && safeState.crop) || {};
    const cx = typeof crop.x === 'number' && Number.isFinite(crop.x) ? crop.x : 0;
    const cy = typeof crop.y === 'number' && Number.isFinite(crop.y) ? crop.y : 0;
    const cw = Math.max(0.01, typeof crop.width === 'number' && Number.isFinite(crop.width) ? crop.width : 1);
    const ch = Math.max(0.01, typeof crop.height === 'number' && Number.isFinite(crop.height) ? crop.height : 1);

    const totalRad = ((rot + straighten) * Math.PI) / 180;
    const cosA = Math.cos(totalRad);
    const sinA = Math.sin(totalRad);
    const invOwCw = 1 / (Math.max(1, orientedW) * cw);
    const invOhCh = 1 / (Math.max(1, orientedH) * ch);

    return {
      hasVignette: Math.abs(vigAmount) > 0.001,
      vignetteParams: [vigAmount, vigMid, vigRound, vigFeather],
      cropRow0: [fillScale * cosA * width * invOwCw, -fillScale * sinA * height * invOwCw, (0.5 - cx) / cw],
      cropRow1: [fillScale * sinA * width * invOhCh, fillScale * cosA * height * invOhCh, (0.5 - cy) / ch],
      cropAspect: (cw * Math.max(1, orientedW)) / Math.max(1, ch * Math.max(1, orientedH)),
      hasGrain: grainAmt > 0.001,
      grainParams: [grainAmt, grainSize, grainRough, seed],
      grainMetrics: [width, height, radiusScale]
    };
  }

  function uploadEffectsUniforms(gl, uniformMap, fx) {
    if (!uniformMap) return;
    if (uniformMap.uHasVignette) {
      gl.uniform1f(uniformMap.uHasVignette, fx.hasVignette ? 1.0 : 0.0);
    }
    if (fx.hasVignette) {
      gl.uniform4fv(uniformMap.uVignetteParams, fx.vignetteParams);
      gl.uniform3fv(uniformMap.uCropRow0, fx.cropRow0);
      gl.uniform3fv(uniformMap.uCropRow1, fx.cropRow1);
      gl.uniform1f(uniformMap.uCropAspect, fx.cropAspect);
    }
    if (uniformMap.uHasGrain) {
      gl.uniform1f(uniformMap.uHasGrain, fx.hasGrain ? 1.0 : 0.0);
    }
    if (fx.hasGrain) {
      gl.uniform4fv(uniformMap.uGrainParams, fx.grainParams);
      gl.uniform3fv(uniformMap.uGrainMetrics, fx.grainMetrics);
    }
  }

  function wheelToChromaJs(hueNorm, satNorm) {
    if (satNorm <= 0.0001) return [0, 0, 0];
    const rgb = hslToRgbJs(fract(hueNorm), 1.0, 0.5);
    const y = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
    return [(rgb[0] - y) * satNorm, (rgb[1] - y) * satNorm, (rgb[2] - y) * satNorm];
  }

  function applyColorGradingCanvas2D(data, width, height, grading) {
    const shC = wheelToChromaJs(grading.shadows[0], grading.shadows[1]);
    const miC = wheelToChromaJs(grading.midtones[0], grading.midtones[1]);
    const hiC = wheelToChromaJs(grading.highlights[0], grading.highlights[1]);
    const glC = wheelToChromaJs(grading.global[0], grading.global[1]);

    const shL = grading.shadows[2];
    const miL = grading.midtones[2];
    const hiL = grading.highlights[2];
    const glL = grading.global[2];

    const pivot = Math.max(0.18, Math.min(0.82, 0.5 - grading.balance * 0.25));
    const bl = Math.max(0, Math.min(1, grading.blending));
    const overlap = 0.08 + (0.48 - 0.08) * bl;
    const midGain = 0.65 + (1.25 - 0.65) * bl;

    const shStart = Math.max(0, Math.min(0.96, pivot - overlap));
    const shEnd = Math.max(0.04, Math.min(1, pivot + overlap * 0.35));
    const hiStart = Math.max(0, Math.min(0.96, pivot - overlap * 0.35));
    const hiEnd = Math.max(0.04, Math.min(1, pivot + overlap));

    for (let i = 0; i < data.length; i += 4) {
      const r = data[i] / 255;
      const g = data[i + 1] / 255;
      const b = data[i + 2] / 255;
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;

      const wSh = 1.0 - smoothstep(shStart, shEnd, lum);
      const wHi = smoothstep(hiStart, hiEnd, lum);
      const wMid = clamp01(4.0 * lum * (1.0 - lum) * midGain);

      const dr = (wSh * shC[0] + wMid * miC[0] + wHi * hiC[0] + glC[0]) * 0.55;
      const dg = (wSh * shC[1] + wMid * miC[1] + wHi * hiC[1] + glC[1]) * 0.55;
      const db = (wSh * shC[2] + wMid * miC[2] + wHi * hiC[2] + glC[2]) * 0.55;
      const dLum = wSh * shL * 0.28 + wMid * miL * 0.32 + wHi * hiL * 0.28 + glL * 0.35;

      data[i] = Math.round(clamp01(r + dr + dLum) * 255);
      data[i + 1] = Math.round(clamp01(g + dg + dLum) * 255);
      data[i + 2] = Math.round(clamp01(b + db + dLum) * 255);
    }
  }

  function grainHash21Js(px, py, seed) {
    let x = fract((px + seed * 0.37) * 0.1031);
    let y = fract((py + seed * 0.73) * 0.1030);
    let z = fract((px + seed * 0.19) * 0.0973);
    const d = x * (y + 33.33) + y * (z + 33.33) + z * (x + 33.33);
    x += d;
    y += d;
    z += d;
    return fract((x + y) * z);
  }

  function grainValueNoiseJs(px, py, seed) {
    const ix = Math.floor(px);
    const iy = Math.floor(py);
    const fx = px - ix;
    const fy = py - iy;
    const ux = fx * fx * (3.0 - 2.0 * fx);
    const uy = fy * fy * (3.0 - 2.0 * fy);
    const a = grainHash21Js(ix, iy, seed);
    const b = grainHash21Js(ix + 1, iy, seed);
    const c = grainHash21Js(ix, iy + 1, seed);
    const d = grainHash21Js(ix + 1, iy + 1, seed);
    const ab = a + (b - a) * ux;
    const cd = c + (d - c) * ux;
    return ab + (cd - ab) * uy;
  }

  function applyEffectsCanvas2D(data, width, height, fx, tileRect) {
    const tU0 = tileRect ? tileRect[0] : 0;
    const tV0 = tileRect ? tileRect[1] : 0;
    const tUW = tileRect ? Math.max(1e-5, tileRect[2]) : 1;
    const tVH = tileRect ? Math.max(1e-5, tileRect[3]) : 1;
    const hasVig = fx.hasVignette;
    const hasGrain = fx.hasGrain;

    const vigAmount = fx.vignetteParams[0];
    const vigMid = 0.15 + 1.05 * clamp01(fx.vignetteParams[1]);
    const roundness = Math.max(-1, Math.min(1, fx.vignetteParams[2]));
    const vigFeather = 0.04 + 0.95 * clamp01(fx.vignetteParams[3]);
    const edgeStart = Math.max(0, vigMid - vigFeather * 0.55);
    const edgeEnd = Math.max(edgeStart + 0.02, vigMid + vigFeather * 0.75);
    const sqrtAr = Math.sqrt(Math.max(0.25, Math.min(4.0, fx.cropAspect)));
    const circBlend = Math.max(0, roundness);
    const minkP = roundness < 0 ? 2.0 + (6.0 - 2.0) * (-roundness) : 2.0;
    const invMinkP = 1.0 / minkP;
    const darkScale = vigAmount < 0 ? Math.pow(2, vigAmount * 2.4) : 1;
    const lightScale = vigAmount > 0 ? Math.pow(2, -vigAmount * 2.2) : 1;
    const r0 = fx.cropRow0;
    const r1 = fx.cropRow1;

    const gAmt = clamp01(fx.grainParams[0]);
    const gCell = 0.65 + (3.8 - 0.65) * clamp01(fx.grainParams[1]);
    const gRough = clamp01(fx.grainParams[2]);
    const gSeed = fx.grainParams[3];
    const fullW = Math.max(1, fx.grainMetrics[0]);
    const fullH = Math.max(1, fx.grainMetrics[1]);
    const invRefScale = 1 / Math.max(0.25, fx.grainMetrics[2]);

    for (let y = 0; y < height; y += 1) {
      const imgV = tV0 + ((y + 0.5) / height) * tVH;
      const dV = imgV - 0.5;
      const refY = (imgV * fullH) * invRefScale;
      const gy = refY / gCell;
      const gy2 = gy * 2.07 + 31.7;
      const microY = Math.floor(refY) + 9.7;

      for (let x = 0; x < width; x += 1) {
        const idx = (y * width + x) * 4;
        let r = data[idx] / 255;
        let g = data[idx + 1] / 255;
        let b = data[idx + 2] / 255;

        const imgU = tU0 + ((x + 0.5) / width) * tUW;
        if (hasVig) {
          const dU = imgU - 0.5;
          const cx = r0[0] * dU + r0[1] * dV + r0[2];
          const cy = r1[0] * dU + r1[1] * dV + r1[2];
          const px = cx * 2.0 - 1.0;
          const py = cy * 2.0 - 1.0;
          const vx = px + (px * sqrtAr - px) * circBlend;
          const vy = py + (py / sqrtAr - py) * circBlend;
          const ax = Math.max(0.0001, Math.abs(vx));
          const ay = Math.max(0.0001, Math.abs(vy));
          const dist = Math.pow(Math.pow(ax, minkP) + Math.pow(ay, minkP), invMinkP);
          const vigMask = smoothstep(edgeStart, edgeEnd, dist);

          if (vigAmount < 0) {
            const gain = 1.0 + (darkScale - 1.0) * vigMask;
            r = clamp01(r * gain);
            g = clamp01(g * gain);
            b = clamp01(b * gain);
          } else {
            r = clamp01(r + ((1.0 - (1.0 - r) * lightScale) - r) * vigMask);
            g = clamp01(g + ((1.0 - (1.0 - g) * lightScale) - g) * vigMask);
            b = clamp01(b + ((1.0 - (1.0 - b) * lightScale) - b) * vigMask);
          }
        }

        if (hasGrain) {
          const refX = (imgU * fullW) * invRefScale;
          const gx = refX / gCell;
          const n1 = grainValueNoiseJs(gx, gy, gSeed) * 2.0 - 1.0;
          const n2 = grainValueNoiseJs(gx * 2.07 + 17.3, gy2, gSeed + 13.0) * 2.0 - 1.0;
          const micro = grainHash21Js(Math.floor(refX) + 5.1, microY, gSeed + 29.0) * 2.0 - 1.0;
          const roughNoise = n1 + ((0.55 * n1 + 0.35 * n2 + 0.25 * micro) - n1) * gRough;
          const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          const midEnv = 0.22 + 0.78 * clamp01(4.0 * lum * (1.0 - lum));
          const delta = roughNoise * gAmt * 0.16 * midEnv;
          r = clamp01(r + delta);
          g = clamp01(g + delta);
          b = clamp01(b + delta);
        }

        data[idx] = Math.round(r * 255);
        data[idx + 1] = Math.round(g * 255);
        data[idx + 2] = Math.round(b * 255);
      }
    }
  }

  global.VseSpotUtils = {
    MAX_SPOTS,
    SPOT_RADIUS_MIN,
    SPOT_RADIUS_MAX,
    DEFAULT_SPOT_SIZE,
    spotSizeToRadius,
    spotRadiusToSize,
    createDefaultSpot,
    sanitizeSpot,
    cloneSpots
  };

  global.VseMaskUtils = {
    MAX_MASKS,
    MASK_ADJUST_KEYS,
    createDefaultMask,
    sanitizeMask,
    cloneMasks,
    computeMaskWeightJs
  };

  global.VseCurveUtils = {
    CURVE_CHANNELS,
    createDefaultChannelCurve,
    createDefaultCurves,
    normalizeCurvePoints,
    cloneCurves,
    isChannelCurveIdentity,
    hasAnyCurveEdits,
    createMonotoneSplineEvaluator,
    buildCurveLut
  };

  /**
   * Normalizes arbitrary pixel buffers (8-bit, 16-bit, Float32, 1-ch grayscale,
   * 2-ch gray+alpha, 3-ch RGB, 4-ch RGBA, planar or padded row stride) into a
   * tight 8-bit RGBA Uint8ClampedArray of length `width * height * 4`.
   */
  function normalizeToRgba8(src, width, height, options = {}) {
    const w = Math.max(0, width | 0);
    const h = Math.max(0, height | 0);
    if (!w || !h || !src || typeof src.length !== 'number') {
      throw new Error('Decoded pixel buffer has invalid dimensions or empty data.');
    }
    const totalPixels = w * h;
    const channels = Math.max(1, Number(options.channels) || 4);
    const planar = Boolean(options.planar);
    const invertGray = Boolean(options.invertGray);
    const ctorName = src && src.constructor ? src.constructor.name : '';
    const is16Bit =
      src instanceof Uint16Array ||
      ctorName === 'Uint16Array' ||
      Boolean(options.is16Bit);
    const isFloat =
      src instanceof Float32Array ||
      src instanceof Float64Array ||
      ctorName === 'Float32Array' ||
      ctorName === 'Float64Array';
    const isU8Clamped = src instanceof Uint8ClampedArray || ctorName === 'Uint8ClampedArray';

    const toByte = (val) => {
      if (isFloat) {
        return Math.max(0, Math.min(255, Math.round(val * 255)));
      }
      if (is16Bit) {
        return Math.max(0, Math.min(255, Math.round(val / 257)));
      }
      return Math.max(0, Math.min(255, val | 0));
    };

    const rowStride = options.rowStride && options.rowStride >= w * channels
      ? options.rowStride
      : w * channels;

    if (
      !planar &&
      channels === 4 &&
      !is16Bit &&
      !isFloat &&
      rowStride === w * 4 &&
      src.length >= totalPixels * 4 &&
      isU8Clamped
    ) {
      return src.length === totalPixels * 4 ? src : src.subarray(0, totalPixels * 4);
    }

    const expectedLen = planar ? totalPixels * channels : (h - 1) * rowStride + w * channels;
    if (src.length < expectedLen) {
      throw new Error(
        `Decoded pixel buffer truncated (got ${src.length} elements, expected ${expectedLen} for ${w}x${h}x${channels}).`
      );
    }

    const out = new Uint8ClampedArray(totalPixels * 4);
    if (planar) {
      for (let i = 0; i < totalPixels; i += 1) {
        const di = i << 2;
        if (channels === 1) {
          let v = toByte(src[i]);
          if (invertGray) v = 255 - v;
          out[di] = v;
          out[di + 1] = v;
          out[di + 2] = v;
          out[di + 3] = 255;
        } else if (channels === 2) {
          let v = toByte(src[i]);
          if (invertGray) v = 255 - v;
          out[di] = v;
          out[di + 1] = v;
          out[di + 2] = v;
          out[di + 3] = toByte(src[totalPixels + i]);
        } else {
          out[di] = toByte(src[i]);
          out[di + 1] = toByte(src[totalPixels + i]);
          out[di + 2] = toByte(src[totalPixels * 2 + i]);
          out[di + 3] = channels >= 4 ? toByte(src[totalPixels * 3 + i]) : 255;
        }
      }
      return out;
    }

    for (let y = 0; y < h; y += 1) {
      const rowBase = y * rowStride;
      const dstRowBase = y * w * 4;
      for (let x = 0; x < w; x += 1) {
        const si = rowBase + x * channels;
        const di = dstRowBase + (x << 2);
        if (channels === 1) {
          let v = toByte(src[si]);
          if (invertGray) v = 255 - v;
          out[di] = v;
          out[di + 1] = v;
          out[di + 2] = v;
          out[di + 3] = 255;
        } else if (channels === 2) {
          let v = toByte(src[si]);
          if (invertGray) v = 255 - v;
          out[di] = v;
          out[di + 1] = v;
          out[di + 2] = v;
          out[di + 3] = toByte(src[si + 1]);
        } else if (channels === 3) {
          out[di] = toByte(src[si]);
          out[di + 1] = toByte(src[si + 1]);
          out[di + 2] = toByte(src[si + 2]);
          out[di + 3] = 255;
        } else {
          out[di] = toByte(src[si]);
          out[di + 1] = toByte(src[si + 1]);
          out[di + 2] = toByte(src[si + 2]);
          out[di + 3] = toByte(src[si + 3]);
        }
      }
    }
    return out;
  }

  AdjustmentEngine.normalizeToRgba8 = normalizeToRgba8;
  global.VseAdjustmentEngine = AdjustmentEngine;
})(window);
