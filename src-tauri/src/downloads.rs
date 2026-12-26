// Resumable, cancellable, and bandwidth-throttled download helpers.
// Pure helpers are unit-tested on every host without network access.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

/// Sentinel prefix used when a download is intentionally paused so the UI can
/// keep the partial `.part` file and offer a Resume action.
pub const PAUSED_ERROR: &str = "DOWNLOAD_PAUSED";
pub const CANCELLED_ERROR: &str = "DOWNLOAD_CANCELLED";

#[derive(Clone, Default)]
pub struct TransferFlags {
    pub pause: Arc<AtomicBool>,
    pub cancel: Arc<AtomicBool>,
}

/// Shared state tracking active transfer controls and the global speed cap.
pub struct DownloadControl {
    flags: Mutex<HashMap<String, TransferFlags>>,
    bandwidth_limit_bps: AtomicU64,
}

impl Default for DownloadControl {
    fn default() -> Self {
        Self {
            flags: Mutex::new(HashMap::new()),
            bandwidth_limit_bps: AtomicU64::new(0),
        }
    }
}

impl DownloadControl {
    pub fn set_bandwidth_limit(&self, bytes_per_sec: u64) {
        self.bandwidth_limit_bps
            .store(bytes_per_sec, Ordering::Relaxed);
    }

    pub fn bandwidth_limit(&self) -> u64 {
        self.bandwidth_limit_bps.load(Ordering::Relaxed)
    }

    /// Registers a fresh transfer handle for `product_id`.
    pub fn begin(&self, product_id: &str) -> TransferFlags {
        let handle = TransferFlags::default();
        self.flags
            .lock()
            .unwrap()
            .insert(product_id.to_string(), handle.clone());
        handle
    }

    pub fn finish(&self, product_id: &str) {
        self.flags.lock().unwrap().remove(product_id);
    }

    pub fn request_pause(&self, product_id: &str) -> bool {
        if let Some(handle) = self.flags.lock().unwrap().get(product_id) {
            handle.pause.store(true, Ordering::Relaxed);
            true
        } else {
            false
        }
    }

    pub fn request_cancel(&self, product_id: &str) -> bool {
        if let Some(handle) = self.flags.lock().unwrap().get(product_id) {
            handle.cancel.store(true, Ordering::Relaxed);
            true
        } else {
            false
        }
    }
}

/// Path for the in-progress partial download file sitting next to `dest`.
pub fn part_path(dest: &Path) -> PathBuf {
    let mut name = dest.file_name().unwrap_or_default().to_os_string();
    name.push(".part");
    dest.with_file_name(name)
}

/// HTTP `Range` header value when resuming a partial file.
pub fn resume_header(existing_bytes: u64) -> Option<String> {
    if existing_bytes > 0 {
        Some(format!("bytes={existing_bytes}-"))
    } else {
        None
    }
}

/// Extra sleep duration needed to keep a rolling transfer window at or below
/// `limit_bps` (`0` means unlimited).
pub fn throttle_delay(bytes_read: u64, limit_bps: u64, elapsed: Duration) -> Duration {
    if limit_bps == 0 || bytes_read == 0 {
        return Duration::ZERO;
    }
    let expected = Duration::from_secs_f64(bytes_read as f64 / limit_bps as f64);
    expected.saturating_sub(elapsed).min(Duration::from_secs(2))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn part_path_appends_extension_safely() {
        assert_eq!(
            part_path(Path::new("/tmp/downloads/game.AppImage")),
            PathBuf::from("/tmp/downloads/game.AppImage.part")
        );
        assert_eq!(
            part_path(Path::new("/tmp/downloads/setup")),
            PathBuf::from("/tmp/downloads/setup.part")
        );
    }

    #[test]
    fn resume_header_only_when_bytes_exist() {
        assert_eq!(resume_header(0), None);
        assert_eq!(resume_header(4096), Some("bytes=4096-".to_string()));
    }

    #[test]
    fn throttle_delay_paces_to_limit_and_caps() {
        assert_eq!(throttle_delay(1_000_000, 0, Duration::from_millis(10)), Duration::ZERO);
        assert_eq!(
            throttle_delay(0, 1_000_000, Duration::from_millis(10)),
            Duration::ZERO
        );
        let delay = throttle_delay(1_000_000, 1_000_000, Duration::from_millis(200));
        assert!(delay >= Duration::from_millis(790) && delay <= Duration::from_millis(810));
        let capped = throttle_delay(50_000_000, 100_000, Duration::from_millis(1));
        assert_eq!(capped, Duration::from_secs(2));
    }

    #[test]
    fn control_flags_pause_cancel_and_finish() {
        let control = DownloadControl::default();
        control.set_bandwidth_limit(5_000_000);
        assert_eq!(control.bandwidth_limit(), 5_000_000);
        assert!(!control.request_pause("urban-sprawl"));

        let flags = control.begin("urban-sprawl");
        assert!(control.request_pause("urban-sprawl"));
        assert!(flags.pause.load(Ordering::Relaxed));
        assert!(control.request_cancel("urban-sprawl"));
        assert!(flags.cancel.load(Ordering::Relaxed));
        control.finish("urban-sprawl");
        assert!(!control.request_pause("urban-sprawl"));
    }
}
