# papillon-shader

A view that runs a Metal fragment shader. The shader source is a string handed
over from JavaScript and compiled on the device, so reworking a shader takes a
reload, not a native build.

iOS only. On Android, and on any build made before this module was added,
`MetalShaderView` renders nothing and `metalShadersAreSupported` is `false`:
callers put something else behind it.

## Rebuilding

This is a native module, so it needs a new development build:

```bash
npx expo prebuild -p ios
```

## Usage

```tsx
import { MetalShaderView, metalShadersAreSupported } from "@/modules/papillon-shader";

<MetalShaderView
  source={SHADER}
  params={[energy, done]}
  maxPixelRatio={2}
  style={StyleSheet.absoluteFill}
/>
```

The source declares `vertexMain` and `fragmentMain`. The fragment stage reads
this buffer at index 0, and the layout has to stay exactly this:

```metal
struct Uniforms {
  float2 resolution; // drawable size, in pixels
  float time;        // seconds drawn so far
  float scale;       // pixels per point
  float4 params;     // the "params" prop, eased
  float4 phase;      // running integral of params over time
};
```

`phase` is there so a parameter can change a speed without the animation
jumping: use `phase.x` as a clock that runs faster while `params.x` is high.

## Text

`labels` hands text to the shader instead of drawing it: each label is laid out
in points and painted into texture 0 (`texture2d<float> [[texture(0)]]`), in the
colour it is given, so one channel per kind of text keeps them apart. With
`labelsHeight`, the sheet they are painted on can be taller than the view, for
the shader to scroll. `ui/shaders/magicScanner.ts` reads a list that way.

## HDR

With `hdr`, colours above 1 are brighter than white on a screen that has the
headroom for it, and clipped to white elsewhere (Low Power Mode included).

The view is transparent, so the shader returns premultiplied alpha. It stops
drawing while off screen or in the background, and shows one still frame when
Reduce Motion is on. `ui/shaders/magicAurora.ts` is a complete example.
