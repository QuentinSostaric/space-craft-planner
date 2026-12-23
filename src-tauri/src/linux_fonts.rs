use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};

const FONTCONFIG: &str = include_str!("linux-fonts.conf");

/// Must run before GTK/WebKit or any worker threads are initialized.
pub fn configure() {
    // Keep explicit font configuration supplied by the user or a launcher.
    if std::env::var_os("FONTCONFIG_FILE").is_some() {
        return;
    }

    let cache = std::env::var_os("XDG_CACHE_HOME")
        .filter(|path| !path.is_empty())
        .map(PathBuf::from)
        .filter(|path| path.is_absolute())
        .or_else(|| std::env::var_os("HOME").map(|home| PathBuf::from(home).join(".cache")));
    let Some(cache) = cache else {
        return;
    };
    let directory = cache.join("space.itemfab.desktop/fontconfig");
    match install_config(&directory) {
        Ok(config) => std::env::set_var("FONTCONFIG_FILE", config),
        Err(error) => eprintln!("Could not configure Linux font compatibility: {error}"),
    }
}

fn install_config(directory: &Path) -> io::Result<PathBuf> {
    let config = directory.join("fonts.conf");

    // Chromium can share cached WOFF placeholders without a font family. WebKit's
    // Skia font enumeration loops forever on these (WebKit bug 325185). Filter
    // only installed WOFF wrappers; web fonts and system font settings still work.
    fs::create_dir_all(directory)?;
    if fs::symlink_metadata(&config)
        .is_ok_and(|m| m.is_file() && m.len() == FONTCONFIG.len() as u64)
        && fs::read_to_string(&config).is_ok_and(|s| s == FONTCONFIG)
    {
        return Ok(config);
    }

    // Create exclusively in the same directory, then atomically replace the old entry.
    let mut temporary = tempfile::NamedTempFile::new_in(directory)?;
    temporary.write_all(FONTCONFIG.as_bytes())?;
    temporary.persist(&config)?;
    Ok(config)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::os::unix::fs::{symlink, MetadataExt};

    #[test]
    fn config_installation_leaves_preexisting_symlink_targets_untouched() {
        let cache = tempfile::tempdir().unwrap();
        let directory = cache.path().join("fontconfig");
        fs::create_dir(&directory).unwrap();
        let unrelated = cache.path().join("unrelated");
        fs::write(&unrelated, "unchanged").unwrap();
        let old_temp = directory.join(format!("fonts-{}.conf", std::process::id()));
        symlink(&unrelated, &old_temp).unwrap();
        symlink(&unrelated, directory.join("fonts.conf")).unwrap();

        let config = install_config(&directory).unwrap();
        assert_eq!(fs::read_to_string(unrelated).unwrap(), "unchanged");
        assert!(old_temp.is_symlink());
        assert!(!config.is_symlink());
        assert_eq!(fs::read_to_string(&config).unwrap(), FONTCONFIG);

        let inode = config.metadata().unwrap().ino();
        let current = install_config(&directory).unwrap();
        assert_eq!(current.metadata().unwrap().ino(), inode);
    }
}
