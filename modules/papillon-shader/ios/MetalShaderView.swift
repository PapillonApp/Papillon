import ExpoModulesCore
import MetalKit

/// Has to keep the layout of `Uniforms` in the shader source.
private struct Uniforms {
  var resolution: SIMD2<Float> = .zero
  var time: Float = 0
  var scale: Float = 1
  var params: SIMD4<Float> = .zero
  var phase: SIMD4<Float> = .zero
}

/// A piece of text for the shader to read. It is drawn into a texture, never
/// straight to the screen: the shader decides what it finally looks like.
internal struct ShaderLabel: Record {
  @Field var text: String = ""
  /// Points from the left edge of the view: where the text starts, ends or is centred, per `align`.
  @Field var x: Double = 0
  /// Points from the top of the view to the middle of the capital letters.
  @Field var y: Double = 0
  @Field var size: Double = 16
  /// A font family the app has loaded, or a PostScript name. The system font when missing.
  @Field var font: String?
  /// Red, green and blue, 0 to 1. Labels add up, so one channel each keeps them apart.
  @Field var color: [Double] = [1, 1, 1]
  @Field var align: String = "left"
  /// The text is cut with an ellipsis beyond this width.
  @Field var maxWidth: Double?
}

/// Draws a full-view fragment shader. The source comes from JavaScript and is
/// compiled here, so a shader can be reworked with a reload instead of a build.
final class MetalShaderView: ExpoView, MTKViewDelegate {
  let onShaderError = EventDispatcher()
  let onFrameTime = EventDispatcher()

  var easing: Double = 0.9
  var reportsFrameTime = false

  /// Most pixels drawn per point; 0 leaves the screen's own density.
  var maxPixelRatio: Double = 0 {
    didSet { setNeedsLayout() }
  }

  /// Text handed to the shader as texture 0.
  var labels: [ShaderLabel] = [] {
    didSet {
      labelsAreStale = true
      setNeedsLayout()
    }
  }

  /// Height of the sheet the labels are drawn on, in points; 0 is the view's own.
  /// A sheet taller than the view is for the shader to scroll.
  var labelsHeight: Double = 0 {
    didSet {
      labelsAreStale = true
      setNeedsLayout()
    }
  }

  /// Lets colours above 1 through, as far as the screen's headroom allows.
  var hdr = false {
    didSet {
      if hdr != oldValue {
        applyPixelFormat()
      }
    }
  }

  private let device = MTLCreateSystemDefaultDevice()
  private var queue: MTLCommandQueue?
  private var metalView: MTKView?
  private var pipeline: MTLRenderPipelineState?
  private var library: MTLLibrary?
  private var source = ""

  private var labelTexture: MTLTexture?
  private var blankTexture: MTLTexture?
  private var labelsAreStale = false
  private var labelPixels = CGSize.zero

  private var uniforms = Uniforms()
  private var target = SIMD4<Float>.zero
  private var hasParams = false
  private var lastFrame: CFTimeInterval = 0
  private var appIsActive = true

  // Frame timing, only filled while `reportsFrameTime` is on
  private var gpuSeconds: Double = 0
  private var cpuSeconds: Double = 0
  private var worstGap: Double = 0
  private var timedFrames = 0
  private var statsStart: CFTimeInterval = 0
  private var lastDraw: CFTimeInterval = 0

  /// The moment shown to people who asked for less motion.
  private static let stillTime: Float = 8

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    isUserInteractionEnabled = false

    // No Metal device (an old simulator): the view stays empty rather than crash
    guard let device else { return }
    queue = device.makeCommandQueue()

