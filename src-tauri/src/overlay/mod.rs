//! Local-only quest HUD. The main window supplies preferences and the pinned
//! objective. Only the readout receives gameplay data.
mod credentials;
pub(crate) mod editor;
mod fold;
mod game;
mod hotkey;
mod pointer;
mod route;
mod screens;
use super::telemetry::{self, Frame, StreamError};
use credentials::{Cache, Secret};
use game::{Bounds, Game};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::sync::{
    atomic::{AtomicU64, AtomicU8, Ordering},
    Arc, Mutex,
};
use std::time::{Duration, Instant};
use tauri::async_runtime::{self, JoinHandle};
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use tokio::sync::{watch, Mutex as AsyncMutex, Notify};
use zeroize::Zeroizing;

const WINDOW: &str = "quest";
const WIDTH: f64 = 360.;
const HEIGHT: f64 = 490.;

#[derive(Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
enum Corner {
    Left,
    Right,
}

#[derive(Clone, PartialEq, Serialize, Deserialize)]
struct Need {
    name: String,
    quantity: f64,
    unit: String,
}

// Unlike the interactive controls, the passive readout receives only the
// selected objective, its remaining quantities and an optional next step.
#[derive(Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct PlannerSummary {
    kind: String,
    title: String,
    quantity: u32,
    percent: Option<u8>,
    needs: Vec<Need>,
    task: Option<String>,
    sources: bool,
    done: bool,
}
impl PlannerSummary {
    fn valid(&self) -> bool {
        matches!(self.kind.as_str(), "resource" | "goal" | "note" | "task")
            && self.title.len() <= 2048
            && self.task.as_ref().is_none_or(|task| task.len() <= 2048)
            && self.needs.len() <= 1024
            && self.percent.is_none_or(|n| n <= 100)
    }
}

#[derive(Clone, PartialEq, Serialize, Deserialize)]
struct Content {
    lang: String,
    build: String,
    channel: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    planner: Option<PlannerSummary>,
    #[serde(default)]
    reputation: BTreeMap<String, f64>,
    options: Options,
    map: MapOptions,
}

#[derive(Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Options {
    opacity: u8,
    mission: bool,
    reputation: bool,
    blueprints: bool,
    quest_resources: bool,
    #[serde(default = "default_interaction_key")]
    interaction_key: u8,
    blueprint_limit: u8,
    material_limit: u8,
}

fn default_interaction_key() -> u8 {
    0x46 // F
}

impl Options {
    fn valid(&self) -> bool {
        (20..=100).contains(&self.opacity)
            && (self.mission || self.reputation || self.blueprints || self.quest_resources)
            && matches!(self.interaction_key, 1 | 2 | 4..=6 | 8 | 9 | 13 | 16..=20 | 32..=40 | 45..=46 | 48..=57 | 65..=90 | 96..=123 | 160..=165 | 186..=192 | 219..=222)
            && (1..=12).contains(&self.blueprint_limit)
            && (1..=12).contains(&self.material_limit)
    }
}

#[derive(Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
enum MapMode {
    Off,
    Target,
    Nearby,
}

#[derive(Clone, PartialEq, Serialize, Deserialize)]
struct MapOptions {
    mode: MapMode,
    missions: bool,
    blueprints: bool,
    resources: bool,
    solo: bool,
    route: bool,
    area: bool,
    regional: bool,
    lines: u8,
    pinned: Option<String>,
}

impl MapOptions {
    fn valid(&self) -> bool {
        (1..=6).contains(&self.lines)
            && (self.missions || self.blueprints || self.resources)
            && !self
                .pinned
                .as_ref()
                .is_some_and(|id| id.is_empty() || id.len() > 256)
    }

    fn listen_for_routes(&self) -> bool {
        self.route && self.mode != MapMode::Off && self.pinned.is_none()
    }
}

#[derive(Clone, Copy, PartialEq, Deserialize)]
struct Position {
    x: f64,
    y: f64,
}

#[derive(Clone, Deserialize)]
pub(crate) struct Context {
    #[serde(flatten)]
    content: Content,
    corner: Corner,
    position: Option<Position>,
    monitor: Option<String>,
    editing: bool,
    mirror: bool,
    shortcut: String,
    #[serde(rename = "foldShortcut")]
    fold_shortcut: String,
    #[serde(default, rename = "hideInEditor")]
    hide_in_editor: bool,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Viewport {
    width: u32,
    height: u32,
    scale: f64,
    hud_width: u32,
    hud_height: u32,
    game: bool,
    monitor: Option<String>,
}

impl Viewport {
    fn new(bounds: Bounds, scale: f64, measured: Option<(u32, u32)>, game: bool) -> Self {
        let (w, h) = measured.unwrap_or((WIDTH as u32, 380));
        Self {
            width: bounds.width,
            height: bounds.height,
            scale,
            game,
            monitor: None,
            hud_width: ((f64::from(w) * scale).ceil() as u32).min(bounds.width),
            hud_height: ((f64::from(h) * scale).ceil() as u32).min(bounds.height),
        }
    }

