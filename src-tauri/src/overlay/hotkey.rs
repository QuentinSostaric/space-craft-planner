//! One scoped native shortcut. The overlay owns this handle only while usable.
//! No hooks or game event subscriptions. Windows samples only the bound chord.
use std::sync::mpsc::{self, RecvTimeoutError};
use std::thread::{self, JoinHandle};
use std::time::Duration;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Key {
    Function(u8),
    Printable(u8),
    Insert,
    Home,
    End,
    PageUp,
    PageDown,
    Pause,
    ScrollLock,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct Shortcut {
    ctrl: bool,
    shift: bool,
    alt: bool,
    key: Key,
}

fn parse(mut value: &str) -> Option<Shortcut> {
    let mut take = |prefix| match value.strip_prefix(prefix) {
        Some(rest) => {
            value = rest;
            true
        }
        None => false,
    };
    let ctrl = take("Ctrl+");
    let shift = take("Shift+");
    let alt = take("Alt+");
    let key = match value {
        "Insert" => Key::Insert,
        "Home" => Key::Home,
        "End" => Key::End,
        "PageUp" => Key::PageUp,
        "PageDown" => Key::PageDown,
        "Pause" => Key::Pause,
        "ScrollLock" => Key::ScrollLock,
        _ => match value.as_bytes() {
            [b'F', b'4'] if alt => return None,
            [b'F', n @ b'1'..=b'9'] => Key::Function(n - b'0'),
            [b'F', b'1', n @ b'0'..=b'2'] => Key::Function(10 + n - b'0'),
            [c @ (b'A'..=b'Z' | b'0'..=b'9')] if ctrl || alt => Key::Printable(*c),
            _ => return None,
        },
    };
    Some(Shortcut {
        ctrl,
        shift,
        alt,
        key,
    })
}

pub(super) fn valid(value: &str) -> bool {
    parse(value).is_some()
}

pub(super) struct Hotkey {
    stop: mpsc::Sender<()>,
    worker: Option<JoinHandle<()>>,
}

impl Hotkey {
    pub(super) fn register(
        value: &str,
        on_press: impl Fn(u32) + Send + 'static,
    ) -> Result<Self, &'static str> {
        let shortcut = parse(value).ok_or("shortcut")?;
        let (stop, quit) = mpsc::channel();
        let (ready, result) = mpsc::sync_channel(0);
        // Keep registration, event handling and cleanup on the same thread.
        // Wait for the OS to confirm the binding before reporting success.
        let worker = thread::Builder::new()
            .name("hud-shortcut".into())
            .spawn(move || {
                let Some(mut registration) = platform::Registration::bind(shortcut) else {
                    return;
                };
                if ready.send(()).is_err() {
                    return;
                }
                // Wait interruptibly, draining only our own native event queue.
                // The stop signal wakes the worker immediately even with no input.
                while matches!(
                    quit.recv_timeout(Duration::from_millis(16)),
                    Err(RecvTimeoutError::Timeout)
                ) {
                    if registration.drain(&on_press).is_none() {
                        return;
                    }
                }
            })
            .map_err(|_| "shortcut")?;
        let handle = Self {
            stop,
            worker: Some(worker),
        };
        result.recv().map_err(|_| "shortcut")?;
        Ok(handle)
    }
}

impl Drop for Hotkey {
    fn drop(&mut self) {
        let _ = self.stop.send(());
        if let Some(worker) = self.worker.take() {
            if worker.thread().id() != thread::current().id() {
                let _ = worker.join();
            }
        }
    }
}

#[cfg(target_os = "linux")]
mod platform {
    use super::{Key, Shortcut};
    use x11rb::{
        connection::Connection,
        protocol::{
            xkb::{BoolCtrl, ConnectionExt as _, PerClientFlag, ID},
            xproto::{ConnectionExt as _, GetKeyboardMappingReply, GrabMode, ModMask},
            Event,
        },
        rust_connection::RustConnection,
    };

