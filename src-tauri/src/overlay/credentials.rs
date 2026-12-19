//! HUD credentials are independent of ItemFab account login. Never persist a
//! passphrase outside the OS keyring or send a stored one to either webview.
use crate::{telemetry, DesktopCredentialStore};
use std::sync::Arc;
use zeroize::Zeroizing;

pub(super) type Secret = Arc<Zeroizing<String>>;
type Result<T> = std::result::Result<T, &'static str>;

#[derive(Clone, Default)]
pub(super) enum Cache {
    #[default]
    Empty,
    Ready(Secret),
    Rejected,
}

impl Cache {
    // Saving a session must never silently retrieve an older keyring entry.
    pub(super) fn current(&self) -> Result<Secret> {
        match self {
            Self::Ready(secret) => Ok(Arc::clone(secret)),
            Self::Rejected => Err("invalid"),
            Self::Empty => Err("missing"),
        }
    }

    pub(super) async fn resume(self) -> Result<Secret> {
        if matches!(self, Self::Empty) {
            in_keyring(|| read(&entry()?)).await
        } else {
            self.current()
        }
    }

    pub(super) fn pause(&mut self) {
        // An explicit stop after rejection allows a subsequent manual retry
        // from the keyring, never from the previously rejected memory cache.
        if matches!(self, Self::Rejected) {
            *self = Self::Empty;
        }
    }
}

pub(super) fn validate(value: Zeroizing<String>) -> Result<Secret> {
    if !telemetry::valid_passphrase(&value) {
        return Err("invalid");
    }
    Ok(Arc::new(value))
}

fn entry() -> Result<keyring::Entry> {
    // Unit tests inject fake stores, and must never access the user's entry.
    #[cfg(test)]
    {
        Err("keyring")
    }
    #[cfg(not(test))]
    keyring::Entry::new(crate::KEYRING_SERVICE, "game-telemetry").map_err(|_| "keyring")
}

fn read(store: &impl DesktopCredentialStore) -> Result<Secret> {
    let value = store.get_password().map_err(|err| match err {
        keyring::Error::NoEntry => "missing",
        _ => "keyring",
    })?;
    validate(Zeroizing::new(value))
}

fn save_verified<S: DesktopCredentialStore>(
    open: impl Fn() -> Result<S>,
    value: &str,
) -> Result<()> {
    open()?.set_password(value).map_err(|_| "keyring")?;
    // Reopen the entry just as on the next launch. Treat any read-back failure
    // (including NoEntry) as a failed save, not a confirmed missing credential.
    let stored = Zeroizing::new(open()?.get_password().map_err(|_| "keyring")?);
    if stored.as_str() != value {
        return Err("keyring");
    }
    Ok(())
}

fn delete(store: &impl DesktopCredentialStore) -> Result<()> {
    match store.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(_) => Err("keyring"),
    }
}

// Secret Service may ask the user to unlock the keyring. Do not block a
// runtime worker while that prompt is outstanding.
async fn in_keyring<T: Send + 'static>(
    operation: impl FnOnce() -> Result<T> + Send + 'static,
) -> Result<T> {
    tauri::async_runtime::spawn_blocking(operation)
        .await
        .map_err(|_| "keyring")?
}

pub(super) async fn save(secret: Secret) -> Result<()> {
    in_keyring(move || save_verified(entry, &secret)).await
}

pub(super) async fn forget() -> Result<()> {
    in_keyring(|| delete(&entry()?)).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::{Cell, RefCell};
    use std::rc::Rc;

    #[derive(Clone, Default)]
    struct Fake {
        saved: Rc<RefCell<Option<String>>>,
        locked: bool,
    }

    impl DesktopCredentialStore for Fake {
        fn set_password(&self, value: &str) -> keyring::Result<()> {
            if self.locked {
                return Err(keyring::Error::NoDefaultStore);
            }
            self.saved.replace(Some(value.to_string()));
            Ok(())
        }

        fn get_password(&self) -> keyring::Result<String> {
            if self.locked {
                return Err(keyring::Error::NoDefaultStore);
            }
            self.saved.borrow().clone().ok_or(keyring::Error::NoEntry)
        }

        fn delete_credential(&self) -> keyring::Result<()> {
            if self.locked {
                return Err(keyring::Error::NoDefaultStore);
            }
            self.saved.take().map(|_| ()).ok_or(keyring::Error::NoEntry)
        }
    }

    #[test]
    fn verifies_via_reopened_entry_and_forgets_only_on_request() {
        let store = Fake::default();
        let opens = Cell::new(0);
        let open = || {
            opens.set(opens.get() + 1);
            Ok(store.clone())
        };
        save_verified(open, "fixture").unwrap();
        assert_eq!(opens.get(), 2);
        let mut cache = Cache::Ready(read(&store).unwrap());
        cache.pause();
        assert_eq!(read(&store).unwrap().as_str(), "fixture");
        delete(&store).unwrap();
        delete(&store).unwrap();
        assert!(matches!(read(&store), Err("missing")));
    }

    #[test]
    fn never_confirms_a_missing_stale_or_unreadable_write() {
        let locked = Fake {
            locked: true,
            ..Default::default()
        };
        let stale = Fake::default();
        stale.set_password("old-value").unwrap();
        for other in [Fake::default(), stale, locked.clone()] {
            let first = Cell::new(true);
            let open = || {
                Ok(if first.replace(false) {
                    Fake::default()
                } else {
                    other.clone()
                })
            };
            assert_eq!(save_verified(open, "new-value"), Err("keyring"));
        }
        assert_eq!(
            save_verified(|| Ok(locked.clone()), "fixture"),
            Err("keyring")
        );
        assert!(matches!(read(&locked), Err("keyring")));
        assert_eq!(delete(&locked), Err("keyring"));
    }

    #[test]
    fn session_only_resume_uses_the_same_secret_without_keyring_access() {
        let value = validate(Zeroizing::new("fixture".to_string())).unwrap();
        let mut cache = Cache::Ready(Arc::clone(&value));
        cache.pause();
        let resumed = tauri::async_runtime::block_on(cache.resume()).unwrap();
        assert!(Arc::ptr_eq(&value, &resumed));
    }

    #[test]
    fn save_uses_only_the_current_session_and_never_implicitly_resumes() {
        assert!(matches!(Cache::Empty.current(), Err("missing")));
        assert!(matches!(Cache::Rejected.current(), Err("invalid")));
        let cache = Cache::Ready(validate(Zeroizing::new("fixture".to_string())).unwrap());
        let store = Fake::default();
        save_verified(|| Ok(store.clone()), &cache.current().unwrap()).unwrap();
        assert_eq!(read(&store).unwrap().as_str(), "fixture");
        assert!(matches!(cache, Cache::Ready(_)));
    }

    #[test]
    fn invalid_or_rejected_passphrases_are_not_replayed() {
        let store = Fake::default();
        store.set_password("bad\nvalue").unwrap();
        assert!(matches!(read(&store), Err("invalid")));
        let mut cache = Cache::Rejected;
        assert!(matches!(
            tauri::async_runtime::block_on(cache.clone().resume()),
            Err("invalid")
        ));
        cache.pause();
        assert!(matches!(cache, Cache::Empty));
    }
}
