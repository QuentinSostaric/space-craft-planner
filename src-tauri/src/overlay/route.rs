//! Independent route and inventory hints from the active client's Game.log.
//! Only consume complete new records. Never retain journal text.
use regex::Regex;
use std::fs::{self, File, Metadata};
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::sync::LazyLock;
use std::time::{Duration, Instant, SystemTime};

const TTL: Duration = Duration::from_secs(90);
const MAX_READ: u64 = 64 * 1024;
const MAX_LINE: usize = 4096;

#[derive(Default)]
pub(super) struct Route {
    cursor: Option<Cursor>,
    selected: Option<(String, Instant)>,
    inventory_until: Option<Instant>,
}

struct Cursor {
    path: PathBuf,
    file: (u64, u64),
    modified: Option<SystemTime>,
    size: u64,
    offset: u64,
    skip_fragment: bool,
}

#[cfg(unix)]
fn identity(_: &File, meta: &Metadata) -> Option<(u64, u64)> {
    use std::os::unix::fs::MetadataExt;
    Some((meta.dev(), meta.ino()))
}

#[cfg(windows)]
fn identity(file: &File, _: &Metadata) -> Option<(u64, u64)> {
    use std::os::windows::io::AsRawHandle;
    use windows_sys::Win32::Storage::FileSystem::{
        GetFileInformationByHandle, BY_HANDLE_FILE_INFORMATION,
    };
    // NTFS can preserve creation time when Game.log is replaced (file tunneling).
    let mut info = BY_HANDLE_FILE_INFORMATION::default();
    // SAFETY: the file outlives the borrowed handle and info is writable.
    if unsafe { GetFileInformationByHandle(file.as_raw_handle(), &mut info) } == 0 {
        return None;
    }
    let index = (u64::from(info.nFileIndexHigh) << 32) | u64::from(info.nFileIndexLow);
    Some((u64::from(info.dwVolumeSerialNumber), index))
}

impl Route {
    /// Pass the directory of the verified foreground game, or None on session loss.
    pub(super) fn poll(&mut self, channel: Option<&Path>) -> Option<String> {
        self.poll_at(channel, Instant::now())
    }

    pub(super) fn inventory_open(&self) -> bool {
        self.inventory_until
            .is_some_and(|until| Instant::now() < until)
    }

    /// Drop any pending route without rewinding the shared log cursor.
    pub(super) fn clear_navigation(&mut self) {
        self.selected = None;
    }

    pub(super) fn clear_inventory(&mut self) {
        self.inventory_until = None;
    }

    fn poll_at(&mut self, channel: Option<&Path>, now: Instant) -> Option<String> {
        if channel.and_then(|dir| self.advance(dir, now)).is_none() {
            *self = Self::default();
        }
        if self.inventory_until.is_some_and(|until| now >= until) {
            self.clear_inventory();
        }
        let (id, seen) = self.selected.as_ref()?;
        if now.saturating_duration_since(*seen) >= TTL {
            self.selected = None;
            return None;
        }
        Some(id.clone())
    }

