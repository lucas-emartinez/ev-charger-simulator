// ---------------------------------------------------------------------------
// OCPP 1.6 Incoming Message Handlers (CSMS -> CP)
// ---------------------------------------------------------------------------
// Each handler returns { response, sideEffects? } so the simulator core
// knows both WHAT to reply and WHAT state changes to apply.
// ---------------------------------------------------------------------------

import { useDeviceConfigStore } from '../../stores/device-config-store'
import { localAuthStore } from '../../stores/local-auth-store'
import type { ChargingProfile } from '../../stores/charging-profile-store'
import type { IncomingCallResult, ProtocolContext } from '../base'
import { chargingProfileRejection, compositeSchedule } from '../smart-charging'

/**
 * Dispatch an incoming CALL from the CSMS to the appropriate handler.
 */
export function handleV16IncomingCall(
  action: string,
  payload: Record<string, unknown>,
  context: ProtocolContext,
): IncomingCallResult {
  switch (action) {
    case 'RemoteStartTransaction':
      return handleRemoteStartTransaction(payload)
    case 'RemoteStopTransaction':
      return handleRemoteStopTransaction(payload)
    case 'GetConfiguration':
      return handleGetConfiguration(payload)
    case 'ChangeConfiguration':
      return handleChangeConfiguration(payload)
    case 'Reset':
      return handleReset(payload)
    case 'UnlockConnector':
      return handleUnlockConnector(payload)
    case 'ChangeAvailability':
      return handleChangeAvailability(payload)
    case 'ClearCache':
      return handleClearCache()
    case 'TriggerMessage':
      return handleTriggerMessage(payload)
    case 'ReserveNow':
      return handleReserveNow(payload)
    case 'CancelReservation':
      return handleCancelReservation(payload)
    case 'SetChargingProfile':
      return handleSetChargingProfile(payload, context)
    case 'ClearChargingProfile':
      return handleClearChargingProfile(payload, context)
    case 'GetCompositeSchedule':
      return handleGetCompositeSchedule(payload, context)
    case 'GetDiagnostics':
      return handleGetDiagnostics()
    case 'UpdateFirmware':
      return handleUpdateFirmware(payload)
    case 'SendLocalList':
      return handleSendLocalList(payload)
    case 'GetLocalListVersion':
      return handleGetLocalListVersion()
    case 'DataTransfer':
      return handleDataTransfer(payload)
    default:
      console.warn(`[V16] Unhandled incoming CALL action: "${action}" — returning NotImplemented`)
      return { response: { status: 'NotImplemented' } }
  }
}

// ---------------------------------------------------------------------------
// Individual Handlers
// ---------------------------------------------------------------------------

function handleRemoteStartTransaction(
  payload: Record<string, unknown>,
): IncomingCallResult {
  const evseId = (payload.connectorId as number) ?? 1
  const idTag = (payload.idTag as string) ?? 'UNKNOWN'
  const chargingProfile = payload.chargingProfile as ChargingProfile | undefined

  // OCPP 1.6 section 5.11: a profile sent with the remote start is a TxProfile
  if (chargingProfile && chargingProfile.chargingProfilePurpose !== 'TxProfile') {
    return { response: { status: 'Rejected' } }
  }

  return {
    response: { status: 'Accepted' },
    sideEffects: [
      {
        type: 'REMOTE_START',
        data: { evseId, idTag, ...(chargingProfile ? { chargingProfile } : {}) },
      },
    ],
  }
}

function handleRemoteStopTransaction(
  payload: Record<string, unknown>,
): IncomingCallResult {
  const transactionId = payload.transactionId as number

  return {
    response: { status: 'Accepted' },
    sideEffects: [
      {
        type: 'REMOTE_STOP',
        data: { transactionId },
      },
    ],
  }
}

/** Configuration keys whose value must never be read back by the CSMS. */
const WRITE_ONLY_KEYS = new Set(['AuthorizationKey'])

