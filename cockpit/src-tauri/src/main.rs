#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::fs;
use std::path::Path;
use std::process::Command;

const ALLOWED_APPS: &[&str] = &["winword.exe", "excel.exe", "notepad.exe"];

fn base64_encode(input: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity((input.len() + 2) / 3 * 4);
    for chunk in input.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let triple = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[((triple >> 18) & 0x3F) as usize] as char);
        out.push(TABLE[((triple >> 12) & 0x3F) as usize] as char);
        if chunk.len() > 1 {
            out.push(TABLE[((triple >> 6) & 0x3F) as usize] as char);
        } else {
            out.push('=');
        }
        if chunk.len() > 2 {
            out.push(TABLE[(triple & 0x3F) as usize] as char);
        } else {
            out.push('=');
        }
    }
    out
}

fn read_local_image(name_prefix: &str) -> Option<String> {
    for ext in ["png", "webp", "jpg", "jpeg"] {
        let path = Path::new("C:\\ertbasis\\Baggrund").join(format!("{}.{}", name_prefix, ext));
        if path.is_file() {
            let mime = match ext {
                "png" => "image/png",
                "webp" => "image/webp",
                _ => "image/jpeg",
            };
            if let Ok(bytes) = fs::read(&path) {
                return Some(format!("data:{};base64,{}", mime, base64_encode(&bytes)));
            }
        }
    }
    None
}

#[tauri::command]
fn get_avatar() -> Option<String> {
    read_local_image("avatar")
}

#[tauri::command]
fn get_helper_avatar() -> Option<String> {
    read_local_image("rasmus-helper")
}

#[tauri::command]
fn get_avatar_video(mode: String) -> Option<String> {
    let fname = match mode.as_str() {
        "active" => "avatar-active.mp4",
        _ => "avatar-idle.mp4",
    };
    let path = Path::new("C:\\ertbasis\\Baggrund").join(fname);
    if !path.is_file() {
        return None;
    }
    if let Ok(meta) = fs::metadata(&path) {
        if meta.len() > 6 * 1024 * 1024 {
            return None;
        }
    }
    if let Ok(bytes) = fs::read(&path) {
        return Some(format!("data:video/mp4;base64,{}", base64_encode(&bytes)));
    }
    None
}

#[tauri::command]
fn list_wallpapers() -> Vec<String> {
    let dir = Path::new("C:\\ertbasis\\Baggrund");
    if !dir.exists() {
        return Vec::new();
    }
    let mut results = Vec::new();
    if let Ok(entries) = fs::read_dir(dir) {
        for entry in entries.flatten().take(40) {
            if results.len() >= 12 {
                break;
            }
            let path = entry.path();
            if !path.is_file() {
                continue;
            }
            let fname = path
                .file_name()
                .and_then(|n| n.to_str())
                .map(|s| s.to_lowercase())
                .unwrap_or_default();
            if fname.starts_with("avatar.") || fname.starts_with("rasmus-helper.") {
                continue;
            }
            let ext = path
                .extension()
                .and_then(|e| e.to_str())
                .map(|s| s.to_lowercase())
                .unwrap_or_default();
            let mime = match ext.as_str() {
                "jpg" | "jpeg" => "image/jpeg",
                "png" => "image/png",
                "webp" => "image/webp",
                _ => continue,
            };
            if let Ok(meta) = fs::metadata(&path) {
                if meta.len() > 8 * 1024 * 1024 {
                    continue;
                }
            }
            if let Ok(bytes) = fs::read(&path) {
                let encoded = base64_encode(&bytes);
                results.push(format!("data:{};base64,{}", mime, encoded));
            }
        }
    }
    results
}

#[tauri::command]
fn get_calendar_ics() -> Option<String> {
    let cfg = Path::new("C:\\ertbasis\\Baggrund\\kalender.txt");
    if !cfg.is_file() {
        return None;
    }
    let url = fs::read_to_string(cfg).ok()?.trim().to_string();
    if !url.starts_with("https://calendar.google.com/") || !url.ends_with(".ics") {
        return None;
    }
    #[cfg(target_os = "windows")]
    {
        let out = Command::new("curl.exe")
            .args(["-fsSL", "--max-time", "6", &url])
            .output()
            .ok()?;
        if out.status.success() {
            return String::from_utf8(out.stdout).ok();
        }
    }
    None
}

#[tauri::command]
fn open_folder(path: String) -> Result<(), String> {
    let normalized = path.replace('/', "\\").to_lowercase();
    let allowed = normalized.starts_with("c:\\ertbasis") || normalized.starts_with("c:\\mine ting");
    if path.contains("..") || !allowed {
        return Err("Kun mapper under C:\\ertbasis eller C:\\Mine Ting er tilladt".into());
    }
    #[cfg(target_os = "windows")]
    {
        Command::new("explorer.exe")
            .arg(&path)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn open_app(app: String) -> Result<(), String> {
    let lower = app.to_lowercase();
    if !ALLOWED_APPS.contains(&lower.as_str()) {
        return Err("Programmet er ikke på tilladt-listen".into());
    }
    #[cfg(target_os = "windows")]
    {
        Command::new("cmd")
            .args(["/C", "start", "", &lower])
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn open_url(url: String) -> Result<(), String> {
    if !url.starts_with("https://") {
        return Err("Kun https://-links er tilladt".into());
    }
    #[cfg(target_os = "windows")]
    {
        Command::new("cmd")
            .args(["/C", "start", "", &url])
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            get_avatar,
            get_helper_avatar,
            get_avatar_video,
            get_calendar_ics,
            list_wallpapers,
            open_folder,
            open_app,
            open_url
        ])
        .run(tauri::generate_context!())
        .expect("error while running byrummet cockpit");
}
