Pod::Spec.new do |s|
  s.name           = 'PapillonShader'
  s.version        = '1.0.0'
  s.summary        = 'A view that runs a Metal fragment shader.'
  s.description    = 'Compiles Metal Shading Language source on the device and draws it every frame, with a few eased parameters.'
  s.author         = 'Papillon'
  s.homepage       = 'https://getpapillon.xyz'
  s.license        = { :type => 'GPL-3.0' }
  s.platforms      = { :ios => '15.1' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'Metal', 'MetalKit'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }

  s.source_files = "**/*.{h,m,mm,swift,hpp,cpp}"
end
