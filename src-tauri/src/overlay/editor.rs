//! The two HUD windows share one interaction session. The controls take
//! focus first so the game can release its pointer without simulated input.
use super::{hotkey::Hotkey, Bounds, Context, Game, MapOptions, Options, State};
use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, AtomicU8, Ordering};
use std::time::{Duration, Instant};
use tauri::{
    AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder, WindowEvent,
};

pub(super) const LABEL: &str = "quest-controls";
const OPEN: u8 = 1;
const TOGGLE: u8 = 2;
const CLOSE: u8 = 3;
const FOLD: u8 = 4;
const PLANNER: u8 = 5;
const UNFOLD: u8 = 6;

#[derive(Default)]
pub(super) struct Signals {
    ready: AtomicBool,
    request: AtomicU8,
    timestamp: AtomicU32,
    serial: AtomicU64,
    active: AtomicU64,
    planner: AtomicU64,
}

impl Signals {
    pub(super) fn open(&self) {
        self.request.store(OPEN, Ordering::Release);
    }

    pub(super) fn unsubscribe(&self, app: &AppHandle) {
        let id = self.planner.swap(0, Ordering::AcqRel);
        if id != 0 {
            let _ = app.emit_to(
                "main",
                "quest-planner-request",
                serde_json::json!({
                    "id": id, "action": { "type": "unsubscribe" }
                }),
            );
        }
    }

    pub(super) fn reset(&self) {
        self.planner.store(0, Ordering::Release);
        self.active.store(0, Ordering::Release);
        self.request.store(0, Ordering::Release);
    }

    pub(super) fn pending(&self) -> bool {
        self.request.load(Ordering::Acquire) != 0
    }

    fn accepts(&self, id: u64) -> bool {
        id != 0 && self.active.load(Ordering::Acquire) == id
    }
}

fn request(app: &AppHandle, action: u8) {
    if let Some(state) = app.try_state::<State>() {
        state.editor.request.store(action, Ordering::Release);
        state.changed.notify_one();
    }
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Customization {
    options: Options,
    map: MapOptions,
    mirror: bool,
}

impl Customization {
    fn from_context(context: &Context) -> Self {
        Self {
            options: context.content.options.clone(),
            map: context.content.map.clone(),
            mirror: context.mirror,
        }
    }

    fn apply(&mut self, context: &mut Context) {
        // Opacity and placement are owned by the main window.
        self.options.opacity = context.content.options.opacity;
        context.content.options = self.options.clone();
        context.content.map = self.map.clone();
        context.mirror = self.mirror;
        context.hide_in_editor = context.editing && !self.mirror;
    }
}

#[tauri::command]
pub(crate) fn quest_editor_ready(
    window: WebviewWindow,
    state: tauri::State<'_, State>,
) -> Result<(), &'static str> {
    if window.label() != LABEL {
        return Err("denied");
    }
    state.editor.ready.store(true, Ordering::Release);
    state.changed.notify_one();
    Ok(())
}

#[tauri::command]
pub(crate) async fn quest_editor_change(
    window: WebviewWindow,
    state: tauri::State<'_, State>,
    id: u64,
    mut value: Customization,
) -> Result<(), &'static str> {
    if window.label() != LABEL || !value.options.valid() || !value.map.valid() {
        return Err("denied");
    }
    let guard = state.session.lock().await;
    let session = guard.as_ref().ok_or("closed")?;
    if !state.editor.accepts(id) || session.config.is_closed() {
        return Err("closed");
    }
    session
        .config
        .send_modify(|current| value.apply(&mut current.context));
    state.changed.notify_one();
    window
        .emit_to("main", "quest-customization", value)
        .map_err(|_| "window")
}

