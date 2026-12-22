Pod::Spec.new do |s|
  s.name           = 'KaizenHealthKit'
  s.version        = '1.0.0'
  s.summary        = 'Apple Health for Kaizen'
  s.description    = 'Reads steps, weight and workouts from Apple Health and writes ours back, with the same interface as the Health Connect module.'
  s.license        = 'MIT'
  s.author         = 'Kaizen'
  s.homepage       = 'https://github.com/ifeelsam/kizen'
  s.platforms      = { :ios => '17.0' }
  s.swift_version  = '5.9'
  s.source         = { git: 'https://github.com/ifeelsam/kizen.git' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = '**/*.{h,m,swift}'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
