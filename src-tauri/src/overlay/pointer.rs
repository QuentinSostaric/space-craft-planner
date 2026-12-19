//! Sample the OS pointer only while the verified game is in front. A software
//! cursor drawn by the game may be invisible to the OS.
use super::Bounds;

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub(super) enum Sample {
    Hidden,
    Visible,
    // Keep the HUD open if interaction is held or cannot be ruled out.
    Blocked,
}

#[cfg(any(windows, target_os = "linux", test))]
fn visible(interaction: Option<u8>, held: impl FnOnce(u8) -> Option<bool>) -> Sample {
    match interaction {
        Some(key) if held(key) != Some(false) => Sample::Blocked,
        _ => Sample::Visible,
    }
}

#[cfg(any(windows, target_os = "linux", test))]
fn inside(bounds: Bounds, x: i32, y: i32) -> bool {
    let dx = i64::from(x) - i64::from(bounds.x);
    let dy = i64::from(y) - i64::from(bounds.y);
    (0..i64::from(bounds.width)).contains(&dx) && (0..i64::from(bounds.height)).contains(&dy)
}

#[cfg(windows)]
pub(super) fn sample(bounds: Bounds, interaction: Option<u8>, inventory: bool) -> Option<Sample> {
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::GetAsyncKeyState;
    use windows_sys::Win32::UI::WindowsAndMessaging::{GetCursorInfo, CURSORINFO, CURSOR_SHOWING};

    let mut info = CURSORINFO {
        cbSize: std::mem::size_of::<CURSORINFO>() as u32,
        ..Default::default()
    };
    // SAFETY: info is writable and its size is set as required by GetCursorInfo.
    if unsafe { GetCursorInfo(&mut info) } == 0
        || !inside(bounds, info.ptScreenPos.x, info.ptScreenPos.y)
    {
        return None;
    }
    match if inventory {
        CURSOR_SHOWING
    } else {
        info.flags
    } {
        CURSOR_SHOWING => Some(visible(interaction, |key| {
            if !(1..=254).contains(&key) {
                return None;
            }
            // SAFETY: query just the configured virtual key. Only the high
            // bit describes the current state; ignore the press history.
            Some(unsafe { GetAsyncKeyState(i32::from(key)) } < 0)
        })),
        0 => Some(Sample::Hidden),
        _ => None, // Suppression during touch or pen input is ambiguous.
    }
}

#[cfg(target_os = "linux")]
pub(super) fn sample(bounds: Bounds, interaction: Option<u8>, inventory: bool) -> Option<Sample> {
    use x11rb::connection::Connection;
    use x11rb::protocol::xfixes::ConnectionExt;
    use x11rb::protocol::xproto::ConnectionExt as _;

    let (conn, screen) = x11rb::connect(None).ok()?;
    let version = conn.xfixes_query_version(1, 0).ok()?.reply().ok()?;
    if version.major_version < 1 {
        return None;
    }
    let cursor = conn.xfixes_get_cursor_image().ok()?.reply().ok()?;
    // XFixes x/y already locate the pointer. xhot/yhot are offsets within
    // the cursor sprite, the only image requested here.
    if !inside(bounds, cursor.x.into(), cursor.y.into()) {
        return None;
    }
    if !inventory && !has_alpha(&cursor.cursor_image) {
        return Some(Sample::Hidden);
    }
    Some(visible(interaction, |_| {
        let root = conn.setup().roots.get(screen)?.root;
        let pointer = conn.query_pointer(root).ok()?.reply().ok()?;
        if !pointer.same_screen || !inside(bounds, pointer.root_x.into(), pointer.root_y.into()) {
            return None;
        }
        // X11 has no Windows virtual keys. Reduce the current state directly
        // to a single flag, regardless of remapping. No event subscription.
        Some(
            button_held(pointer.mask)
                || conn
                    .query_keymap()
                    .ok()?
                    .reply()
                    .ok()?
                    .keys
                    .iter()
                    .any(|bits| *bits != 0),
        )
    }))
}

#[cfg(target_os = "linux")]
fn button_held(mask: x11rb::protocol::xproto::KeyButMask) -> bool {
    use x11rb::protocol::xproto::KeyButMask as Mask;
    // Modifier bits can stay set when e.g. Caps Lock is latched.
    mask.intersects(Mask::BUTTON1 | Mask::BUTTON2 | Mask::BUTTON3 | Mask::BUTTON4 | Mask::BUTTON5)
}

#[cfg(any(target_os = "linux", test))]
fn has_alpha(pixels: &[u32]) -> bool {
    // Wine can represent a hidden pointer with a fully transparent ARGB sprite.
    pixels.iter().any(|pixel| pixel >> 24 != 0)
}

#[cfg(not(any(windows, target_os = "linux")))]
pub(super) fn sample(
    _bounds: Bounds,
    _interaction: Option<u8>,
    _inventory: bool,
) -> Option<Sample> {
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn game_bounds_exclude_other_monitors_and_right_and_bottom_edges() {
        let bounds = Bounds {
            x: -1920,
            y: 60,
            width: 1920,
            height: 1080,
        };
        assert!(inside(bounds, -1920, 60));
        assert!(inside(bounds, -1, 1139));
        assert!(!inside(bounds, 0, 60));
        assert!(!inside(bounds, -1, 1140));
        assert!(!inside(bounds, -1921, 60));
        assert!(!inside(bounds, -1, 59));
    }

    #[test]
    fn only_alpha_counts_for_cursor_visibility() {
        assert!(!has_alpha(&[]));
        assert!(!has_alpha(&[0, 0x00ff_ffff]));
        assert!(has_alpha(&[0, 0x0100_0000]));
    }

    #[test]
    fn consult_only_the_selected_binding_during_an_eligible_transition() {
        assert_eq!(
            visible(None, |_| panic!("unexpected query")),
            Sample::Visible
        );
        for key in [70, 88, 5] {
            assert_eq!(
                visible(Some(key), |requested| {
                    assert_eq!(requested, key);
                    Some(true)
                }),
                Sample::Blocked
            );
        }
        assert_eq!(visible(Some(70), |_| None), Sample::Blocked);
        assert_eq!(visible(Some(70), |_| Some(false)), Sample::Visible);
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn x11_mouse_buttons_block_but_latched_modifiers_do_not() {
        use x11rb::protocol::xproto::KeyButMask as Mask;
        assert!(!button_held(Mask::LOCK | Mask::MOD2));
        assert!(button_held(Mask::LOCK | Mask::BUTTON1));
        assert!(button_held(Mask::BUTTON5));
    }
}
