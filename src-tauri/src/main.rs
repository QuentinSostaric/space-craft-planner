#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

#[cfg(target_os = "linux")]
mod linux_fonts;

fn main() {
    #[cfg(target_os = "linux")]
    {
        // A Wayland toplevel cannot follow a Wine window's global coordinates.
        // Match Wine's XWayland display, respecting an explicit GDK preference.
        if std::env::var_os("WAYLAND_DISPLAY").is_some()
            && std::env::var_os("DISPLAY").is_some()
            && std::env::var_os("GDK_BACKEND").is_none()
        {
            std::env::set_var("GDK_BACKEND", "x11,wayland");
        }
        linux_fonts::configure();
    }

    item_fabricator_lib::run();
}
