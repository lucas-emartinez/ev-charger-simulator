# Source of the official scripts (read before writing cases)

The official test case scripts are Open Charge Alliance (OCA) documents and **are not included in
this repository**. If you have access to them, you can split them **one file per case** into a
folder of your own, for example `<your-folder>/docs/test-cases/` (point `HARNESS_TESTCASES_DIR` to it), with this layout:

- `201/CSMS/TC_<block>_<n>_CSMS.md`: 251 OCPP 2.0.1 cases (full script: preparation, numbered steps, "Tool validations").
- `201/reusable-states-CSMS.md`: the "Reusable states" (Booted, Authorized, EnergyTransferStarted, etc.).
- `201/index.json`: id, block, title, use cases, requirements, PDF page.
- `21/` and `16/` with the same layout (329 and 76 CSMS-side cases).

Use these files instead of grepping the 1.6 MB markdown. The harness `catalog.json` must match `201/index.json` (role = CSMS).