// The editor can request planner operations only during its own session.
// The main webview owns the actual data, validates identifiers and recomputes
// the recipe. No generic event emission or account API is granted to the HUD.
#[tauri::command]
pub(crate) fn quest_planner_request(
    window: WebviewWindow,
    state: tauri::State<'_, State>,
    id: u64,
    action: serde_json::Value,
) -> Result<(), &'static str> {
    if window.label() != LABEL || !state.editor.accepts(id) || action.to_string().len() > 262_144 {
        return Err("denied");
    }
    let kind = action
        .get("type")
        .and_then(|v| v.as_str())
        .ok_or("invalid")?;
    let app = window.app_handle();
    match kind {
        "subscribe" => state.editor.planner.store(id, Ordering::Release),
        "unsubscribe" => {
            state.editor.unsubscribe(app);
            return Ok(());
        }
        _ if state.editor.planner.load(Ordering::Acquire) != id => return Err("denied"),
        _ => {}
    }
    let open = kind == "open";
    app.emit_to(
        "main",
        "quest-planner-request",
        serde_json::json!({ "id": id, "action": action }),
    )
    .map_err(|_| "window")?;
    if open {
        request(app, PLANNER);
    }
    Ok(())
}

#[tauri::command]
pub(crate) fn quest_planner_snapshot(
    window: WebviewWindow,
    state: tauri::State<'_, State>,
    id: u64,
    data: serde_json::Value,
) -> Result<(), &'static str> {
    if window.label() != "main"
        || !state.editor.accepts(id)
        || state.editor.planner.load(Ordering::Acquire) != id
    {
        return Err("closed");
    }
    window
        .emit_to(
            LABEL,
            "quest-planner-data",
            serde_json::json!({ "id": id, "data": data }),
        )
        .map_err(|_| "window")
}

#[tauri::command]
pub(crate) fn quest_editor_close(
    window: WebviewWindow,
    state: tauri::State<'_, State>,
    id: u64,
) -> Result<(), &'static str> {
    if !matches!(window.label(), LABEL | super::WINDOW) || !state.editor.accepts(id) {
        return Err("denied");
    }
    request(window.app_handle(), CLOSE);
    Ok(())
}

#[tauri::command]
pub(crate) fn quest_unfold(
    window: WebviewWindow,
    state: tauri::State<'_, State>,
    id: u64,
) -> Result<(), &'static str> {
    if window.label() != super::WINDOW || !state.editor.accepts(id) {
        return Err("denied");
    }
    // A second click must never toggle the cards closed or cancel a hotkey.
    let _ = state
        .editor
        .request
        .compare_exchange(0, UNFOLD, Ordering::AcqRel, Ordering::Acquire);
    state.changed.notify_one();
    Ok(())
}

pub(super) fn close_from_readout(app: &AppHandle) {
    request(app, CLOSE);
}

#[derive(Serialize, Clone)]
struct Snapshot<'a> {
    id: u64,
    lang: &'a str,
    shortcut: &'a str,
    #[serde(rename = "returnToApp")]
    return_to_app: bool,
    value: Customization,
}

#[derive(Serialize, Clone)]
struct ShortcutStatus<'a> {
    shortcut: &'a str,
    unavailable: bool,
}

struct Binding {
    shortcut: String,
    handle: Option<Hotkey>,
}

#[derive(Default)]
pub(super) struct Controller {
    binding: Option<Binding>,
    fold_binding: Option<Binding>,
    pub(super) fold: super::fold::Fold,
    panel: Option<Panel>,
}

struct Panel {
    window: WebviewWindow,
    id: u64,
    manual: bool,
    created: Instant,
    shown: Option<Instant>,
    timestamp: u32,
    focus: FocusState,
    layout: Option<PanelLayout>,
}

// Allow the compositor to finish transferring focus before interpreting
// FocusOut as an Alt-Tab. A real switch to another application never
// triggers a focus request. A game reclaim gets a bounded retry window.
#[derive(Default)]
struct FocusState {
    acquired: Option<Instant>,
    lost: Option<Instant>,
    retries: usize,
    pointer_placed: bool,
}

#[derive(Debug, PartialEq)]
enum FocusAction {
    Wait,
    Activate,
    PlacePointer,
    Close,
}