    fn placement(
        &self,
        area: Bounds,
        corner: Corner,
        position: Option<Position>,
    ) -> tauri::PhysicalPosition<i32> {
        let dx = self.width.saturating_sub(self.hud_width) as i32;
        let dy = self.height.saturating_sub(self.hud_height) as i32;
        let (left, top) = if let Some(position) = position {
            let offset = |span, value: f64| (f64::from(span) * value.clamp(0., 1.)).round() as i32;
            (offset(dx, position.x), offset(dy, position.y))
        } else {
            let inset = ((24. * self.scale).round() as i32).min(dx);
            (
                if corner == Corner::Right {
                    dx - inset
                } else {
                    inset
                },
                dy.min((88. * self.scale).round() as i32),
            )
        };
        tauri::PhysicalPosition::new(area.x + left, area.y + top)
    }

    // Constrain the current native frame while the webview reflows to
    // max_width. The desktop grid and stored screen-relative position stay intact.
    fn fit_readout(&mut self, origin: &mut tauri::PhysicalPosition<i32>, available: Bounds) {
        self.hud_width = self.hud_width.min(available.width);
        let last = available.x + (available.width - self.hud_width) as i32;
        origin.x = origin.x.clamp(available.x, last);
    }
}

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "lowercase")]
pub(crate) enum Action {
    Start,
    Resume,
    Update,
    Preview,
    Customize,
    Stop,
    Save,
    Forget,
}

#[derive(Clone, Copy, Default, PartialEq, Serialize, Debug)]
#[serde(rename_all = "lowercase")]
pub(crate) enum Status {
    #[default]
    Off,
    Waiting,
    Connecting,
    Unavailable,
    Menu,
    Standby,
    Active,
    Rejected,
    Failed,
}

// Shared by the initial read and subsequent change notifications. No values
// from GameDebugInfo or gameplay data are sent to the main webview.
#[derive(Clone, Copy, Default, PartialEq, Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub(crate) struct StatusReport {
    status: Status,
    debug_info: Option<bool>,
}

#[derive(Default)]
pub(crate) struct State {
    session: AsyncMutex<Option<Session>>,
    passphrase: Mutex<Cache>,
    status: Mutex<StatusReport>,
    // A quick toggle can resume on the same visible client without a second
    // Alt+Tab. Always revalidate its window and PID before connecting.
    last_game: Mutex<Option<Game>>,
    ready: AtomicU64,
    changed: Notify,
    editor: editor::Signals,
    measured: Mutex<Option<(u32, u32)>>,
    card_count: AtomicU8,
    game_bounds: Mutex<Option<Bounds>>,
}

struct Session {
    tracking: bool,
    config: watch::Sender<Config>,
    task: JoinHandle<()>,
}
#[derive(Clone)]
struct Config {
    context: Context,
    preview_until: Option<Instant>,
}

#[derive(Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
struct Display {
    context: Content,
    max_width: u32,
    screen_width: u32,
    max_height: u32,
    reveal_controls: bool,
    editor_id: Option<u64>,
    shortcut_unavailable: bool,
    dock: Option<fold::Edge>,
    motion: Option<fold::Motion>,
    preview: bool,
    menu: bool,
    frame: Option<ScreenFrame>,
}

#[derive(Clone, PartialEq, Serialize)]
struct ScreenFrame {
    #[serde(flatten)]
    data: Frame,
    #[serde(rename = "routeId")]
    route_id: Option<String>,
    channel: Option<String>,
    build: Option<String>,
}

fn status(app: &AppHandle, next: Status) {
    publish_status(app, next, None);
}

fn publish_status(app: &AppHandle, next: Status, debug_info: Option<bool>) {
    let state = app.state::<State>();
    if next == Status::Rejected {
        *crate::lock_unpoisoned(&state.passphrase) = Cache::Rejected;
    }
    let report = StatusReport {
        status: next,
        debug_info,
    };
    let mut previous = crate::lock_unpoisoned(&state.status);
    if *previous != report {
        *previous = report;
        let _ = app.emit_to("main", "quest-status", report);
    }
}

#[tauri::command]
pub(crate) fn quest_status(
    window: WebviewWindow,
    state: tauri::State<'_, State>,
) -> Result<StatusReport, &'static str> {
    if window.label() != "main" {
        return Err("denied");
    }
    Ok(*crate::lock_unpoisoned(&state.status))
}

#[tauri::command]
pub(crate) fn quest_ready(
    window: WebviewWindow,
    state: tauri::State<'_, State>,
) -> Result<(), &'static str> {
    if window.label() != WINDOW {
        return Err("denied");
    }
    state.ready.fetch_add(1, Ordering::Relaxed);
    state.changed.notify_one();
    Ok(())
}

// The main webview only gets geometry. Contract and player data never cross back.
#[tauri::command]
pub(crate) fn quest_monitors(window: WebviewWindow) -> Result<Vec<screens::Screen>, &'static str> {
    if window.label() != "main" {
        return Err("denied");
    }
    screens::list(&window).map_err(|_| "monitor")
}

