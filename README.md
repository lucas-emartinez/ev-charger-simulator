# EV Charger Simulator

## What it is

A desktop app (Electron + React) that simulates one or more EV chargers speaking OCPP 1.6,
2.0.1 and 2.1 to a CSMS (the central system). Use it to test a CSMS without hardware: boot,
authorization, charging sessions, meter values, charging profiles, firmware, certificates and
security profiles 1 to 3.

`harness/` also holds a headless conformance harness that runs the `TC_*_CSMS` test cases against
your CSMS (see [harness/README.md](harness/README.md)). It needs a test CSMS of your own: the
harness reads its description from `.runtime/env.json` and performs operator actions through a
REST API; the "Using your own CSMS" section of that README lists what your CSMS has to expose and
how to configure it (`HARNESS_CSMS_BIN`, `HARNESS_CSMS_DIR`, `csms.env.json`, in git-ignored
`.env`/`.env.local` files). The official OCA scripts are not included (see
[harness/CASE_SOURCES.md](harness/CASE_SOURCES.md)).

## Install and run

Requirements: [Bun](https://bun.sh) and Node.js 22.18 or later.

```bash
bun install
bun run dev          # start the simulator in development mode
bun run build        # production build in out/
bun run test         # unit tests
bun run typecheck
```

## Configure a charger (no real credentials)

1. Open the simulator and add a charger tab.
2. In the charger settings fill in:
   - **CSMS URL**: the WebSocket URL of your test CSMS, for example `ws://127.0.0.1:9000/`.
     The simulator appends the charger ID. Do not put a user or password in the URL: it is
     rejected.
   - **Charge Point ID**: a test ID, for example `SIM-001`.
   - **OCPP version** and **security profile** (1: ws + Basic Auth, 2: wss + Basic Auth,
     3: wss + client certificate).
   - **Basic Auth user / password**: the ones your test CSMS assigned to that charger.
3. Connect.

Always use a test CSMS and test chargers. Do not put real charger credentials in screenshots,
issues or files you share.

How credentials are protected:

- The Basic Auth password and the keys the CSMS sends (AuthorizationKey, BasicAuthPassword) are
  stored encrypted with the OS keyring (Electron `safeStorage`) when it is available.
- The message console masks passwords, AuthorizationKey/BasicAuthPassword values, tokens,
  Authorization headers and PEM blocks (`src/shared/redact.ts`).
- Saving or exporting a charger config leaves the password out.

## License

MIT license: see [LICENSE](LICENSE).
