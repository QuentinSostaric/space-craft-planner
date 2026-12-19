//! Identify the foreground game using ordinary OS window metadata. No hooks,
//! injection, process memory access or game configuration changes.
use std::path::{Path, PathBuf};

#[derive(Clone, Debug, PartialEq)]
pub(super) struct Game {
    // Opaque HWND/XID value only. No window handle is owned or dereferenced.
    window: usize,
    pub pid: u32,
    pub directory: Option<PathBuf>,
    pub bounds: Bounds,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub(super) struct Bounds {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
}

fn channel_dir(path: &Path) -> Option<PathBuf> {
    path.ancestors()
        .take(3)
        .find(|p| crate::is_valid_sc_channel(p))
        .map(Path::to_path_buf)
}

impl Game {
    /// Revalidate just the previously focused client while ItemFab is in front.
    /// A replacement game must become foreground before we follow it.
    pub fn refresh(&self) -> Option<Game> {
        inspect(Some(self.window)).filter(|game| self.same_client(game))
    }

    fn same_client(&self, other: &Game) -> bool {
        self.window == other.window && self.pid == other.pid
    }

    /// Hand focus back only to the same verified game window. If the
    /// compositor declines activation, normal window focus rules apply.
    pub(super) fn restore_focus(&self) {
        if self.refresh().is_none() {
            return;
        }
        #[cfg(windows)]
        {
            // SAFETY: this is a borrowed, revalidated top-level client HWND.
            unsafe {
                windows_sys::Win32::UI::WindowsAndMessaging::SetForegroundWindow(self.window as _)
            };
        }
        #[cfg(target_os = "linux")]
        {
            use x11rb::{
                connection::Connection,
                protocol::xproto::{ClientMessageEvent, ConnectionExt, EventMask},
            };
            let Ok((conn, screen)) = x11rb::connect(None) else {
                return;
            };
            let root = conn.setup().roots[screen].root;
            let Ok(cookie) = conn.intern_atom(false, b"_NET_ACTIVE_WINDOW") else {
                return;
            };
            let Ok(atom) = cookie.reply() else { return };
            let event =
                ClientMessageEvent::new(32, self.window as u32, atom.atom, [1u32, 0, 0, 0, 0]);
            let mask = EventMask::SUBSTRUCTURE_NOTIFY | EventMask::SUBSTRUCTURE_REDIRECT;
            let _ = conn.send_event(false, root, mask, event);
            let _ = conn.flush();
        }
    }

    pub fn version(&self) -> (Option<String>, Option<String>) {
        let Some(dir) = &self.directory else {
            return (None, None);
        };
        let channel = dir
            .file_name()
            .and_then(|n| n.to_str())
            .map(str::to_ascii_lowercase);
        let build = crate::read_file_tail_lossy(&dir.join("build_manifest.id"), 64 * 1024)
            .ok()
            .and_then(|text| {
                serde_json::from_str::<serde_json::Value>(text.trim_start_matches('\u{feff}')).ok()
            })
            .and_then(|doc| {
                let info = doc.get("Data").unwrap_or(&doc);
                let number = info
                    .get("RequestedP4ChangeNum")
                    .or_else(|| info.get("BuildNumber"))?;
                number
                    .as_str()
                    .map(str::to_owned)
                    .or_else(|| number.as_u64().map(|n| n.to_string()))
            })
            .filter(|s| !s.is_empty() && s.bytes().all(|c| c.is_ascii_digit()));
        (channel, build)
    }
}

pub(super) fn foreground() -> Option<Game> {
    inspect(None)
}

#[cfg(windows)]
fn inspect(previous: Option<usize>) -> Option<Game> {
    use std::{ffi::OsString, os::windows::ffi::OsStringExt};
    use windows_sys::Win32::{
        Foundation::{CloseHandle, HWND, POINT, RECT},
        Graphics::{
            Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED},
            Gdi::ClientToScreen,
        },
        System::Threading::{
            OpenProcess, QueryFullProcessImageNameW, PROCESS_QUERY_LIMITED_INFORMATION,
        },
        UI::WindowsAndMessaging::{
            GetClientRect, GetForegroundWindow, GetWindowThreadProcessId, IsIconic, IsWindowVisible,
        },
    };
    let window: HWND;
    let mut pid = 0;
    let mut origin = POINT::default();
    let mut rect = RECT::default();
    let mut cloaked = 0u32;
    let mut path = vec![0u16; 32768];
    let mut len = path.len() as u32;
    // SAFETY: HWND is a borrowed OS handle. All outputs point to live buffers
    // of the indicated size. The single process query handle is closed here.
    unsafe {
        window = match previous {
            Some(id) => id as HWND,
            None => GetForegroundWindow(),
        };
        if window.is_null()
            || IsWindowVisible(window) == 0
            || IsIconic(window) != 0
            || GetWindowThreadProcessId(window, &mut pid) == 0
            || GetClientRect(window, &mut rect) == 0
            || rect.right <= rect.left
            || rect.bottom <= rect.top
            || ClientToScreen(window, &mut origin) == 0
        {
            return None;
        }
        // A window on another virtual desktop may still have WS_VISIBLE.
        if previous.is_some()
            && DwmGetWindowAttribute(
                window,
                DWMWA_CLOAKED as u32,
                std::ptr::addr_of_mut!(cloaked).cast(),
                std::mem::size_of::<u32>() as u32,
            ) >= 0
            && cloaked != 0
        {
            return None;
        }
        let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if process.is_null() {
            return None;
        }
        let result = QueryFullProcessImageNameW(process, 0, path.as_mut_ptr(), &mut len);
        CloseHandle(process);
        if result == 0 {
            return None;
        }
    }
    let exe = PathBuf::from(OsString::from_wide(&path[..len as usize]));
    if !exe.file_name()?.eq_ignore_ascii_case("StarCitizen.exe") {
        return None;
    }
    Some(Game {
        window: window as usize,
        pid,
        directory: channel_dir(&exe),
        bounds: Bounds {
            x: origin.x,
            y: origin.y,
            width: (rect.right - rect.left).try_into().ok()?,
            height: (rect.bottom - rect.top).try_into().ok()?,
        },
    })
}

