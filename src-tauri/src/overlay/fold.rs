//! Folding is temporary. Neither the saved anchor nor the full HUD measurement
//! is replaced by the dimensions of the tab.
use super::{pointer::Sample, Bounds, Corner, Viewport};
use serde::Serialize;
use std::time::{Duration, Instant};
use tauri::PhysicalPosition;

#[derive(Clone, Copy, PartialEq, Debug, Serialize)]
#[serde(rename_all = "lowercase")]
pub(super) enum Edge {
    Left,
    Right,
    Top,
    Bottom,
}

pub(super) fn dock(
    view: &mut Viewport,
    origin: &mut PhysicalPosition<i32>,
    area: Bounds,
    corner: Corner,
    custom: Option<super::Position>,
    cards: u8,
) -> Edge {
    // Use the relative placement, independent of how many lines are currently
    // displayed. A tall list touching both vertical limits must not switch sides.
    let edge = if let Some(pos) = custom {
        let x = pos.x.clamp(0., 1.);
        let y = pos.y.clamp(0., 1.);
        if x.min(1. - x) * f64::from(area.width) <= y.min(1. - y) * f64::from(area.height) {
            if x < 0.5 {
                Edge::Left
            } else {
                Edge::Right
            }
        } else if y < 0.5 {
            Edge::Top
        } else {
            Edge::Bottom
        }
    } else if corner == Corner::Right {
        Edge::Right
    } else {
        Edge::Left
    };
    let vertical = matches!(edge, Edge::Left | Edge::Right);
    // One 18 px glyph per card, with room for a direction chevron.
    let length = 24. + 22. * f64::from(cards.clamp(1, 3));
    let (w, h) = if vertical {
        (28., length)
    } else {
        (length, 28.)
    };
    view.hud_width = ((w * view.scale).round() as u32).clamp(1, area.width);
    view.hud_height = ((h * view.scale).round() as u32).clamp(1, area.height);
    *origin = view.placement(area, corner, custom);
    match edge {
        Edge::Left => origin.x = area.x,
        Edge::Right => origin.x = area.x + (area.width - view.hud_width) as i32,
        Edge::Top => origin.y = area.y,
        Edge::Bottom => origin.y = area.y + (area.height - view.hud_height) as i32,
    }
    edge
}

// Cover both endpoints only during the CSS transition. Outside it the
// native hit region is exactly the readout or the tab, never their union.
#[derive(Clone, Copy, PartialEq, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct Motion {
    edge: Edge,
    cards_x: f64,
    cards_y: f64,
    tab_x: f64,
    tab_y: f64,
    tab_width: f64,
    tab_height: f64,
}

pub(super) fn transition(cards: Bounds, tab: Bounds, edge: Edge, scale: f64) -> (Bounds, Motion) {
    let x = cards.x.min(tab.x);
    let y = cards.y.min(tab.y);
    let width = ((cards.x - x) as u32 + cards.width).max((tab.x - x) as u32 + tab.width);
    let height = ((cards.y - y) as u32 + cards.height).max((tab.y - y) as u32 + tab.height);
    let motion = Motion {
        edge,
        cards_x: f64::from(cards.x - x) / scale,
        cards_y: f64::from(cards.y - y) / scale,
        tab_x: f64::from(tab.x - x) / scale,
        tab_y: f64::from(tab.y - y) / scale,
        tab_width: f64::from(tab.width) / scale,
        tab_height: f64::from(tab.height) / scale,
    };
    (
        Bounds {
            x,
            y,
            width,
            height,
        },
        motion,
    )
}

#[derive(Default)]
pub(super) struct Fold {
    manual: bool,
    cursor: Cursor,
    next_sample: Option<Instant>,
}

#[derive(Default)]
struct Cursor {
    hidden: bool,
    armed: bool,
    folded: bool,
    free_since: Option<Instant>,
    entering: bool,
}

impl Cursor {
    fn can_fold(&self) -> bool {
        (self.armed || self.entering) && !self.folded
    }

    fn observe(&mut self, sample: Option<Sample>, now: Instant) {
        match sample {
            None => *self = Self::default(),
            Some(Sample::Hidden) => {
                self.free_since = None;
                // Require two consecutive hidden samples before arming or
                // restoring. A brief cursor flicker must not undock a menu.
                if self.hidden {
                    self.armed = true;
                    self.entering = false;
                    self.folded = false;
                }
                self.hidden = true;
            }
            Some(Sample::Visible) if self.can_fold() => {
                self.hidden = false;
                // A menu opened through Interaction can keep its cursor
                // after release. Count only uninterrupted, unblocked time.
                let since = *self.free_since.get_or_insert(now);
                let delay = if self.entering { 1200 } else { 600 };
                self.folded = now.duration_since(since) >= Duration::from_millis(delay);
            }
            Some(Sample::Blocked | Sample::Visible) => {
                self.hidden = false;
                self.free_since = None;
            }
        }
    }
}