function handleGetConfiguration(
  payload: Record<string, unknown>,
): IncomingCallResult {
  const store = useDeviceConfigStore.getState()
  const allKeys = store.getAllConfigKeys()

  // If the CSMS requests specific keys, filter; otherwise return all.
  const requestedKeys = payload.key as string[] | undefined
  const unknownKey: string[] = []

  // AuthorizationKey is write-only (OCPP 1.6 security whitepaper): the key is
  // listed but its value is never returned.
  const toKeyValue = (k: { key: string; readonly: boolean; value: string }) =>
    WRITE_ONLY_KEYS.has(k.key)
      ? { key: k.key, readonly: k.readonly }
      : { key: k.key, readonly: k.readonly, value: k.value }

  let configurationKey: ReturnType<typeof toKeyValue>[]

  if (requestedKeys && requestedKeys.length > 0) {
    configurationKey = []
    for (const reqKey of requestedKeys) {
      const found = allKeys.find((k) => k.key === reqKey)
      if (found) {
        configurationKey.push(toKeyValue(found))
      } else {
        unknownKey.push(reqKey)
      }
    }
  } else {
    configurationKey = allKeys.map(toKeyValue)
  }

  return {
    response: { configurationKey, unknownKey },
  }
}

function handleChangeConfiguration(
  payload: Record<string, unknown>,
): IncomingCallResult {
  const store = useDeviceConfigStore.getState()
  const key = payload.key as string
  const value = payload.value as string

  // Try to update the store; if the key is readonly, reject.
  const entry = store.getAllConfigKeys().find((k) => k.key === key)
  if (!entry) {
    return { response: { status: 'NotSupported' } }
  }
  if (entry.readonly) {
    return { response: { status: 'Rejected' } }
  }

  store.setConfigValue(key, value)

  return {
    response: { status: 'Accepted' },
    sideEffects: [
      {
        type: 'CONFIG_CHANGED',
        data: { key, value },
      },
    ],
  }
}

function handleReset(payload: Record<string, unknown>): IncomingCallResult {
  const resetType = (payload.type as string) ?? 'Soft'

  return {
    response: { status: 'Accepted' },
    sideEffects: [
      {
        type: 'RESET',
        data: { resetType },
      },
    ],
  }
}

function handleUnlockConnector(
  payload: Record<string, unknown>,
): IncomingCallResult {
  const evseId = (payload.connectorId as number) ?? 1

  return {
    response: { status: 'Unlocked' },
    sideEffects: [
      {
        type: 'UNLOCK_CONNECTOR',
        data: { evseId },
      },
    ],
  }
}

function handleChangeAvailability(
  payload: Record<string, unknown>,
): IncomingCallResult {
  const evseId = (payload.connectorId as number) ?? 0
  const operationalStatus = (payload.type as string) ?? 'Operative'

  return {
    response: { status: 'Accepted' },
    sideEffects: [
      {
        type: 'CHANGE_AVAILABILITY',
        data: { evseId, operationalStatus },
      },
    ],
  }
}

function handleClearCache(): IncomingCallResult {
  return {
    response: { status: 'Accepted' },
    sideEffects: [{ type: 'CLEAR_CACHE', data: {} }],
  }
}

function handleTriggerMessage(
  payload: Record<string, unknown>,
): IncomingCallResult {
  const requestedMessage = payload.requestedMessage as string
  const evseId = payload.connectorId as number | undefined

  return {
    response: { status: 'Accepted' },
    sideEffects: [
      {
        type: 'TRIGGER_MESSAGE',
        data: {
          requestedMessage,
          ...(evseId !== undefined ? { evseId } : {}),
        },
      },
    ],
  }
}

function handleReserveNow(
  payload: Record<string, unknown>,
): IncomingCallResult {
  const connectorId = (payload.connectorId as number) ?? 1
  const reservationId = payload.reservationId as number
  const idTag = payload.idTag as string
  const expiryDate = payload.expiryDate as string

  return {
    response: { status: 'Accepted' },
    sideEffects: [
      {
        type: 'RESERVE_NOW',
        data: { connectorId, reservationId, idTag, expiryDate },
      },
    ],
  }
}

function handleCancelReservation(
  payload: Record<string, unknown>,
): IncomingCallResult {
  const reservationId = payload.reservationId as number

  return {
    response: { status: 'Accepted' },
    sideEffects: [
      {
        type: 'CANCEL_RESERVATION',
        data: { reservationId },
      },
    ],
  }
}

