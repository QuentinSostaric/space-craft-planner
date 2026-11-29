# Desktop session persistence — manual test handoff

This branch is for testing only. Do not merge or publish a release based on this handoff. The original frozen code is `185c0e1f225a3c33283a0f124f3e9b548ecdd9ac`; this branch also carries the subsequent dependency-fix commit `949738b02f2517fce792459d38de8ae7792b38b7`. Two other historical follow-up commits, `bd07e143` and `c5c3fa1`, are not included in this handoff. The historical full browser suite at the frozen revision did not pass; its results do not qualify this branch for release.

## Prepare on native Windows and Linux

1. Check out `test/desktop-auth-nov2026` and record `git rev-parse HEAD`. Install the Node version indicated by `.nvmrc`, Rust and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for the operating system. Use a disposable OS user or VM with an isolated keyring / Credential Manager; do not install over your everyday profile.
2. Run `npm ci` from the repository root. For a native development run, use `npm run desktop:dev`. For a local packaged build, use `npm run desktop:build`; the bundle is under `src-tauri/target/release/bundle/`. A local package is not a signed public release.
3. Use a non-production backend and a test OAuth identity registered for that backend; confirm the application actually points at it before signing in. Never copy credentials or session files from production. If the isolated backend or callback is unavailable, record the OAuth cases as blocked.

## Record the following on each operating system

- Sign in through the native application using the test account. Fully quit, ensure the process has exited, reopen, and confirm the server still recognises the session. Check that aborting the browser sign-in leaves the application in a coherent state.
- Sign out, fully quit, and reopen. Confirm the account remains signed out. Repeat sign-out with the test backend temporarily unavailable, restore it, and verify that the previous native session does not return after a restart. Record the behaviour you actually see, including any displayed failure.
- In the disposable profile, verify that native credential storage and any application fallback files are restricted to the test user (Windows DACL / Linux permissions); record permissions only, never file contents, keyring entries, tokens, or cookies.
- In a snapshot of that test profile, try upgrading from the reference build and rolling back again. Verify both sign-in persistence and sign-out after each transition; record the two build SHAs, OS and pass/fail. A failure is a release blocker, not a reason to change the live OAuth environment.

For any discrepancy, record the SHA, OS version, test step, expected vs observed result and a redacted screenshot or log excerpt. Do not attach raw browser exports, credentials, or a home-directory dump.