    fn advance(&mut self, dir: &Path, now: Instant) -> Option<()> {
        if !dir.is_absolute() || !fs::symlink_metadata(dir).ok()?.is_dir() {
            return None;
        }
        let path = dir.join("Game.log");
        let meta = fs::symlink_metadata(&path).ok()?;
        if !meta.is_file() {
            return None;
        }
        let mut log = crate::open_regular_file(&path).ok()?;
        let meta = log.metadata().ok()?;
        let file = identity(&log, &meta)?;
        if self.cursor.as_ref().is_some_and(|c| {
            c.path == path
                && c.file == file
                && c.size == meta.len()
                && c.modified == meta.modified().ok()
        }) {
            return Some(());
        }
        if !crate::is_valid_sc_channel(dir) {
            return None;
        }
        let size = meta.len();
        let modified = meta.modified().ok();
        let Some(cursor) = self.cursor.as_mut().filter(|c| {
            c.path == path && c.file == file && size > c.size && size - c.offset <= MAX_READ
        }) else {
            // Start, replacement, truncation or backlog. Never replay previous events.
            // Inspect just the delimiter to avoid accepting the end of an old line.
            self.clear_navigation();
            self.clear_inventory();
            let mut last = [b'\n'];
            if size > 0 {
                log.seek(SeekFrom::Start(size - 1)).ok()?;
                log.read_exact(&mut last).ok()?;
            }
            self.cursor = Some(Cursor {
                path,
                file,
                modified,
                size,
                offset: size,
                skip_fragment: last[0] != b'\n',
            });
            return Some(());
        };
        log.seek(SeekFrom::Start(cursor.offset)).ok()?;
        let mut bytes = vec![0; (size - cursor.offset) as usize];
        log.read_exact(&mut bytes).ok()?;
        cursor.size = size;
        cursor.modified = modified;
        for line in bytes.split_inclusive(|&b| b == b'\n') {
            let Some(contents) = line.strip_suffix(b"\n") else {
                // Re-read a short unfinished line next time. Keep no log text.
                if cursor.skip_fragment || line.len() > MAX_LINE {
                    cursor.skip_fragment = true;
                    cursor.offset = size;
                }
                break;
            };
            cursor.offset += line.len() as u64;
            if std::mem::take(&mut cursor.skip_fragment) || contents.len() > MAX_LINE {
                continue;
            }
            let Ok(text) = std::str::from_utf8(contents) else {
                continue;
            };
            match event(text.strip_suffix('\r').unwrap_or(text)) {
                Some(Event::Selected(id)) => self.selected = Some((id, now)),
                Some(Event::Clear) => self.selected = None,
                Some(Event::Inventory(open)) => self.inventory_until = open.then(|| now + TTL),
                None => {}
            }
        }
        Some(())
    }
}

#[derive(Debug, PartialEq)]
enum Event {
    Selected(String),
    Clear,
    Inventory(bool),
}

// Only the two lifecycle notices from the inventory team qualify. Requests,
// chat quoting a notice and other inventory diagnostics are not UI state.
fn inventory_event(line: &str) -> Option<Event> {
    static NOTICE: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(concat!(
            r"^<[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}",
            r"(?:\.[0-9]+)?(?:Z|[+-][0-9]{2}:?[0-9]{2})?>[ \t]+\[Notice\][ \t]+",
            r"<(Show Location Inventory|Close Inventory Grid)>[ \t]+",
            r"[^<>\p{Cc}]*\[Team_CoreGameplayFeatures\][ \t]*\[Inventory\]",
            r"(?:[ \t]*\[[^\[\]<>\p{Cc}]+\])*\]?$"
        ))
        .unwrap()
    });
    let tag = NOTICE.captures(line)?;
    Some(Event::Inventory(&tag[1] == "Show Location Inventory"))
}

