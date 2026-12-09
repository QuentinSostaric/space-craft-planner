# Design parity with the review canvases (2026-12-09)

Second pass on the two review canvases (general review and operation pages):
what each mockup showed and was still missing from `main` after PR #115–#117.

## Shell
- One trail, `Item Fabricator / section / page`, registered by each page through
  `useBreadcrumb` (`services/breadcrumb.ts`). Section labels are the page titles;
  the parent segment is the way back (second trails and "Back to…" buttons removed).
  A page can add a note at the right of the trail (local simulation, data build).
- Page eyebrows removed.
- Header: channel and version in one chip (`LIVE 4.10.x ▾`) whose panel lists LIVE
  and each PTU dataset; preferences open from an icon button.

## Item page
- KPI tiles with neutral icons; colour is kept for the chance meter.
- Section tabs at every width (sticky).
- Simulator rows: material line with minimum, multiplier and optimal range; the
  optimal range is drawn on the track, a value bubble shows while dragging, the
  field is compact on the right. No Value/Min columns.
- Panels are neutral (no coloured tick).

## Blueprints
- Compact cards (5 columns at 1500 px) that open the item as a whole; footer with
  Simulate and icon actions: favourite, owned, compare (joins the comparison tray
  at the 500 baseline, loading the recipe first when needed).
- Toolbar: search, All/Owned/Favourites/Obtainable, Filters (count). Other
  filters in a side sheet (`FilterSheet`) grouped Item / Materials / Missions, with
  removable chips. Full-label category row. Library stats beside the title
  (`HeaderStats`, count-up), sort and Cards/Register beside the result count.

## Contracts and contract detail
- One-line toolbar (search, legality, Filters); sortable table grouped by
  employer (folding groups).
- Detail: one title, definition grid (employer, jurisdiction, payout, locations,
  standing requirements with readable scopes, chance, tracks, notes), no empty
  illustration frame. Difficulty labels get accents and German names.

## Resources, planner, account, changelog
- Resources: family segments (when the dataset has families), filters sheet,
  rows with family and capitalised systems, preview tabs Sources / Uses / Missions.
- Planner: stats, Queue / Materials / Tasks tabs, queue rows (handle, Done box
  kept on the device, quality badge, stepper, edit, remove with undo), session
  notes with one dashed empty state.
- Account: identity card as header (verified RSI handle, Synced), formal register
  for pending requests, localised schematics instead of English screenshots.
- Changelog: title and subtitle from the selected datasets, status segments with
  counts, Filters sheet, rows that expand to before/after cards. Privacy shows the
  current consent choice.

## Operation pages
- Motif band per operation, accent on the last word of the title, data build in
  the trail note.
- Vertical walkthroughs (shaft, dossier, cards) beside the objective; picture on
  top of the objective card, Level/Phase/Step label, Reset next to Complete.
- Access, preparation and numbered group advice in one row; the reputation
  calculator folds behind "Calculate my reputation route".
- Contracts with fee and blueprint count; pager "Previous operation · name";
  a missing picture shows the operation's motif and place.

## Not carried over
- Bespoke per-operation artwork of the boards (falling stamp, pivoting dishes,
  widening Jumptown halves, armour matrix by variant) stays for a later pass: the
  shared structure above applies to all seven operations.
