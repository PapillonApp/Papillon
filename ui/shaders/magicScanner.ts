/**
 * The list of what Magic indexes on the setup screen, read by a bar of light.
 * In Metal Shading Language, for `MetalShaderView`. It draws light on a dark page.
 *
 * The text is never drawn as is: it comes in as texture 0, on a sheet that can
 * be taller than the view. Titles are in the red channel, values (a grade, a
 * date) in the green one and section names in the blue one. Rows the bar has
 * passed are printed plainly, the row under it splits into colours, rows still
 * to come are a ghost of dots. A sheet taller than the view scrolls as the bar
 * goes down, so the bar reaches every row.
 *
 * params: x = how far through the list the bar is (0 above it, 1 below it),
 * y = error. Rows are ROW_HEIGHT tall with PAD above the first and below the
 * last: keep both equal to the ones the screen lays the text out with.
 * With `hdr` on, the core of the bar is brighter than white.
 */
export const MAGIC_SCANNER_SHADER = /* metal */ `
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

vertex VertexOut vertexMain(uint vid [[vertex_id]]) {
  VertexOut out;
  float2 p = float2(float((vid << 1) & 2), float(vid & 2));
  out.position = float4(p * 2.0 - 1.0, 0.0, 1.0);
  return out;
}

constexpr sampler labelSampler(filter::linear, address::clamp_to_zero);

constant float ROW_HEIGHT = 44.0;
constant float PAD = 22.0;    // room above the first row and below the last
constant float MARGIN = 28.0; // where rows start and end sideways
constant float PITCH = 4.6;   // points between dots, as in the aurora

// The same tilted halftone screen as the aurora
static float2 toGrid(float2 pt) {
  return float2(0.8944 * pt.x - 0.4472 * pt.y, 0.4472 * pt.x + 0.8944 * pt.y) / PITCH;
}

static float2 fromGrid(float2 g) {
  g *= PITCH;
  return float2(0.8944 * g.x + 0.4472 * g.y, -0.4472 * g.x + 0.8944 * g.y);
}

static float most(float3 v) {
  return max(v.r, max(v.g, v.b));
}

fragment float4 fragmentMain(VertexOut in [[stage_in]], constant Uniforms &u [[buffer(0)]],
                             texture2d<float> labels [[texture(0)]]) {
  float2 pt = in.position.xy / u.scale;
  float2 size = u.resolution / u.scale;
  float progress = u.params.x;
  float fault = u.params.y;

  // The sheet of text slides up as the bar goes down the view
  float2 sheet = float2(size.x, float(labels.get_height()) / u.scale);
  float scroll = saturate(progress) * max(sheet.y - size.y, 0.0);
  float end = min(sheet.y, size.y);
  float beam = mix(PAD - 20.0, end - PAD + 20.0, progress);
  float2 at = float2(pt.x, pt.y + scroll);             // this pixel, on the sheet
  float dy = pt.y - beam;
  float near = exp(-abs(dy) / 15.0);

  // Rows squeeze towards the bar and their colours split sideways
  float2 squeezed = float2(at.x, beam + scroll + dy * (1.0 - 0.30 * near));
  float split = 6.5 * near;
  float3 tr = labels.sample(labelSampler, (squeezed + float2(split, 0.0)) / sheet).rgb;
  float3 tg = labels.sample(labelSampler, squeezed / sheet).rgb;
  float3 tb = labels.sample(labelSampler, (squeezed - float2(split, 0.0)) / sheet).rgb;
  float3 tint = (float3(0.88, 0.93, 1.00) * tg.r + float3(0.40, 0.90, 1.00) * tg.g + float3(0.50, 0.63, 1.00) * tg.b)
    / max(tg.r + tg.g + tg.b, 1e-3);

  float read = 1.0 - smoothstep(-10.0, 8.0, dy);       // 1 above the bar
  float pending = smoothstep(2.0, 26.0, dy);
  float3 glow = float3(most(tr), most(tg), most(tb)) * tint * mix(0.13, 1.0, max(read, near));

  // Rows still to read are only a ghost of dots. The dots ride on the sheet,
  // so they scroll with the text instead of boiling under it.
  float aa = 0.75 / (PITCH * u.scale);
  float2 g = toGrid(at);
  float2 cell = floor(g);
  float2 f = g - cell - 0.5;
  float2 centre = fromGrid(cell + 0.5);
  float ghostRadius = sqrt(saturate(most(labels.sample(labelSampler, centre / sheet).rgb))) * 0.62;
  glow += float3(0.20, 0.42, 1.00) * smoothstep(ghostRadius + aa, ghostRadius - aa, length(f)) * pending * 0.62;

  // A hairline between rows
  float toLine = abs(fract((at.y - PAD) / ROW_HEIGHT + 0.5) - 0.5) * ROW_HEIGHT;
  float rule = (1.0 - smoothstep(0.25, 0.25 + 1.0 / u.scale, toLine))
    * step(PAD + 0.5 * ROW_HEIGHT, at.y) * step(at.y, sheet.y - PAD - 0.5 * ROW_HEIGHT)
    * step(MARGIN, pt.x) * step(pt.x, size.x - MARGIN);
  glow += float3(0.50, 0.65, 1.00) * rule * mix(0.05, 0.16, read);

  // Rows fade in and out at the edges of the view as they scroll
  float window = smoothstep(0.0, PAD, pt.y) * (1.0 - smoothstep(end - PAD, end, pt.y));
  glow *= window;

  // The bar: a white-hot core, light falling forwards, printed in dots
  float lit = smoothstep(0.0, 34.0, pt.x) * smoothstep(size.x, size.x - 34.0, pt.x) * window
    * (0.50 + 0.50 * exp(-pow((pt.x - size.x * (0.5 + 0.33 * sin(u.time * 1.3))) / 80.0, 2.0)))
    * (1.0 - 0.75 * fault)                               // an error leaves it where it stopped, dimmed
    * smoothstep(0.0, 0.03, progress) * (1.0 - smoothstep(1.02, 1.10, progress));
  float3 core = float3(exp(-abs(dy - 1.3) / 1.2), exp(-abs(dy) / 1.2), exp(-abs(dy + 1.3) / 1.2));
  float ahead = centre.y - scroll - beam;
  float haloRadius = sqrt(saturate((ahead > 0.0 ? exp(-ahead / 36.0) : exp(ahead / 9.0)) * 0.55)) * 0.62;
  float haloDots = smoothstep(haloRadius + aa, haloRadius - aa, length(f));
  float wash = dy > 0.0 ? exp(-dy / 30.0) : exp(dy / 7.0);
  glow += (core * float3(0.80, 0.96, 1.00) * 1.5 + float3(0.10, 0.52, 1.00) * haloDots * 0.62
    + float3(0.05, 0.30, 1.00) * wash * 0.18) * lit;

  glow = 1.0 - exp(-glow * 1.25);
  // Above 1: only an HDR screen shows it, as light brighter than white
  float3 blaze = float3(0.85, 0.97, 1.10) * exp(-abs(dy)) * lit * (1.0 - fault) * 1.15;

  float appear = 1.0 - exp(-u.time * 2.2);
  return float4(glow + blaze, saturate(most(glow))) * appear;
}
`;