impl FocusState {
    fn observe(
        &mut self,
        now: Instant,
        shown: Instant,
        focused: bool,
        game_active: bool,
    ) -> FocusAction {
        if focused {
            self.lost = None;
            let since = *self.acquired.get_or_insert(now);
            if !self.pointer_placed && now.duration_since(since) >= Duration::from_millis(100) {
                self.pointer_placed = true;
                return FocusAction::PlacePointer;
            }
            return FocusAction::Wait;
        }
        let first = self.acquired.take().is_none() && !self.pointer_placed;
        let lost = *self.lost.get_or_insert(now);
        let elapsed = now.duration_since(shown);
        if game_active && elapsed < Duration::from_millis(1500) {
            let retry_after = [160, 460, 960];
            if self.retries < retry_after.len()
                && elapsed >= Duration::from_millis(retry_after[self.retries])
            {
                self.retries += 1;
                self.pointer_placed = false;
                return FocusAction::Activate;
            }
            return FocusAction::Wait;
        }
        let grace = if first { 450 } else { 200 };
        if now.duration_since(lost) >= Duration::from_millis(grace) {
            FocusAction::Close
        } else {
            FocusAction::Wait
        }
    }
}

// present_with_time uses the server time of the *actual* shortcut. A
// timestamp-less focus request immediately after show() is often ignored
// by Mutter for a new XWayland window over a fullscreen Wine client.
#[cfg(target_os = "linux")]
fn activate(window: &WebviewWindow, timestamp: u32) -> tauri::Result<()> {
    use gtk::prelude::*;
    let target = window.clone();
    window.run_on_main_thread(move || {
        if let Ok(win) = target.gtk_window() {
            win.set_accept_focus(true);
            win.set_focus_on_map(true);
            win.present_with_time(timestamp);
        }
    })
}

#[cfg(not(target_os = "linux"))]
fn activate(window: &WebviewWindow, _timestamp: u32) -> tauri::Result<()> {
    window.set_focus()
}

#[derive(Clone, Copy, Debug, PartialEq)]
struct PanelLayout {
    screen: Bounds,
    scale: f64,
    controls: Bounds,
    readout: Option<Bounds>,
}

fn ensure_window(app: &AppHandle) -> tauri::Result<WebviewWindow> {
    if let Some(window) = app.get_webview_window(LABEL) {
        return Ok(window);
    }
    app.state::<State>()
        .editor
        .ready
        .store(false, Ordering::Release);
    let window = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("hud-editor.html".into()))
        .title("ItemFab · HUD controls")
        .inner_size(420., 740.)
        .decorations(false)
        .shadow(false)
        .skip_taskbar(true)
        .always_on_top(true)
        .visible(false)
        // On GTK, focused(false) rejects focus until *after* the first
        // draw, leaving the game in control on the first shortcut press.
        .focused(true)
        .resizable(cfg!(target_os = "linux"))
        .disable_drag_drop_handler()
        .build()?;
    #[cfg(target_os = "linux")]
    super::focus_on_click(&window)?;
    let handle = app.clone();
    window.on_window_event(move |event| match event {
        WindowEvent::CloseRequested { api, .. } => {
            api.prevent_close();
            request(&handle, CLOSE);
        }
        WindowEvent::Destroyed => {
            if let Some(state) = handle.try_state::<State>() {
                state.editor.ready.store(false, Ordering::Release);
                request(&handle, CLOSE);
            }
        }
        WindowEvent::Focused(_) => handle.state::<State>().changed.notify_one(),
        _ => {}
    });
    Ok(window)
}

impl Controller {
    pub(super) fn opened(&self) -> bool {
        self.panel.is_some()
    }

    pub(super) fn interaction_id(&self) -> Option<u64> {
        self.panel.as_ref().and_then(|p| p.shown.map(|_| p.id))
    }

    pub(super) fn manual(&self) -> bool {
        self.panel.as_ref().is_some_and(|p| p.manual)
    }

