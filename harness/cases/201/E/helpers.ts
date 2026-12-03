/**
 * Helpers shared by the block E cases. Not a case: the loader only picks up TC_*_CSMS.ts.
 */
import { createSign, generateKeyPairSync } from 'node:crypto'
import type { TestContext } from '../../../src/dsl/context.ts'
import type { ConnectorStatus } from '../../../src/station/model.ts'

/**
 * "Message: StatusNotificationRequest connectorStatus is X  +  Message: NotifyEventRequest
 * trigger Delta, actualValue X, component Connector, variable AvailabilityState": the scripts
 * list both messages, so both are sent (the engine sends only StatusNotification by default).
 */
export async function connectorStatusAndEvent(t: TestContext, status: ConnectorStatus): Promise<void> {
  const previous = t.station.notifyEventForStatus
  t.station.notifyEventForStatus = true
  try {
    await t.station.notifyConnectorStatus(t.cfg.evseId, t.cfg.connectorId, status)
  } finally {
    t.station.notifyEventForStatus = previous
  }
}

/** `<Generated SignedMeterValueType>`: a real ECDSA P-256 signature over the reading. */
export function generatedSignedMeterValue(reading: string): Record<string, unknown> {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
  const signer = createSign('SHA256')
  signer.update(reading)
  const signature = signer.sign(privateKey).toString('base64')
  return {
    signedMeterData: Buffer.from(JSON.stringify({ reading, signature })).toString('base64'),
    signingMethod: 'ECDSA-secp256r1-SHA256',
    encodingMethod: 'OCMF',
    publicKey: publicKey.export({ type: 'spki', format: 'der' }).toString('base64'),
  }
}

/** The most recent transaction of the station, ended or not. */
export function lastTransactionId(t: TestContext): string {
  const all = [...t.station.model.transactions.values()]
  const last = all[all.length - 1]
  if (!last) throw new Error('The reusable state did not leave any transaction behind')
  return last.id
}
