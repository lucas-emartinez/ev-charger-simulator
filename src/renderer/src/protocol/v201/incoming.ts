// ---------------------------------------------------------------------------
// OCPP 2.0.1 Incoming Message Handlers (CSMS -> CS)
// ---------------------------------------------------------------------------
// Handles all CSMS-initiated CALL messages for OCPP 2.0.1.
// Returns { response, sideEffects? } like the v16 counterpart.
// ---------------------------------------------------------------------------

import { useDeviceConfigStore } from '../../stores/device-config-store'
import { localAuthStore } from '../../stores/local-auth-store'
import { displayMessageStore, type DisplayMessage } from '../../stores/display-message-store'
import type { ChargingProfile } from '../../stores/charging-profile-store'
import type { IncomingCallResult, ProtocolContext } from '../base'
import { chargingProfileRejection, compositeSchedule } from '../smart-charging'
import type { DeviceVariable } from '../../stores/device-config-store'

/**
 * Dispatch an incoming CALL from the CSMS.
 */
export function handleV201IncomingCall(
  action: string,
  payload: Record<string, unknown>,
  context: ProtocolContext,
): IncomingCallResult {
  switch (action) {
    case 'RequestStartTransaction':
      return handleRequestStartTransaction(payload)
    case 'RequestStopTransaction':
      return handleRequestStopTransaction(payload)
    case 'GetVariables':
      return handleGetVariables(payload)
    case 'SetVariables':
      return handleSetVariables(payload)
    case 'GetBaseReport':
      return handleGetBaseReport(payload)
    case 'Reset':
      return handleReset(payload)
    case 'ChangeAvailability':
      return handleChangeAvailability(payload)
    case 'TriggerMessage':
      return handleTriggerMessage(payload)
    case 'SetChargingProfile':
      return handleSetChargingProfile(payload, context)
    case 'ClearChargingProfile':
      return handleClearChargingProfile(payload, context)
    case 'GetCompositeSchedule':
      return handleGetCompositeSchedule(payload, context)
    case 'ReserveNow':
      return handleReserveNow(payload)
    case 'CancelReservation':
      return handleCancelReservation(payload)
    case 'UnlockConnector':
      return handleUnlockConnector(payload)
    case 'SendLocalList':
      return handleSendLocalList(payload)
    case 'GetLocalListVersion':
      return handleGetLocalListVersion()
    case 'SetDisplayMessage':
      return handleSetDisplayMessage(payload)
    case 'GetDisplayMessages':
      return handleGetDisplayMessages(payload)
    case 'ClearDisplayMessage':
      return handleClearDisplayMessage(payload)
    case 'GetLog':
      return handleGetLog()
    case 'UpdateFirmware':
      return handleUpdateFirmware(payload)
    case 'InstallCertificate':
      return handleInstallCertificate()
    case 'DataTransfer':
      return handleDataTransfer(payload)
    case 'SetNetworkProfile':
      return handleSetNetworkProfile()
    case 'ClearCache':
      return handleClearCache()
    default:
      console.warn(`[V201] Unhandled incoming CALL action: "${action}" — returning NotImplemented`)
      return { response: { status: 'NotImplemented' } }
  }
}

// ---------------------------------------------------------------------------
// Individual Handlers
// ---------------------------------------------------------------------------

function handleRequestStartTransaction(
  payload: Record<string, unknown>,
): IncomingCallResult {
  const evseId = (payload.evseId as number) ?? 1
  const idTokenObj = payload.idToken as
    | { idToken: string; type: string }
    | undefined
  const idTag = idTokenObj?.idToken ?? 'UNKNOWN'
  const remoteStartId = payload.remoteStartId as number | undefined
  const chargingProfile = payload.chargingProfile as ChargingProfile | undefined

  // OCPP 2.0.1 F01: a profile sent with the start request is a TxProfile
  if (chargingProfile && chargingProfile.chargingProfilePurpose !== 'TxProfile') {
    return { response: { status: 'Rejected', statusInfo: { reasonCode: 'InvalidProfile' } } }
  }

  return {
    response: { status: 'Accepted' },
    sideEffects: [
      {
        type: 'REMOTE_START',
        data: { evseId, idTag, remoteStartId, ...(chargingProfile ? { chargingProfile } : {}) },
      },
    ],
  }
}

