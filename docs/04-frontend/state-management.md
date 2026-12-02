# State management

Page variables/DOM hold filters, selected tabs, loading, lesson state and assistant visibility. Persisted identity/progress comes from APIs. No global state framework, router store or offline synchronization exists.

Access tokens live in the api.js closure. localStorage holds logout events and per-user assistant conversation IDs, not passwords/JWTs. IDs are convenience pointers and history endpoints still check ownership. A same-tab shared promise prevents simultaneous refresh rotation there; separate tabs are not globally serialized.

A local animation/answer selection is not persisted completion. Wait for successful server responses before treating XP or completion as authoritative. Preserve context and expose retry where page implementations support it.

## Welcome tour

`welcome-tour.js` runs the guided tour using the real page elements listed in
`welcome-tour-steps.js`. Add a step with a route, a stable selector and matching
EN/UK title and description keys. Targets that fail to appear within the wait
limit are skipped. The lesson and vocabulary players use their existing views
when the tour visits, without starting a lesson or saving a test draft.

Guests store their landing tour in `localStorage`. Signed-in learners use
`welcomeTour` on their profile, with a per-account local fallback for unsynced
changes. A same-tab `sessionStorage` handoff and a history marker on the active
page allow the current step to resume on reload. A fresh sign-in does not open
an already offered, interrupted, skipped or completed tour. Tutorial in the
desktop and mobile sidebar and Restart Tutorial in Settings both start at step one.

[Section index](README.md) · [Documentation home](../README.md)
