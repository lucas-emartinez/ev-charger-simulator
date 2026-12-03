# Writing conformance cases

This guide is for whoever writes the remaining `TC_*_CSMS` scripts. Read it once in full; the
rules in section 1 are not negotiable. Sections 1-11 describe OCPP 2.0.1; for OCPP 1.6 read
them too, then section 12.

The harness plays the Charging Station ("Test System" in the official text). The CSMS under
test is the reference CSMS started by `scripts/backend.ts` (or your own, see the README). Source
of truth for every script: OCPP 2.0.1 Edition 4 Part 6, as markdown in
`$HARNESS_SPEC_DIR/OCPP-Specification/201/OCPP-2.0.1_edition4_part6-testcases.md` (not in this
repository; see `CASE_SOURCES.md`).

## 1. Rules

1. **One file per case**: `cases/201/<block>/<TC_ID>.ts`, default-exporting `defineCase`. The
   file name, the `id` and the directory letter must agree (the loader refuses otherwise).
2. **Follow the script literally.** Every numbered step of "Main (Test scenario)" becomes a
   `t.step(n, ...)` or `t.csmsCall({ step: n, ... })` with the official number. Every line
   under "Tool validations" becomes an assertion with the field named as in the document.
3. **Never weaken an assertion to get a PASS.** A FAIL caused by a real CSMS deviation is the
   deliverable. If the CSMS answers `Blocked` where the script says `Accepted`, the case fails.
   Do not add retries, do not accept extra values, do not skip the step.
4. **Do not add assertions the script does not contain**, except the value a "Manual Action"
   explicitly asked for (if the operator requested `OnIdle`, checking `type == OnIdle` is part
   of the step). Anything else is a note (`t.note`), not a verdict.
5. **Never fake a CSMS action.** Operator steps go through `t.csms.*` (real REST API). If no
   endpoint exists the adapter throws `BlockedError` and the verdict is BLOCKED. Do not reach
   into the database to make the CSMS "do" something.
6. **The verdict must be yours to defend.** Run the case, open
   `reports/<run>/exchanges/<TC_ID>.log` and read the exchange before you call it done. Never
   report a verdict you did not see.
7. A case that cannot run headlessly (real PKI chain you cannot build, a real EV, hardware)
   sets `notAutomatable: '<what exactly is needed>'` or calls `t.notAutomatable(...)` at the
   step that needs it. Say precisely what is missing.

## 2. Workflow

```bash
cd simulator/harness
bun install                       # once
bun run backend:status            # is the test CSMS up?  (bun run backend:up if not)

bun run tc TC_G_03_CSMS           # print the official script of a case
bun run new-case TC_G_03_CSMS     # scaffold cases/201/G/TC_G_03_CSMS.ts + print the script
#   ... write the case ...
bun run typecheck
bun run tck -- --id TC_G_03_CSMS --verbose     # run it (the _CSMS suffix is optional)
bun run tck -- --block G                       # run a block
bun run tck -- --all                           # whole catalog; unwritten cases = NOT_IMPLEMENTED
bun run tck:list -- --block G                  # what is written, what is missing
```

The official scripts are not in this repository. If you have them, split one file per case in a
folder of your own and point `HARNESS_TESTCASES_DIR` to it (`201/CSMS/<TC_ID>.md`), with the reusable states in
`201/reusable-states-CSMS.md` (see `CASE_SOURCES.md`). `bun run tc` prints the same text
straight from the Part 6 markdown. `cases/201/catalog.json` has the same 251 ids as
the `201/index.json` of that folder (checked), with the full titles and the Part 5 data.

Runtime is **Node >= 22.18** (TypeScript is executed directly; the `bun run` scripts call
`node`). Do not run the CLI with the Bun runtime: Bun replaces the `ws` package with its own
shim, which lacks the TLS and handshake control the station needs. Because Node strips types
without compiling: no `enum`, no parameter properties, no `namespace`; imports of local files
need the `.ts` extension; type-only imports use `import type` or the `type` modifier.

Other options of `tck`: `--parallel N` (default 4), `--sp 1|2|3` (security profile, default 2), `--profile "Smart Charging"`, `--mandatory`,
`--timeout MS` (per case, default 120000), `--message-timeout MS` (default 15000), `--out DIR`,
`--variant legacy-auth` (see section 8).

Reports land in `reports/<runId>/`: `summary.md`, `junit.xml`, `results.csv`,
`results.json`, and `exchanges/<TC_ID>.log|.json` (the full message exchange per case).
`reports/latest-*` are copies of the most recent run.

## 3. Anatomy of a case

```ts
/**
 * TC_B_20_CSMS — Reset Charging Station - Without ongoing transaction - OnIdle
 * OCPP 2.0.1 Edition 4 Part 6, printed page 647. Use case B11. Requirement B11.FR.04.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_B_20_CSMS',
  title: 'Reset Charging Station - Without ongoing transaction - OnIdle',
  profile: 'Core',
  versions: ['2.0.1'],
  before: 'Booted',                       // "Before (Preparations) - Reusable State(s)"
  async run(t) {
    await t.csmsCall({                    // steps 1-2: CSMS request + Test System response
      step: '1-2',
      action: 'Reset',
      trigger: () => t.csms.reset('OnIdle'),          // the "Manual Action"
      validate: (request) => {                         // "Tool validations - Step 1"
        t.absent(request.evseId, 'ResetRequest.evseId')
        t.equal(request.type, 'OnIdle', 'ResetRequest.type (as requested in the manual action)')
      },
      respond: { status: 'Accepted' },                 // what the script makes the station answer
    })
    await t.step('3-4', 'BootNotificationRequest after the reboot; BootNotificationResponse', async () => {
      await t.station.disconnect()
      const reconnect = await t.station.connect()
      t.assert(reconnect.ok, 'The CSMS must accept the reconnection of the station after the reset')
      const response = await t.station.boot('RemoteReset')
      t.equal(response.status, 'Accepted', 'BootNotificationResponse.status')
    })
    await t.step('5-6', 'Status of all connectors; CSMS responds accordingly', () => t.station.notifyAllConnectors())
  },
})
```

