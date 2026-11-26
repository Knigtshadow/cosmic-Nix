{
  "variables": {
    "cuda_enabled%": "<!(node scripts/detect-cuda.js)",
    "cuda_root%": "<!(node scripts/detect-cuda.js --root)"
  },
  "targets": [
    {
      "target_name": "cosmic_cuda_lib",
      "type": "none",
      "conditions": [
        [ "cuda_enabled==\"1\" and OS==\"win\"", {
          "actions": [
            {
              "action_name": "compile_cuda_pipeline",
              "inputs": [
                "src/cuda_pipeline.cu",
                "src/pipeline.h",
                "src/color_ops.h",
                "scripts/build-cuda.js",
                "scripts/cuda-env.js"
              ],
              "outputs": [ "<(module_root_dir)/build/cuda/cosmic_cuda.lib" ],
              "action": [ "node", "scripts/build-cuda.js" ]
            }
          ]
        } ],
        [ "cuda_enabled==\"1\" and OS!=\"win\"", {
          "actions": [
            {
              "action_name": "compile_cuda_pipeline",
              "inputs": [
                "src/cuda_pipeline.cu",
                "src/pipeline.h",
                "src/color_ops.h",
                "scripts/build-cuda.js",
                "scripts/cuda-env.js"
              ],
              "outputs": [ "<(module_root_dir)/build/cuda/libcosmic_cuda.a" ],
              "action": [ "node", "scripts/build-cuda.js" ]
            }
          ]
        } ]
      ]
    },
    {
      "target_name": "cosmic_engine",
      "sources": [
        "src/engine_main.cpp",
        "src/cpu_pipeline.cpp",
        "src/shared_texture_win.cpp"
      ],
      "include_dirs": [
        "<!@(node -p \"require('node-addon-api').include\")",
        "src"
      ],
      "defines": [
        "NAPI_VERSION=8",
        "NAPI_CPP_EXCEPTIONS"
      ],
      "cflags!": [ "-fno-exceptions" ],
      "cflags_cc!": [ "-fno-exceptions" ],
      "cflags_cc": [ "-O3" ],
      "xcode_settings": {
        "GCC_ENABLE_CPP_EXCEPTIONS": "YES"
      },
      "msvs_settings": {
        "VCCLCompilerTool": {
          "ExceptionHandling": 1,
          "RuntimeLibrary": 0
        }
      },
      "configurations": {
        "Debug": {
          "msvs_settings": {
            "VCCLCompilerTool": { "RuntimeLibrary": 0 }
          }
        }
      },
      "conditions": [
        [ "cuda_enabled==\"1\"", {
          "defines": [ "COSMIC_HAS_CUDA" ],
          "dependencies": [ "cosmic_cuda_lib" ],
          "include_dirs": [ "<(cuda_root)/include" ]
        } ],
        [ "cuda_enabled==\"1\" and OS==\"win\"", {
          "libraries": [
            "<(module_root_dir)/build/cuda/cosmic_cuda.lib",
            "cudart.lib"
          ],
          "msvs_settings": {
            "VCLinkerTool": {
              "AdditionalLibraryDirectories": [ "<(cuda_root)/lib/x64" ]
            }
          }
        } ],
        [ "cuda_enabled==\"1\" and OS==\"linux\"", {
          "libraries": [
            "<(module_root_dir)/build/cuda/libcosmic_cuda.a",
            "-L<(cuda_root)/lib64",
            "-lcudart",
            "-Wl,-rpath,<(cuda_root)/lib64"
          ]
        } ]
      ]
    }
  ]
}
