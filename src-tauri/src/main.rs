// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

#[tauri::command]
fn get_gpu_capabilities() -> serde_json::Value {
    serde_json::json!({
        "webgpuZeroCopy": true,
        "sharedArrayBuffer": true,
        "hardwareVideoEncoder": "NVENC / VideoToolbox / MediaFoundation"
    })
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![get_gpu_capabilities])
        .run(tauri::generate_context!())
        .expect("error while running Cosmic Nix — Creative Studio Phoenix v5.0");
}
