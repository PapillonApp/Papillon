/**
 * Aurora header of the Magic setup screen, in Metal Shading Language.
 *
 * Rendered by `MetalShaderView` (modules/papillon-shader), which compiles this
 * source on the device and calls `vertexMain` / `fragmentMain` once per frame.
 * `Uniforms` has to keep the layout the native view writes.
 *
 * params: x = energy (how hard Magic is working), y = done, z = error,
 * w = where the text starts, in points from the top: the curtains stay above it.
 * The view eases them, so a change of phase never makes the picture jump.
 */
export const MAGIC_AURORA_SHADER = /* metal */ `
#include <metal_stdlib>
using namespace metal;

struct Uniforms {
  float2 resolution; // drawable size, in pixels
  float time;        // seconds since the view appeared
  float scale;       // pixels per point
  float4 params;     // eased values of the view's "params" prop
  float4 phase;      // running integral of params over time
};

struct VertexOut {
  float4 position [[position]];
};

// One triangle that covers the whole view
vertex VertexOut vertexMain(uint vid [[vertex_id]]) {
  VertexOut out;
  float2 p = float2(float((vid << 1) & 2), float(vid & 2));
  out.position = float4(p * 2.0 - 1.0, 0.0, 1.0);
  return out;
}

static float hash12(float2 p) {
  float3 p3 = fract(float3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

static float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}

static float noise1(float x) {
  float i = floor(x);
  float f = x - i;
  return mix(hash11(i), hash11(i + 1.0), f * f * (3.0 - 2.0 * f));
}

// Where the two wings meet, in sky coordinates
constant float2 ROOT = float2(0.0, 0.60);
// Sky height of the top of the text: just under the lowest a curtain ever dips
constant float HORIZON = 0.44;

// What every sample of the sky shares within a frame
struct Scene {
  float H;       // sky height at the top of the header
  float T;       // flow clock
  float energy;
  float done;
  float gain;    // overall brightness of the curtains
  float3 sway;   // sideways drift of each curtain
  float3 beat;   // how far each wing is lifted
};

// Light in the sky at q, in header widths: x runs -0.5..0.5 across the header
// and y climbs from HORIZON, the height at which the text starts. "soft" blurs the curtains: the
// halftone dots read the sharp picture, the glow reads the soft one.
static float3 sky(float2 q, Scene s, float soft) {
  const float3 LOW[3] = { float3(0.04, 0.36, 1.00), float3(0.30, 0.90, 1.00), float3(0.30, 0.40, 1.00) };
  const float3 HIGH[3] = { float3(0.05, 0.10, 0.85), float3(0.03, 0.34, 1.00), float3(0.40, 0.14, 0.92) };

  float h = saturate(q.y / s.H);
  float3 col = mix(float3(0.006, 0.016, 0.060), float3(0.004, 0.009, 0.040), h);

  float2 toRoot = q - ROOT;
  col += float3(0.010, 0.060, 0.22) * exp(-dot(toRoot, toRoot) / 0.05) * (0.55 + 0.45 * s.energy);

  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float seed = fi * 2.399 + 0.7;
    float x = q.x + s.sway[i];
    float ax = abs(x);

    // Lower edge of the curtain: low in the middle, lifting towards the sides
    float ripple = sin(x * 13.0 - s.T * 0.63 + seed * 2.3);
    float edge = 0.53 + 0.14 * fi + (1.02 - 0.40 * fi) * s.beat[i] * ax * sqrt(ax)
      + (0.050 * sin(x * 6.0 + s.T * (0.42 + 0.07 * fi) + seed) + 0.024 * ripple) * (0.5 + 0.5 * s.energy);
    float d = q.y - edge;
    float above = max(d, 0.0);

    // Rays lean outwards as they climb, like a wing opening. Two layers of
    // streaks slide past each other, so the rays keep reshaping.
    float x0 = x - x * 5.0 * rsqrt(1.0 + 25.0 * x * x) * above * 0.26;
    float rays = 0.58 * noise1(x0 * 11.0 + seed * 9.0 + s.T * 0.16)
               + 0.42 * noise1(x0 * 23.0 - seed * 5.0 - s.T * 0.27);
    rays = smoothstep(0.20, 0.74, rays);
    rays = mix(rays, 0.5, soft * 0.5);

    // Bright rays climb higher than dim ones
    float fade = (0.26 - 0.04 * fi) * (0.40 + 0.90 * rays);
    float body = exp(-(d > 0.0 ? d / fade : -d / mix(0.008, 0.06, soft)));
    // The leading edge of each curtain is a thin line of near-white light
    float rim = exp(-abs(d) / mix(0.009, 0.05, soft));
    float along = 0.58 + 0.27 * sin(x * 4.3 + s.T * 0.29 + seed * 4.0) + 0.15 * ripple;

    float3 tint = mix(LOW[i], HIGH[i], smoothstep(0.0, 0.30, d));
    tint = mix(tint, float3(0.62, 0.90, 1.00), s.done * 0.35);
    col += tint * body * (0.22 + 0.78 * rays) * along * s.gain;
    col += mix(tint, float3(0.80, 0.95, 1.00), 0.6) * rim * (0.35 + 0.65 * along) * s.gain * 0.85;
  }
  return col;
}

fragment float4 fragmentMain(VertexOut in [[stage_in]], constant Uniforms &u [[buffer(0)]]) {
  float2 pt = in.position.xy / u.scale;          // points, from the top-left corner
  float W = u.resolution.x / u.scale;
  float Hpt = u.resolution.y / u.scale;
  float rise = Hpt - pt.y;                       // points above the bottom edge

  // Halftone screen, tilted like a print
  const float pitch = 4.6;                       // points between dots
  const float2x2 screen = float2x2(float2(0.8944, 0.4472), float2(-0.4472, 0.8944));
  const float2x2 unscreen = float2x2(float2(0.8944, -0.4472), float2(0.4472, 0.8944));
  float aa = 0.75 / (pitch * u.scale);

  // The header does not end on a line: over its last 150 points the picture
  // breaks up into dots that shrink and thin out until the page is all there is.
  float a = saturate(rise / 150.0);
  float2 fb = fract((screen * pt) / pitch) - 0.5;
  float rb = 0.84 * a * sqrt(a) + 0.04 * a;
  float alpha = smoothstep(rb + aa, rb - aa, length(fb)) * smoothstep(0.0, 0.45, a);
  if (alpha <= 0.0) {
    return float4(0.0);
  }

  float fault = u.params.z;
  float open = 1.0 - exp(-u.time * 1.5);         // the wings unfold as the view appears

  Scene s;
  float horizon = u.params.w;                    // points from the top
  s.H = HORIZON + horizon / W;
  s.T = u.time * 0.25 + u.phase.x;               // always drifting, faster when working
  s.energy = u.params.x;
  s.done = u.params.y;
  s.gain = (0.40 + 0.36 * s.energy + 0.22 * s.done) * mix(0.25, 1.0, open);
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    s.sway[i] = 0.04 * sin(s.T * 0.21 + fi * 2.399 + 0.7);
    s.beat[i] = (1.0 + 0.10 * sin(s.T * 0.33 + fi * 0.9)) * mix(0.35, 1.0, open);
  }

  float2 q = float2(pt.x / W - 0.5, HORIZON + (horizon - pt.y) / W);
  float3 haze = sky(q, s, 1.0);

  // Colours drift apart away from the root, like light through a cheap lens.
  // Only where there is light to split: dark dots would break into stray specks.
  float2 away = q - ROOT;
  float spread = length(away);
  float2 dir = away / max(spread, 1e-4);
  float split = smoothstep(0.10, 0.55, max(haze.g, haze.b)) * saturate(rise / 96.0);

  float3 ink = float3(0.0);
  for (int c = 0; c < 3; c++) {
    float k = float(c) - 1.0;                    // red, green and blue plates
    float2 slip = float2(dir.x, -dir.y) * k * (0.45 + 2.8 * spread) * split;
    float2 g = (screen * (pt + slip)) / pitch;
    float2 cell = floor(g);
    float2 f = g - cell - 0.5;

    float2 centre = unscreen * ((cell + 0.5) * pitch) - slip;
    float2 cq = float2(centre.x / W - 0.5, HORIZON + (horizon - centre.y) / W);
    cq += dir * k * (0.008 + 0.034 * spread) * split;
    float v = sky(cq, s, 0.0)[c];

    float r = sqrt(saturate(v)) * 0.74;
    float tone = mix(0.30, 1.0, smoothstep(0.0, 0.45, v));

    // A few dots in the sky twinkle
    float id = hash12(cell + 17.0);
    float twinkle = step(0.984 - 0.02 * s.done, id) * pow(0.5 + 0.5 * sin(s.T * 1.7 + id * 311.0), 6.0)
                  * smoothstep(0.52, 0.78, cq.y);
    r = max(r, twinkle * 0.46);
    tone = max(tone, twinkle);

    ink[c] = smoothstep(r + aa, r - aa, length(f)) * tone;
  }

  float3 col = ink + haze * 0.50 + haze * haze * 0.30;
  col = 1.0 - exp(-col * 1.25);

  // Error: the light drains out of it
  float grey = dot(col, float3(0.2126, 0.7152, 0.0722));
  col = mix(col, grey * float3(0.62, 0.70, 0.92), fault * 0.8) * (1.0 - 0.35 * fault);

  col += (hash12(in.position.xy + fract(u.time) * 91.0) - 0.5) * (1.5 / 255.0);

  return float4(saturate(col) * alpha, alpha);
}
`;