    // X11 keysym values from keysymdef.h. Resolve the server's actual keycodes,
    // including the shifted digits on French keyboards.
    const NUM_LOCK: u32 = 0xff7f;
    const SCROLL_LOCK: u32 = 0xff14;
    fn keysym(key: Key) -> u32 {
        match key {
            Key::Function(number) => 0xffbe + u32::from(number - 1),
            Key::Printable(c) => u32::from(c.to_ascii_lowercase()),
            Key::Insert => 0xff63,
            Key::Home => 0xff50,
            Key::End => 0xff57,
            Key::PageUp => 0xff55,
            Key::PageDown => 0xff56,
            Key::Pause => 0xff13,
            Key::ScrollLock => SCROLL_LOCK,
        }
    }

    fn keycode(mapping: &GetKeyboardMappingReply, min: u8, symbol: u32) -> Option<u8> {
        let width = usize::from(mapping.keysyms_per_keycode);
        let index = mapping
            .keysyms
            .chunks_exact(width.max(1))
            .position(|row| row.iter().take(2).any(|s| *s == symbol))?;
        min.checked_add(u8::try_from(index).ok()?)
            .filter(|code| *code != 0)
    }

    fn modifiers(shortcut: Shortcut, locks: u16) -> impl Iterator<Item = ModMask> {
        let mut base = ModMask::default();
        if shortcut.ctrl {
            base |= ModMask::CONTROL;
        }
        if shortcut.shift {
            base |= ModMask::SHIFT;
        }
        if shortcut.alt {
            base |= ModMask::M1;
        }
        // Passive grabs match the lock state exactly. Register only variants
        // of this combination, never AnyModifier.
        (0..=255u16)
            .filter(move |mask| mask & !locks == 0)
            .map(move |mask| base | ModMask::from(mask))
    }

    pub(super) struct Registration {
        conn: RustConnection,
        code: u8,
        held: bool,
    }

    impl Registration {
        pub(super) fn bind(shortcut: Shortcut) -> Option<Self> {
            // A private connection releases every grab on disconnect, including
            // any partial registration if a lock variant conflicts.
            let (conn, screen) = x11rb::connect(None).ok()?;
            let setup = conn.setup();
            let root = setup.roots.get(screen)?.root;
            let min = setup.min_keycode;
            let count = setup.max_keycode.checked_sub(min)?.checked_add(1)?;
            let keys = conn.get_keyboard_mapping(min, count).ok()?.reply().ok()?;
            let code = keycode(&keys, min, keysym(shortcut.key))?;
            let mapping = conn.get_modifier_mapping().ok()?.reply().ok()?;
            let width = usize::from(mapping.keycodes_per_modifier()).max(1);
            let mut locks = u16::from(ModMask::LOCK);
            for symbol in [NUM_LOCK, SCROLL_LOCK] {
                if let Some(lock) = keycode(&keys, min, symbol) {
                    for (bit, group) in mapping.keycodes.chunks_exact(width).enumerate().skip(4) {
                        if group.contains(&lock) {
                            locks |= 1 << bit;
                        }
                    }
                }
            }

            // This changes repeat reporting only for our connection. Without
            // it, a held key simulates release/press pairs on legacy X11.
            if !conn.xkb_use_extension(1, 0).ok()?.reply().ok()?.supported {
                return None;
            }
            let flag = PerClientFlag::DETECTABLE_AUTO_REPEAT;
            let none = BoolCtrl::default();
            let flags = conn
                .xkb_per_client_flags(ID::USE_CORE_KBD.into(), flag, flag, none, none, none)
                .ok()?
                .reply()
                .ok()?;
            if !flags.value.contains(flag) {
                return None;
            }
            for mask in modifiers(shortcut, locks) {
                conn.grab_key(false, root, mask, code, GrabMode::ASYNC, GrabMode::ASYNC)
                    .ok()?
                    .check()
                    .ok()?;
            }
            Some(Self {
                conn,
                code,
                held: false,
            })
        }

