# OCPP conformance harness

A headless charging station that executes the official OCPP 2.0.1 Part 6 test cases
(`TC_*_CSMS`) and the OCPP 1.6 OCTT test cases (`TC_NNN_CSMS`) against a CSMS under test and
reports a verdict per case.

It is the project's own equivalent of the OCA's OCTT, which needs a licence. A PASS here means
"this harness, following the official script, saw the CSMS do what the script requires". It is
not an OCA certification result.

```bash
cd simulator/harness
bun install
cp .env.example .env          # local Postgres/Redis of your dev setup; never real credentials
                              # plus HARNESS_CSMS_BIN / HARNESS_CSMS_DIR (see "Using your own CSMS")
bun run backend:up            # start the test CSMS instances (scripts/backend.ts)
bun run tck                   # run every written case
bun run tck -- --all          # the whole catalog (251 cases; unwritten ones = NOT_IMPLEMENTED)
bun run tck -- --block B --parallel 8
bun run tck -- --id TC_B_01_CSMS --verbose
bun run tck -- --version 16          # OCPP 1.6 cases (cases/16), reports in reports/ocpp16/
bun run test                  # unit tests of the engine (no CSMS needed)
bun run typecheck
```

Runtime: Node >= 22.18 (the `bun run` scripts invoke `node`, which executes the TypeScript
directly). Reports: `reports/<runId>/{summary.md,junit.xml,results.csv,results.json,exchanges/}`.

## Layout

| Path | What |
|---|---|
| `src/ocppj/frame.ts` | OCPP-J framing and RPC error codes (pure) |
| `src/schema/validator.ts` | strict validation against the official JSON Schemas in `schemas/201` and `schemas/16` (ajv; 1.6 provenance in `schemas/16/SOURCE.md`) |
| `src/station/model.ts` | station state: EVSEs, connectors, device model, transactions with seqNo, offline queue, local list, charging profiles, reservations, firmware/log state, certificates, monitors, display messages |
| `src/station/handlers201.ts` | conformant default answer to each of the 40 CSMS-initiated 2.0.1 actions, plus the station-initiated messages that follow |
| `src/station/station.ts` | `StationEngine` (transport reusing `../src/main/websocket/ocpp-client.ts`, RPC, validation, `send`, `expectCall`) and `Station`, the 2.0.1 behaviours |
| `src/station/station16.ts`, `model16.ts`, `handlers16.ts` | the OCPP 1.6 Charge Point: connectors, configuration keys, StartTransaction/StopTransaction/MeterValues, default answers to the 26 CSMS-initiated 1.6 actions (core + Security Whitepaper) |
| `src/versions/index.ts` | protocol adapters (2.0.1 and 1.6; 2.1 plugs in here) |
| `src/dsl/` | `defineCase`, the test context, assertions, verdicts, the Part 6 reusable states; `define16.ts`, `context16.ts`, `states16.ts` for 1.6 |
| `src/csms/` | reference CSMS adapter (`referenceCsms.ts`: operator REST API, station provisioning) and the runtime description (`runtime.ts`) |
| `src/runner/`, `src/cli.ts` | selection, parallel execution, reports |
| `scripts/backend.ts` | migrate, start, seed and stop the reference CSMS instances |
| `tools/gen-catalog.ts` | builds `cases/201/catalog.json` from Part 6 and Part 5; `--show ID` prints a script |
| `tools/new-case.ts` | scaffolds a case file |
| `cases/201/<block>/<TC_ID>.ts` | the cases |
| `cases/201/catalog.json` | all 251 `TC_*_CSMS` with title, block, use cases, Part 5 profile and M/C, source pages |
| `cases/16/<section>/TC_NNN_CSMS.ts`, `cases/16/catalog.json` | the 1.6 cases and the 76 `TC_*_CSMS` of the 1.6 document (`tools/gen-catalog16.ts`) |
| `reports/` | run output (git-ignored; never commit a run, see Secrets below) |

Writing cases: see [AUTHORING.md](AUTHORING.md). The official OCA scripts are not in this
repository: see [CASE_SOURCES.md](CASE_SOURCES.md).

## Using your own CSMS

The harness was built against a reference CSMS that is not part of this repository. Three
pieces describe what it expects; pick the level your CSMS can meet.

1. **Runtime description** (always needed). The runner reads `.runtime/env.json`
   (`RuntimeEnv` in `src/csms/runtime.ts`): per instance (`sp1`, `sp2`, `sp3`, ...) the OCPP
   WebSocket URL, the REST base URL, the CA of the server certificate, the database and Redis
   URLs. `scripts/backend.ts` writes it; if you run your CSMS some other way, write the file
   yourself.
2. **Operator REST API** (`src/csms/referenceCsms.ts`). The "Manual Action" steps of the
   official scripts ("Request the CSMS to ...") are performed through a REST API authenticated
   as an operator: `/api/v1/auth/{register,login}`, `/api/v1/chargers/onboarding/...`,
   `/api/v1/ocpp/{id}/command`, `/api/v1/ocpp/{id}/registration`, `/api/v1/local-auth/{id}/...`,
   `/api/v1/rfid`, `/api/v1/protocol-security/{id}/...`, `/api/v1/smart-charging/...`. Either
   expose those endpoints, or write another class with the same `OperatorApi` surface and use
   it in `src/runner/run.ts`. When an action is missing the case is reported BLOCKED, never
   faked. Two statements of test plumbing go straight to Postgres (`src/csms/psql.ts`): marking
   a test operator's e-mail as verified and assigning security profile 1 to a station.