    pub(super) fn follow_game(&self, readout: &WebviewWindow) -> bool {
        self.panel.as_ref().is_some_and(|p| {
            super::has_focus(&p.window)
                || super::has_focus(readout)
                || (!p.manual
                    && p.shown.is_some_and(|when| {
                        when.elapsed() < Duration::from_millis(450)
                            || p.focus
                                .lost
                                .is_none_or(|lost| lost.elapsed() < Duration::from_millis(210))
                    }))
        })
    }

    pub(super) fn unavailable(&self) -> bool {
        self.binding.as_ref().is_some_and(|b| b.handle.is_none())
    }

    pub(super) fn fold_unavailable(&self) -> bool {
        self.fold_binding
            .as_ref()
            .is_some_and(|b| b.handle.is_none())
    }

    fn bind(
        slot: &mut Option<Binding>,
        app: &AppHandle,
        shortcut: &str,
        enabled: bool,
        action: u8,
    ) {
        if !enabled {
            *slot = None;
            return;
        }
        if slot.as_ref().is_some_and(|b| b.shortcut == shortcut) {
            return;
        }
        *slot = None;
        let target = app.clone();
        let handle = Hotkey::register(shortcut, move |time| {
            target
                .state::<State>()
                .editor
                .timestamp
                .store(time, Ordering::Release);
            request(&target, action);
        })
        .ok();
        let event = if action == FOLD {
            "quest-fold-shortcut"
        } else {
            "quest-shortcut"
        };
        let _ = app.emit_to(
            "main",
            event,
            ShortcutStatus {
                shortcut,
                unavailable: handle.is_none(),
            },
        );
        *slot = Some(Binding {
            shortcut: shortcut.into(),
            handle,
        });
    }

    // Only keep the binding while the verified game or the interactive HUD
    // owns focus. A press received during an Alt-Tab must not reopen a panel.
    pub(super) fn update(
        &mut self,
        app: &AppHandle,
        context: &Context,
        live: bool,
        main_focused: bool,
        game: Option<&Game>,
        readout: &WebviewWindow,
    ) -> tauri::Result<()> {
        let state = app.state::<State>();
        let request = state.editor.request.swap(0, Ordering::AcqRel);
        let explicit = matches!(request, TOGGLE | CLOSE | FOLD | PLANNER);
        if request == FOLD && live && !main_focused && !self.manual() {
            self.fold.toggle();
        }
        if request == UNFOLD && self.interaction_id().is_some() && self.fold.folded() {
            self.fold.unfold();
        }
        if let Some(panel) = &mut self.panel {
            let focus = super::has_focus(&panel.window) || super::has_focus(readout);
            let action = if let Some(shown) = panel.shown {
                let game_active = !focus
                    && !main_focused
                    && !panel.manual
                    && game.is_some_and(Game::foreground_owner);
                panel
                    .focus
                    .observe(Instant::now(), shown, focus, game_active)
            } else if panel.created.elapsed() > Duration::from_secs(8) {
                FocusAction::Close
            } else {
                FocusAction::Wait
            };
            let expired = action == FocusAction::Close;
            if explicit || expired || (!panel.manual && !live) {
                let manual = panel.manual;
                self.hide(app);
                if focus && !expired {
                    if manual || request == PLANNER {
                        if let Some(main) = app.get_webview_window("main") {
                            if request == PLANNER {
                                let _ = main.unminimize();
                                let _ = main.show();
                            }
                            let _ = main.set_focus();
                        }
                    } else if let Some(game) = game {
                        game.restore_focus();
                    }
                }
            } else if action == FocusAction::Activate {
                activate(&panel.window, panel.timestamp)?;
            } else if action == FocusAction::PlacePointer {
                // Put the pointer on the title bar once, never during edits.
                let _ = panel.window.set_cursor_visible(true);
                let _ = panel
                    .window
                    .set_cursor_position(tauri::LogicalPosition::new(100., 25.));
            }
        } else if request == OPEN || (request == TOGGLE && live && !main_focused) {
            let window = ensure_window(app)?;
            let id = state.editor.serial.fetch_add(1, Ordering::Relaxed) + 1;
            self.panel = Some(Panel {
                window,
                id,
                manual: request == OPEN,
                created: Instant::now(),
                shown: None,
                focus: FocusState::default(),
                timestamp: if request == TOGGLE {
                    state.editor.timestamp.load(Ordering::Acquire)
                } else {
                    0
                },
                layout: None,
            });
        }
        let editing = self.opened();
        let playing = live && !main_focused && !self.manual();
        Self::bind(
            &mut self.binding,
            app,
            &context.shortcut,
            playing || editing,
            TOGGLE,
        );
        Self::bind(
            &mut self.fold_binding,
            app,
            &context.fold_shortcut,
            playing,
            FOLD,
        );
        Ok(())
    }

