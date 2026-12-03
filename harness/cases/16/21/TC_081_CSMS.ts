/**
 * TC_081_CSMS — Secure Firmware Update - Invalid Signature
 * OCTT TestCaseDocument OCPP 1.6 (2025-04), section 3.21.3, Table 188, printed pages 164-165.
 * Feature profile: Security. Prerequisites: Firmware Management feature profile and a security
 * profile. Before: n/a (started from Booted, general pre-conditions of 1.3).
 *
 * SignedUpdateFirmware.req is asked for as described in _signedFirmware.ts, with the location of
 * the CSMS's verified copy ("<Firmware Download URL from test data>") and "<An invalid signature>":
 * an RSASSA-PSS signature, by the same signing certificate, over different bytes than the image.
 * The Charge Point downloads, finds the signature invalid and reports InvalidSignature.
 */
import { createHash } from 'node:crypto'
import { defineCase16 } from '../../../src/dsl/define16.ts'
import { firmwareSigning16 } from '../15/_firmware.ts'
import { prepareSignedFirmware, requestSignedUpdateFirmware, signedFirmwareStatus } from './_signedFirmware.ts'

type Json = Record<string, unknown>

export default defineCase16({
  id: 'TC_081_CSMS',
  title: 'Secure Firmware Update - Invalid Signature',
  profile: 'Security',
  versions: ['1.6'],
  firmwareSource: true,
  before: 'Booted',
  async run(t) {
    const prepared = await prepareSignedFirmware(t)
    // A well-formed signature that does not verify over the image: another signing run's signature.
    const invalidSignature = firmwareSigning16().signature
    t.note(`<An invalid signature>: a signature that does not verify over the image (sha256 of the signature ${createHash('sha256').update(invalidSignature).digest('hex').slice(0, 16)}...)`)
    const call = await t.csmsCall({
      step: '1-2',
      action: 'SignedUpdateFirmware',
      trigger: () => requestSignedUpdateFirmware(t, { ...prepared, signature: invalidSignature }),
      validate: (request) => {
        const sent = (request.firmware ?? {}) as Json
        t.equal(sent.location, prepared.location, 'SignedUpdateFirmware.req firmware.location (<Firmware Download URL from test data>)')
        t.equal(sent.signature, invalidSignature, 'SignedUpdateFirmware.req firmware.signature (<An invalid signature.>)')
      },
      respond: { status: 'Accepted' },
    })
    const requestId = call.payload.requestId
    await signedFirmwareStatus(t, '3-4', 'Downloading', requestId)
    await signedFirmwareStatus(t, '5-6', 'Downloaded', requestId)
    await signedFirmwareStatus(t, '7-8', 'InvalidSignature', requestId)
  },
})