3. **Launcher** (optional, `scripts/backend.ts`). It starts a CSMS binary per security profile
   with `DATABASE_URL`, `REDIS_URL`, `JWT_SECRET`, `HOST`/`PORT` (REST), `OCPP_HOST`/`OCPP_PORT`,
   `OCPP_TLS_*`, `OCPP_PKI_CONFIG_PATH`, `OCPP_FIRMWARE_*` and `OCPP_OCSP_CONFIG_PATH`, runs
   `<binary> migrate` first, and generates the test PKI under `.runtime/certs`. Configure it in
   `.env` or `.env.local` (both git-ignored):

   | Variable | Meaning |
   |---|---|
   | `HARNESS_CSMS_BIN` | path of the CSMS binary |
   | `HARNESS_CSMS_DIR` | source tree; with `HARNESS_BUILD=1` the launcher runs `HARNESS_CSMS_BUILD_CMD` (default `cargo build`) there and uses `target/debug/$HARNESS_CSMS_BIN_NAME` |
   | `HARNESS_CSMS_ENV_FILE` | JSON object with any other startup variable your CSMS needs (default `csms.env.json`, git-ignored) |
   | `HARNESS_DB_PREFIX` | database name prefix (default `csms_harness`) |
   | `HARNESS_PG_URL`, `HARNESS_REDIS_URL` | local Postgres and Redis (no credentials in the defaults) |
   | `HARNESS_RUST_LOG` | log filter passed as `RUST_LOG` (default `info,tower_http=warn`) |

   The `--variant legacy-auth` instance (`sp2-legacy`) is the reference CSMS started with
   `ENABLE_LEGACY_PLATFORM_PAYMENTS=true`, a flag of that CSMS that authorizes operator RFID
   tokens; other CSMSs can ignore it.

The engine's unit tests (`bun run test`) need no CSMS at all.

## Secrets in logs and reports

Everything the harness writes (exchange logs, `results.*`, `junit.xml`, `summary.md`, `--verbose`
console output) goes through `src/redact.ts`: passwords, AuthorizationKey / BasicAuthPassword
values (ChangeConfiguration, GetConfiguration, SetVariables, GetVariables, NotifyReport), tokens,
Authorization headers, PEM blocks and URL credentials are replaced by `<redacted len=N>`. The
local test CSMS still gets real (random) station passwords; they only stay in memory and in the
git-ignored `.runtime/`. Do not commit anything from `reports/` or `.runtime/`.

## Verdicts

PASS, FAIL (CSMS deviation, with step, expected, received and the message exchange), BLOCKED
(the CSMS lacks the capability or the operator endpoint; says which), NOT_AUTOMATABLE (needs
real PKI, EV or hardware; says what), ERROR (the harness or the case is wrong; never a CSMS
result), NOT_IMPLEMENTED (catalog case without a script).

The CLI exits 1 when any case FAILed or ERRORed.

## Known limits of the engine

- OCPP 2.0.1 and 1.6. 2.1 needs an adapter (its catalog is not in this repo: it comes from your own `HARNESS_TESTCASES_DIR`, see CASE_SOURCES.md). For 1.6,
  all 76 cases are written (AUTHORING.md section 12); the security reusable/memory states of
  1.6 are written inside the cases (not in `states16.ts`) and no Part 5-like M/C data exists for 1.6.
- Security profile 3: the runner provisions the station client certificate for
  `securityProfile: 3` cases (sp3), and `sp2-upgrade` is a second process of the sp2 deployment
  with the client-certificate trust store (profile upgrade, TC_A_19).
- ISO 15118: contract-certificate chains and the Test System OCSP service are generated at run
  time (`src/pki/ocsp.ts`, TC_C_50..52). The launcher opts every PKI pool operator in to
  `trust_station_contract_binding` (OCPP_OCSP_CONFIG_PATH), which the CSMS needs to accept the
  station's local eMAID binding (TC_C_50 reports it as an EXTRA MANUAL ACTION). EXI payloads (`Get15118EVCertificate`, M_26/M_28)
  are not modelled: they need an EV's signed EXI request.
- `GetCompositeSchedule` answers a single-period schedule (lowest applicable limit); it does not
  merge stacked profiles over time.
- The offline queue exists in the model but there is no `goOffline()/flush` helper yet; offline
  scripts (E_12.., queued TransactionEvents) have to be written with `disconnect()`,
  `transactionEvent({ offline: true })` after reconnecting.
- WebSocket ping/pong and `Sec-WebSocket-Protocol` negotiation with several offers are not
  exposed (the reused transport offers exactly one subprotocol).
- Time-based configured values (transaction duration, meter intervals) are shortened to 1 s.
- Part 5 gives Mandatory/Conditional per case from extracted text; 9 rows with a single flag
  where both a CS and a CSMS case exist are marked `columnAmbiguous` in the catalog.