function handleSetChargingProfile(
  payload: Record<string, unknown>,
  context: ProtocolContext,
): IncomingCallResult {
  const connectorId = (payload.connectorId as number) ?? 0
  const csChargingProfiles = payload.csChargingProfiles as ChargingProfile | undefined

  if (context.ratedPowerKw(connectorId) === null) {
    return { response: { status: 'Rejected' } }
  }
  if (csChargingProfiles && chargingProfileRejection(context, connectorId, csChargingProfiles, false) !== null) {
    return { response: { status: 'Rejected' } }
  }

  // Install on this charger so the meter simulation and GetCompositeSchedule use it
  if (csChargingProfiles) {
    context.profiles.install(connectorId, csChargingProfiles)
  }

  return {
    response: { status: 'Accepted' },
    sideEffects: [
      {
        type: 'SET_CHARGING_PROFILE',
        data: {
          connectorId: payload.connectorId,
          csChargingProfiles: payload.csChargingProfiles,
        },
      },
    ],
  }
}

function handleClearChargingProfile(
  payload: Record<string, unknown>,
  context: ProtocolContext,
): IncomingCallResult {
  // OCPP 1.6 section 5.5: every given field narrows the selection; Unknown
  // when no installed profile matches.
  const removed = context.profiles.clear({
    id: payload.id as number | undefined,
    evseId: payload.connectorId as number | undefined,
    purpose: payload.chargingProfilePurpose as string | undefined,
    stackLevel: payload.stackLevel as number | undefined,
  })
  if (removed === 0) return { response: { status: 'Unknown' } }

  return {
    response: { status: 'Accepted' },
    sideEffects: [{ type: 'CLEAR_CHARGING_PROFILE', data: {} }],
  }
}

function handleGetCompositeSchedule(
  payload: Record<string, unknown>,
  context: ProtocolContext,
): IncomingCallResult {
  const connectorId = (payload.connectorId as number) ?? 1
  const duration = payload.duration as number | undefined
  const now = new Date()

  const chargingSchedule = compositeSchedule(context, connectorId, {
    durationSec: duration,
    chargingRateUnit: payload.chargingRateUnit as string | undefined,
    now,
  })
  if (!chargingSchedule) return { response: { status: 'Rejected' } }

  return {
    response: {
      status: 'Accepted',
      connectorId,
      scheduleStart: now.toISOString(),
      chargingSchedule,
    },
  }
}

function handleGetDiagnostics(): IncomingCallResult {
  return {
    response: {
      fileName: `diagnostics-${Date.now()}.log`,
    },
    sideEffects: [{ type: 'GET_DIAGNOSTICS', data: {} }],
  }
}

function handleUpdateFirmware(
  payload: Record<string, unknown>,
): IncomingCallResult {
  const location = typeof payload.location === 'string' ? payload.location : undefined

  return {
    response: {},
    sideEffects: [{
      type: 'UPDATE_FIRMWARE',
      data: {
        location,
        firmware: { location, version: 'unknown' },
      },
    }],
  }
}

function handleSendLocalList(
  payload: Record<string, unknown>,
): IncomingCallResult {
  const listVersion = (payload.listVersion as number) ?? 0
  const updateType = (payload.updateType as 'Full' | 'Differential') ?? 'Full'
  const entries = payload.localAuthorizationList as Array<{
    idTag: string
    idTagInfo?: { status: string; expiryDate?: string; parentIdTag?: string }
  }> | undefined

  localAuthStore.updateList(listVersion, updateType, entries)

  return {
    response: { status: 'Accepted' },
    sideEffects: [{ type: 'SEND_LOCAL_LIST', data: {} }],
  }
}

function handleGetLocalListVersion(): IncomingCallResult {
  return {
    response: { listVersion: localAuthStore.getVersion() },
  }
}

function handleDataTransfer(
  payload: Record<string, unknown>,
): IncomingCallResult {
  return {
    response: { status: 'Accepted' },
    sideEffects: [
      {
        type: 'DATA_TRANSFER',
        data: {
          vendorId: payload.vendorId,
          messageId: payload.messageId,
          data: payload.data,
        },
      },
    ],
  }
}
