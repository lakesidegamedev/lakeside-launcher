// Per-game save backup and restore manager.
// Stores immutable snapshots under `<app_data_dir>/save-backups/<product_id>/<backup_id>/`
// with `meta.json` and `files/`, guarded by strict path/ID validation and running-game checks.

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager, WebviewWindow};

use crate::{activity, manage};

pub const MAX_BACKUP_BYTES: u64 = 256 * 1024 * 1024;
pub const MAX_BACKUP_FILES: u64 = 5_000;
const MAX_LABEL_LEN: usize = 64;
const MAX_ID_LEN: usize = 64;

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveBackup {
    pub id: String,
    pub product_id: String,
    pub label: String,
    pub created_at: u64,
    pub file_count: u64,
    pub total_bytes: u64,
}

fn launcher_only(window: &WebviewWindow) -> Result<(), String> {
    if window.label() != "main" {
        return Err("This command is only available in the launcher window.".into());
    }
    Ok(())
}

pub fn valid_backup_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= MAX_ID_LEN
        && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

pub fn clean_label(raw: Option<String>) -> String {
    let trimmed = raw.unwrap_or_default();
    let kept: String = trimmed.chars().filter(|c| !c.is_control()).collect();
    let out: String = kept.trim().chars().take(MAX_LABEL_LEN).collect();
    let out = out.trim().to_string();
    if out.is_empty() { "Manual backup".into() } else { out }
}

fn now_unix() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}

fn product_folder_name(product_id: &str) -> Option<&'static str> {
    match product_id {
        "urban-sprawl" => Some("Urban Sprawl"),
        "corporate-warfare" => Some("Corporate Warfare"),
        "ahd" => Some("AHDClient"),
        "grand-century-desktop" => Some("GrandCentury"),
        _ => None,
    }
}

pub fn resolve_save_dir(product_id: &str) -> Option<PathBuf> {
    if !manage::known_product(product_id) {
        return None;
    }
    if let Some(root) = std::env::var_os("LAKESIDE_SAVES_ROOT") {
        if !root.is_empty() {
            return Some(PathBuf::from(root).join(product_id));
        }
    }
    let folder = product_folder_name(product_id)?;
    let home = || std::env::var_os("HOME").map(PathBuf::from);
    #[cfg(target_os = "windows")]
    let base = std::env::var_os("APPDATA").map(PathBuf::from);
    #[cfg(target_os = "macos")]
    let base = home().map(|h| h.join("Library").join("Application Support"));
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    let base = std::env::var_os("XDG_DATA_HOME")
        .map(PathBuf::from)
        .filter(|p| p.is_absolute())
        .or_else(|| home().map(|h| h.join(".local").join("share")));
    base.map(|b| b.join(folder).join("saves"))
}

fn backups_root(app: &AppHandle, product_id: &str) -> Result<PathBuf, String> {
    if !manage::known_product(product_id) {
        return Err("Unknown game.".into());
    }
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Could not resolve launcher data directory: {e}"))?;
    Ok(dir.join("save-backups").join(product_id))
}

fn safe_relative_only(rel: &Path) -> bool {
    rel.components().all(|c| matches!(c, Component::Normal(_)))
}

fn copy_tree_safe(
    root_canon: &Path,
    src_dir: &Path,
    dst_dir: &Path,
    files: &mut u64,
    bytes: &mut u64,
) -> Result<(), String> {
    fs::create_dir_all(dst_dir).map_err(|e| format!("Could not create folder: {e}"))?;
    let entries = fs::read_dir(src_dir).map_err(|e| format!("Could not read folder: {e}"))?;
    for entry in entries {
        let entry = entry.map_err(|e| format!("Could not read entry: {e}"))?;
        let path = entry.path();
        let meta = fs::symlink_metadata(&path).map_err(|e| format!("Could not stat entry: {e}"))?;
        if meta.file_type().is_symlink() {
            return Err("Refusing to follow symlink inside save directory.".into());
        }
        let name = entry.file_name();
        let rel = Path::new(&name);
        if !safe_relative_only(rel) {
            return Err("Refusing unsafe path inside save directory.".into());
        }
        let canon = fs::canonicalize(&path).map_err(|e| format!("Could not resolve path: {e}"))?;
        if !canon.starts_with(root_canon) {
            return Err("Save entry escaped the save directory.".into());
        }
        let dst = dst_dir.join(&name);
        if meta.is_dir() {
            copy_tree_safe(root_canon, &path, &dst, files, bytes)?;
        } else if meta.is_file() {
            *files += 1;
            if *files > MAX_BACKUP_FILES {
                return Err("Too many files in save directory to back up.".into());
            }
            let len = meta.len();
            *bytes = bytes.saturating_add(len);
            if *bytes > MAX_BACKUP_BYTES {
                return Err("Save directory exceeds the 256 MiB backup limit.".into());
            }
            fs::copy(&path, &dst).map_err(|e| format!("Could not copy save file: {e}"))?;
        }
    }
    Ok(())
}

