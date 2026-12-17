#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::process::Command;

const ALLOWED_APPS: &[&str] = &["winword.exe", "excel.exe", "notepad.exe"];

#[tauri::command]
fn open_folder(path: String) -> Result<(), String> {
    if path.contains("..") || (!path.starts_with("C:\\Mine Ting") && !path.starts_with("C:/Mine Ting")) {
        return Err("Kun mapper under C:\\Mine Ting er tilladt".into());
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
        .invoke_handler(tauri::generate_handler![open_folder, open_app, open_url])
        .run(tauri::generate_context!())
        .expect("error while running byrummet cockpit");
}
