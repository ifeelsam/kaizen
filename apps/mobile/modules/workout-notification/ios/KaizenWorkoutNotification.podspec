Pod::Spec.new do |s|
  s.name           = 'KaizenWorkoutNotification'
  s.version        = '1.0.0'
  s.summary        = 'The running workout on the Lock Screen'
  s.description    = 'Starts, updates and ends the Live Activity that shows the running workout and rest timer.'
  s.license        = 'MIT'
  s.author         = 'Kaizen'
  s.homepage       = 'https://github.com/ifeelsam/kaizen'
  s.platforms      = { :ios => '17.0' }
  s.swift_version  = '5.9'
  s.source         = { git: 'https://github.com/ifeelsam/kaizen.git' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = '**/*.{h,m,swift}'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