// Community-documented examples: https://gameglass.gg/games/star-citizen/data
// Match both the leading log tag and engine method. Text quoted in chat, other
// objects' messages and the projected *start* of the route are never targets.
fn event(line: &str) -> Option<Event> {
    let line = line.trim_end_matches([' ', '\t']);
    if line.ends_with(']') && line.contains("[Inventory]") {
        return inventory_event(line);
    }
    static TAG: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(concat!(
            r"^<[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:.+Z-]+>[ \t]+",
            r"\[(?:Notice|Info|Warning|Debug)\][ \t]+<([^<>]{1,72})>"
        ))
        .unwrap()
    });
    let (header, rest) = line.split_once("|CSCItemNavigation::")?;
    if line.chars().any(|c| c.is_control() && c != '\t') {
        return None;
    }
    let tag = TAG.captures(header)?;
    let (method, body) = rest.split_once('|')?;
    if body.contains("|CSCItemNavigation::") {
        return None;
    }
    let point = match (&tag[1], method) {
        ("Calculate Route", "CalculateRoute") => body
            .strip_prefix("Projected Start Location is ")?
            .rsplit_once(" for route to destination ")?
            .1
            .split(" [")
            .next()?
            .trim_end(),
        ("Player Selected Quantum Target - Local", "OnPlayerSelectedQuantumTarget") => {
            let (id, suffix) = body
                .strip_prefix("Player has selected point ")?
                .split_once(" as their destination")?;
            if !suffix.is_empty() && !suffix.starts_with([',', ' ', '.']) {
                return None;
            }
            id
        }
        ("Quantum Drive Arrived - Arrived at Final Destination", "OnQuantumDriveArrived")
        | ("Cancel Route", "CancelRoute")
        | ("Clear Route", "ClearRoute") => return Some(Event::Clear),
        _ => return None,
    };
    let point = point.strip_prefix("StarMapObject.").unwrap_or(point);
    if point.is_empty()
        || point.len() > 128
        || !point.as_bytes()[0].is_ascii_alphanumeric()
        || !point
            .chars()
            .all(|c| c.is_alphanumeric() || matches!(c, '_' | '-' | ' ' | '\'' | '’'))
    {
        return Some(Event::Clear);
    }
    let id = point.to_ascii_lowercase();
    if ["partymembermarker", "navpoint_dynamic", "mission_qt_"]
        .iter()
        .any(|prefix| id.starts_with(prefix))
    {
        return Some(Event::Clear);
    }
    Some(Event::Selected(id))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    const PLOT: &str = "<2026-12-19T10:00:00.001Z> [Notice] <Calculate Route> Client|CSCItemNavigation::CalculateRoute|Projected Start Location is Stanton (Star) for route to destination Orison_LOC [Nav]";
    const SELECT: &str = "<2026-12-19T10:00:00.002Z> [Notice] <Player Selected Quantum Target - Local> Client|CSCItemNavigation::OnPlayerSelectedQuantumTarget|Player has selected point LOC_RR_S2_L1 as their destination, routing locally";
    const ARRIVE: &str = "<2026-12-19T10:00:00.003Z> [Notice] <Quantum Drive Arrived - Arrived at Final Destination> Client|CSCItemNavigation::OnQuantumDriveArrived|Quantum Drive has arrived at final destination";
    const OPEN: &str = "<2026-12-19T10:00:00.004Z> [Notice] <Show Location Inventory> opened [Team_CoreGameplayFeatures][Inventory]";
    const CLOSE: &str = "<2026-12-19T10:00:00.005Z> [Notice] <Close Inventory Grid> closed [Team_CoreGameplayFeatures] [Inventory]";

    #[test]
    fn inventory_requires_a_complete_notice_and_exact_team_tags() {
        assert_eq!(event(OPEN), Some(Event::Inventory(true)));
        assert_eq!(event(CLOSE), Some(Event::Inventory(false)));
        let more = OPEN.replace("[Team_", "[Client] [Team_");
        assert_eq!(
            event(&format!("{more} [UI][Test] ")),
            Some(Event::Inventory(true))
        );
        let wrapped = CLOSE.replace("[Team_", "[[Team_");
        assert_eq!(event(&format!("{wrapped}]")), Some(Event::Inventory(false)));
        for line in [
            OPEN.replace("Show Location Inventory", "RequestLocationInventory"),
            OPEN.replace("Show Location Inventory", "Show Location Inventory Request"),
            OPEN.replace("[Notice]", "[Debug]"),
            OPEN.replace("Team_CoreGameplayFeatures", "Other"),
            OPEN.replace("[Inventory]", "[InventoryRequest]"),
            OPEN.replace("opened", "bad\u{0}"),
            OPEN.replace("<Show", "<Chat> quoted <Show"),
            format!("<2026-12-19T10:00:00.006Z> [Notice] <Chat> {CLOSE}"),
            format!("{OPEN} {CLOSE}"),
            format!("{OPEN} quoted"),
            OPEN.split_once("> ").unwrap().1.to_owned(),
        ] {
            assert_eq!(event(&line), None);
        }
    }

    #[test]
    fn accepts_named_navigation_targets() {
        for name in [
            "Covalex Center R1YW67",
            "Gutter's Survey Site",
            "Razor’s Edge Storage",
        ] {
            let expected = Some(Event::Selected(name.to_ascii_lowercase()));
            assert_eq!(event(&PLOT.replace("Orison_LOC", name)), expected);
            assert_eq!(event(&SELECT.replace("LOC_RR_S2_L1", name)), expected);
        }
    }

    #[test]
    fn only_navigation_records_and_static_ids() {
        assert_eq!(event(PLOT), Some(Event::Selected("orison_loc".into())));
        assert_eq!(event(SELECT), Some(Event::Selected("loc_rr_s2_l1".into())));
        assert_eq!(
            event(&PLOT.replace("Orison_LOC", "StarMapObject.Stanton2b")),
            Some(Event::Selected("stanton2b".into()))
        );
        assert_eq!(event(&format!("[Notice] <Chat> {PLOT}")), None);
        assert_eq!(event(PLOT.split_once("> ").unwrap().1), None);
        assert_eq!(event(&format!("{PLOT} {SELECT}")), None);
        assert_eq!(
            event(&SELECT.replace("destination,", "destinations,")),
            None
        );
        assert_eq!(event(&PLOT.replace("CalculateRoute", "Chat")), None);
        assert_eq!(event(&PLOT.replace("Calculate Route", "Chat")), None);
        assert_eq!(event(&PLOT.replace("CSCItemNavigation", "Other")), None);
        assert_eq!(event(&format!("\u{0}{SELECT}")), None);
        for token in [
            "../other",
            "__proto__",
            "PartyMemberMarker123",
            "NavPoint_Dynamic_1",
            "Mission_QT_1",
            &"x".repeat(129),
        ] {
            assert_eq!(
                event(&SELECT.replace("LOC_RR_S2_L1", token)),
                Some(Event::Clear)
            );
        }
    }

    struct Fixture(PathBuf);

    impl Fixture {
        fn new() -> Self {
            let root =
                std::env::temp_dir().join(format!("itemfab-route-{:x}", getrandom::u64().unwrap()));
            fs::create_dir(&root).unwrap();
            let dir = root.join("LIVE");
            fs::create_dir(&dir).unwrap();
            fs::write(dir.join("Data.p4k"), "").unwrap();
            fs::write(dir.join("Game.log"), "").unwrap();
            Self(dir)
        }

        fn append(&self, bytes: impl AsRef<[u8]>) {
            fs::OpenOptions::new()
                .append(true)
                .open(self.0.join("Game.log"))
                .unwrap()
                .write_all(bytes.as_ref())
                .unwrap();
        }
    }

    impl Drop for Fixture {
        fn drop(&mut self) {
            fs::remove_dir_all(self.0.parent().unwrap()).unwrap();
        }
    }

    #[test]
    fn inventory_and_navigation_share_a_tail_but_never_replay_or_clear_one_another() {
        let log = Fixture::new();
        let dir = Some(log.0.as_path());
        let mut reader = Route::default();
        log.append(format!("{OPEN}\n"));
        assert_eq!(reader.poll(dir), None);
        assert!(!reader.inventory_open());
        log.append(format!("{PLOT}\n{OPEN}\r"));
        assert!(reader.poll(dir).is_some());
        assert!(!reader.inventory_open());
        log.append("\n");
        assert!(reader.poll(dir).is_some());
        assert!(reader.inventory_open());
        reader.clear_navigation();
        assert_eq!(reader.poll(dir), None);
        assert!(reader.inventory_open());
        log.append(format!("{SELECT}\n{CLOSE}\n"));
        assert!(reader.poll(dir).is_some());
        assert!(!reader.inventory_open());
        log.append(format!("{OPEN}\n{ARRIVE}\n"));
        assert_eq!(reader.poll(dir), None);
        assert!(reader.inventory_open());
        reader.clear_inventory();
        assert_eq!(reader.poll(dir), None);
        assert!(!reader.inventory_open());
        log.append(format!("{OPEN}\n{CLOSE}\n{OPEN}\n"));
        reader.poll(dir);
        assert!(reader.inventory_open());
        reader.poll(None);
        reader.poll(dir);
        assert!(!reader.inventory_open());
    }

    #[test]
    fn inventory_expires_even_without_routes_and_resets_on_backlog_or_rotation() {
        let log = Fixture::new();
        let dir = Some(log.0.as_path());
        let mut reader = Route::default();
        let now = Instant::now();
        reader.poll_at(dir, now);
        log.append(format!("{OPEN}\n"));
        assert_eq!(reader.poll_at(dir, now), None);
        assert!(reader.inventory_open());
        log.append(format!(
            "{}\n",
            OPEN.replace("Show Location Inventory", "RequestLocationInventory")
        ));
        reader.poll_at(dir, now + TTL / 2);
        assert!(reader.inventory_open());
        reader.poll_at(dir, now + TTL);
        assert!(!reader.inventory_open());
        log.append(format!("{OPEN}\n"));
        reader.poll(dir);
        assert!(reader.inventory_open());
        log.append(format!("{}\n{OPEN}\n", "x".repeat(MAX_READ as usize)));
        reader.poll(dir);
        assert!(!reader.inventory_open());
        log.append(format!("{OPEN}\n"));
        reader.poll(dir);
        assert!(reader.inventory_open());
        let path = log.0.join("Game.log");
        fs::rename(&path, log.0.join("previous.log")).unwrap();
        fs::write(&path, format!("{OPEN}\n")).unwrap();
        reader.poll(dir);
        assert!(!reader.inventory_open());
    }

    #[test]
    fn tails_only_new_complete_records_and_resets_on_session_loss() {
        let log = Fixture::new();
        let dir = Some(log.0.as_path());
        let mut reader = Route::default();
        log.append(format!("{PLOT}\nold partial "));
        assert_eq!(reader.poll(dir), None);
        log.append(format!("{SELECT}\n{PLOT}\r"));
        assert_eq!(reader.poll(dir), None);
        log.append("\n");
        assert_eq!(reader.poll(dir).as_deref(), Some("orison_loc"));
        log.append(format!("garbage\n{SELECT}\n"));
        assert_eq!(reader.poll(dir).as_deref(), Some("loc_rr_s2_l1"));
        log.append(format!("{ARRIVE}\n"));
        assert_eq!(reader.poll(dir), None);
        log.append(format!(
            "{PLOT}\n<2026-12-19T10:00:00.004Z> [Notice] <Clear Route> Client|CSCItemNavigation::ClearRoute|done\n"
        ));
        assert_eq!(reader.poll(dir), None);
        log.append(format!("{SELECT}\n"));
        assert!(reader.poll(dir).is_some());
        assert_eq!(reader.poll(None), None);
        assert_eq!(reader.poll(dir), None);
    }

    #[test]
    fn expires_without_extending_on_unrelated_logs_and_skips_backlogs() {
        let log = Fixture::new();
        let dir = Some(log.0.as_path());
        let mut reader = Route::default();
        let now = Instant::now();
        reader.poll_at(dir, now);
        log.append(format!("{PLOT}\n"));
        assert!(reader.poll_at(dir, now).is_some());
        log.append("other\n");
        assert!(reader.poll_at(dir, now + TTL / 2).is_some());
        assert_eq!(reader.poll_at(dir, now + TTL), None);
        log.append(format!("{SELECT}{}", "x".repeat(MAX_LINE)));
        assert_eq!(reader.poll(dir), None);
        log.append(format!("{PLOT}\n"));
        assert_eq!(reader.poll(dir), None);
        log.append(format!("{PLOT}\n"));
        assert!(reader.poll(dir).is_some());
        log.append(format!("{}\n{PLOT}\n", "x".repeat(MAX_READ as usize)));
        assert_eq!(reader.poll(dir), None);
    }

    #[test]
    fn rotation_truncation_and_invalid_installation_clear_selection() {
        let log = Fixture::new();
        let dir = Some(log.0.as_path());
        let path = log.0.join("Game.log");
        let mut reader = Route::default();
        reader.poll(dir);
        log.append(format!("{PLOT}\n"));
        assert!(reader.poll(dir).is_some());
        fs::rename(&path, log.0.join("previous.log")).unwrap();
        fs::write(&path, format!("{PLOT}\n{SELECT}\n")).unwrap();
        assert_eq!(reader.poll(dir), None);
        log.append(format!("{SELECT}\n"));
        assert!(reader.poll(dir).is_some());
        fs::write(&path, "").unwrap();
        assert_eq!(reader.poll(dir), None);
        fs::remove_file(log.0.join("Data.p4k")).unwrap();
        log.append(format!("{SELECT}\n"));
        assert_eq!(reader.poll(dir), None);
    }

    #[cfg(unix)]
    #[test]
    fn never_follows_log_or_channel_symlinks() {
        use std::os::unix::fs::symlink;
        let log = Fixture::new();
        let dir = Some(log.0.as_path());
        let alias = log.0.parent().unwrap().join("PTU");
        symlink(&log.0, &alias).unwrap();
        let mut reader = Route::default();
        reader.poll(Some(&alias));
        log.append(format!("{PLOT}\n"));
        assert_eq!(reader.poll(Some(&alias)), None);
        reader.poll(dir);
        log.append(format!("{PLOT}\n"));
        assert!(reader.poll(dir).is_some());
        let path = log.0.join("Game.log");
        fs::rename(&path, log.0.join("other")).unwrap();
        symlink(log.0.join("other"), path).unwrap();
        assert_eq!(reader.poll(dir), None);
        log.append(format!("{SELECT}\n"));
        assert_eq!(reader.poll(dir), None);
    }
}