#[tauri::command]
pub(crate) fn quest_viewport(
    window: WebviewWindow,
    state: tauri::State<'_, State>,
    monitor: Option<String>,
) -> Result<Option<Viewport>, &'static str> {
    if window.label() != "main" {
        return Err("denied");
    }
    let measured = *crate::lock_unpoisoned(&state.measured);
    let game = *crate::lock_unpoisoned(&state.game_bounds);
    let auto = match game {
        Some(bounds) => Some((bounds, true)),
        None => window
            .current_monitor()
            .map_err(|_| "monitor")?
            .map(|m| (screens::bounds(&m), false)),
    };
    let screens = screens::available(&window).map_err(|_| "monitor")?;
    Ok(screens::resolve(&screens, monitor.as_deref(), auto, measured).map(|(_, view)| view))
}

#[tauri::command]
pub(crate) fn quest_measured(
    window: WebviewWindow,
    state: tauri::State<'_, State>,
    width: u32,
    height: u32,
    cards: u8,
) -> Result<(), &'static str> {
    if window.label() != WINDOW
        || cards > 3
        || !(1..=4096).contains(&width)
        || !(1..=4096).contains(&height)
    {
        return Err("denied");
    }
    let mut measured = crate::lock_unpoisoned(&state.measured);
    let changed = state.card_count.swap(cards, Ordering::Relaxed) != cards;
    if changed || *measured != Some((width, height)) {
        *measured = Some((width, height));
        state.changed.notify_one();
    }
    Ok(())
}

// Mutter under XWayland can deliver a click to WebKit while leaving
// keyboard focus on the other HUD window. Use the actual GTK button time
// to activate only the clicked window. No global pointer handler or grab.
#[cfg(target_os = "linux")]
fn focus_on_click(window: &WebviewWindow) -> tauri::Result<()> {
    use gtk::prelude::*;
    window.with_webview(|webview| {
        webview.inner().connect_button_press_event(|view, event| {
            if event.button() == 1 {
                if let Some(win) = view
                    .toplevel()
                    .and_then(|w| w.downcast::<gtk::Window>().ok())
                {
                    if win.accepts_focus() && !win.is_active() {
                        win.present_with_time(event.time());
                    }
                }
            }
            gtk::glib::Propagation::Proceed
        });
    })
}

#[cfg(target_os = "linux")]
async fn set_interaction(window: &WebviewWindow, interactive: bool) -> tauri::Result<()> {
    // Switch the existing surface while unmapped. Keeping the same webview
    // preserves scroll positions and local filters without exposing them to IPC.
    // The passive surface must stay above fullscreen Wine without taking focus.
    let (tx, rx) = tokio::sync::oneshot::channel();
    let hud = window.clone();
    window.run_on_main_thread(move || {
        use gtk::prelude::*;
        let result = hud.gtk_window().and_then(|win| {
            win.hide();
            win.set_focus_on_map(false);
            win.set_accept_focus(interactive);
            win.set_skip_pager_hint(true);
            win.set_type_hint(if interactive {
                gtk::gdk::WindowTypeHint::Normal
            } else {
                gtk::gdk::WindowTypeHint::Notification
            });
            win.realize();
            let surface = win.window().ok_or(tauri::Error::WindowNotFound)?;
            surface.set_override_redirect(!interactive);
            let empty = (!interactive).then(gtk::cairo::Region::create);
            win.input_shape_combine_region(empty.as_ref());
            win.set_keep_above(true);
            Ok(())
        });
        let _ = tx.send(result);
    })?;
    rx.await.map_err(|_| tauri::Error::WindowNotFound)?
}

#[cfg(not(target_os = "linux"))]
async fn set_interaction(window: &WebviewWindow, interactive: bool) -> tauri::Result<()> {
    window.set_ignore_cursor_events(!interactive)?;
    window.set_focusable(interactive)
}

async fn ensure_window(app: &AppHandle) -> Result<WebviewWindow, &'static str> {
    if let Some(window) = app.get_webview_window(WINDOW) {
        return Ok(window);
    }
    app.state::<State>().ready.store(0, Ordering::Relaxed);
    let window = WebviewWindowBuilder::new(app, WINDOW, WebviewUrl::App("quest.html".into()))
        .title("ItemFab · HUD")
        .inner_size(WIDTH, HEIGHT)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .visible(false)
        .always_on_top(true)
        .skip_taskbar(true)
        // GTK otherwise treats the initial height as a minimum, even for
        // programmatic resizing. The HUD has no decorations or input region.
        .resizable(cfg!(target_os = "linux"))
        .focused(false)
        .focusable(false)
        .disable_drag_drop_handler()
        .build()
        .map_err(|_| "window")?;
    #[cfg(target_os = "linux")]
    focus_on_click(&window).map_err(|_| "window")?;
    if set_interaction(&window, false).await.is_err() {
        let _ = window.destroy();
        return Err("window");
    }
    let handle = app.clone();
    window.on_window_event(move |event| {
        if let tauri::WindowEvent::CloseRequested { api, .. } = event {
            api.prevent_close();
            editor::close_from_readout(&handle);
        }
    });
    Ok(window)
}

pub(crate) fn close(app: &AppHandle) {
    if let Some(panel) = app.get_webview_window(editor::LABEL) {
        let _ = panel.destroy();
    }
    if let Some(overlay) = app.get_webview_window(WINDOW) {
        let _ = overlay.destroy();
    }
}