        pub(super) fn drain(&mut self, on_press: &impl Fn(u32)) -> Option<()> {
            while let Some(event) = self.conn.poll_for_event().ok()? {
                match event {
                    // On press X11 still holds a passive keyboard grab. Opening
                    // a window then can give GTK a transient focus event and
                    // immediately hand the pointer back to the full-screen game.
                    Event::KeyPress(e) if e.detail == self.code => self.held = true,
                    Event::KeyRelease(e) if e.detail == self.code && self.held => {
                        self.held = false;
                        on_press(e.time);
                    }
                    _ => {}
                }
            }
            Some(())
        }
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        #[test]
        fn maps_azerty_digits_and_function_keys_without_picking_other_groups() {
            let keys = GetKeyboardMappingReply {
                keysyms_per_keycode: 4,
                keysyms: vec![0x26, 0x31, 0, 0xffc5, 0x61, 0x41, 0, 0, 0xffc5, 0, 0, 0],
                ..Default::default()
            };
            assert_eq!(keycode(&keys, 10, keysym(Key::Printable(b'1'))), Some(10));
            assert_eq!(keycode(&keys, 10, keysym(Key::Printable(b'A'))), Some(11));
            assert_eq!(keycode(&keys, 10, keysym(Key::Function(8))), Some(12));
            assert_eq!(keycode(&keys, 10, keysym(Key::Home)), None);
        }

        #[test]
        fn caps_and_num_lock_do_not_swallow_unrelated_combinations() {
            let ctrl = ModMask::CONTROL;
            let locks = ModMask::LOCK | ModMask::M2;
            let masks = modifiers(super::super::parse("Ctrl+F8").unwrap(), locks.into())
                .collect::<Vec<_>>();
            assert_eq!(
                masks,
                [ctrl, ctrl | ModMask::LOCK, ctrl | ModMask::M2, ctrl | locks]
            );
        }
    }
}

#[cfg(windows)]
mod platform {
    use super::{Key, Shortcut};
    use std::ptr::null_mut;
    use windows_sys::Win32::UI::{
        Input::KeyboardAndMouse::{
            GetAsyncKeyState, RegisterHotKey, UnregisterHotKey, MOD_ALT, MOD_CONTROL, MOD_NOREPEAT,
            MOD_SHIFT, VK_CONTROL, VK_END, VK_F1, VK_HOME, VK_INSERT, VK_LWIN, VK_MENU, VK_NEXT,
            VK_PAUSE, VK_PRIOR, VK_RWIN, VK_SCROLL, VK_SHIFT,
        },
        WindowsAndMessaging::{PeekMessageW, MSG, PM_REMOVE, WM_HOTKEY},
    };

    use std::time::Duration;
    const ID: i32 = 1;
    pub(super) struct Registration {
        key: u16,
        shortcut: Shortcut,
        state: PressState,
    }

    fn down(key: u16) -> bool {
        // SAFETY: query only the current high bit for this virtual key.
        unsafe { GetAsyncKeyState(i32::from(key)) < 0 }
    }

    fn matches_modifiers(shortcut: Shortcut) -> bool {
        down(VK_CONTROL) == shortcut.ctrl
            && down(VK_SHIFT) == shortcut.shift
            && down(VK_MENU) == shortcut.alt
            && !down(VK_LWIN)
            && !down(VK_RWIN)
    }

    #[derive(Default)]
    struct PressState {
        held: bool,
        last: Option<std::time::Instant>,
    }

    impl PressState {
        fn observe(
            &mut self,
            now: std::time::Instant,
            down: bool,
            matches: bool,
            message: bool,
        ) -> bool {
            let rising = down && !self.held && matches;
            self.held = down;
            if !(message || rising)
                || self
                    .last
                    .is_some_and(|last| now.duration_since(last) < Duration::from_millis(80))
            {
                return false;
            }
            self.last = Some(now);
            true
        }
    }

