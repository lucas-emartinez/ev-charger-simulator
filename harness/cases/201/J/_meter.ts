/**
 * Shared pieces of the meter value scripts (block J). Not a case: the loader ignores files
 * that are not named TC_<block>_<n>_CSMS.ts.
 */
import type { TestContext } from '../../../src/dsl/context.ts'

type Json = Record<string, unknown>

/** A "<Generated SignedMeterValueType>": well-formed, not a real signature (there is no meter PKI here). */
export function signedMeterValue(): Json {
  return {
    signedMeterData: Buffer.from('OCPP-HARNESS-SIGNED-METER-DATA').toString('base64'),
    signingMethod: 'ECDSA192SHA256',
    encodingMethod: 'OCMF',
    publicKey: Buffer.from('OCPP-HARNESS-PUBLIC-KEY').toString('base64'),
  }
}

/** Adds signedMeterValue to the first sampledValue of a meterValue element. */
export function sign(meterValue: Json): Json {
  const sampled = (meterValue.sampledValue as Json[]).map((value, index) => (index === 0 ? { ...value, signedMeterValue: signedMeterValue() } : value))
  return { ...meterValue, sampledValue: sampled }
}

/**
 * Part 6 reusable state EVDisconnected (page 910) with the extra requirement of the J scripts:
 * the Ended TransactionEventRequest carries MeterValue elements whose context is `context`
 * (one per metering interval) and the last one has context Transaction.End.
 * Everything before EVDisconnected (StopAuthorized, EVConnectedPostSession) is the real state.
 */
export async function evDisconnectedWithMeterValues(
  t: TestContext,
  options: { context: 'Sample.Clock' | 'Sample.Periodic'; signed?: boolean; samples?: number },
): Promise<Json> {
  const samples = options.samples ?? 2
  await t.state.reach('EVConnectedPostSession')
  const meterValue: Json[] = []
  for (let index = 0; index < samples; index++) {
    await t.sleep(t.cfg.meterValuesIntervalMs)
    t.station.addEnergy(t.cfg.evseId, t.cfg.energyPerIntervalWh)
    meterValue.push(t.station.sampledMeterValue(t.cfg.evseId, options.context))
  }
  await t.sleep(t.cfg.meterValuesIntervalMs)
  t.station.addEnergy(t.cfg.evseId, t.cfg.energyPerIntervalWh)
  return t.state.evDisconnected({
    meterValue: options.signed ? meterValue.map(sign) : meterValue,
    transactionEnd: options.signed ? sign : undefined,
  })
}