async fn stop(session: &mut Option<Session>, app: &AppHandle) {
    if let Some(old) = session.take() {
        old.task.abort();
        let _ = old.task.await;
    }
    app.state::<State>().editor.unsubscribe(app);
    app.state::<State>().editor.reset();
    if let Some(panel) = app.get_webview_window(editor::LABEL) {
        let _ = panel.hide();
        let _ = panel.emit_to(editor::LABEL, "quest-editor", ());
    }
    if let Some(window) = app.get_webview_window(WINDOW) {
        let _ = window.hide();
        let _ = window.emit_to(WINDOW, "quest-display", ());
    }
    *crate::lock_unpoisoned(&app.state::<State>().game_bounds) = None;
    status(app, Status::Off);
}

#[tauri::command]
pub(crate) async fn quest_control(
    window: WebviewWindow,
    state: tauri::State<'_, State>,
    action: Action,
    context: Option<Context>,
    passphrase: Option<String>,
    remember: bool,
) -> Result<(), &'static str> {
    if window.label() != "main" {
        return Err("denied");
    }
    let passphrase = passphrase.map(Zeroizing::new);
    let app = window.app_handle();
    let mut session = state.session.lock().await;
    if matches!(action, Action::Save) {
        if !remember {
            return Err("settings");
        }
        let cached = crate::lock_unpoisoned(&state.passphrase).current()?;
        credentials::save(cached).await?;
        // Authentication can fail while a system unlock prompt is open.
        crate::lock_unpoisoned(&state.passphrase).current()?;
        return Ok(());
    }
    if matches!(action, Action::Stop | Action::Forget) {
        stop(&mut session, app).await;
        if matches!(action, Action::Stop) {
            crate::lock_unpoisoned(&state.passphrase).pause();
        } else {
            *crate::lock_unpoisoned(&state.passphrase) = Cache::Empty;
            if remember {
                credentials::forget().await?;
            }
        }
        return Ok(());
    }
    let context = context.ok_or("settings")?;
    if !matches!(context.content.lang.as_str(), "en" | "fr" | "de")
        || context.content.planner.as_ref().is_some_and(|p| !p.valid())
        || context.content.reputation.len() > 512
        || context.monitor.as_ref().is_some_and(|id| id.len() > 512)
        || !hotkey::valid(&context.shortcut)
        || !hotkey::valid(&context.fold_shortcut)
        || context.shortcut == context.fold_shortcut
        || !context.content.options.valid()
        || !context.content.map.valid()
    {
        return Err("settings");
    }
    let customize = matches!(action, Action::Customize);
    let preview = matches!(action, Action::Preview);
    let until = preview.then(|| Instant::now() + Duration::from_secs(12));
    if matches!(action, Action::Update | Action::Preview | Action::Customize) {
        if let Some(active) = session.as_ref() {
            if !active.config.is_closed() {
                active.config.send_modify(|current| {
                    if preview || customize {
                        // A manual editor can open over live data or over a demo.
                        current.preview_until = until;
                        current.context.shortcut = context.shortcut;
                        current.context.fold_shortcut = context.fold_shortcut;
                        current.context.mirror = context.mirror;
                        current.context.content.lang = context.content.lang;
                        current.context.content.options = context.content.options;
                        current.context.content.map = context.content.map;
                        current.context.content.planner = context.content.planner;
                        current.context.corner = context.corner;
                        current.context.position = context.position;
                        current.context.monitor = context.monitor;
                        current.context.editing = context.editing;
                        current.context.hide_in_editor = context.hide_in_editor;
                    } else {
                        if current.context.editing && !context.editing && active.tracking {
                            current.preview_until = None;
                        }
                        current.context = context;
                    }
                });
                if customize {
                    state.editor.open();
                }
                state.changed.notify_one();
                return Ok(());
            }
        }
        if !preview && !customize {
            return Ok(());
        }
    }

    let secret = match action {
        Action::Start => Some(credentials::validate(passphrase.ok_or("invalid")?)?),
        Action::Resume => {
            let cache = crate::lock_unpoisoned(&state.passphrase).clone();
            Some(cache.resume().await?)
        }
        Action::Preview | Action::Customize => None,
        _ => return Err("settings"),
    };
    let overlay = ensure_window(app).await?;
    if remember && matches!(action, Action::Start) {
        credentials::save(Arc::clone(secret.as_ref().ok_or("invalid")?)).await?;
    }
    stop(&mut session, app).await;
    if let Some(key) = &secret {
        *crate::lock_unpoisoned(&state.passphrase) = Cache::Ready(Arc::clone(key));
        status(app, Status::Waiting);
    }
    let (config, receiver) = watch::channel(Config {
        context,
        preview_until: until,
    });
    if customize {
        state.editor.open();
    }
    let handle = app.clone();
    let tracking = secret.is_some();
    let task = async_runtime::spawn(async move {
        let mut controller = editor::Controller::default();
        let result = run(&handle, &overlay, receiver, secret, &mut controller).await;
        controller.hide(&handle);
        if result.is_err() {
            let _ = overlay.hide();
            status(&handle, Status::Failed);
        }
        *crate::lock_unpoisoned(&handle.state::<State>().game_bounds) = None;
    });
    *session = Some(Session {
        tracking,
        config,
        task,
    });
    Ok(())
}