    // Bound when there are no labels, so a shader that reads texture 0 always has one
    let blank = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rgba8Unorm, width: 1, height: 1, mipmapped: false)
    blankTexture = device.makeTexture(descriptor: blank)
    var clear: UInt32 = 0
    blankTexture?.replace(region: MTLRegionMake2D(0, 0, 1, 1), mipmapLevel: 0, withBytes: &clear, bytesPerRow: 4)

    let view = MTKView(frame: bounds, device: device)
    view.autoResizeDrawable = false
    view.isOpaque = false
    view.backgroundColor = .clear
    view.clearColor = MTLClearColor(red: 0, green: 0, blue: 0, alpha: 0)
    view.colorPixelFormat = .bgra8Unorm
    view.preferredFramesPerSecond = 60
    view.isPaused = true
    view.alpha = 0
    view.delegate = self
    addSubview(view)
    metalView = view

    let center = NotificationCenter.default
    center.addObserver(self, selector: #selector(appDidBecomeActive), name: UIApplication.didBecomeActiveNotification, object: nil)
    center.addObserver(self, selector: #selector(appWillResignActive), name: UIApplication.willResignActiveNotification, object: nil)
    center.addObserver(self, selector: #selector(updatePlayback), name: UIAccessibility.reduceMotionStatusDidChangeNotification, object: nil)
  }

  deinit {
    NotificationCenter.default.removeObserver(self)
  }

  // MARK: Props

  func setSource(_ newSource: String) {
    guard newSource != source, let device else { return }
    source = newSource

    device.makeLibrary(source: newSource, options: nil) { [weak self] library, error in
      DispatchQueue.main.async {
        // A newer source may have arrived while this one was compiling
        guard let self, self.source == newSource else { return }

        guard let library else {
          self.report(error?.localizedDescription ?? "The shader did not compile.")
          return
        }
        self.buildPipeline(from: library)
      }
    }
  }

  /// A library that fails keeps the last working shader on screen.
  private func buildPipeline(from library: MTLLibrary) {
    guard let device, let metalView else { return }
    guard let vertex = library.makeFunction(name: "vertexMain"),
          let fragment = library.makeFunction(name: "fragmentMain") else {
      report("The shader has to declare vertexMain and fragmentMain.")
      return
    }

    let descriptor = MTLRenderPipelineDescriptor()
    descriptor.vertexFunction = vertex
    descriptor.fragmentFunction = fragment
    descriptor.colorAttachments[0].pixelFormat = metalView.colorPixelFormat

    do {
      pipeline = try device.makeRenderPipelineState(descriptor: descriptor)
      self.library = library
      updatePlayback()
    } catch {
      report(error.localizedDescription)
    }
  }

  /// HDR needs a float drawable in an extended colour space. Extended sRGB keeps
  /// every colour up to 1 exactly where the 8-bit drawable puts it.
  private func applyPixelFormat() {
    guard let metalView else { return }
    var extended = false
    if #available(iOS 16.0, *) {
      extended = hdr
      (metalView.layer as? CAMetalLayer)?.wantsExtendedDynamicRangeContent = extended
    }
    metalView.colorPixelFormat = extended ? .rgba16Float : .bgra8Unorm
    (metalView.layer as? CAMetalLayer)?.colorspace = extended ? CGColorSpace(name: CGColorSpace.extendedSRGB) : nil

    if let library {
      buildPipeline(from: library)
    }
  }

  func setParams(_ values: [Double]) {
    var next = SIMD4<Float>.zero
    for (index, value) in values.prefix(4).enumerated() {
      next[index] = Float(value)
    }
    target = next

    // The first values are where the picture starts, not something to ease into
    if !hasParams {
      hasParams = true
      uniforms.params = next
    }
    if UIAccessibility.isReduceMotionEnabled {
      metalView?.setNeedsDisplay()
    }
  }

  private func report(_ message: String) {
    onShaderError(["message": message])
  }

  // MARK: Layout

  override func layoutSubviews() {
    super.layoutSubviews()
    guard let metalView else { return }
    metalView.frame = bounds

    // The drawable is sized here rather than by MTKView, so the density can be capped
    let native = window?.screen.scale ?? traitCollection.displayScale
    let ratio = maxPixelRatio > 0 ? min(native, CGFloat(maxPixelRatio)) : native
    let size = CGSize(width: (bounds.width * ratio).rounded(), height: (bounds.height * ratio).rounded())
    if metalView.drawableSize != size {
      metalView.drawableSize = size
    }
    var sheet = size
    if labelsHeight > 0 {
      sheet.height = min((CGFloat(labelsHeight) * ratio).rounded(), 8192)
    }
    if labelsAreStale || labelPixels != sheet {
      drawLabels(pixels: sheet, ratio: ratio)
    }
    if metalView.enableSetNeedsDisplay {
      metalView.setNeedsDisplay()
    }
  }

  // MARK: Labels

  private func resolveFont(for label: ShaderLabel) -> UIFont {
    let size = CGFloat(label.size)
    guard let name = label.font, !name.isEmpty else {
      return .systemFont(ofSize: size)
    }
    // Fonts loaded at runtime answer to the family name the app gave them
    if let face = UIFont.fontNames(forFamilyName: name).first, let font = UIFont(name: face, size: size) {
      return font
    }
    return UIFont(name: name, size: size) ?? .systemFont(ofSize: size)
  }

  private func drawLabels(pixels: CGSize, ratio: CGFloat) {
    labelsAreStale = false
    labelPixels = pixels
    labelTexture = nil

    let width = Int(pixels.width), height = Int(pixels.height)
    guard let device, !labels.isEmpty, width > 0, height > 0,
          let context = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width * 4,
                                  space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return }

    // Points from the top-left corner, like the rest of the view
    context.translateBy(x: 0, y: CGFloat(height))
    context.scaleBy(x: ratio, y: -ratio)
    context.setBlendMode(.plusLighter)

    UIGraphicsPushContext(context)
    for label in labels {
      let font = resolveFont(for: label)
      let paragraph = NSMutableParagraphStyle()
      paragraph.lineBreakMode = .byTruncatingTail
      let channel = { (index: Int) in CGFloat(index < label.color.count ? label.color[index] : 1) }
      let string = NSAttributedString(string: label.text, attributes: [
        .font: font,
        .foregroundColor: UIColor(red: channel(0), green: channel(1), blue: channel(2), alpha: 1),
        .paragraphStyle: paragraph
      ])

      var width = ceil(string.size().width)
      if let maxWidth = label.maxWidth {
        width = min(width, CGFloat(max(maxWidth, 0)))
      }
      var left = CGFloat(label.x)
      if label.align == "right" {
        left -= width
      } else if label.align == "center" {
        left -= width / 2
      }
      let top = CGFloat(label.y) - font.ascender + font.capHeight / 2
      string.draw(with: CGRect(x: left, y: top, width: width, height: ceil(font.lineHeight) + 2),
                  options: [.usesLineFragmentOrigin, .truncatesLastVisibleLine], context: nil)
    }
    UIGraphicsPopContext()

    let descriptor = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rgba8Unorm, width: width, height: height, mipmapped: false)
    guard let data = context.data, let texture = device.makeTexture(descriptor: descriptor) else { return }
    texture.replace(region: MTLRegionMake2D(0, 0, width, height), mipmapLevel: 0, withBytes: data, bytesPerRow: context.bytesPerRow)
    labelTexture = texture

    if metalView?.enableSetNeedsDisplay == true {
      metalView?.setNeedsDisplay()
    }
  }

  // MARK: Playback

  override func didMoveToWindow() {
    super.didMoveToWindow()
    setNeedsLayout()
    updatePlayback()
  }

  @objc private func appDidBecomeActive() {
    appIsActive = true
    updatePlayback()
  }

  @objc private func appWillResignActive() {
    appIsActive = false
    updatePlayback()
  }

  /// Runs the shader only while it can be seen. With Reduce Motion on it draws
  /// a single still frame, and again whenever the params change.
  @objc private func updatePlayback() {
    guard let metalView else { return }
    let visible = window != nil && appIsActive && pipeline != nil
    let still = UIAccessibility.isReduceMotionEnabled

    metalView.enableSetNeedsDisplay = still
    metalView.isPaused = still || !visible
    lastFrame = 0

    if visible {
      if still {
        metalView.setNeedsDisplay()
      }
      if metalView.alpha == 0 {
        UIView.animate(withDuration: 0.45, delay: 0, options: [.curveEaseOut, .allowUserInteraction]) {
          metalView.alpha = 1
        }
      }
    }
  }

  // MARK: MTKViewDelegate

  func mtkView(_ view: MTKView, drawableSizeWillChange size: CGSize) {
    if view.enableSetNeedsDisplay {
      view.setNeedsDisplay()
    }
  }

  func draw(in view: MTKView) {
    let began = CACurrentMediaTime()
    guard let pipeline, let queue,
          view.drawableSize.width > 0, view.drawableSize.height > 0,
          let pass = view.currentRenderPassDescriptor,
          let drawable = view.currentDrawable,
          let commands = queue.makeCommandBuffer(),
          let encoder = commands.makeRenderCommandEncoder(descriptor: pass) else { return }

    if UIAccessibility.isReduceMotionEnabled {
      uniforms.params = target
      uniforms.time = Self.stillTime
      uniforms.phase = target * Self.stillTime
    } else {
      // The clock only runs while frames are drawn, so a pause never makes it jump
      let now = CACurrentMediaTime()
      let delta = lastFrame == 0 ? 0 : Float(min(now - lastFrame, 0.1))
      lastFrame = now

      let blend = easing > 0 ? 1 - exp(-delta / Float(easing)) : 1
      uniforms.params += (target - uniforms.params) * blend
      uniforms.phase += uniforms.params * delta
      uniforms.time += delta
    }

    uniforms.resolution = SIMD2(Float(view.drawableSize.width), Float(view.drawableSize.height))
    uniforms.scale = Float(view.drawableSize.width / max(view.bounds.width, 1))

    encoder.setRenderPipelineState(pipeline)
    encoder.setFragmentBytes(&uniforms, length: MemoryLayout<Uniforms>.stride, index: 0)
    encoder.setFragmentTexture(labelTexture ?? blankTexture, index: 0)
    encoder.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
    encoder.endEncoding()

    if reportsFrameTime {
      commands.addCompletedHandler { [weak self] finished in
        let seconds = finished.gpuEndTime - finished.gpuStartTime
        DispatchQueue.main.async { self?.record(gpuSeconds: seconds) }
      }
    }

    commands.present(drawable)
    commands.commit()

    if reportsFrameTime {
      let ended = CACurrentMediaTime()
      cpuSeconds += ended - began
      if lastDraw > 0 {
        worstGap = max(worstGap, began - lastDraw)
      }
      lastDraw = began
    }
  }

  private func record(gpuSeconds seconds: Double) {
    let now = CACurrentMediaTime()
    if statsStart == 0 {
      statsStart = now
    }
    gpuSeconds += seconds
    timedFrames += 1

    let elapsed = now - statsStart
    if elapsed >= 2, timedFrames > 0 {
      let thermal: String
      switch ProcessInfo.processInfo.thermalState {
      case .nominal: thermal = "nominal"
      case .fair: thermal = "fair"
      case .serious: thermal = "serious"
      case .critical: thermal = "critical"
      @unknown default: thermal = "unknown"
      }
      onFrameTime([
        "gpuMs": gpuSeconds / Double(timedFrames) * 1000,
        "cpuMs": cpuSeconds / Double(timedFrames) * 1000,
        "worstGapMs": worstGap * 1000,
        "fps": Double(timedFrames) / elapsed,
        "width": Double(metalView?.drawableSize.width ?? 0),
        "height": Double(metalView?.drawableSize.height ?? 0),
        "thermal": thermal,
        "lowPower": ProcessInfo.processInfo.isLowPowerModeEnabled
      ])
      gpuSeconds = 0
      cpuSeconds = 0
      worstGap = 0
      timedFrames = 0
      statsStart = now
    }
  }
}