function handleRequestStopTransaction(
  payload: Record<string, unknown>,
): IncomingCallResult {
  const transactionId = payload.transactionId as string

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

function handleGetVariables(
  payload: Record<string, unknown>,
): IncomingCallResult {
  const store = useDeviceConfigStore.getState()
  const getVariableData = (payload.getVariableData ?? []) as Array<{
    component?: { name?: string; evse?: { id?: number } }
    variable?: { name?: string }
  }>

  const results = getVariableData.map((req) => {
    const comp = req.component ?? {}
    const variable = req.variable ?? {}

    // Look up the requested variable in the device config store
    const found = store.getVariable(comp.name ?? '', variable.name ?? '')

    // WriteOnly values (e.g. SecurityCtrlr.BasicAuthPassword) are never read
    // back (OCPP 2.0.1 B06.FR.04 / part 2 section 1.2 Mutability)
    if (found?.mutability === 'WriteOnly') {
      return {
        attributeStatus: 'Rejected',
        component: comp,
        variable,
      }
    }

    if (found) {
      return {
        attributeStatus: 'Accepted',
        component: comp,
        variable,
        attributeValue: found.value,
      }
    }

    return {
      attributeStatus: 'UnknownVariable',
      component: comp,
      variable,
    }
  })

  return { response: { getVariableResult: results } }
}

function handleSetVariables(
  payload: Record<string, unknown>,
): IncomingCallResult {
  const store = useDeviceConfigStore.getState()
  const setVariableData = (payload.setVariableData ?? []) as Array<{
    component?: { name?: string }
    variable?: { name?: string }
    attributeValue?: string
  }>

  const results = setVariableData.map((entry) => {
    const compName = entry.component?.name ?? ''
    const varName = entry.variable?.name ?? ''
    const value = entry.attributeValue ?? ''

    // Check if the variable exists in the store
    const found = store.getVariable(compName, varName)
    if (!found) {
      return {
        attributeStatus: 'UnknownVariable',
        component: entry.component,
        variable: entry.variable,
      }
    }

    // Attempt to set – returns false if readonly
    const success = store.setVariable(compName, varName, value)

    return {
      attributeStatus: success ? 'Accepted' : 'Rejected',
      component: entry.component,
      variable: entry.variable,
    }
  })

  return {
    response: { setVariableResult: results },
    sideEffects: [
      {
        type: 'SET_VARIABLES',
        data: { setVariableData },
      },
    ],
  }
}

function handleGetBaseReport(
  payload: Record<string, unknown>,
): IncomingCallResult {
  const requestId = (payload.requestId as number) ?? 1
  const reportBase = payload.reportBase as string

  return {
    response: { status: 'Accepted' },
    sideEffects: [
      {
        type: 'GET_BASE_REPORT',
        data: { requestId, reportBase },
      },
    ],
  }
}

function handleReset(payload: Record<string, unknown>): IncomingCallResult {
  const resetType = (payload.type as string) ?? 'Immediate'
  const evseId = payload.evseId as number | undefined

  return {
    response: { status: 'Accepted' },
    sideEffects: [
      {
        type: 'RESET',
        data: {
          resetType,
          ...(evseId !== undefined ? { evseId } : {}),
        },
      },
    ],
  }
}

function handleChangeAvailability(
  payload: Record<string, unknown>,
): IncomingCallResult {
  const operationalStatus =
    (payload.operationalStatus as string) ?? 'Operative'
  const evse = payload.evse as { id?: number } | undefined

  return {
    response: { status: 'Accepted' },
    sideEffects: [
      {
        type: 'CHANGE_AVAILABILITY',
        data: {
          operationalStatus,
          ...(typeof evse?.id === 'number' ? { evseId: evse.id } : {}),
        },
      },
    ],
  }
}

function handleTriggerMessage(
  payload: Record<string, unknown>,
): IncomingCallResult {
  const requestedMessage = payload.requestedMessage as string
  const evse = payload.evse as { id?: number } | undefined

  return {
    response: { status: 'Accepted' },
    sideEffects: [
      {
        type: 'TRIGGER_MESSAGE',
        data: {
          requestedMessage,
          ...(evse ? { evseId: evse.id } : {}),
        },
      },
    ],
  }
}

function handleSetChargingProfile(
  payload: Record<string, unknown>,
  context: ProtocolContext,
): IncomingCallResult {
  const evseId = (payload.evseId as number) ?? 0
  const chargingProfile = payload.chargingProfile as ChargingProfile | undefined

  if (context.ratedPowerKw(evseId) === null) {
    return { response: { status: 'Rejected', statusInfo: { reasonCode: 'UnknownEvse' } } }
  }
  const rejection = chargingProfile ? chargingProfileRejection(context, evseId, chargingProfile, true) : null
  if (rejection !== null) {
    return { response: { status: 'Rejected', statusInfo: { reasonCode: rejection } } }
  }

  // Install on this charger so the meter simulation and GetCompositeSchedule use it
  if (chargingProfile) {
    context.profiles.install(evseId, chargingProfile)
  }

  return {
    response: { status: 'Accepted' },
    sideEffects: [
      {
        type: 'SET_CHARGING_PROFILE',
        data: {
          evseId: payload.evseId,
          chargingProfile: payload.chargingProfile,
        },
      },
    ],
  }
}

function handleClearChargingProfile(
  payload: Record<string, unknown>,
  context: ProtocolContext,
): IncomingCallResult {
  // OCPP 2.0.1 K10: chargingProfileId and/or the criteria select what to
  // clear; Unknown when nothing matches.
  const criteria = payload.chargingProfileCriteria as
    | { evseId?: number; chargingProfilePurpose?: string; stackLevel?: number }
    | undefined
  const removed = context.profiles.clear({
    id: payload.chargingProfileId as number | undefined,
    evseId: criteria?.evseId,
    purpose: criteria?.chargingProfilePurpose,
    stackLevel: criteria?.stackLevel,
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
  const evseId = (payload.evseId as number) ?? 1
  const duration = payload.duration as number | undefined
  const now = new Date()
  const schedule = compositeSchedule(context, evseId, {
    durationSec: duration,
    chargingRateUnit: payload.chargingRateUnit as string | undefined,
    now,
  })

  if (!schedule) {
    return { response: { status: 'Rejected', statusInfo: { reasonCode: 'UnknownEvse' } } }
  }

  return {
    response: {
      status: 'Accepted',
      schedule: {
        evseId,
        duration: schedule.duration ?? duration ?? 0,
        scheduleStart: now.toISOString(),
        chargingRateUnit: schedule.chargingRateUnit,
        chargingSchedulePeriod: schedule.chargingSchedulePeriod,
      },
    },
  }
}

function handleReserveNow(
  payload: Record<string, unknown>,
): IncomingCallResult {
  const reservationId = payload.id as number
  const evseId = payload.evseId as number | undefined
  const idTokenObj = payload.idToken as
    | { idToken: string; type: string }
    | undefined
  const expiryDateTime = payload.expiryDateTime as string

  return {
    response: { status: 'Accepted' },
    sideEffects: [
      {
        type: 'RESERVE_NOW',
        data: {
          reservationId,
          idTag: idTokenObj?.idToken,
          expiryDateTime,
          ...(evseId !== undefined ? { evseId } : {}),
        },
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

function handleUnlockConnector(
  payload: Record<string, unknown>,
): IncomingCallResult {
  const evseId = (payload.evseId as number) ?? 1
  const connectorId = (payload.connectorId as number) ?? 1

  return {
    response: { status: 'Unlocked' },
    sideEffects: [
      {
        type: 'UNLOCK_CONNECTOR',
        data: { evseId, connectorId },
      },
    ],
  }
}

function handleSendLocalList(
  payload: Record<string, unknown>,
): IncomingCallResult {
  const versionNumber = (payload.versionNumber as number) ?? 0
  const updateType = (payload.updateType as 'Full' | 'Differential') ?? 'Full'
  const entries = payload.localAuthorizationList as Array<{
    idTag: { idToken: string; type?: string }
    idTagInfo?: { status: string; expiryDate?: string }
  }> | undefined

  localAuthStore.updateList(versionNumber, updateType, entries)

  return {
    response: { status: 'Accepted' },
    sideEffects: [{ type: 'SEND_LOCAL_LIST', data: {} }],
  }
}

function handleGetLocalListVersion(): IncomingCallResult {
  return { response: { versionNumber: localAuthStore.getVersion() } }
}

function handleSetDisplayMessage(
  payload: Record<string, unknown>,
): IncomingCallResult {
  const msg = payload.message as DisplayMessage | undefined
  if (msg) {
    displayMessageStore.setMessage(msg)
  }
  return {
    response: { status: 'Accepted' },
    sideEffects: [{ type: 'SET_DISPLAY_MESSAGE', data: {} }],
  }
}

function handleGetDisplayMessages(
  payload: Record<string, unknown>,
): IncomingCallResult {
  const ids = payload.id as number[] | undefined
  const priority = payload.priority as string | undefined

  let msgs: DisplayMessage[]
  if (ids?.length) {
    msgs = ids
      .map((id) => displayMessageStore.getMessage(id))
      .filter((m): m is DisplayMessage => m !== undefined)
  } else {
    msgs = displayMessageStore.getMessages({ priority })
  }

  return {
    response: {
      status: msgs.length > 0 ? 'Accepted' : 'Unknown',
    },
    sideEffects: [{ type: 'GET_DISPLAY_MESSAGES', data: {} }],
  }
}

function handleClearDisplayMessage(
  payload: Record<string, unknown>,
): IncomingCallResult {
  const id = payload.id as number
  const cleared = displayMessageStore.clearMessage(id)
  return {
    response: { status: cleared ? 'Accepted' : 'Unknown' },
    sideEffects: [{ type: 'CLEAR_DISPLAY_MESSAGE', data: {} }],
  }
}

function handleGetLog(): IncomingCallResult {
  return {
    response: {
      status: 'Accepted',
      filename: `log-${Date.now()}.txt`,
    },
    sideEffects: [{ type: 'GET_LOG', data: {} }],
  }
}

function handleUpdateFirmware(
  payload: Record<string, unknown>,
): IncomingCallResult {
  const firmware = payload.firmware && typeof payload.firmware === 'object'
    ? payload.firmware as Record<string, unknown>
    : undefined
  const rawLocation = firmware?.location ?? payload.location
  const location = typeof rawLocation === 'string' ? rawLocation : undefined

  return {
    response: { status: 'Accepted' },
    sideEffects: [{
      type: 'UPDATE_FIRMWARE',
      data: {
        location,
        firmware,
      },
    }],
  }
}

function handleInstallCertificate(): IncomingCallResult {
  return {
    response: { status: 'Accepted' },
    sideEffects: [{ type: 'INSTALL_CERTIFICATE', data: {} }],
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

function handleSetNetworkProfile(): IncomingCallResult {
  return {
    response: { status: 'Accepted' },
    sideEffects: [{ type: 'SET_NETWORK_PROFILE', data: {} }],
  }
}

function handleClearCache(): IncomingCallResult {
  return {
    response: { status: 'Accepted' },
    sideEffects: [{ type: 'CLEAR_CACHE', data: {} }],
  }
}

/**
 * Report data for NotifyReport. WriteOnly variables are listed without their
 * value so a base report never leaks a secret such as the basic-auth password.
 */
export function buildReportData(variables: DeviceVariable[]): Array<Record<string, unknown>> {
  return variables.map((v) => ({
    component: { name: v.component },
    variable: { name: v.variable },
    variableAttribute: [
      v.mutability === 'WriteOnly'
        ? { mutability: v.mutability }
        : { value: v.value, mutability: v.mutability },
    ],
  }))
}
