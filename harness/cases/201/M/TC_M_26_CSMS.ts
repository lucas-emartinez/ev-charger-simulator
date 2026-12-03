/**
 * TC_M_26_CSMS — Certificate Installation EV - Success
 * OCPP 2.0.1 Edition 4 Part 6, use case M01. Requirement M01.FR.01.
 * Before: N/a (Booted is only the connection the CSMS needs in order to address the station).
 *
 * Script: the Test System sends Get15118EVCertificateRequest with action Install; the CSMS must
 * answer Accepted with the raw CertificateInstallationRes as base64 EXI.
 */
import { defineCase } from '../../../src/dsl/define.ts'

export default defineCase({
  id: 'TC_M_26_CSMS',
  title: 'Certificate Installation EV - Success',
  profile: 'Advanced Security',
  versions: ['2.0.1'],
  before: 'Booted',
  notAutomatable:
    "Needs a real EV (ISO 15118-2 Plug and Charge stack). exiRequest must be the EXI-encoded CertificateInstallationReq the EV itself produced, signed (ECDSA XML signature over the EXI fragment) with the private key of the EV's OEM provisioning certificate (OEMProvisioningCert), whose chain the CSMS verifies against the operator's Manufacturer trust anchors; the Test System has no EV-side key or certificate to sign it with and no ISO 15118 EXI encoder (only openssl and node are available), and a request it fabricated would be rejected at decoding or signature verification, which says nothing about step 2. Answering also needs CSMS deployment parts the harness does not have: the libcbv2g EXI processors and a contract-certificate provider (OCPP_EXI_PROVIDER_CONFIG_PATH: iso2/iso20 processor binaries, provider endpoint, expected provider signing roots), from which the CSMS obtains the CertificateInstallationRes it returns as exiResponse. The CSMS-side PKI (V2G root, MO sub-CAs, contract certificate, OCSP) is not the blocker: TC_C_50..52 generate it.",
  async run() {
    // Not executable headlessly: see notAutomatable.
  },
})
