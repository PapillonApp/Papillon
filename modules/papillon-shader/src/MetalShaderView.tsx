import { requireNativeView, requireOptionalNativeModule } from "expo";
import React from "react";
import { Platform, type ViewProps } from "react-native";

/**
 * A piece of text for the shader to read. It is drawn into texture 0, never
 * straight to the screen: the shader decides what it finally looks like.
 */
export interface MetalShaderLabel {
  text: string;
  /** Points from the left edge of the view: where the text starts, ends or is centred, per `align`. */
  x: number;
  /** Points from the top of the view to the middle of the capital letters. */
  y: number;
  /** Font size, in points. @default 16 */
  size?: number;
  /** A font family the app has loaded. The system font when missing. */
  font?: string;
  /** Red, green and blue, 0 to 1. Labels add up, so one channel each keeps them apart. @default [1, 1, 1] */
  color?: [number, number, number];
  /** @default "left" */
  align?: "left" | "center" | "right";
  /** The text is cut with an ellipsis beyond this width. */
  maxWidth?: number;
}

export interface MetalShaderFrameStats {
  gpuMs: number;
  cpuMs: number;
  /** Longest wait between two frames. */
  worstGapMs: number;
  fps: number;
  /** Drawable size, in pixels. */
  width: number;
  height: number;
  thermal: "nominal" | "fair" | "serious" | "critical" | "unknown";
  lowPower: boolean;
}

export interface MetalShaderViewProps extends ViewProps {
  /**
   * Metal Shading Language source declaring `vertexMain` and `fragmentMain`.
   * The fragment stage is handed a `Uniforms` buffer at index 0:
   * `float2 resolution; float time; float scale; float4 params; float4 phase;`
   * (pixels, seconds, pixels per point, the eased `params`, and their running
   * integral over time). The view is not opaque: return premultiplied alpha.
   */
  source: string;
  /**
   * Up to four numbers for the shader. A change is eased over `easing` seconds
   * instead of landing in one frame, so driving it from app state is enough.
   */
  params?: number[];
  /** Seconds a change of `params` takes to settle. @default 0.9 */
  easing?: number;
  /**
   * Most pixels drawn per point. A soft, glowing shader looks the same at 2 as
   * at 3 for under half the GPU work. Defaults to the screen's own density.
   */
  maxPixelRatio?: number;
  /** Text the shader reads as `texture2d<float> [[texture(0)]]`, laid out in points. */
  labels?: MetalShaderLabel[];
  /**
   * Height of the sheet the labels are drawn on, in points, when it is not the
   * view's own. A sheet taller than the view is for the shader to scroll.
   */
  labelsHeight?: number;
  /**
   * Lets the shader go brighter than white: on an HDR screen, colours above 1
   * are shown as far as its headroom allows. Elsewhere they are clipped to 1.
   */
  hdr?: boolean;
  /** A source that fails to compile. The last working shader stays on screen. */
  onShaderError?: (message: string) => void;
  /** Debug: frame timings, about every two seconds. */
  onFrameTime?: (stats: MetalShaderFrameStats) => void;
}

type NativeProps = Omit<MetalShaderViewProps, "onShaderError" | "onFrameTime"> & {
  reportsFrameTime?: boolean;
  onShaderError?: (event: { nativeEvent: { message: string } }) => void;
  onFrameTime?: (event: { nativeEvent: MetalShaderFrameStats }) => void;
};

/**
 * Whether Metal shaders can be drawn. False on Android and on any build made
 * before this module was added, so callers need something else to show.
 */
export const metalShadersAreSupported =
  Platform.OS === "ios" && requireOptionalNativeModule("PapillonShader") !== null;

const NativeView = metalShadersAreSupported ? requireNativeView<NativeProps>("PapillonShader") : null;

const warn = (message: string) => console.warn(`[MetalShaderView] ${message}`);

/**
 * Runs a Metal fragment shader across the view, at the screen's own resolution.
 * It stops drawing while off screen or in the background, and shows a single
 * still frame to people who turned on Reduce Motion. Renders nothing where
 * `metalShadersAreSupported` is false.
 */
export function MetalShaderView({ onShaderError = warn, onFrameTime, ...props }: MetalShaderViewProps) {
  if (!NativeView) {
    return null;
  }

  return (
    <NativeView
      pointerEvents="none"
      accessible={false}
      {...props}
      reportsFrameTime={onFrameTime !== undefined}
      onShaderError={event => onShaderError(event.nativeEvent.message)}
      onFrameTime={onFrameTime ? event => onFrameTime(event.nativeEvent) : undefined}
    />
  );
}