    pub(super) fn hide(&mut self, app: &AppHandle) {
        if let Some(panel) = self.panel.take() {
            app.state::<State>().editor.unsubscribe(app);
            app.state::<State>()
                .editor
                .active
                .store(0, Ordering::Release);
            let _ = panel.window.hide();
            let _ = panel.window.emit_to(LABEL, "quest-editor", ());
        }
    }

    /// Horizontal space available to the passive readout, in physical pixels.
    pub(super) fn render(
        &mut self,
        app: &AppHandle,
        context: &Context,
        area: Bounds,
        hud: Bounds,
        scale: f64,
    ) -> tauri::Result<Option<Bounds>> {
        let unbound = self.unavailable();
        let Some(panel) = &mut self.panel else {
            return Ok(Some(area));
        };
        let state = app.state::<State>();
        if !state.editor.ready.load(Ordering::Acquire) {
            return Ok(Some(area));
        }
        let layout = panel_layout(panel.layout, area, hud, scale);
        if panel.layout != Some(layout) {
            let bounds = layout.controls;
            panel
                .window
                .set_position(PhysicalPosition::new(bounds.x, bounds.y))?;
            panel
                .window
                .set_size(PhysicalSize::new(bounds.width, bounds.height))?;
            panel.layout = Some(layout);
        }
        if panel.shown.is_none() {
            state.editor.active.store(panel.id, Ordering::Release);
            panel.window.emit_to(
                LABEL,
                "quest-editor",
                Snapshot {
                    id: panel.id,
                    lang: &context.content.lang,
                    return_to_app: panel.manual,
                    shortcut: if unbound { "" } else { &context.shortcut },
                    value: Customization::from_context(context),
                },
            )?;
            panel.window.show()?;
            activate(&panel.window, panel.timestamp)?;
            panel.shown = Some(Instant::now());
        }
        Ok(layout.readout)
    }
}

