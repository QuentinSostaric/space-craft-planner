//! Physical coordinates as returned by Tauri on X11 and Windows. Do not mix
//! these with GTK's logical monitor_from_point coordinates on HiDPI screens.
use super::{Bounds, Viewport};
use serde::Serialize;
use tauri::WebviewWindow;

#[derive(Debug, Serialize)]
pub(crate) struct Screen {
    id: String,
    name: String,
    width: u32,
    height: u32,
    scale: f64,
    primary: bool,
    #[serde(skip)]
    x: i32,
    #[serde(skip)]
    y: i32,
}

impl Screen {
    fn new(name: &str, bounds: Bounds, scale: f64) -> Self {
        let name = name.strip_prefix(r"\\.\").unwrap_or(name);
        Self {
            id: String::new(),
            name: name.chars().take(120).collect(),
            width: bounds.width,
            height: bounds.height,
            scale,
            primary: false,
            x: bounds.x,
            y: bounds.y,
        }
    }

    fn bounds(&self) -> Bounds {
        Bounds {
            x: self.x,
            y: self.y,
            width: self.width,
            height: self.height,
        }
    }
}

pub(super) fn bounds(monitor: &tauri::Monitor) -> Bounds {
    Bounds {
        x: monitor.position().x,
        y: monitor.position().y,
        width: monitor.size().width,
        height: monitor.size().height,
    }
}

// Use the OS output name rather than a global display index. This survives
// resolution/DPI changes and reordering of independently named displays.
// GTK can expose identical models or no name. Disambiguate from left to right.
fn identify(screens: &mut [Screen]) {
    screens.sort_by_key(|s| (s.x, s.y));
    for index in 0..screens.len() {
        let name = &screens[index].name;
        let ordinal = screens[..index].iter().filter(|s| &s.name == name).count();
        screens[index].id = format!("{ordinal}:{name}");
    }
}

pub(super) fn available(window: &WebviewWindow) -> tauri::Result<Vec<Screen>> {
    let mut screens: Vec<_> = window
        .available_monitors()?
        .into_iter()
        .filter(|m| m.size().width > 0 && m.size().height > 0)
        .map(|m| {
            Screen::new(
                m.name().map_or("", String::as_str),
                bounds(&m),
                m.scale_factor(),
            )
        })
        .collect();
    identify(&mut screens);
    Ok(screens)
}

pub(super) fn list(window: &WebviewWindow) -> tauri::Result<Vec<Screen>> {
    let mut screens = available(window)?;
    if let Some(primary) = window.primary_monitor()? {
        if let Some(screen) = screens.iter_mut().find(|s| s.bounds() == bounds(&primary)) {
            screen.primary = true;
        }
    }
    Ok(screens)
}

pub(super) fn overlap(a: Bounds, b: Bounds) -> u64 {
    fn span(x: i32, w: u32, y: i32, h: u32) -> u64 {
        let start = i64::from(x.max(y));
        let end = (i64::from(x) + i64::from(w)).min(i64::from(y) + i64::from(h));
        (end - start).max(0) as u64
    }
    span(a.x, a.width, b.x, b.width) * span(a.y, a.height, b.y, b.height)
}

// Both the native renderer and the grid resolve the same target. If a
// preferred display goes away, return to automatic placement until it returns.
pub(super) fn resolve(
    screens: &[Screen],
    selected: Option<&str>,
    auto: Option<(Bounds, bool)>,
    measured: Option<(u32, u32)>,
) -> Option<(Bounds, Viewport)> {
    if let Some(screen) = selected.and_then(|id| screens.iter().find(|s| s.id == id)) {
        let area = screen.bounds();
        let mut viewport = Viewport::new(area, screen.scale, measured, false);
        viewport.monitor = Some(screen.id.clone());
        return Some((area, viewport));
    }
    let (area, game) = auto?;
    let scale = screens
        .iter()
        .map(|s| (overlap(area, s.bounds()), s.scale))
        .filter(|(coverage, _)| *coverage > 0)
        .max_by_key(|(coverage, _)| *coverage)
        .map_or(1., |(_, scale)| scale);
    Some((area, Viewport::new(area, scale, measured, game)))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::overlay::{Corner, Position};

    const LEFT: Bounds = Bounds {
        x: -2560,
        y: -200,
        width: 2560,
        height: 1440,
    };
    const RIGHT: Bounds = Bounds {
        x: 0,
        y: 0,
        width: 1920,
        height: 1080,
    };
    const GAME: Bounds = Bounds {
        x: 140,
        y: 40,
        width: 1600,
        height: 1000,
    };

    #[test]
    fn selected_display_supersedes_game_and_uses_its_own_dpi_and_origin() {
        let mut screens = [
            Screen::new("right", RIGHT, 1.),
            Screen::new("left", LEFT, 1.5),
        ];
        identify(&mut screens);
        let id = &screens[0].id;
        let (area, view) =
            resolve(&screens, Some(id), Some((GAME, true)), Some((360, 200))).unwrap();
        assert_eq!(area, LEFT);
        assert_eq!((view.width, view.height), (2560, 1440));
        assert_eq!((view.hud_width, view.hud_height), (540, 300));
        assert!(!view.game);
        assert_eq!(view.monitor.as_ref(), Some(id));
        let pos = Some(Position { x: 0.5, y: 0.75 });
        assert_eq!(
            view.placement(area, Corner::Right, pos),
            tauri::PhysicalPosition::new(-1550, 655)
        );
        let (_, auto) = resolve(&screens, None, Some((GAME, true)), None).unwrap();
        assert_eq!((auto.width, auto.height, auto.scale), (1600, 1000, 1.));
        assert!(auto.game && auto.monitor.is_none());
    }

    #[test]
    fn disconnect_reverts_to_automatic_and_reconnect_uses_updated_geometry() {
        let mut screens = vec![
            Screen::new(r"\\.\DISPLAY2", LEFT, 1.5),
            Screen::new("DISPLAY1", RIGHT, 1.),
        ];
        identify(&mut screens);
        assert_eq!(screens[0].name, "DISPLAY2");
        let id = screens.remove(0).id;
        let (area, auto) = resolve(&screens, Some(&id), Some((GAME, true)), None).unwrap();
        assert_eq!(area, GAME);
        assert!(auto.game && auto.monitor.is_none());
        let next = Bounds {
            x: 1920,
            y: 0,
            width: 3440,
            height: 1440,
        };
        screens.push(Screen::new("DISPLAY2", next, 1.25));
        identify(&mut screens);
        let (area, view) = resolve(&screens, Some(&id), Some((RIGHT, false)), None).unwrap();
        assert_eq!(area, next);
        assert_eq!(view.monitor.as_ref(), Some(&id));
        assert_eq!((view.width, view.height, view.scale), (3440, 1440, 1.25));
    }

    #[test]
    fn identical_or_unnamed_outputs_have_distinct_ids_and_work_without_a_game() {
        for name in ["", "model"] {
            let mut screens = [
                Screen::new(name, RIGHT, 1.),
                Screen::new(name, Bounds { x: -1920, ..RIGHT }, 1.),
            ];
            identify(&mut screens);
            assert_ne!(screens[0].id, screens[1].id);
            for s in &screens {
                assert!(!s.id.is_empty());
                let (area, view) = resolve(&screens, Some(&s.id), None, None).unwrap();
                assert_eq!(area, s.bounds());
                assert_eq!(view.monitor.as_ref(), Some(&s.id));
                assert!(!view.game);
            }
        }
        assert!(resolve(&[], Some("unplugged"), None, None).is_none());
    }
}