#[cfg(target_os = "linux")]
fn wine_game(pid: u32, window: u32) -> Option<Game> {
    use std::fs;
    let proc = PathBuf::from(format!("/proc/{pid}"));
    // The Wine process image may be wine64-preloader. Match only the game
    // thread name and try the working directory or the executable argument.
    let name = fs::read_to_string(proc.join("comm")).ok()?;
    if !name.trim().eq_ignore_ascii_case("StarCitizen.exe") {
        return None;
    }
    let directory = fs::read_link(proc.join("cwd"))
        .ok()
        .and_then(|p| channel_dir(&p))
        .or_else(|| {
            use std::io::{BufRead, BufReader, Read};
            let mut arg = Vec::new();
            BufReader::new(fs::File::open(proc.join("cmdline")).ok()?.take(4096))
                .read_until(0, &mut arg)
                .ok()?;
            let exe = std::str::from_utf8(&arg)
                .ok()?
                .trim_end_matches('\0')
                .replace('\\', "/");
            let path = Path::new(
                exe.strip_prefix("Z:")
                    .or_else(|| exe.strip_prefix("z:"))
                    .unwrap_or(&exe),
            );
            if !path.is_absolute() {
                return None;
            }
            channel_dir(path)
        });
    Some(Game {
        window: window as usize,
        pid,
        directory,
        bounds: Bounds {
            x: 0,
            y: 0,
            width: 0,
            height: 0,
        },
    })
}

#[cfg(target_os = "linux")]
pub(super) fn active_editor(window: &tauri::WebviewWindow) -> Option<bool> {
    use raw_window_handle::{HasWindowHandle, RawWindowHandle};
    let xid = match window.window_handle().ok()?.as_raw() {
        RawWindowHandle::Xlib(h) => u32::try_from(h.window).ok()?,
        RawWindowHandle::Xcb(h) => h.window.get(),
        _ => return None,
    };
    Some(active_xid()? == xid)
}

#[cfg(target_os = "linux")]
fn active_xid() -> Option<u32> {
    use x11rb::{
        connection::Connection,
        protocol::xproto::{AtomEnum, ConnectionExt},
    };
    let (conn, screen) = x11rb::connect(None).ok()?;
    let root = conn.setup().roots.get(screen)?.root;
    let active = conn
        .intern_atom(true, b"_NET_ACTIVE_WINDOW")
        .ok()?
        .reply()
        .ok()?
        .atom;
    let id = conn
        .get_property(false, root, active, AtomEnum::WINDOW, 0, 1)
        .ok()?
        .reply()
        .ok()?
        .value32()?
        .next()?;
    Some(id)
}

impl Game {
    pub(super) fn foreground_owner(&self) -> bool {
        #[cfg(target_os = "linux")]
        {
            active_xid().is_some_and(|id| id as usize == self.window)
        }
        #[cfg(not(target_os = "linux"))]
        {
            foreground().is_some_and(|client| self.same_client(&client))
        }
    }
}