pub fn list_backups_in(root: &Path) -> Vec<SaveBackup> {
    let Ok(entries) = fs::read_dir(root) else { return Vec::new(); };
    let mut out = Vec::new();
    for entry in entries.flatten() {
        let meta_path = entry.path().join("meta.json");
        let Ok(bytes) = fs::read(meta_path) else { continue; };
        if let Ok(meta) = serde_json::from_slice::<SaveBackup>(&bytes) {
            if valid_backup_id(&meta.id) {
                out.push(meta);
            }
        }
    }
    out.sort_by(|a, b| b.created_at.cmp(&a.created_at).then_with(|| b.id.cmp(&a.id)));
    out
}

pub fn create_backup_in(
    save_dir: &Path,
    backups_root: &Path,
    product_id: &str,
    label: Option<String>,
) -> Result<SaveBackup, String> {
    if !save_dir.is_dir() {
        return Err("No save folder found for this game yet.".into());
    }
    let save_canon = fs::canonicalize(save_dir).map_err(|e| format!("Could not open save folder: {e}"))?;
    let ts = now_unix();
    let nonce: u32 = rand::random();
    let id = format!("b-{ts}-{nonce:08x}");
    let target = backups_root.join(&id);
    let files_dir = target.join("files");
    let (mut files, mut bytes) = (0u64, 0u64);
    if let Err(err) = copy_tree_safe(&save_canon, save_dir, &files_dir, &mut files, &mut bytes) {
        let _ = fs::remove_dir_all(&target);
        return Err(err);
    }
    if files == 0 {
        let _ = fs::remove_dir_all(&target);
        return Err("No save files found to back up.".into());
    }
    let meta = SaveBackup {
        id,
        product_id: product_id.to_string(),
        label: clean_label(label),
        created_at: ts,
        file_count: files,
        total_bytes: bytes,
    };
    let body = serde_json::to_vec_pretty(&meta).map_err(|e| e.to_string())?;
    let tmp = target.join("meta.json.tmp");
    fs::write(&tmp, body).map_err(|e| e.to_string())?;
    fs::rename(&tmp, target.join("meta.json")).map_err(|e| e.to_string())?;
    Ok(meta)
}

pub fn restore_backup_in(save_dir: &Path, backups_root: &Path, backup_id: &str) -> Result<SaveBackup, String> {
    if !valid_backup_id(backup_id) {
        return Err("Invalid backup identifier.".into());
    }
    let backup_dir = backups_root.join(backup_id);
    let meta_bytes = fs::read(backup_dir.join("meta.json"))
        .map_err(|_| "Backup not found.".to_string())?;
    let meta: SaveBackup = serde_json::from_slice(&meta_bytes)
        .map_err(|e| format!("Backup metadata is invalid: {e}"))?;
    let files_dir = backup_dir.join("files");
    if !files_dir.is_dir() {
        return Err("Backup files are missing.".into());
    }
    let files_canon = fs::canonicalize(&files_dir).map_err(|e| e.to_string())?;
    fs::create_dir_all(save_dir).map_err(|e| format!("Could not prepare save folder: {e}"))?;
    let (mut files, mut bytes) = (0u64, 0u64);
    copy_tree_safe(&files_canon, &files_dir, save_dir, &mut files, &mut bytes)?;
    Ok(meta)
}

pub fn delete_backup_in(backups_root: &Path, backup_id: &str) -> Result<(), String> {
    if !valid_backup_id(backup_id) {
        return Err("Invalid backup identifier.".into());
    }
    let target = backups_root.join(backup_id);
    if !target.exists() {
        return Err("Backup not found.".into());
    }
    fs::remove_dir_all(&target).map_err(|e| format!("Could not delete backup: {e}"))
}

