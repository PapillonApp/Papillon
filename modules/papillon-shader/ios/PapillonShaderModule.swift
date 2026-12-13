import ExpoModulesCore

public class PapillonShaderModule: Module {
  public func definition() -> ModuleDefinition {
    Name("PapillonShader")

    View(MetalShaderView.self) {
      Events("onShaderError", "onFrameTime")

      Prop("source") { (view: MetalShaderView, source: String) in
        view.setSource(source)
      }

      Prop("params") { (view: MetalShaderView, params: [Double]) in
        view.setParams(params)
      }

      Prop("easing") { (view: MetalShaderView, seconds: Double) in
        view.easing = max(seconds, 0)
      }

      Prop("maxPixelRatio") { (view: MetalShaderView, ratio: Double) in
        view.maxPixelRatio = max(ratio, 0)
      }

      Prop("labels") { (view: MetalShaderView, labels: [ShaderLabel]) in
        view.labels = labels
      }

      Prop("labelsHeight") { (view: MetalShaderView, height: Double) in
        view.labelsHeight = max(height, 0)
      }

      Prop("hdr") { (view: MetalShaderView, enabled: Bool) in
        view.hdr = enabled
      }

      // Debug affordance: reports how long the GPU spends on a frame.
      Prop("reportsFrameTime") { (view: MetalShaderView, enabled: Bool) in
        view.reportsFrameTime = enabled
      }
    }
  }
}