impl Fold {
    pub(super) fn folded(&self) -> bool {
        self.manual || self.cursor.folded
    }

    pub(super) fn toggle(&mut self) {
        if self.folded() {
            self.unfold();
        } else {
            self.manual = true;
        }
    }

    pub(super) fn unfold(&mut self) {
        self.manual = false;
        // An explicit unfold wins until the pointer goes away and returns.
        self.cursor = Cursor::default();
        self.next_sample = Some(Instant::now());
    }

    pub(super) fn poll(&mut self, game: Option<Bounds>, interaction_key: u8, inventory: bool) {
        let Some(bounds) = game.filter(|_| !self.manual) else {
            self.cursor = Cursor::default();
            self.next_sample = None;
            return;
        };
        let now = Instant::now();
        // The player can start tracking or return from Alt-Tab with an
        // interface already open. Do not require a second open/close cycle.
        if self.next_sample.is_none() {
            self.cursor.entering = true;
        }
        if self.next_sample.is_none_or(|next| now >= next) {
            self.next_sample = Some(now + Duration::from_millis(200));
            // Once folded, clicks in the menu must not reopen the HUD.
            let interaction = self.cursor.can_fold().then_some(interaction_key);
            self.cursor
                .observe(super::pointer::sample(bounds, interaction, inventory), now);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::overlay::Position;

    #[test]
    fn docks_by_the_saved_anchor_on_all_four_edges_without_mutating_the_original_size() {
        let area = Bounds {
            x: -1920,
            y: -300,
            width: 1920,
            height: 1080,
        };
        let full = Viewport::new(area, 1.5, Some((800, 900)), false);
        for (x, y, edge) in [
            (0.01, 0.6, Edge::Left),
            (0.96, 0.65, Edge::Right),
            (0.4, 0.01, Edge::Top),
            (0.6, 0.99, Edge::Bottom),
        ] {
            let custom = Some(Position { x, y });
            let mut view = full.clone();
            let mut origin = view.placement(area, Corner::Right, custom);
            assert_eq!(
                dock(&mut view, &mut origin, area, Corner::Right, custom, 3),
                edge
            );
            match edge {
                Edge::Left => assert_eq!(origin.x, -1920),
                Edge::Right => assert_eq!(origin.x, -42),
                Edge::Top => assert_eq!(origin.y, -300),
                Edge::Bottom => assert_eq!(origin.y, 738),
            }
            assert_eq!(view.hud_width * view.hud_height, 42 * 135);
        }
        assert_eq!((full.hud_width, full.hud_height), (1200, 1080));
        for (corner, edge) in [(Corner::Left, Edge::Left), (Corner::Right, Edge::Right)] {
            let mut view = full.clone();
            let mut origin = view.placement(area, corner, None);
            assert_eq!(dock(&mut view, &mut origin, area, corner, None, 1), edge);
        }
    }

    #[test]
    fn transition_covers_both_ends_on_a_scaled_secondary_display() {
        let cards = Bounds {
            x: -660,
            y: -120,
            width: 540,
            height: 900,
        };
        let tab = Bounds {
            x: -42,
            y: 120,
            width: 42,
            height: 102,
        };
        let (window, motion) = transition(cards, tab, Edge::Right, 1.5);
        assert_eq!(
            window,
            Bounds {
                width: 660,
                ..cards
            }
        );
        assert_eq!((motion.cards_x, motion.cards_y), (0., 0.));
        assert_eq!((motion.tab_x, motion.tab_y), (412., 160.));
        assert_eq!((motion.tab_width, motion.tab_height), (28., 68.));
    }

    fn armed() -> (Fold, Instant) {
        let mut state = Fold::default();
        let start = Instant::now();
        for (i, sample) in [
            Sample::Visible,
            Sample::Visible,
            Sample::Hidden,
            Sample::Visible,
            Sample::Hidden,
            Sample::Hidden,
        ]
        .into_iter()
        .enumerate()
        {
            assert!(!state.cursor.can_fold());
            state
                .cursor
                .observe(Some(sample), start + Duration::from_secs(i as u64));
            assert!(!state.folded());
        }
        assert!(state.cursor.can_fold());
        (state, start + Duration::from_secs(6))
    }

    #[test]
    fn a_tab_click_is_idempotent_and_overrides_either_fold_until_a_new_cycle() {
        for manual in [true, false] {
            let (mut state, start) = armed();
            if manual {
                state.toggle();
            } else {
                state.cursor.observe(Some(Sample::Visible), start);
                state
                    .cursor
                    .observe(Some(Sample::Visible), start + Duration::from_secs(2));
            }
            assert!(state.folded());
            state.unfold();
            state.unfold();
            for second in 3..6 {
                state
                    .cursor
                    .observe(Some(Sample::Visible), start + Duration::from_secs(second));
                assert!(!state.folded());
            }
            for second in 6..8 {
                state
                    .cursor
                    .observe(Some(Sample::Hidden), start + Duration::from_secs(second));
            }
            state
                .cursor
                .observe(Some(Sample::Visible), start + Duration::from_secs(8));
            state
                .cursor
                .observe(Some(Sample::Visible), start + Duration::from_secs(9));
            assert!(state.folded());
        }
    }

    #[test]
    fn returning_to_an_already_open_map_requires_a_stable_free_pointer() {
        let start = Instant::now();
        let mut cursor = Cursor {
            entering: true,
            ..Cursor::default()
        };
        cursor.observe(Some(Sample::Blocked), start);
        cursor.observe(Some(Sample::Visible), start + Duration::from_millis(1400));
        cursor.observe(Some(Sample::Visible), start + Duration::from_millis(2400));
        assert!(!cursor.folded);
        cursor.observe(Some(Sample::Visible), start + Duration::from_millis(2600));
        assert!(cursor.folded);
        cursor.observe(Some(Sample::Hidden), start + Duration::from_millis(2800));
        cursor.observe(Some(Sample::Hidden), start + Duration::from_millis(3000));
        assert!(!cursor.folded && !cursor.entering && cursor.armed);
    }

    #[test]
    fn interaction_never_folds_and_a_persistent_menu_waits_for_release() {
        let (mut state, start) = armed();
        let at = |ms| start + Duration::from_millis(ms);
        for ms in [0, 200, 400, 600, 800, 2000, 8000] {
            state.cursor.observe(Some(Sample::Blocked), at(ms));
            assert!(!state.folded());
        }
        state.cursor.observe(Some(Sample::Visible), at(8200));
        state.cursor.observe(Some(Sample::Blocked), at(8600));
        state.cursor.observe(Some(Sample::Visible), at(8800));
        state.cursor.observe(Some(Sample::Visible), at(9399));
        assert!(!state.folded());
        state.cursor.observe(Some(Sample::Visible), at(9400));
        assert!(state.folded());
        assert!(!state.cursor.can_fold());
        state.cursor.observe(Some(Sample::Blocked), at(9600));
        assert!(state.folded());
        state.cursor.observe(Some(Sample::Hidden), at(9800));
        assert!(state.folded());
        state.cursor.observe(Some(Sample::Hidden), at(10000));
        assert!(!state.folded());
        assert!(state.cursor.can_fold());
    }

    #[test]
    fn a_disappearing_cursor_cancels_the_delay_and_unknown_visibility_disarms() {
        let (mut state, start) = armed();
        let at = |ms| start + Duration::from_millis(ms);
        state.cursor.observe(Some(Sample::Visible), at(0));
        state.cursor.observe(Some(Sample::Hidden), at(400));
        state.cursor.observe(Some(Sample::Visible), at(600));
        assert!(!state.folded());
        state.cursor.observe(None, at(800));
        state.cursor.observe(Some(Sample::Visible), at(1000));
        state.cursor.observe(Some(Sample::Visible), at(2000));
        assert!(!state.folded());
        assert!(!state.cursor.can_fold());
    }

    #[test]
    fn leaving_the_game_clears_automatic_folding_and_preserves_manual_choices() {
        let (mut state, start) = armed();
        state.cursor.observe(Some(Sample::Visible), start);
        state
            .cursor
            .observe(Some(Sample::Visible), start + Duration::from_secs(1));
        assert!(state.folded());
        state.poll(None, 70, false);
        assert!(!state.folded());
        assert!(!state.cursor.can_fold());
        state.toggle();
        state.poll(None, 70, false);
        assert!(state.folded());
        state.toggle();
        assert!(!state.folded());
    }

    #[test]
    fn explicit_unfold_suppresses_the_current_menu_until_hidden_again() {
        let (mut state, start) = armed();
        for i in [0, 1] {
            state
                .cursor
                .observe(Some(Sample::Visible), start + Duration::from_secs(i));
        }
        assert!(state.folded());
        state.toggle();
        for i in [2, 3] {
            state
                .cursor
                .observe(Some(Sample::Visible), start + Duration::from_secs(i));
            assert!(!state.folded());
            assert!(!state.cursor.can_fold());
        }
    }
}