fn panel_layout(
    previous: Option<PanelLayout>,
    area: Bounds,
    hud: Bounds,
    scale: f64,
) -> PanelLayout {
    // A reflow changes the measured HUD width. Keep both the controls and
    // the chosen side fixed until this editing session ends or the display changes.
    if let Some(layout) = previous.filter(|p| p.screen == area && p.scale == scale) {
        return layout;
    }
    let px = |n: f64| (n * scale).round() as i32;
    let gap = px(10.);
    let width = px(420.).min(area.width as i32);
    let height = px(740.).min(area.height as i32);
    let left = hud.x - area.x;
    let right = area.width as i32 - left - hud.width as i32;
    let x = if left >= right {
        left - width - gap
    } else {
        left + hud.width as i32 + gap
    }
    .clamp(0, area.width as i32 - width);
    let controls = Bounds {
        x: area.x + x,
        y: area.y + (hud.y - area.y).clamp(0, area.height as i32 - height),
        width: width as u32,
        height: height as u32,
    };
    // Prefer the side where the HUD was when the editor opened. Switch
    // only if that side cannot fit a readable single-column preview.
    let before = Bounds {
        width: (x - gap).max(0) as u32,
        ..area
    };
    let start = (x + width + gap).min(area.width as i32);
    let after = Bounds {
        x: area.x + start,
        width: area.width - start as u32,
        ..area
    };
    let sides = if left >= right {
        [after, before]
    } else {
        [before, after]
    };
    let readout = sides.into_iter().find(|side| side.width >= px(270.) as u32);
    PanelLayout {
        screen: area,
        scale,
        controls,
        readout,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn opening_waits_for_stable_focus_and_only_retries_over_the_game() {
        let mut state = FocusState::default();
        let start = Instant::now();
        let mut check = |ms, focused, game| {
            state.observe(start + Duration::from_millis(ms), start, focused, game)
        };
        assert_eq!(check(0, false, true), FocusAction::Wait);
        assert_eq!(check(200, false, true), FocusAction::Activate);
        assert_eq!(check(250, true, false), FocusAction::Wait);
        assert_eq!(check(300, false, true), FocusAction::Wait);
        assert_eq!(check(500, false, true), FocusAction::Activate);
        assert_eq!(check(600, true, false), FocusAction::Wait);
        assert_eq!(check(720, true, false), FocusAction::PlacePointer);
        assert_eq!(check(800, true, false), FocusAction::Wait);
        assert_eq!(check(900, false, false), FocusAction::Wait);
        assert_eq!(check(1200, false, false), FocusAction::Close);
    }

    #[test]
    fn focus_denied_does_not_keep_reactivating_or_steal_an_alt_tab() {
        let start = Instant::now();
        for game in [false, true] {
            let mut state = FocusState::default();
            let attempts: Vec<_> = (0..20)
                .map(|tick| {
                    state.observe(
                        start + Duration::from_millis(tick * 100),
                        start,
                        false,
                        game,
                    )
                })
                .collect();
            assert_eq!(
                attempts
                    .iter()
                    .filter(|a| **a == FocusAction::Activate)
                    .count(),
                if game { 3 } else { 0 }
            );
            assert_eq!(attempts.last(), Some(&FocusAction::Close));
        }
    }

    #[test]
    fn controls_are_adjacent_on_either_edge_and_stay_on_the_selected_display() {
        let area = Bounds {
            x: -2560,
            y: -300,
            width: 2560,
            height: 1440,
        };
        for x in [-2540, -600] {
            let hud = Bounds {
                x,
                y: 920,
                width: 540,
                height: 200,
            };
            let layout = panel_layout(None, area, hud, 1.5);
            let panel = layout.controls;
            let preview = layout.readout.unwrap();
            assert_eq!(super::super::screens::overlap(preview, panel), 0);
            assert_eq!(super::super::screens::overlap(preview, hud), 540 * 200);
            assert_eq!(preview.width, if x == -2540 { 560 } else { 600 });
            assert_eq!(super::super::screens::overlap(hud, panel), 0);
            assert_eq!((panel.width, panel.height), (630, 1110));
            assert_eq!(super::super::screens::overlap(area, panel), 630 * 1110);
        }
        let tiny = Bounds {
            x: 50,
            y: 0,
            width: 320,
            height: 480,
        };
        let layout = panel_layout(None, tiny, tiny, 1.);
        assert_eq!(layout.controls, tiny);
        assert!(layout.readout.is_none());
    }

    #[test]
    fn full_list_reflow_does_not_move_controls_or_flip_the_preview() {
        let area = Bounds {
            x: 1600,
            y: 0,
            width: 1600,
            height: 900,
        };
        let hud = Bounds {
            x: 2816,
            y: 88,
            width: 360,
            height: 490,
        };
        let initial = panel_layout(None, area, hud, 1.);
        assert_eq!(initial.controls.x + 420 + 10, hud.x);
        assert_eq!(
            initial.readout,
            Some(Bounds {
                x: hud.x,
                width: 384,
                ..area
            })
        );
        let wide = Bounds {
            x: 2136,
            width: 1040,
            ..hud
        };
        assert_eq!(panel_layout(Some(initial), area, wide, 1.), initial);
        assert_ne!(panel_layout(Some(initial), area, wide, 1.5), initial);
        assert_ne!(
            panel_layout(Some(initial), Bounds { y: 20, ..area }, wide, 1.),
            initial
        );
    }

    #[test]
    fn narrow_readout_can_switch_to_the_other_side_or_stay_hidden() {
        let area = Bounds {
            x: 0,
            y: 0,
            width: 1200,
            height: 720,
        };
        let hud = Bounds {
            width: 210,
            height: 200,
            ..area
        };
        let layout = panel_layout(None, area, hud, 1.);
        assert_eq!(
            layout.readout,
            Some(Bounds {
                x: 650,
                width: 550,
                ..area
            })
        );
        let small = Bounds { width: 919, ..area };
        assert!(panel_layout(None, small, hud, 1.).readout.is_none());
        let exact = Bounds { width: 920, ..area };
        assert_eq!(
            panel_layout(None, exact, hud, 1.).readout.unwrap().width,
            270
        );
    }

    #[test]
    fn only_the_current_editor_can_apply_a_change() {
        let signals = Signals::default();
        assert!(!signals.accepts(0));
        signals.active.store(9, Ordering::Release);
        assert!(signals.accepts(9));
        assert!(!signals.accepts(8));
        signals.open();
        signals.reset();
        assert!(!signals.accepts(9));
        assert!(!signals.pending());
    }

    #[test]
    fn content_changes_preserve_opacity_monitor_and_planner_and_do_not_disclose_them() {
        let mut context: Context = serde_json::from_value(json!({
            "lang":"fr", "build":"123", "channel":"live", "corner":"right", "monitor":"primary",
            "position":{"x":0.45,"y":0.3}, "editing":true, "mirror":true, "shortcut":"Ctrl+F8", "foldShortcut":"Ctrl+F9",
            "reputation":{"track":100.0},
            "planner":{"kind":"note","title":"Private","quantity":1,"percent":50,"needs":[{"name":"Iron","quantity":2.5,"unit":"scu"}],
                "task":"Only this line","sources":false,"done":false},
            "options":{"opacity":55,"mission":true,"blueprints":true,
                "reputation":true,"questResources":true,"blueprintLimit":2,"materialLimit":3},
            "map":{"mode":"target","missions":true,"blueprints":true,"resources":true,"lines":3,
                "route":true,"area":true,"regional":true,"solo":false,"pinned":null}
        })).unwrap();
        let mut value = Customization::from_context(&context);
        assert_eq!(value.options.interaction_key, 70);
        value.options.interaction_key = 0;
        assert!(!value.options.valid());
        value.options.interaction_key = 71;
        assert!(value.options.valid());
        value.options.opacity = 100;
        value.options.blueprint_limit = 0;
        assert!(!value.options.valid());
        value.options.blueprint_limit = 12;
        assert!(value.options.valid());
        value.map.pinned = Some("stanton2b".into());
        value.mirror = false;
        value.apply(&mut context);
        assert_eq!(context.content.options.opacity, 55);
        assert_eq!(context.content.options.interaction_key, 71);
        assert_eq!(context.content.planner.as_ref().unwrap().title, "Private");
        assert_eq!(context.content.options.blueprint_limit, 12);
        assert_eq!(context.content.map.pinned.as_deref(), Some("stanton2b"));
        assert_eq!(context.monitor.as_deref(), Some("primary"));
        assert_eq!(context.position.unwrap().x, 0.45);
        assert_eq!(
            context.content.planner.as_ref().unwrap().needs[0].name,
            "Iron"
        );
        assert_eq!(context.content.reputation["track"], 100.);
        assert!(context.hide_in_editor);
        let payload = serde_json::to_value(value).unwrap();
        assert_eq!(payload.as_object().unwrap().len(), 3);
        assert_eq!(payload["options"]["opacity"], 55);
        assert_eq!(payload["map"]["pinned"], "stanton2b");
        assert_eq!(payload["mirror"], false);
    }
}
