# Q-004 W10 protected `server.js` lease request

No edit is made in this candidate.

Current inspected source blob: `backend/server.js` blob `ca66973cb4a84e35ec1bf4d424e590da0b82a83a`.

Requested exact region: the legacy worker availability handler around lines 28579–28604 in the published W10 baseline (`PUT /api/worker/works/availability`), plus its table definition around lines 13659–13668. The legacy writer closes/inserts `works_worker_availability_events` but does not read or increment W10 `status_version`.

Requested owner decision: release only this exact region to Codex Main, or explicitly fence/disable the legacy route. The correction must either use the same server-authoritative version/CAS protocol and record a resulting version, or fail closed while the W10 route is active. No other `server.js` lines are requested. A new base SHA/blob must be supplied if the protected file changes before implementation.

This is a lease/design request only. No protected-file source change, runtime test, migration or merge is authorized by this artifact.