#[cfg(target_os = "linux")]
fn inspect(previous: Option<usize>) -> Option<Game> {
    use x11rb::{
        connection::Connection,
        protocol::xproto::{AtomEnum, ConnectionExt, MapState},
    };
    // A dedicated connection avoids sharing GTK's display across threads.
    let (conn, screen) = x11rb::connect(None).ok()?;
    let root = conn.setup().roots.get(screen)?.root;
    let atom = |name: &[u8]| Some(conn.intern_atom(true, name).ok()?.reply().ok()?.atom);
    let prop = |window, name: &[u8]| {
        let atom = atom(name)?;
        if atom == 0 {
            return None;
        }
        conn.get_property(false, window, atom, AtomEnum::ANY, 0, 1)
            .ok()?
            .reply()
            .ok()?
            .value32()?
            .next()
    };
    let window = match previous {
        Some(id) => u32::try_from(id).ok()?,
        None => prop(root, b"_NET_ACTIVE_WINDOW")
            .or_else(|| Some(conn.get_input_focus().ok()?.reply().ok()?.focus))?,
    };
    if window <= 1 || window == root {
        return None;
    }
    if conn
        .get_window_attributes(window)
        .ok()?
        .reply()
        .ok()?
        .map_state
        != MapState::VIEWABLE
    {
        return None;
    }
    if previous.is_some() {
        // Compositors can keep the client mapped for live thumbnails.
        let state = atom(b"_NET_WM_STATE")?;
        let hidden = atom(b"_NET_WM_STATE_HIDDEN")?;
        if state != 0 && hidden != 0 {
            let states = conn
                .get_property(false, window, state, AtomEnum::ATOM, 0, 64)
                .ok()?
                .reply()
                .ok()?;
            if states
                .value32()
                .is_some_and(|mut items| items.any(|v| v == hidden))
            {
                return None;
            }
        }
    }
    let pid = prop(window, b"_NET_WM_PID");
    let mut game = pid.and_then(|pid| wine_game(pid, window)).or_else(|| {
        // Wine may publish its own PID instead of the host PID. Require both
        // an exact WM_CLASS and a single unambiguous host game process.
        let class = conn
            .get_property(false, window, AtomEnum::WM_CLASS, AtomEnum::STRING, 0, 128)
            .ok()?
            .reply()
            .ok()?;
        if !class
            .value
            .split(|c| *c == 0)
            .any(|s| s.eq_ignore_ascii_case(b"StarCitizen.exe"))
        {
            return None;
        }
        let mut matches = std::fs::read_dir("/proc")
            .ok()?
            .flatten()
            .filter_map(|entry| wine_game(entry.file_name().to_str()?.parse().ok()?, window));
        let game = matches.next()?;
        matches.next().is_none().then_some(game)
    })?;
    // Translate the client origin, excluding window manager decorations.
    let geometry = conn.get_geometry(window).ok()?.reply().ok()?;
    let pos = conn
        .translate_coordinates(window, root, 0, 0)
        .ok()?
        .reply()
        .ok()?;
    game.bounds = Bounds {
        x: pos.dst_x.into(),
        y: pos.dst_y.into(),
        width: geometry.width.into(),
        height: geometry.height.into(),
    };
    Some(game)
}

#[cfg(not(any(windows, target_os = "linux")))]
fn inspect(_previous: Option<usize>) -> Option<Game> {
    None
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn editor_can_follow_a_resize_but_cannot_switch_clients() {
        fn assert_send<T: Send>() {}
        assert_send::<Game>();
        let old = Game {
            window: 12,
            pid: 35,
            directory: None,
            bounds: Bounds {
                x: 0,
                y: 0,
                width: 1920,
                height: 1080,
            },
        };
        let mut current = old.clone();
        current.bounds.x = -2560;
        current.bounds.width = 2560;
        assert!(old.same_client(&current));
        current.pid += 1;
        assert!(!old.same_client(&current));
        current.pid = old.pid;
        current.window += 1;
        assert!(!old.same_client(&current));
    }

    #[test]
    fn manifest_channel_and_build_are_independent_of_selected_dataset() {
        let root =
            std::env::temp_dir().join(format!("itemfab-overlay-test-{}", std::process::id()));
        let bin = root.join("PTU/Bin64");
        std::fs::create_dir_all(&bin).unwrap();
        let exe = bin.join("StarCitizen.exe");
        std::fs::write(&exe, "").unwrap();
        let game = Game {
            window: 1,
            pid: 1,
            directory: channel_dir(&exe),
            bounds: Bounds {
                x: 0,
                y: 0,
                width: 1920,
                height: 1080,
            },
        };
        assert_eq!(game.version(), (Some("ptu".into()), None));
        let manifest = root.join("PTU/build_manifest.id");
        for text in [
            r#"{"Data":{"RequestedP4ChangeNum":13468618}}"#,
            r#"{"BuildNumber":"13468618"}"#,
        ] {
            std::fs::write(&manifest, text).unwrap();
            assert_eq!(
                game.version(),
                (Some("ptu".into()), Some("13468618".into()))
            );
        }
        std::fs::write(&manifest, "malformed").unwrap();
        assert_eq!(game.version().1, None);
        std::fs::remove_dir_all(root).unwrap();
    }
}