#[derive(Clone, Default, PartialEq)]
enum Feed {
    #[default]
    Connecting,
    Received(telemetry::Observation),
    Rejected,
    Unavailable,
}

struct Connection {
    pid: u32,
    channel: Option<String>,
    build: Option<String>,
    frames: watch::Receiver<Feed>,
    route: Option<RouteScan>,
    task: JoinHandle<()>,
}

impl Drop for Connection {
    fn drop(&mut self) {
        self.task.abort();
    }
}

// Tie the log cursor to this game PID. A new scan always starts at EOF.
struct RouteScan {
    reader: route::Route,
    next: Instant,
    id: Option<String>,
}

impl RouteScan {
    // Share the bounded inventory tail with optional navigation. Do not
    // replay a route received while the navigation setting was disabled.
    async fn poll(slot: &mut Option<Self>, game: &Game, routes: bool) -> (Option<String>, bool) {
        let now = Instant::now();
        if slot.as_ref().is_none_or(|scan| now >= scan.next) {
            let mut reader = slot.take().map(|scan| scan.reader).unwrap_or_default();
            let directory = game.directory.clone();
            let Ok((reader, id)) = async_runtime::spawn_blocking(move || {
                let id = reader.poll(directory.as_deref());
                (reader, id)
            })
            .await
            else {
                return (None, false);
            };
            *slot = Some(Self {
                reader,
                next: now + Duration::from_millis(300),
                id,
            });
        }
        let Some(scan) = slot else {
            return (None, false);
        };
        if !routes {
            scan.reader.clear_navigation();
            scan.id = None;
        }
        (scan.id.clone(), scan.reader.inventory_open())
    }
}

impl Connection {
    fn open(game: &Game, secret: Secret) -> Self {
        let (channel, build) = game.version();
        let (sender, frames) = watch::channel(Feed::Connecting);
        let task = async_runtime::spawn(async move {
            let mut delay = 1;
            loop {
                let result = telemetry::read_stream(&secret, |frame| {
                    delay = 1;
                    let next = Feed::Received(frame);
                    sender.send_if_modified(|old| {
                        if *old == next {
                            return false;
                        }
                        *old = next;
                        true
                    });
                })
                .await;
                if result == Err(StreamError::Unauthenticated) {
                    sender.send_replace(Feed::Rejected);
                    return;
                }
                sender.send_replace(Feed::Unavailable);
                tokio::time::sleep(Duration::from_secs(delay)).await;
                delay = (delay * 2).min(15);
            }
        });
        Self {
            pid: game.pid,
            channel,
            build,
            frames,
            route: None,
            task,
        }
    }
}

fn has_focus(main: &WebviewWindow) -> bool {
    #[cfg(windows)]
    {
        // WebView2 owns keyboard focus, but the foreground window is its
        // top-level host. Both HWNDs are borrowed and only compared.
        main.hwnd().ok().is_some_and(|hwnd| {
            // SAFETY: this Win32 query takes no pointers and transfers no ownership.
            unsafe { windows_sys::Win32::UI::WindowsAndMessaging::GetForegroundWindow() == hwnd.0 }
        })
    }
    #[cfg(target_os = "linux")]
    {
        // A passive XGrabKey produces GTK FocusOut(NotifyGrab) even while
        // the same editor is active. Closing it before the hotkey callback
        // would cause that same press to immediately reopen the editor.
        if matches!(main.label(), editor::LABEL | WINDOW) {
            if let Some(active) = game::active_editor(main) {
                return active;
            }
        }
        main.is_focused().unwrap_or(false)
    }
    #[cfg(not(any(windows, target_os = "linux")))]
    main.is_focused().unwrap_or(false)
}

// Keep the last game identity for Alt-Tab. A background window may only be
// followed if it was previously verified in front and ItemFab owns focus.
async fn visible_game(last: Option<&Game>, itemfab_focused: bool) -> Option<Game> {
    let candidate = if itemfab_focused { last.cloned() } else { None };
    async_runtime::spawn_blocking(move || game::foreground().or_else(|| candidate?.refresh()))
        .await
        .ok()
        .flatten()
}