`defineCase` fields: `id`, `title` (official name), `profile` (informative; the catalog is
authoritative), `versions` (see section 9), `before`, `securityProfile` (1, 2 or 3, only when the
script demands one), `pkiIssuer` (the script needs the CSMS to sign a CSR, see section 8),
`firmwareSource` (the script needs the CSMS to send a verified signed firmware, see section 6), `station` (`{ evses: 2, connectorsPerEvse: 2 }` for multi-EVSE scripts), `timeoutMs`,
`notAutomatable`, `run(t)`.

**Security profile 3** (`securityProfile: 3`) runs on the `sp3` instance. Before the case the
runner does, through the product's REST API, what an operator does: enroll the station's
certificate identity (serial = station id, organization = vendorName), trust the test station
CA, issue the `<Configured client certificate>` (`t.cfg.clientCertificate`, signed by
`t.cfg.stationCa`) and activate profile 3 with it. `t.station.connect()` then presents that
certificate and no Basic auth. `connect({ clientCert, clientKey })` presents another one for one
attempt (invalid-certificate scripts); `src/pki/testPki.ts` builds CAs, leaves (expired, other
CA, other commonName), CSRs, and verifies issued chains.

Each case gets its **own freshly registered operator account** (role charger_owner) and its
**own freshly registered station** (unique identity and password, created through the
product's onboarding endpoint), so cases never see each other's traffic or state and can run
in parallel. Do not hard-code identities or tokens: use `t.station.id` and `t.cfg`.

## 4. Mapping the official script

| In Part 6 | In the case |
|---|---|
| "The Test System sends an `XRequest` with ..." / "The CSMS responds with an `XResponse`" | `const response = await t.station.send('X', payload)` inside a `t.step('n-m', ...)`. Use the helpers when they exist: `t.station.boot(reason)`, `.authorize(idToken)`, `.heartbeat()`, `.transactionEvent({...})`, `.notifyConnectorStatus(evse, connector, status)`, `.notifyAllConnectors()`. |
| "Tool validations: Message `XResponse` - field must be V" | `t.equal(t.get(response, 'idTokenInfo.status'), 'Accepted', 'XResponse.idTokenInfo.status')`; `t.oneOf(value, [...], field)` for "A or B"; `t.absent(value, field)` for "must be omitted"; `t.present(value, field)`; `t.assert(cond, message, { expected, received })` for anything else. A credential (password, AuthorizationKey, BasicAuthPassword, token) is compared with `t.secretEqual(value, expected, field)`: a failure says only that it does not match and gives the lengths, never the values. Every failure is redacted anyway, and `t.equal` on a field whose name mentions a credential behaves like `secretEqual`. |
| "Manual Action: Request the CSMS to ..." followed by "The CSMS sends an `XRequest`" and "The Test System responds with ..." | One `t.csmsCall({ step, action: 'X', trigger: () => t.csms.<operator call>, validate, respond })`. The trigger is the manual action; `validate` holds the tool validations of the request; `respond` is the response the script dictates. |
| The CSMS sends something without a manual action | `t.csmsCall({ step, action, validate, respond })` without `trigger`, placed before or around the station message that provokes it. If you need to register first and trigger with a station message, use `const pending = t.station.expectCall('X', {...})`, then send, then `await pending`. |
| "Test System responds with status *Rejected* / *NotSupported* / ..." | `respond: { status: 'Rejected' }`. Omit `respond` only when the script does not dictate the answer: the engine then answers what a conformant station in the current state would. |
| The station must answer with a CALLERROR | `respondError: { code: 'NotSupported', description: '...' }` |
| The station must not answer (timeout scripts) | `noResponse: true` |
| The script says the station then sends the messages the spec attaches to the request (NotifyReport after GetBaseReport, LogStatusNotification after GetLog, ...) and does not number them | `followUp: true` on the `csmsCall`. If the script numbers them as steps, send them explicitly instead. |
| "Execute Reusable State *S*" as a numbered step | `await t.step(n, 'Execute Reusable State S', () => t.state.<s>())` |
| "Reusable State(s): State is *S*" in Before | `before: 'S'` |
| "`<Configured valid_idtoken_idtoken>`", evseId, connectorId, ... | `t.cfg.validIdToken`, `t.cfg.invalidIdToken`, `t.cfg.evseId`, `t.cfg.connectorId`, `t.cfg.vendorName`, `t.cfg.model`; also `t.cfg.validIdToken2` (not registered: `t.csms.registerIdToken`), `t.cfg.groupIdToken`, `t.cfg.masterPassGroupId` (values only) |
| `<Configured CSMS Root certificate>` / client certificate | `t.cfg.stationCa` (issuer of the CSMS and sp3 trust store), `t.cfg.v2gCa`, `t.cfg.clientCertificate` (profile 3) |
| "The tool will wait `<Configured Transaction Duration>` seconds" | `await t.sleep(t.cfg.transactionDurationMs)` (shortened to 1 s; `HARNESS_TRANSACTION_DURATION_MS`) |
| "every `<Configured ... Meter Values interval>`" | `await t.sleep(t.cfg.meterValuesIntervalMs)` between samples; `t.station.addEnergy(evse, t.cfg.energyPerIntervalWh)`; `t.station.sampledMeterValue(evse, 'Sample.Periodic')` builds the `meterValue` element |
| "Post scenario validations: Manually validate that the CSMS ..." | `await t.manualValidation('text', async () => { ...check through t.csms... })`. If there is no way to observe it through the API, call it without the function: the case still gets its verdict and the report carries `MANUAL VALIDATION PENDING`. |
| HTTP upgrade steps (block A) | `await t.station.connect({ username, password, urlIdentity })`; `password: null` sends no Authorization header. The result is `{ ok, httpStatus, error, refusal }`. "The CSMS does not accept the connection" is `result.refusal !== undefined` (a 4xx upgrade answer or a TLS alert), never just `!result.ok`: a connection refused or timed out reached no CSMS. |
| The product needs an operator action the script does not have | `await t.extraManualAction(step, 'what', 'which endpoint', async () => { ... })`. Never fold it into a scripted manual action: the PASS carries an `EXTRA MANUAL ACTION` note and the run report counts those cases. |
| The CSMS must close the connection | `await t.station.waitForClose()` |
| The CSMS must answer with a CALLERROR | `const error = await t.station.sendExpectingError('X', payload)` then assert `error.errorCode` |
| The CSMS must NOT send X | `await t.station.expectNoCall('X', windowMs)` |
| A malformed frame | `t.station.sendRaw('...')` |
| Two stations | `const { station, csms } = await t.newStation()` |

Notes on `csmsCall`:

- The expectation is registered **before** the trigger runs, so there is no race.
- `match: (request) => boolean` restricts which request satisfies the step. The CSMS sends
  requests on its own (see section 7); without `match`, an unsolicited request of the same
  action arriving first would be taken as the step and probably fail its validation. Use
  `match` whenever the action is one the CSMS also sends spontaneously (`GetVariables`,
  `GetBaseReport`, `SendLocalList`, `SetChargingProfile`).
- The returned object has `payload` (the request), `response` (what the station answered),
  `messageId`, and `command` (what the operator endpoint returned: `command.messageId` is the
  id under which the CSMS stores the result, see `t.csms.waitCommandAttempt`).

`t.station.transactionEvent({ eventType, triggerReason, chargingState?, idToken?,
stoppedReason?, remoteStartId?, evseId?, connectorId?, meterValue?, offline?, reservationId?,
transactionInfo?, extra? })` manages `transactionId`, `seqNo` and `timestamp`. `Started`
creates the transaction (pass `evseId`/`connectorId`), `Ended` closes it. Fields the script
does not mention and the schema does not require are not sent unless you pass them.

Validation is always on: every message the station sends and every message the CSMS sends is
checked against the official JSON Schemas (`schemas/201`). A schema violation by the CSMS is a
FAIL even if the case did not look at that field; a schema violation by the case is an ERROR
(fix the case). For negative scripts that must send an invalid message, use
`send(action, payload, { allowInvalidRequest: true })` or `sendExpectingError`.

## 5. Reusable states

Implemented in `src/dsl/states.ts`, exactly as defined in Part 6 for SUT = CSMS (printed pages
609 and 902-914), including their tool validations:

| State | Method | What it does |
|---|---|---|
| Booted | `t.state.booted()` | connects if needed; BootNotification PowerUp (status must be Accepted); status of all connectors |
| EVConnectedPreSession | `t.state.evConnectedPreSession({ withMeterValue? })` | StatusNotification Occupied; TransactionEvent CablePluggedIn/EVConnected (Updated if State is Authorized, else Started) |
| Authorized | `t.state.authorized()` | Authorize with the valid idToken (must be Accepted); TransactionEvent Authorized (Started, or Updated after EVConnectedPreSession; idTokenInfo.status must be Accepted) |
| EnergyTransferStarted | `t.state.energyTransferStarted()` | Authorized if needed; part 1 (plug in) unless EVConnected; ChargingStateChanged/Charging |
| EnergyTransferSuspended | `t.state.energyTransferSuspended()` | waits the transaction duration; ChargingStateChanged/SuspendedEV |
| StopAuthorized | `t.state.stopAuthorized()` | waits; TransactionEvent StopAuthorized with idToken (idTokenInfo.status must be Accepted) |
| EVConnectedPostSession | `t.state.evConnectedPostSession()` | ChargingStateChanged/EVConnected |
| EVDisconnected | `t.state.evDisconnected({ meterValue?, transactionEnd? })` | StatusNotification Available; TransactionEvent Ended, EVCommunicationLost/Idle/EVDisconnected; scripted samples go before the Transaction.End sample |
| Reserved | `t.state.reserved(evseId?)` | operator ReserveNow (validated), Accepted, StatusNotification Reserved |
| Unavailable | `t.state.unavailable({ evseId? })` | operator ChangeAvailability Inoperative (validated), Accepted, StatusNotification Unavailable |
| GetInstalledCertificates | `t.state.getInstalledCertificates(types, { respond?, label? })` | operator GetInstalledCertificateIds (certificateType validated); Accepted with the hash data of the configured certificates |
| CertificateInstalled | `t.state.certificateInstalled({ certificateType, pem })` | operator InstallCertificate (type and certificate validated); Accepted, stored |
| ISO15118SmartCharging | `t.state.iso15118SmartCharging()` | energy policy enabled (REST config); NotifyEVChargingNeeds (Accepted/Processing); TxProfile SetChargingProfile for the transaction (60 s); NotifyEVChargingSchedule Accepted; ChargingStateChanged/Charging |
| RenewChargingStationCertificate | `t.state.renewChargingStationCertificate()` | TriggerMessage SignChargingStationCertificate; SignCertificate Accepted; CertificateSigned whose chain verifies to `t.cfg.stationCa` and carries the CSR key; returns `{ pem, key }` |

`authorized`, `evConnectedPreSession` and `energyTransferStarted` take `{ evseId?, connectorId?,
idToken? }`. For a second EVSE with its own transaction use
`t.state.energyTransferStartedOn(evseId, idToken)`: the official Authorized and
EnergyTransferStarted steps on that EVSE, labelled `Authorized(EVSE n).1-2` and so on, without
changing `t.state.current`.

`before: 'S'` (or `t.state.reach('S')`) executes everything `S` depends on, starting with
Booted. `t.state.current` and `t.state.evConnected` are the "State is ..." and "EVConnected"
of the scripts; set them when a script says "(State is Authorized and EVConnected = true)"
before calling the next state (see `TC_F_01_CSMS`).

Steps inside a state are labelled `<State>.<n>` (`Authorized.1-2`). A FAIL there is a FAIL of
the case: that is what OCTT does too.

All fourteen reusable states of the CSMS list are implemented (tests: `test/states.test.ts`).

The official "Before" of many cases is "N/a" although the first step is a CSMS request. The
CSMS can only address a connected station, so those cases use `before: 'Booted'` and say so in
the header comment.

`StatusNotification` is what the station sends for connector state. The scripts allow
`NotifyEvent` (AvailabilityState) as the alternative; set
`t.station.notifyEventForStatus = true` to send both.

## 6. Operator actions (`t.csms`) and what the CSMS cannot do

Everything goes through `POST /api/v1/ocpp/{charger_id}/command` as the station's owner.
`t.csms.rest(method, path, body)` is the escape hatch for any other endpoint.

| Script asks the CSMS to send | Call | Status in the reference CSMS at the time of writing ("works" = seen reaching the station) |
|---|---|---|
| ResetRequest | `t.csms.reset('OnIdle' \| 'Immediate', evseId?)` | works |
| ChangeAvailabilityRequest | `t.csms.changeAvailability('Inoperative' \| 'Operative', connectorNumber)`; `0` = whole station. `t.csms.changeAvailabilityEvse(type, evseId)` for a whole EVSE | works for station, EVSE and connector. `connectorNumber` is the CSMS-local connector number (request carries `evse.id` and `connectorId`); the EVSE form carries `evse.id` only |
| ClearCacheRequest | `t.csms.clearCache()` | works |
| UnlockConnectorRequest | `t.csms.unlockConnector(connectorNumber)` | works |
| TriggerMessageRequest | `t.csms.triggerMessage('MeterValues', connectorNumber?)` | works; with a connector number the request carries `evse.id` and `evse.connectorId` (no EVSE-only form) |
| GetBaseReportRequest | `t.csms.getBaseReport('FullInventory')` | works (the CSMS also sends one by itself after every boot: use `match` on `reportBase`) |
| ReserveNowRequest | `t.csms.reserveNow(connectorNumber, idTag, expiryIso, parentIdTag?, connectorType?)` | works; `idToken.type` is the stored card's type. `connectorNumber` 0 = no `evseId`; `connectorType` (2.x) reserves a connector type (H01 S3) |
| CancelReservationRequest | `t.csms.cancelReservation(reservationId)` | works |
| GetVariablesRequest | `t.csms.getVariables([{ component, variable, attributeType?, instance?, evse? }])` | works |
| SetVariablesRequest | `t.csms.setVariables([{ component, variable, value }])` or `t.csms.setVariable(component, variable, value)` | works; `BasicAuthPassword` is refused here (`CREDENTIAL_ROTATION_REQUIRED`): use the next row |
| SetVariablesRequest SecurityCtrlr.BasicAuthPassword | `t.csms.setBasicAuthPassword(password)` (command `set_basic_auth_password`) | works; the CSMS keeps accepting the old password until the station answers Accepted (A01.FR.03/04) |
| RequestStopTransactionRequest | `t.csms.requestStopTransaction(transactionId)` (command `request_stop_transaction`) | works |
| any of: SetChargingProfile, ClearChargingProfile, GetChargingProfiles, GetCompositeSchedule, GetTransactionStatus, GetReport, GetMonitoringReport, SetMonitoringBase, SetMonitoringLevel, SetVariableMonitoring, ClearVariableMonitoring, GetDisplayMessages, SetDisplayMessage, ClearDisplayMessage, GetLocalListVersion, SendLocalList, CustomerInformation, GetInstalledCertificateIds | `t.csms.sendAction('SetChargingProfile', payload)` (you write the OCPP payload) | generic protocol control; verified with GetLocalListVersion, the others are in the same allow-list |
| RequestStartTransactionRequest | `t.csms.requestStartTransaction({ idToken, evseId?, remoteStartId?, chargingProfile? })` (command `request_start_transaction`) | works with one of the operator's registered cards (`t.cfg.validIdToken` is registered by the runner); the CSMS refuses any other token (`OWNER_RFID_REQUIRED`) because the session is billed to that card |
| **CostUpdated, DataTransfer** | `t.csms.sendAction(...)` | **BLOCKED**: no endpoint |
| GetLogRequest | `t.csms.getLog('DiagnosticsLog' \| 'SecurityLog')` (command `get_log`) | works; the CSMS chooses the requestId |
| SetNetworkProfileRequest | `t.csms.setNetworkProfile(slot, connectionData)` (command `set_network_profile`) | works; a lower securityProfile than the station's is refused (`SECURITY_PROFILE_DOWNGRADE`) |
| PublishFirmwareRequest / UnpublishFirmwareRequest | `t.csms.publishFirmware(location, md5)`, `t.csms.unpublishFirmware(md5)` | works; the CSMS chooses the requestId (use `call.payload.requestId` in the status notifications) |
| UpdateFirmwareRequest | `requestUpdateFirmware(t, { signing })` in `cases/201/L/_firmware.ts`; case option `firmwareSource: true` | works: enrolls the case's manufacturer root (`Manufacturer` trust anchor), `t.csms.prepareFirmware` makes the CSMS download `FIRMWARE_IMAGE` from the launcher's firmware source and verify the signature, then `update_firmware` sends the verified artifact |
| InstallCertificate, DeleteCertificate | `t.csms.installCertificate(type, pem)` (enrolls the matching trust anchor first), `t.csms.certificateOperation('DeleteCertificate', { certificateHashData })` | works |
| Security configuration | `t.csms.enrollCertificateIdentity(serial, organization)`, `enrollV2gIdentity(seccId)`, `enrollTrustAnchor(purpose, pem)`, `activateProfile3(chainPem)` | works (REST `protocol-security`) |
| Smart-charging configuration | `t.csms.enableEnergyPolicy()` | station power, site limit, energy policy (REST) |
| Boot answered Pending / Rejected (TC_B_02, B_30, B_31) | `t.csms.configureBootResponse('Pending' \| 'Rejected' \| 'Accepted')` before `t.station.connect()` | works: the station's registration status (`PUT /api/v1/ocpp/{id}/registration`). Pending: the CSMS sends GetBaseReport, then TriggerMessage(BootNotification) and accepts the next boot. Rejected: SecurityError to every other message, nothing initiated |

CSMS-side configuration and observation:

- `t.csms.registerIdToken(idToken)`: adds a token to the operator's RFID list
  (`POST /rfid`). The runner already did it for `t.cfg.validIdToken` before the case starts.
  Token status changes (`PUT /api/v1/rfid/{uuid}/status` with `active | suspended | blocked |
  lost`) go through `t.csms.rest`; there is no `expired` or `unknown` status in the product.
- Local Authorization List endpoints: `GET/POST /api/v1/local-auth/{charger_id}/list`,
  `/version`, `/add`, `/remove`.
- `t.csms.waitCommandAttempt(messageId)`: the CSMS record of a command it sent (`status`,
  `response_payload`, `error_code`). This is how "manually validate that the CSMS read /
  stored X" is automated.
- `t.csms.chargerStatus()`, `t.csms.deviceModel()`, `t.csms.sessions()`.

How operator failures become verdicts: HTTP 404/405, `UNSUPPORTED_PROTOCOL_ACTION`, or a 422
whose body says `unknown variant` / `unknown field` (the product has no such command or option) is
BLOCKED (the capability does not exist). Any other 422 (wrong type, failed validation) is a refused
operator request. Any other non-2xx answer is FAIL ("the CSMS refused
the operator request"), with the response as evidence. If you get that FAIL because your own
request was malformed, fix the case; do not leave it as a CSMS failure.

When you add an operator method, add it to `OperatorApi` (not inline in the case) so the next
case reuses it, and keep the rule: REST only.

## 7. Things the CSMS does on its own

Observed on every connection at this commit, about 0.5 s after the BootNotification:
`GetBaseReport(FullInventory)`, then `GetVariables` (connector type, EVSE power), then
`SendLocalList(Full)`. The station answers them as a conformant station would and sends the
NotifyReport sequence. They are recorded in the exchange log as `unsolicited` and listed in
the report; they do not change the verdict unless they are invalid (unknown action, schema
violation), which is a FAIL.

Consequences for authors:

- Use `match` in `csmsCall` for those actions.
- A very short case may finish before they arrive. That is fine.
- Registering an RFID token makes the CSMS push `SendLocalList` to every online station of
  that operator, and the CSMS applies "concurrent transaction" per user, not per idToken (a
  session left open by one station of an operator makes `Authorize` on another station of the
  same operator answer `ConcurrentTx`). Cases do not interfere because each has its own
  operator; inside one case with several stations (`t.newStation()`) they share the operator
  and you will see both effects.

## 8. The test CSMS

```bash
bun run backend:status      # health of the three instances
bun run backend:up          # start what is not running (reuses healthy instances), migrate, seed operators
bun run backend:down        # stop
bun run backend:restart     # down + up (needed after rebuilding the backend binary)
```

`up` remembers the CSMS tree and binary it was started from (`.runtime/env.json`). To point it
at another tree:

```bash
HARNESS_CSMS_DIR=/path/to/csms HARNESS_BUILD=1 bun run backend:restart
```

`HARNESS_BUILD=1` runs `HARNESS_CSMS_BUILD_CMD` (default `cargo build`) there first; without
it the binary `target/debug/$HARNESS_CSMS_BIN_NAME` must already exist (`HARNESS_CSMS_BIN`
overrides the path). Extra startup variables of the CSMS itself go in `csms.env.json` (a JSON
object, git-ignored; `HARNESS_CSMS_ENV_FILE` points elsewhere). Database names start with
`HARNESS_DB_PREFIX` (default `csms_harness`). Local values belong in `.env` or `.env.local`
(both git-ignored).

| Instance | OCPP | REST | Database / Redis db | Configuration |
|---|---|---|---|---|
| `sp2` (default) | `wss://localhost:18901` | `http://127.0.0.1:18301` | `csms_harness` / 14 | shipped defaults, security profile 2 (TLS + Basic) |
| `sp1` (`--sp 1`) | `ws://localhost:18911` | `http://127.0.0.1:18311` | `csms_harness_sp1` / 13 | shipped defaults, security profile 1 |
| `sp2-legacy` (`--variant legacy-auth`) | `wss://localhost:18921` | `http://127.0.0.1:18321` | `csms_harness_legacy` / 12 | `ENABLE_LEGACY_PLATFORM_PAYMENTS=true` |
| `sp3` (`--sp 3`, `securityProfile: 3`) | `wss://localhost:18931` | `http://127.0.0.1:18331` | `csms_harness_sp3` / 11 | shipped defaults plus the client-certificate trust store (`OCPP_TLS_CLIENT_CA_PATH` = test station CA) |

Every instance is started with firmware artifact storage (`OCPP_FIRMWARE_STORAGE_DIR` under
`.runtime/firmware`, `OCPP_FIRMWARE_PUBLIC_URL` = the instance's own `/api/firmware`), and the
launcher serves a fixed image (`FIRMWARE_IMAGE` in `src/csms/runtime.ts`) on
`http://127.0.0.1:18990/firmware.bin` (`HARNESS_FIRMWARE_PORT`), listed as the firmware source
of every pool operator (`OCPP_FIRMWARE_CONFIG_PATH`). Cases with `firmwareSource: true` borrow a
pool operator, generate their own manufacturer root and signing leaf and sign that image.

Every TLS instance presents an RSA and an ECDSA server certificate (`OCPP_TLS_ALTERNATE_*`), so
all four OCPP cipher suites can be negotiated. The product reads its certificate issuers per
operator at startup (`OCPP_PKI_CONFIG_PATH`); the launcher therefore registers a pool of six
standing operators per TLS instance and starts the instance with a ChargingStation and a V2G
issuer for each (the first `up` restarts the instance once to load it). A case with
`pkiIssuer: true` borrows one of them exclusively; the CSMS signs only after the operator has
enrolled the issuing root as a trust anchor (`t.csms.enrollTrustAnchor`) and the station
identity (`t.csms.enrollCertificateIdentity`).

All on Postgres `localhost:55440` and Redis `localhost:56379` by default (`HARNESS_PG_URL`,
`HARNESS_REDIS_URL`). Logs: `.runtime/logs/<instance>.log`. The TLS
test CA is `.runtime/certs/ca.crt`. Operator credentials are generated at first start and live
only in `.runtime/env.json` (git-ignored); they are standing accounts for manual exploration
(curl, the web dashboard). The runner does not use them: it registers a new operator per case.

Two things in the test CSMS are environment plumbing rather than product behaviour, and both
are outside OCPP: operators' e-mails are marked verified with one SQL statement (there is no
mailbox), and the CSMS runs with `TRUSTED_PROXY_IPS=127.0.0.1` so that each operator
registration can present its own client address (the auth endpoints allow 60 requests per
minute per address).

**About `--variant legacy-auth`.** With the shipped configuration the CSMS answers `Blocked`
to every idToken that does not come from the checkout, so every script that goes through the
reusable state *Authorized* stops at its first step. That FAIL is correct and is the
reference result. To check that the rest of your script is right, run it once against the
`sp2-legacy` instance, where the operator's RFID tokens are authorized:

```bash
bun run tck -- --id TC_E_15_CSMS --variant legacy-auth --verbose
```

Variant reports go to `reports/variant-legacy-auth/` and are labelled as not being the shipped
configuration. Never quote a variant result as the product's result.

## 9. Versions

`versions: ['2.0.1']` is right for everything written from the 2.0.1 Part 6. Add `'2.1'` only
after comparing the script with the 2.1 Part 6 text
(`$HARNESS_SPEC_DIR/OCPP-Specification/21/...part6-testcases.md`) and finding it identical in steps
and validations. The engine is version-agnostic; a version is added by registering an adapter
in `src/versions/index.ts` (subprotocol, CSMS-initiated actions, default handlers, RPC error
spelling), a station class on `StationEngine`, a schema directory `schemas/<dir>` and a catalog
under `cases/<dir>/`. 2.0.1 and 1.6 exist (section 12); 2.1 does not.

## 10. Verdicts

| Verdict | Meaning | How a case produces it |
|---|---|---|
| PASS | all steps and tool validations held | `run` returns |
| FAIL | CSMS deviation | failed `t.equal`/`t.oneOf`/..., CSMS schema violation, missing or late message, CALLERROR where a result was required, operator request refused |
| BLOCKED | the CSMS lacks the capability or the operator endpoint | `BlockedError` from `t.csms.*`, or `t.blocked(capability, detail)` |
| NOT_AUTOMATABLE | needs real PKI / EV / hardware | `notAutomatable: '...'` or `t.notAutomatable('...')` |
| ERROR | the harness or the case is wrong | any other exception (invalid message built by the case, unimplemented reusable state, bug). Fix it; it is never a CSMS result. |
| NOT_IMPLEMENTED | in the catalog, no script | reported by `--all` |

**PASS-THROUGH.** When the request a case validates carries OCPP content the harness wrote (the
generic protocol-control endpoint `t.csms.sendAction`, the `chargingProfile` of a remote start,
the `certificateHashData` of a DeleteCertificate), its validations can only show that the CSMS
relayed the operator's payload. The adapter records it in `t.csms.passthrough`, the runner adds a
`PASS-THROUGH:` note, and the run report counts such a PASS as PASS-THROUGH, not as PASS.

## 11. Checklist before you say a case is done

- [ ] Header comment: id, official title, printed page, use case, requirements.
- [ ] Every numbered step present with its official number; every tool validation asserted.
- [ ] `bun run typecheck` clean.
- [ ] Ran it with the shipped configuration and read `exchanges/<TC_ID>.log`.
- [ ] If it FAILs before reaching your steps because of *Authorized*, ran it once with
      `--variant legacy-auth` to check the rest of the script.
- [ ] The verdict you report is the one from the shipped configuration, copied from the run.

## 12. OCPP 1.6 cases

The 1.6 side has the same engine, rules and verdicts, with its own station, context, states
and catalog. Source of truth: the OCTT TestCaseDocument for OCPP 1.6 (2025-04), chapter 3
(SUT = Central System), one file per case in `16/CSMS/<TC_ID>.md` of your own `HARNESS_TESTCASES_DIR` (not in this repo, see CASE_SOURCES.md)
(general conventions and pre-conditions in `00-preambulo.md`, sections 1.2-1.3; reusable
states in section 3.22 of `raw-layout.txt`).

```bash
bun run catalog16                      # regenerate cases/16/catalog.json (76 cases)
bun run tc16 TC_012_CSMS               # print the official script
bun run new-case TC_012_CSMS           # scaffold cases/16/04/TC_012_CSMS.ts + print the script
bun run tck -- --version 16 --id TC_012 --verbose
bun run tck -- --version 16 --block 04 # a section of chapter 3 (04 = 3.4 Remote actions)
bun run tck:list -- --version 16
```

What differs from 2.0.1:

| | 2.0.1 | 1.6 |
|---|---|---|
| File | `cases/201/<letter>/TC_X_NN_CSMS.ts` | `cases/16/<section>/TC_NNN[_N]_CSMS.ts`, `<section>` = two digits of chapter 3 (`04`), from the catalog |
| Definition | `defineCase` (`src/dsl/define.ts`) | `defineCase16` (`src/dsl/define16.ts`), `versions: ['1.6']` |
| `t` | `TestContext` | `TestContext16`: same `step`, `csmsCall`, `equal`, `oneOf`, `absent`, `note`, `extraManualAction`, `manualValidation`, `blocked`, `notAutomatable` |
| `t.station` | `Station` (EVSEs, TransactionEvent) | `Station16` (connectors, connector 0 = the Charge Point): `boot()`, `heartbeat()`, `authorize(idTag)`, `statusNotification(connectorId, status, { errorCode? })`, `notifyAllConnectors()`, `startTransaction({ connectorId, idTag, reservationId? })`, `stopTransaction({ reason?, idTag?, transactionId?, transactionData? })`, `meterValues({ connectorId, meterValue })`, `sampledMeterValue(connectorId, context)`, `addEnergy(connectorId, Wh)`, `ongoingTransaction(connectorId?)`, `send(action, payload)` |
| `t.cfg` | idTokens (objects) | `vendorName`, `model`, `connectorId`, `validIdTag` (registered as an operator RFID card before the case), `validIdTag2`, `invalidIdTag`, `parentIdTag` (strings, CiString20), durations |
| States | 14 (section 5) | `Booted`, `Authorized`, `Charging` (`t.state.reach(...)`, `before: '...'`); steps labelled `Booted.1-2`, `Authorized.1-2`, `Charging.3-4`, ... |
| Reports | `reports/<run>/` | `reports/ocpp16/<run>/` (own `latest-*`) |

Things to know:

- **Transactions.** `StartTransaction.conf.transactionId` (an integer chosen by the CSMS) is
  kept on the connector; `stopTransaction` and `meterValues` use it unless you pass another.
  `startTransaction` records the transaction whatever `idTagInfo.status` says; assert it.
- **Message names.** Write validations as the document does: `'StartTransaction.conf
  idTagInfo.status'`. Step numbers are the printed ones (`'3-4'`). When the document's
  validation numbering contradicts its own scenario (TC_011_1 prints the Authorize.conf check
  under "Step 6"), assert it on the message it names and say so in the header.
- **"Before: n/a" with a first step that needs a connected Charge Point.** Section 1.3 of the
  document makes "Charge Point is Accepted ... has a stable active connection" a general
  pre-condition, so such cases use `before: 'Booted'` (TC_003, TC_010). A case whose scenario
  is the boot itself (TC_001) connects and boots in its own steps.
- **Operator actions (1.6 forms).** Remote start: `t.csms.remoteStartTransaction({ idTag,
  connectorId? })` (the product accepts only the operator's own RFID cards, so use
  `t.cfg.validIdTag`); remote stop: `t.csms.requestStopTransaction(String(transactionId))`;
  `t.csms.triggerMessage(requestedMessage, connectorId?)`. Those three were seen reaching a 1.6
  station (TC_010, TC_012, TC_054). Also seen reaching a 1.6 station: `t.csms.reset('Hard' |
  'Soft')` (TC_013, TC_014), `t.csms.unlockConnector(connectorId)` (TC_017_1, TC_018_1),
  `t.csms.changeConfiguration(key, value)` (TC_021) and `requestStopTransaction` with an
  integer the Charge Point does not know (TC_028). `t.csms.getConfiguration(keys?)` is the
  product's `get_configuration` command (optional `keys`, the CSMS builds
  GetConfiguration.req and keeps configurationKey/unknownKey in the command record), seen reaching
  a 1.6 station without keys (TC_019_1) and with keys (TC_019_2). Cards with a
  status (Expired via `valid_until`, Blocked via `PUT /rfid/{id}/status`): `cases/16/08/_tokens.ts`.
  Also seen reaching a 1.6 station (sections 3.11-3.17): `t.csms.reserveNow(connectorId | 0, idTag,
  expiry)` and `t.csms.cancelReservation(reservationId)` (TC_046-TC_052; the CSMS chooses the
  reservationId), `t.csms.changeAvailability(type, connectorId)` (TC_048_3),
  `t.csms.getDiagnostics(location)` (TC_045_x), the Local Authorization List endpoints
  `t.csms.localListVersion()`, `sendLocalListFull(entries)`, `addLocalListEntry(idTag)` (TC_042_x,
  TC_043_x; they wait for the station and return the REST outcome, which a NotSupported or Failed
  answer turns into a 4xx/5xx) and UpdateFirmware (`cases/16/15/_firmware.ts`, case option
  `firmwareSource: true`: for 1.6 the product forwards only a prepared image signed with
  RSA-PSS-SHA256 or ECSDSA-SHA256, so that helper signs with an RSA key and RSASSA-PSS). Seen
  reaching a 1.6 station in sections 3.3 and 3.17-3.21: `t.csms.clearCache()` (TC_061);
  `t.csms.sendAction` with the 1.6 payloads of SetChargingProfile, ClearChargingProfile and
  GetCompositeSchedule (`cases/16/19/_smartCharging.ts`, TC_056, TC_066, TC_067; PASS-THROUGH);
  `t.csms.setSitePowerLimit(connectorId, siteKw)`, after which the CSMS sends its own TxProfile to
  the running transaction (TC_057, as an EXTRA MANUAL ACTION);
  `remoteStartTransaction({ ..., chargingProfile })` (TC_059); `reserveNow(..., parentIdTag)`
  (TC_053; cards get a parentIdTag through `POST /rfid` with `group_id`); `t.csms.getLog('SecurityLog',
  location)` (TC_079); `t.csms.setBasicAuthPassword()` without a password, which makes the CSMS
  generate the AuthorizationKey and send ChangeConfiguration AuthorizationKey (TC_073);
  `changeConfiguration('SecurityProfile', '3')` and `reset('Hard')` (TC_083); the certificate
  operations `installCertificate('CentralSystemRootCertificate' | 'ManufacturerRootCertificate', pem)`,
  `certificateOperation('GetInstalledCertificateIds' | 'DeleteCertificate', payload)` and
  `extendedTriggerMessage('SignChargePointCertificate')`, which the product sends to a 1.6 station as
  ExtendedTriggerMessage (`cases/16/21/_security.ts`, TC_074-TC_078; cases that need the CSMS to sign
  declare `pkiIssuer: true`). SignedUpdateFirmware: in the reference CSMS `update_firmware` with
  the prepared artifact's signing certificate and signature sends SignedUpdateFirmware.req to a 1.6
  station (`cases/16/21/_signedFirmware.ts`, TC_080). The product re-verifies the signature against
  its verified copy and refuses any other one (`FIRMWARE_VERIFICATION_FAILED`), so TC_081, which
  needs the CSMS to send `<An invalid signature>`, gets a refused operator request (FAIL).
  The site-limit TxProfile (TC_057) is Relative without startSchedule in the reference CSMS.
  SetChargingProfile, ClearChargingProfile and GetCompositeSchedule still have no typed 1.6 operator
  command in the reference CSMS (TC_056, TC_066, TC_067 stay PASS-THROUGH).
- **Offline scripts.** `startTransaction` / `stopTransaction` take `timestamp` so queued messages
  keep the time the event happened (`cases/16/12/_offline.ts`). `t.state.charging({ reservationId })`
  starts the Charging state on a reserved connector (TC_046).
- **What the CSMS does on its own** (the reference CSMS at the time of writing, ~0.5 s after every boot):
  `GetConfiguration` (NumberOfConnectors, MeterValuesSampledData, MeterValuesAlignedData,
  ConnectorPhaseRotation, WebSocketPingInterval), the offline-authorization configuration, and
  `SendLocalList` Full with the operator's cards. The default handlers answer them; use `match`
  in `csmsCall` when a script expects one of those actions.
- **Provisioning.** Onboarding with `ocpp_version: 1.6` (`csms.provisionStation`): the CSMS
  issues a 40-hex AuthorizationKey; the station sends its 20 raw bytes in Basic auth
  (`connection.authKeyHex`). Connectors are not declared in advance: the CSMS creates each one
  from the station's first StatusNotification (type `Unknown`, `needs_review`). OCPP 1.6 has no
  message carrying the plug type or power; if a script needs them configured, call
  `t.csms.configureConnectors([{ id, connectorType, powerKw }])` after the station reported the
  connector (before that the product answers `UNKNOWN_CONNECTOR`). Mark it with
  `t.extraManualAction` when the script has no such operator step.
- **Default answers** (`src/station/handlers16.ts`) cover the 19 core CSMS-initiated actions
  and the 7 of the Security Whitepaper; configuration keys are the chapter 9 Core keys plus
  LocalAuthList, Reservation, SmartCharging and security keys (`model16.ts`). `AuthorizationKey`
  is write-only and never reported by GetConfiguration.
- **Validation and RPC errors.** Every 1.6 message in both directions is validated against
  `schemas/16` (see `schemas/16/SOURCE.md`). CALLERRORs the station sends use the 1.6
  spelling (`FormationViolation`, `OccurenceConstraintViolation`; no `RpcFrameworkError`).
- **Security states.** The reusable state InstalledCertificatesReceived and the memory states
  CertificateInstalled and RenewChargePointCertificate (section 3.22) are not in
  `src/dsl/states16.ts`: the cases write their steps (`signChargePointCertificate` in
  `cases/16/21/_security.ts` is RenewChargePointCertificate; TC_083 uses it as its memory state).
  Security-profile cases run with `securityProfile: 3` on `sp3` (TC_074, TC_077, TC_087); TC_083
  upgrades from `sp2` to `sp2-upgrade` like TC_A_19 (start it with `HARNESS_INSTANCES=sp2-upgrade`).