#[tauri::command]
pub fn list_save_backups(app: AppHandle, window: WebviewWindow, product_id: String) -> Result<Vec<SaveBackup>, String> {
    launcher_only(&window)?;
    Ok(list_backups_in(&backups_root(&app, &product_id)?))
}

#[tauri::command]
pub fn create_save_backup(
    app: AppHandle,
    window: WebviewWindow,
    product_id: String,
    label: Option<String>,
) -> Result<SaveBackup, String> {
    launcher_only(&window)?;
    let save_dir = resolve_save_dir(&product_id).ok_or_else(|| "Save backups are not configured for this game.".to_string())?;
    let root = backups_root(&app, &product_id)?;
    create_backup_in(&save_dir, &root, &product_id, label)
}

#[tauri::command]
pub fn restore_save_backup(
    app: AppHandle,
    window: WebviewWindow,
    product_id: String,
    backup_id: String,
) -> Result<SaveBackup, String> {
    launcher_only(&window)?;
    if activity::is_running(&app, &product_id) {
        return Err("Close the game before restoring a save backup.".into());
    }
    let save_dir = resolve_save_dir(&product_id).ok_or_else(|| "Save backups are not configured for this game.".to_string())?;
    let root = backups_root(&app, &product_id)?;
    restore_backup_in(&save_dir, &root, &backup_id)
}

#[tauri::command]
pub fn delete_save_backup(
    app: AppHandle,
    window: WebviewWindow,
    product_id: String,
    backup_id: String,
) -> Result<(), String> {
    launcher_only(&window)?;
    let root = backups_root(&app, &product_id)?;
    delete_backup_in(&root, &backup_id)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(label: &str) -> PathBuf {
        let nanos = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0);
        let dir = std::env::temp_dir().join(format!("ls-saves-test-{label}-{}-{nanos}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn validates_ids_and_labels() {
        assert!(valid_backup_id("b-1234-abcdef01"));
        assert!(!valid_backup_id(""));
        assert!(!valid_backup_id("../evil"));
        assert!(!valid_backup_id("a/b"));
        assert!(!valid_backup_id("a\\b"));
        assert!(!valid_backup_id(&"x".repeat(MAX_ID_LEN + 1)));
        assert_eq!(clean_label(None), "Manual backup");
        assert_eq!(clean_label(Some("  Pre\u{0}-war  ".into())), "Pre-war");
    }

    #[test]
    fn create_list_restore_delete_round_trip() {
        let root = temp_dir("roundtrip");
        let save_dir = root.join("saves");
        let backups = root.join("backups");
        fs::create_dir_all(save_dir.join("nested")).unwrap();
        fs::write(save_dir.join("city.save"), b"v1-city").unwrap();
        fs::write(save_dir.join("nested/meta.txt"), b"ok").unwrap();

        let created = create_backup_in(&save_dir, &backups, "urban-sprawl", Some("Before bridge".into())).unwrap();
        assert_eq!(created.file_count, 2);
        assert_eq!(created.total_bytes, 9);
        assert_eq!(created.label, "Before bridge");

        let listed = list_backups_in(&backups);
        assert_eq!(listed, vec![created.clone()]);

        // Overwrite save then restore from snapshot.
        fs::write(save_dir.join("city.save"), b"mutated").unwrap();
        let restored = restore_backup_in(&save_dir, &backups, &created.id).unwrap();
        assert_eq!(restored.id, created.id);
        assert_eq!(fs::read(save_dir.join("city.save")).unwrap(), b"v1-city");
        assert_eq!(fs::read(save_dir.join("nested/meta.txt")).unwrap(), b"ok");

        assert!(restore_backup_in(&save_dir, &backups, "../escape").is_err());
        assert!(delete_backup_in(&backups, "../escape").is_err());
        delete_backup_in(&backups, &created.id).unwrap();
        assert!(list_backups_in(&backups).is_empty());

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn missing_or_empty_save_dir_errors_cleanly() {
        let root = temp_dir("missing");
        let missing = root.join("does-not-exist");
        let backups = root.join("backups");
        assert!(create_backup_in(&missing, &backups, "urban-sprawl", None).is_err());
        let empty = root.join("empty");
        fs::create_dir_all(&empty).unwrap();
        assert!(create_backup_in(&empty, &backups, "urban-sprawl", None).is_err());
        let _ = fs::remove_dir_all(&root);
    }
}
