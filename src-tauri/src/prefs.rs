// Launcher preferences and safe per-game launch argument parsing.
// Stored as 0600 JSON (on Unix) in the app config directory.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

use crate::manage;

pub const THEMES: &[&str] = &["midnight", "obsidian", "daybreak"];
const MAX_LAUNCH_ARGS_LEN: usize = 512;
const MAX_LAUNCH_ARGS_COUNT: usize = 24;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LauncherPreferences {
    #[serde(default = "default_theme")]
    pub theme: String,
    #[serde(default)]
    pub reduced_motion: bool,
    #[serde(default)]
    pub bandwidth_limit_bps: u64,
    #[serde(default)]
    pub minimize_on_launch: bool,
    #[serde(default)]
    pub favorites: Vec<String>,
    #[serde(default)]
    pub launch_args: BTreeMap<String, String>,
}

fn default_theme() -> String {
    "midnight".to_string()
}

impl Default for LauncherPreferences {
    fn default() -> Self {
        Self {
            theme: default_theme(),
            reduced_motion: false,
            bandwidth_limit_bps: 0,
            minimize_on_launch: false,
            favorites: Vec::new(),
            launch_args: BTreeMap::new(),
        }
    }
}

/// Validates and splits custom launch arguments without invoking a shell or
/// using regular expressions. Rejects control characters and shell operators.
pub fn parse_safe_launch_args(raw: &str) -> Result<Vec<String>, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Ok(Vec::new());
    }
    if trimmed.chars().count() > MAX_LAUNCH_ARGS_LEN {
        return Err("Launch options are too long (maximum 512 characters).".to_string());
    }
    for ch in trimmed.chars() {
        if ch.is_control()
            || matches!(
                ch,
                ';' | '&' | '|' | '`' | '$' | '(' | ')' | '<' | '>' | '\\' | '\n' | '\r'
            )
        {
            return Err("Launch options may not contain shell control characters.".to_string());
        }
    }
    let mut args = Vec::new();
    let mut current = String::new();
    let mut in_quotes: Option<char> = None;
    for ch in trimmed.chars() {
        match in_quotes {
            Some(q) if ch == q => {
                in_quotes = None;
            }
            Some(_) => current.push(ch),
            None if ch == '"' || ch == '\'' => {
                in_quotes = Some(ch);
            }
            None if ch.is_whitespace() => {
                if !current.is_empty() {
                    args.push(std::mem::take(&mut current));
                }
            }
            None => current.push(ch),
        }
    }
    if in_quotes.is_some() {
        return Err("Launch options contain an unclosed quote.".to_string());
    }
    if !current.is_empty() {
        args.push(current);
    }
    if args.len() > MAX_LAUNCH_ARGS_COUNT {
        return Err("Too many launch options (maximum 24 arguments).".to_string());
    }
    Ok(args)
}

/// Clamps and sanitizes preferences before saving or applying.
pub fn sanitize(mut prefs: LauncherPreferences) -> Result<LauncherPreferences, String> {
    if !THEMES.contains(&prefs.theme.as_str()) {
        prefs.theme = default_theme();
    }
    // Cap bandwidth setting at 1 GB/s (0 = unlimited).
    if prefs.bandwidth_limit_bps > 1_000_000_000 {
        prefs.bandwidth_limit_bps = 1_000_000_000;
    }
    prefs.favorites.retain(|id| manage::known_product(id));
    prefs.favorites.sort();
    prefs.favorites.dedup();
    let mut clean_args = BTreeMap::new();
    for (id, raw) in prefs.launch_args {
        if !manage::known_product(&id) {
            continue;
        }
        let trimmed = raw.trim().to_string();
        if trimmed.is_empty() {
            continue;
        }
        parse_safe_launch_args(&trimmed)?;
        clean_args.insert(id, trimmed);
    }
    prefs.launch_args = clean_args;
    Ok(prefs)
}

fn prefs_path(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_config_dir()
        .map(|dir| dir.join("preferences.json"))
        .map_err(|error| format!("Could not resolve the config directory: {error}"))
}

fn write_private_file(path: &Path, body: &[u8]) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|error| format!("Could not create the config directory: {error}"))?;
    }
    let tmp = path.with_extension("json.tmp");
    std::fs::write(&tmp, body).map_err(|error| format!("Could not save preferences: {error}"))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(&tmp, std::fs::Permissions::from_mode(0o600));
    }
    std::fs::rename(&tmp, path).map_err(|error| format!("Could not finish saving preferences: {error}"))
}

pub fn read_preferences(app: &AppHandle) -> LauncherPreferences {
    let Ok(path) = prefs_path(app) else {
        return LauncherPreferences::default();
    };
    std::fs::read(path)
        .ok()
        .and_then(|bytes| serde_json::from_slice::<LauncherPreferences>(&bytes).ok())
        .and_then(|prefs| sanitize(prefs).ok())
        .unwrap_or_default()
}

pub fn launch_args_for(app: &AppHandle, product_id: &str) -> Vec<String> {
    let prefs = read_preferences(app);
    prefs
        .launch_args
        .get(product_id)
        .and_then(|raw| parse_safe_launch_args(raw).ok())
        .unwrap_or_default()
}

#[tauri::command]
pub fn get_preferences(app: AppHandle) -> LauncherPreferences {
    read_preferences(&app)
}

#[tauri::command]
pub fn save_preferences(
    app: AppHandle,
    control: tauri::State<'_, crate::downloads::DownloadControl>,
    preferences: LauncherPreferences,
) -> Result<LauncherPreferences, String> {
    let clean = sanitize(preferences)?;
    let path = prefs_path(&app)?;
    let body = serde_json::to_vec_pretty(&clean)
        .map_err(|error| format!("Could not encode preferences: {error}"))?;
    write_private_file(&path, &body)?;
    control.set_bandwidth_limit(clean.bandwidth_limit_bps);
    Ok(clean)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_safe_flags_and_quoted_values() {
        assert_eq!(parse_safe_launch_args("").unwrap(), Vec::<String>::new());
        assert_eq!(
            parse_safe_launch_args("--fullscreen --name \"Big City\" --scale=1.2").unwrap(),
            vec!["--fullscreen", "--name", "Big City", "--scale=1.2"]
        );
    }

    #[test]
    fn rejects_shell_characters_and_unclosed_quotes() {
        assert!(parse_safe_launch_args("--ok; rm -rf /").is_err());
        assert!(parse_safe_launch_args("--flag | cat").is_err());
        assert!(parse_safe_launch_args("$(whoami)").is_err());
        assert!(parse_safe_launch_args("--name \"unclosed").is_err());
        assert!(parse_safe_launch_args("line1\nline2").is_err());
    }

    #[test]
    fn sanitize_normalizes_theme_favorites_and_args() {
        let mut launch_args = BTreeMap::new();
        launch_args.insert("urban-sprawl".into(), "  --quality ultra  ".into());
        launch_args.insert("unknown-game".into(), "--x".into());
        let prefs = LauncherPreferences {
            theme: "invalid".into(),
            reduced_motion: true,
            bandwidth_limit_bps: 10_000_000,
            minimize_on_launch: true,
            favorites: vec!["urban-sprawl".into(), "urban-sprawl".into(), "bogus".into()],
            launch_args,
        };
        let clean = sanitize(prefs).unwrap();
        assert_eq!(clean.theme, "midnight");
        assert_eq!(clean.favorites, vec!["urban-sprawl".to_string()]);
        assert_eq!(
            clean.launch_args.get("urban-sprawl").map(String::as_str),
            Some("--quality ultra")
        );
        assert!(!clean.launch_args.contains_key("unknown-game"));
    }
}