async fn run(
    app: &AppHandle,
    window: &WebviewWindow,
    config: watch::Receiver<Config>,
    secret: Option<Secret>,
    controller: &mut editor::Controller,
) -> tauri::Result<()> {
    let state = app.state::<State>();
    let mut connection: Option<Connection> = None;
    let mut previous: Option<Display> = None;
    // stop() can cancel a previous session with the controls still open.
    let mut interactive = None;
    let main = app
        .get_webview_window("main")
        .ok_or(tauri::Error::WindowNotFound)?;
    let mut previous_layout = None;
    let mut motion_until = None;
    let mut previous_ready = 0;
    let created = Instant::now();
    let mut next_scan = created;
    let mut last_game = crate::lock_unpoisoned(&state.last_game).clone();
    let mut visible: Option<Game> = None;
    let mut editing = false;
    let mut itemfab_focused = false;
    let mut previous_viewport = None;
    let mut screens = Vec::new();
    let mut next_monitors = created;
    let mut last_selection = None;

    loop {
        let Config {
            context,
            preview_until,
        } = config.borrow().clone();
        let mut preview = preview_until.is_some_and(|t| Instant::now() < t);
        let mut frame = None;
        let mut menu = false;
        let mut area = None;
        let mut rejected = false;

        // Drag notifications wake the renderer without polling the OS on every pixel.
        if editing != context.editing || state.editor.pending() || Instant::now() >= next_scan {
            editing = context.editing;
            itemfab_focused = has_focus(&main);
            if secret.is_some() {
                visible = visible_game(
                    last_game.as_ref(),
                    itemfab_focused || controller.follow_game(window),
                )
                .await;
            }
            if let Some(game) = &visible {
                if last_game.as_ref() != Some(game) {
                    last_game = Some(game.clone());
                    *crate::lock_unpoisoned(&state.last_game) = last_game.clone();
                }
            }
            let interval = if controller.opened() || (itemfab_focused && (editing || preview)) {
                100
            } else if visible.is_some() || editing {
                200
            } else {
                800
            };
            next_scan = Instant::now() + Duration::from_millis(interval);
            *crate::lock_unpoisoned(&state.game_bounds) = visible.as_ref().map(|g| g.bounds);
        }
        if connection
            .as_ref()
            .is_some_and(|s| *s.frames.borrow() == Feed::Rejected)
        {
            status(app, Status::Rejected);
            rejected = true;
        } else if let Some(key) = &secret {
            if let Some(game) = &visible {
                if connection.as_ref().map(|session| session.pid) != Some(game.pid) {
                    connection = Some(Connection::open(game, Arc::clone(key)));
                }
                if let Some(session) = &connection {
                    let signal = session.frames.borrow().clone();
                    let (next, debug_info) = match signal {
                        Feed::Connecting => (Status::Connecting, None),
                        Feed::Unavailable => (Status::Unavailable, None),
                        Feed::Rejected => {
                            rejected = true;
                            (Status::Rejected, None)
                        }
                        Feed::Received(observation) => {
                            let next = match observation.update {
                                telemetry::Update::Standby => Status::Standby,
                                telemetry::Update::Menu => {
                                    area = Some((game.bounds, true));
                                    menu = true;
                                    Status::Menu
                                }
                                telemetry::Update::Playing(data) => {
                                    area = Some((game.bounds, true));
                                    frame = Some(ScreenFrame {
                                        data,
                                        route_id: None,
                                        channel: session.channel.clone(),
                                        build: session.build.clone(),
                                    });
                                    Status::Active
                                }
                            };
                            (next, observation.debug_info)
                        }
                    };
                    publish_status(app, next, debug_info);
                }
            } else if let Some(old) = connection.take() {
                status(
                    app,
                    if *old.frames.borrow() == Feed::Unavailable {
                        Status::Unavailable
                    } else {
                        Status::Waiting
                    },
                );
            }
        }
        // A live SDK target supersedes a plotted route. Never redisplay an
        // earlier navigation event after arrival, interruption or a menu.
        let mut inventory_open = false;
        if let Some(session) = &mut connection {
            match (&visible, &mut frame) {
                (Some(game), Some(frame)) if !preview => {
                    let routes =
                        frame.data.destination.is_none() && context.content.map.listen_for_routes();
                    (frame.route_id, inventory_open) =
                        RouteScan::poll(&mut session.route, game, routes).await;
                }
                _ => session.route = None,
            }
        }
        let was_open = controller.opened();
        controller.update(
            app,
            &context,
            frame.is_some() && !preview,
            itemfab_focused,
            visible.as_ref(),
            window,
        )?;
        if controller.opened() != was_open {
            // The window manager applies show/hide and the request to return
            // focus asynchronously. Scanning immediately can see no foreground
            // window in between, dropping the stream and both shortcuts.
            next_scan = Instant::now() + Duration::from_millis(100);
        }
        // An explicit edit from ItemFab remains available without credentials.
        // Keep the sample only for the lifetime of that interaction.
        preview |= controller.manual() && frame.is_none();
        // Preview temporarily replaces the image, never the active connection.
        if preview && !rejected {
            frame = None;
            menu = false;
            if let Some(game) = &visible {
                area = Some((game.bounds, true));
            } else if let Some(main) = app.get_webview_window("main") {
                area = main
                    .current_monitor()?
                    .map(|m| (screens::bounds(&m), false));
            }
        } else if !controller.opened() && itemfab_focused && editing && context.hide_in_editor {
            // Unchecking the mirror hides the panel only while the dialog is open.
            area = None;
        }
        // Freeze the automatic state during F8. The editor's own visible
        // pointer is never a game UI signal. Keep an existing tab clickable.
        let playing = !itemfab_focused && !controller.manual() && frame.is_some() && !preview;
        if !controller.opened() {
            controller.fold.poll(
                visible.as_ref().filter(|_| playing).map(|game| game.bounds),
                context.content.options.interaction_key,
                inventory_open,
            );
        }
        let folded = playing && controller.fold.folded();
        let mut dock = None;
        let mut motion = None;
        let now = Instant::now();
        if !playing || previous.is_none() {
            motion_until = None;
        } else if previous
            .as_ref()
            .is_some_and(|p| p.frame.is_some() && p.dock.is_some() != folded)
        {
            // Reserve a little extra time for the compositor after the 260 ms animation.
            motion_until = Some(now + Duration::from_millis(320));
        } else if motion_until.is_some_and(|until| now >= until) {
            motion_until = None;
        }
        let ready = state.ready.load(Ordering::Relaxed);
        if ready == 0 && created.elapsed() > Duration::from_secs(8) {
            let _ = window.destroy();
            status(app, Status::Failed);
            return Ok(());
        }
        let mut layout = None;
        let auto = area.or_else(|| visible.as_ref().map(|g| (g.bounds, true)));
        if auto.is_some() {
            // Refresh independently of dragging and of editor visibility. Once
            // unplugged, a display can reappear with a different scale or mode.
            if Instant::now() >= next_monitors || last_selection != context.monitor {
                if let Ok(current) = screens::available(window) {
                    screens = current;
                }
                next_monitors = Instant::now() + Duration::from_millis(600);
                last_selection.clone_from(&context.monitor);
            }
            let measured = *crate::lock_unpoisoned(&state.measured);
            if let Some((bounds, viewport)) =
                screens::resolve(&screens, context.monitor.as_deref(), auto, measured)
            {
                if previous_viewport.as_ref() != Some(&viewport) {
                    let _ = app.emit_to("main", "quest-viewport", &viewport);
                    previous_viewport = Some(viewport.clone());
                }
                if ready > 0 && area.is_some() {
                    let mut origin = viewport.placement(bounds, context.corner, context.position);
                    let hud = Bounds {
                        x: origin.x,
                        y: origin.y,
                        width: viewport.hud_width,
                        height: viewport.hud_height,
                    };
                    let available =
                        controller.render(app, &context, bounds, hud, viewport.scale)?;
                    if let Some(available) = available.or(folded.then_some(bounds)) {
                        let mut viewport = viewport;
                        viewport.fit_readout(&mut origin, available);
                        if folded || motion_until.is_some() {
                            let cards = Bounds {
                                x: origin.x,
                                y: origin.y,
                                width: viewport.hud_width,
                                height: viewport.hud_height,
                            };
                            let edge = fold::dock(
                                &mut viewport,
                                &mut origin,
                                bounds,
                                context.corner,
                                context.position,
                                state.card_count.load(Ordering::Relaxed),
                            );
                            dock = folded.then_some(edge);
                            if motion_until.is_some() {
                                let tab = Bounds {
                                    x: origin.x,
                                    y: origin.y,
                                    width: viewport.hud_width,
                                    height: viewport.hud_height,
                                };
                                let (surface, offsets) =
                                    fold::transition(cards, tab, edge, viewport.scale);
                                origin = tauri::PhysicalPosition::new(surface.x, surface.y);
                                viewport.hud_width = surface.width;
                                viewport.hud_height = surface.height;
                                motion = Some(offsets);
                            }
                        }
                        layout = Some((origin, available, viewport));
                    }
                }
            }
        } else {
            previous_viewport = None;
        }
        if let Some((origin, bounds, viewport)) = layout {
            let editor_id = controller.interaction_id();
            if interactive != Some(editor_id.is_some()) {
                set_interaction(window, editor_id.is_some()).await?;
                interactive = Some(editor_id.is_some());
                previous_layout = None;
                previous = None;
            }
            let size = tauri::PhysicalSize::new(viewport.hud_width, viewport.hud_height);
            if previous_layout.map(|(p, _)| p) != Some(origin) {
                window.set_position(origin)?;
            }
            if previous_layout.map(|(_, s)| s) != Some(size) {
                window.set_size(size)?;
            }
            previous_layout = Some((origin, size));
            // The input-transparent panel can obscure controls in a single-screen
            // setup. Fade it under the cursor only while ItemFab has focus.
            let reveal_controls = !controller.opened()
                && itemfab_focused
                && app.cursor_position().is_ok_and(|cursor| {
                    let x = cursor.x - f64::from(origin.x);
                    let y = cursor.y - f64::from(origin.y);
                    (0.0..f64::from(size.width)).contains(&x)
                        && (0.0..f64::from(size.height)).contains(&y)
                });
            let display = Display {
                context: context.content,
                reveal_controls,
                editor_id,
                shortcut_unavailable: controller.unavailable() || controller.fold_unavailable(),
                dock,
                motion,
                max_width: (f64::from(bounds.width) / viewport.scale).floor() as u32,
                screen_width: (f64::from(viewport.width) / viewport.scale).floor() as u32,
                max_height: (f64::from(bounds.height) / viewport.scale).floor() as u32,
                preview,
                menu,
                frame,
            };
            if ready != previous_ready || previous.as_ref() != Some(&display) {
                window.emit_to(WINDOW, "quest-display", &display)?;
                if previous.is_none() {
                    window.show()?;
                }
                previous = Some(display);
                previous_ready = ready;
            }
        } else if previous.take().is_some() {
            window.hide()?;
            window.emit_to(WINDOW, "quest-display", ())?;
            previous_layout = None;
        }
        if rejected || (secret.is_none() && !preview) {
            return Ok(());
        }
        let delay = if preview {
            Duration::from_millis(150)
        } else {
            next_scan.saturating_duration_since(Instant::now())
        };
        let delay = motion_until.map_or(delay, |until| {
            delay.min(until.saturating_duration_since(Instant::now()))
        });
        let _ = tokio::time::timeout(delay, state.changed.notified()).await;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use screens::overlap;
    const AREA: Bounds = Bounds {
        x: -1920,
        y: 40,
        width: 1920,
        height: 1080,
    };

    #[test]
    fn readout_never_accepts_full_notes_or_out_of_range_progress() {
        let mut value = serde_json::json!({
            "kind":"note","quantity":1,"title":"Trip","task":"Visit outpost",
            "sources":false,"percent":100,"needs":[],"done":false
        });
        let parse = |v| serde_json::from_value::<super::PlannerSummary>(v);
        assert!(parse(value.clone()).unwrap().valid());
        value["percent"] = serde_json::json!(101);
        assert!(!parse(value.clone()).unwrap().valid());
        value["percent"] = serde_json::json!(0);
        value["body"] = serde_json::json!("unselected lines");
        assert!(parse(value).is_err());
    }

    #[test]
    fn status_reports_only_connection_state_and_optional_debug_presence() {
        let live = StatusReport {
            status: Status::Active,
            debug_info: Some(true),
        };
        assert_eq!(
            serde_json::to_value(live).unwrap(),
            serde_json::json!({"status":"active","debugInfo":true})
        );
        assert_ne!(
            live,
            StatusReport {
                debug_info: Some(false),
                ..live
            }
        );
        assert_eq!(
            serde_json::to_value(StatusReport::default()).unwrap(),
            serde_json::json!({"status":"off","debugInfo":null})
        );
    }

    #[test]
    fn spanning_game_prefers_the_screen_covering_more_physical_pixels() {
        let second = Bounds {
            x: 0,
            y: 0,
            width: 3840,
            height: 2160,
        };
        let game = Bounds {
            x: -380,
            y: 0,
            width: 1600,
            height: 900,
        };
        assert_eq!(overlap(AREA, game), 380 * 860);
        assert!(overlap(second, game) > overlap(AREA, game));
        assert_eq!(overlap(AREA, second), 0);
    }

    #[test]
    fn both_corners_respect_negative_monitor_origin_and_dpi() {
        let view = Viewport::new(AREA, 1.5, Some((360, 490)), true);
        assert_eq!(
            view.placement(AREA, Corner::Right, None),
            tauri::PhysicalPosition::new(-576, 172)
        );
        assert_eq!(
            view.placement(AREA, Corner::Left, None),
            tauri::PhysicalPosition::new(-1884, 172)
        );
    }

    #[test]
    fn drag_scales_to_available_space_and_does_not_depend_on_corner() {
        let pos = Some(Position { x: 0.75, y: 0.4 });
        let view = Viewport::new(AREA, 1.25, Some((360, 400)), true);
        for corner in [Corner::Left, Corner::Right] {
            assert_eq!(
                view.placement(AREA, corner, pos),
                tauri::PhysicalPosition::new(-817, 272)
            );
        }
        let taller = Viewport::new(AREA, 1.25, Some((700, 800)), true);
        assert_eq!(
            taller.placement(AREA, Corner::Left, pos),
            tauri::PhysicalPosition::new(-1136, 72)
        );
    }

    #[test]
    fn readout_clamps_only_the_temporary_layout_on_both_sides() {
        let view = Viewport::new(AREA, 1.5, Some((1040, 400)), true);
        let original = view.placement(AREA, Corner::Right, None);
        let mut origin = original;
        let mut preview = view.clone();
        let right = Bounds {
            x: -576,
            width: 576,
            ..AREA
        };
        preview.fit_readout(&mut origin, right);
        assert_eq!((origin.x, preview.hud_width), (-576, 576));
        assert_eq!((origin.y, preview.hud_height), (original.y, 600));
        let left = Bounds { width: 800, ..AREA };
        preview.fit_readout(&mut origin, left);
        assert_eq!((origin.x, preview.hud_width), (-1696, 576));
        assert_eq!(view.placement(AREA, Corner::Right, None), original);
        assert_eq!(view.hud_width, 1560);
    }

    #[test]
    fn larger_lists_and_invalid_offsets_stay_in_bounds() {
        let pos = Some(Position { x: 1.9, y: -0.1 });
        let view = Viewport::new(AREA, 1., Some((700, 480)), true);
        assert_eq!(
            view.placement(AREA, Corner::Left, pos),
            tauri::PhysicalPosition::new(-700, 40)
        );
        let full = Viewport::new(AREA, 2., Some((1040, 650)), true);
        assert_eq!((full.hud_width, full.hud_height), (1920, 1080));
        assert_eq!(
            full.placement(AREA, Corner::Right, pos),
            tauri::PhysicalPosition::new(-1920, 40)
        );
    }
}