    impl Registration {
        pub(super) fn bind(shortcut: Shortcut) -> Option<Self> {
            let mut flags = MOD_NOREPEAT;
            if shortcut.ctrl {
                flags |= MOD_CONTROL;
            }
            if shortcut.shift {
                flags |= MOD_SHIFT;
            }
            if shortcut.alt {
                flags |= MOD_ALT;
            }
            let key = match shortcut.key {
                Key::Function(number) => VK_F1 + u16::from(number - 1),
                Key::Printable(c) => u16::from(c),
                Key::Insert => VK_INSERT,
                Key::Home => VK_HOME,
                Key::End => VK_END,
                Key::PageUp => VK_PRIOR,
                Key::PageDown => VK_NEXT,
                Key::Pause => VK_PAUSE,
                Key::ScrollLock => VK_SCROLL,
            };
            // SAFETY: null HWND binds to the calling thread. No window is borrowed.
            let ok = unsafe { RegisterHotKey(null_mut(), ID, flags, key.into()) };
            (ok != 0).then(|| Self {
                key,
                shortcut,
                state: PressState {
                    held: down(key),
                    last: None,
                },
            })
        }

        pub(super) fn drain(&mut self, on_press: &impl Fn(u32)) -> Option<()> {
            let mut msg = MSG::default();
            let mut received = None;
            // SAFETY: valid message storage, only our worker's own message queue.
            while unsafe { PeekMessageW(&mut msg, null_mut(), WM_HOTKEY, WM_HOTKEY, PM_REMOVE) }
                != 0
            {
                if msg.message != WM_HOTKEY {
                    return None;
                }
                if msg.wParam == ID as usize {
                    received = Some(msg.time);
                }
            }
            // Some games consume keyboard messages. Use the bound key's rising
            // edge as a fallback, coalescing any delayed WM_HOTKEY for that press.
            let pressed = down(self.key);
            if self.state.observe(
                std::time::Instant::now(),
                pressed,
                pressed && matches_modifiers(self.shortcut),
                received.is_some(),
            ) {
                on_press(received.unwrap_or_default());
            }
            Some(())
        }
    }

    #[test]
    fn one_action_per_press_even_if_messages_arrive_late_or_not_at_all() {
        let start = std::time::Instant::now();
        let mut state = PressState::default();
        let mut observe =
            |ms, key, mods, msg| state.observe(start + Duration::from_millis(ms), key, mods, msg);
        assert!(observe(0, true, true, false));
        assert!(!observe(16, true, true, true));
        assert!(!observe(500, true, true, false));
        assert!(!observe(550, false, false, false));
        assert!(!observe(600, true, false, false));
        assert!(!observe(650, true, true, false));
        assert!(!observe(700, false, false, false));
        assert!(observe(800, false, false, true));
        assert!(observe(1000, true, true, true));
    }

    impl Drop for Registration {
        fn drop(&mut self) {
            // SAFETY: same thread and identifier as the successful registration.
            unsafe { UnregisterHotKey(null_mut(), ID) };
        }
    }
}

#[cfg(not(any(windows, target_os = "linux")))]
mod platform {
    pub(super) struct Registration;
    impl Registration {
        pub(super) fn bind(_: super::Shortcut) -> Option<Self> {
            None
        }
        pub(super) fn drain(&mut self, _: &impl Fn(u32)) -> Option<()> {
            None
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_accepts_canonical_hud_bindings() {
        for key in [
            "F1",
            "F12",
            "Ctrl+F8",
            "Shift+F9",
            "Ctrl+Shift+Alt+Z",
            "Alt+0",
            "Insert",
            "Home",
            "End",
            "PageUp",
            "PageDown",
            "Pause",
            "ScrollLock",
        ] {
            assert!(valid(key), "{key}");
        }
        for key in [
            "",
            "?",
            "+F1",
            "Ctrl",
            "Ctrl+",
            "Ctrl+Ctrl+F1",
            "Alt+Ctrl+A",
            "Shift+H",
            "A",
            "1",
            "Ctrl+a",
            "Ctrl+*",
            "Alt+F4",
            "Ctrl+Alt+F4",
            "F0",
            "F13",
            "F08",
            "f9",
            "Ctrl+ F8",
            "Shift+Esc",
            "Alt+Tab",
            "Ctrl+F8+",
        ] {
            assert!(!valid(key), "{key}");
            assert!(matches!(Hotkey::register(key, |_| {}), Err("shortcut")));
        }
    }
}
