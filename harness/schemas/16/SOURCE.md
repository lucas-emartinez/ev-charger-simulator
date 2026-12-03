# OCPP 1.6 JSON schemas: provenance

Nothing here was downloaded at run time. Both sources are copies of OCA schema files.

| Files | Source | Edition |
|---|---|---|
| 56 core files (28 actions: Authorize ... UpdateFirmware) | the official OCA OCPP 1.6 JSON schemas (`schemas/json/` of the specification package) | `urn:OCPP:1.6:2019:12` (OCPP 1.6 edition 2 + errata), draft-04 |
| 22 security files (11 actions: CertificateSigned, DeleteCertificate, ExtendedTriggerMessage, GetInstalledCertificateIds, GetLog, InstallCertificate, LogStatusNotification, SecurityEventNotification, SignCertificate, SignedFirmwareStatusNotification, SignedUpdateFirmware) | a reference CSMS schema bundle for 1.6 plus the Security Whitepaper (its 56 core entries are equal, as parsed JSON, to the official files above) | `urn:OCPP:Cp:1.6:2020:3` (Security Whitepaper ed. 2+), draft-06 |

The official files name requests `<Action>.json`; here they are `<Action>Request.json`, like
`schemas/201`, so one registry serves every version. Content is unchanged.

The security schemas are taken from the backend's bundle, not from an OCA download, so their
fidelity to the whitepaper rests on that bundle. Their `$id` values are the OCA ones.
