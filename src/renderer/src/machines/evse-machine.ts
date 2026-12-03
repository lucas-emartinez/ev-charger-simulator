// ---------------------------------------------------------------------------
// EVSE Lifecycle State Machine (XState v5)
// ---------------------------------------------------------------------------
// Models the full EVSE lifecycle: Available -> Preparing -> Charging ->
// Finishing -> Available, plus Reserved, Unavailable, Faulted, and
// Suspended (EVSE/EV) states. Uses XState v5's setup() API.
// ---------------------------------------------------------------------------

import { setup, assign } from 'xstate'
import type { EvseStatus } from '@/types/evse'

// -- Context ----------------------------------------------------------------

export interface EvseContext {
  evseId: number
  connectorId: number
  status: EvseStatus
  transactionId: string | number | null
  idTag: string | null
  startMeterWh: number
  energyWh: number
  powerKw: number
  soc: number
  errorCode: string
  reservationId: number | null
  preparingTimeoutMs: number
  finishingTimeoutMs: number
}

const DEFAULT_CONTEXT: EvseContext = {
  evseId: 1,
  connectorId: 1,
  status: 'Available',
  transactionId: null,
  idTag: null,
  startMeterWh: 0,
  energyWh: 0,
  powerKw: 0,
  soc: 0,
  errorCode: 'NoError',
  reservationId: null,
  preparingTimeoutMs: 30_000,
  finishingTimeoutMs: 30_000,
}

// -- Events -----------------------------------------------------------------

export type EvseEvent =
  | { type: 'PLUG_IN' }
  | { type: 'PLUG_OUT' }
  | { type: 'AUTH_OK'; idTag: string; transactionId: string | number }
  | { type: 'AUTH_FAIL' }
  | { type: 'START_CHARGING' }
  | { type: 'STOP'; reason: string }
  | { type: 'SUSPEND_EVSE' }
  | { type: 'SUSPEND_EV' }
  | { type: 'RESUME_CHARGING' }
  | { type: 'EV_DISCONNECT' }
  | { type: 'FAULT'; errorCode: string }
  | { type: 'CLEAR' }
  | { type: 'SET_UNAVAIL' }
  | { type: 'SET_AVAIL' }
  | { type: 'RESERVE'; reservationId: number; idTag: string }
  | { type: 'CANCEL_RESERVATION' }
  | { type: 'RESERVATION_EXPIRED' }
  | { type: 'UPDATE_METRICS'; powerKw: number; energyWh: number; soc: number }
  | { type: 'TIMEOUT' }
  | { type: 'REMOTE_START'; idTag: string }
  | { type: 'REMOTE_STOP' }
  | { type: 'RESET'; resetType: 'Soft' | 'Hard' }

// -- Machine Input ----------------------------------------------------------

interface EvseInput {
  evseId: number
  connectorId: number
}

// -- Machine Definition -----------------------------------------------------

export const evseMachine = setup({
  types: {} as {
    context: EvseContext
    events: EvseEvent
    input: EvseInput
  },

  actions: {
    assignTransactionStart: assign({
      transactionId: ({ event }) => {
        if (event.type === 'AUTH_OK') return event.transactionId
        return null
      },
      idTag: ({ event }) => {
        if (event.type === 'AUTH_OK') return event.idTag
        return null
      },
      startMeterWh: ({ context }) => context.energyWh,
    }),

    assignTransactionClear: assign({
      transactionId: () => null,
      idTag: () => null,
      energyWh: () => 0,
      powerKw: () => 0,
      soc: () => 0,
    }),

    assignFault: assign({
      errorCode: ({ event }) => {
        if (event.type === 'FAULT') return event.errorCode
        return 'InternalError'
      },
    }),

    assignClearFault: assign({
      errorCode: () => 'NoError',
    }),

    assignReservation: assign({
      reservationId: ({ event }) => {
        if (event.type === 'RESERVE') return event.reservationId
        return null
      },
      idTag: ({ event }) => {
        if (event.type === 'RESERVE') return event.idTag
        return null
      },
    }),

    assignClearReservation: assign({
      reservationId: () => null,
    }),

    assignMetrics: assign({
      powerKw: ({ event }) => {
        if (event.type === 'UPDATE_METRICS') return event.powerKw
        return 0
      },
      energyWh: ({ event }) => {
        if (event.type === 'UPDATE_METRICS') return event.energyWh
        return 0
      },
      soc: ({ event }) => {
        if (event.type === 'UPDATE_METRICS') return event.soc
        return 0
      },
    }),

    assignStatusAvailable: assign({ status: () => 'Available' as const }),
    assignStatusPreparing: assign({ status: () => 'Preparing' as const }),
    assignStatusCharging: assign({ status: () => 'Charging' as const }),
    assignStatusSuspendedEVSE: assign({ status: () => 'SuspendedEVSE' as const }),
    assignStatusSuspendedEV: assign({ status: () => 'SuspendedEV' as const }),
    assignStatusFinishing: assign({ status: () => 'Finishing' as const }),
    assignStatusReserved: assign({ status: () => 'Reserved' as const }),
    assignStatusUnavailable: assign({ status: () => 'Unavailable' as const }),
    assignStatusFaulted: assign({ status: () => 'Faulted' as const }),

    clearPower: assign({ powerKw: () => 0 }),
  },

  guards: {
    hasReservation: ({ context }) => context.reservationId !== null,
  },

  delays: {
    preparingTimeout: ({ context }) => context.preparingTimeoutMs,
    finishingTimeout: ({ context }) => context.finishingTimeoutMs,
  },
}).createMachine({
  id: 'evse',
  initial: 'Available',

  context: ({ input }) => ({
    ...DEFAULT_CONTEXT,
    evseId: input.evseId,
    connectorId: input.connectorId,
  }),

  states: {
    // -----------------------------------------------------------------------
    // AVAILABLE - Idle, ready for a new session
    // -----------------------------------------------------------------------
    Available: {
      entry: ['assignStatusAvailable'],
      on: {
        PLUG_IN: {
          target: 'Preparing',
        },
        RESERVE: {
          target: 'Reserved',
          actions: ['assignReservation'],
        },
        FAULT: {
          target: 'Faulted',
          actions: ['assignFault'],
        },
        SET_UNAVAIL: {
          target: 'Unavailable',
        },
        REMOTE_START: {
          target: 'Preparing',
          actions: [
            assign({
              idTag: ({ event }) => {
                if (event.type === 'REMOTE_START') return event.idTag
                return null
              },
            }),
          ],
        },
      },
    },

    // -----------------------------------------------------------------------
    // PREPARING - EV plugged in, waiting for authorization
    // -----------------------------------------------------------------------
    Preparing: {
      entry: ['assignStatusPreparing'],
      after: {
        preparingTimeout: {
          target: 'Available',
          actions: ['assignTransactionClear'],
        },
      },
      on: {
        AUTH_OK: {
          target: 'Charging',
          actions: ['assignTransactionStart'],
        },
        AUTH_FAIL: {
          target: 'Available',
          actions: ['assignTransactionClear'],
        },
        TIMEOUT: {
          target: 'Available',
          actions: ['assignTransactionClear'],
        },
        FAULT: {
          target: 'Faulted',
          actions: ['assignFault'],
        },
        EV_DISCONNECT: {
          target: 'Available',
          actions: ['assignTransactionClear'],
        },
        PLUG_OUT: {
          target: 'Available',
          actions: ['assignTransactionClear'],
        },
      },
    },

    // -----------------------------------------------------------------------
    // CHARGING - Active power delivery
    // -----------------------------------------------------------------------
    Charging: {
      entry: ['assignStatusCharging'],
      on: {
        STOP: {
          target: 'Finishing',
          actions: ['clearPower'],
        },
        REMOTE_STOP: {
          target: 'Finishing',
          actions: ['clearPower'],
        },
        SUSPEND_EVSE: {
          target: 'SuspendedEVSE',
          actions: ['clearPower'],
        },
        SUSPEND_EV: {
          target: 'SuspendedEV',
          actions: ['clearPower'],
        },
        EV_DISCONNECT: {
          target: 'Finishing',
          actions: ['clearPower'],
        },
        PLUG_OUT: {
          target: 'Finishing',
          actions: ['clearPower'],
        },
        FAULT: {
          target: 'Faulted',
          actions: ['assignFault', 'clearPower'],
        },
        UPDATE_METRICS: {
          actions: ['assignMetrics'],
        },
        RESET: {
          target: 'Finishing',
          actions: ['clearPower'],
        },
      },
    },

    // -----------------------------------------------------------------------
    // SUSPENDED_EVSE - Charging paused by the EVSE (e.g. power limit)
    // -----------------------------------------------------------------------
    SuspendedEVSE: {
      entry: ['assignStatusSuspendedEVSE'],
      on: {
        RESUME_CHARGING: {
          target: 'Charging',
        },
        STOP: {
          target: 'Finishing',
        },
        REMOTE_STOP: {
          target: 'Finishing',
        },
        EV_DISCONNECT: {
          target: 'Finishing',
        },
        PLUG_OUT: {
          target: 'Finishing',
        },
        FAULT: {
          target: 'Faulted',
          actions: ['assignFault'],
        },
        UPDATE_METRICS: {
          actions: ['assignMetrics'],
        },
        RESET: {
          target: 'Finishing',
        },
      },
    },

    // -----------------------------------------------------------------------
    // SUSPENDED_EV - Charging paused by the EV (e.g. battery management)
    // -----------------------------------------------------------------------
    SuspendedEV: {
      entry: ['assignStatusSuspendedEV'],
      on: {
        RESUME_CHARGING: {
          target: 'Charging',
        },
        STOP: {
          target: 'Finishing',
        },
        REMOTE_STOP: {
          target: 'Finishing',
        },
        EV_DISCONNECT: {
          target: 'Finishing',
        },
        PLUG_OUT: {
          target: 'Finishing',
        },
        FAULT: {
          target: 'Faulted',
          actions: ['assignFault'],
        },
        UPDATE_METRICS: {
          actions: ['assignMetrics'],
        },
        RESET: {
          target: 'Finishing',
        },
      },
    },

    // -----------------------------------------------------------------------
    // FINISHING - Session ended, waiting for EV to unplug
    // -----------------------------------------------------------------------
    Finishing: {
      entry: ['assignStatusFinishing'],
      after: {
        finishingTimeout: {
          target: 'Available',
          actions: ['assignTransactionClear'],
        },
      },
      on: {
        EV_DISCONNECT: {
          target: 'Available',
          actions: ['assignTransactionClear'],
        },
        PLUG_OUT: {
          target: 'Available',
          actions: ['assignTransactionClear'],
        },
        TIMEOUT: {
          target: 'Available',
          actions: ['assignTransactionClear'],
        },
        // Allow new session to interrupt finishing (e.g. back-to-back charges)
        PLUG_IN: {
          target: 'Preparing',
          actions: ['assignTransactionClear'],
        },
        REMOTE_START: {
          target: 'Preparing',
          actions: [
            'assignTransactionClear',
            assign({
              idTag: ({ event }) => {
                if (event.type === 'REMOTE_START') return event.idTag
                return null
              },
            }),
          ],
        },
      },
    },

    // -----------------------------------------------------------------------
    // RESERVED - EVSE reserved for a specific idTag
    // -----------------------------------------------------------------------
    Reserved: {
      entry: ['assignStatusReserved'],
      on: {
        PLUG_IN: {
          target: 'Preparing',
          actions: ['assignClearReservation'],
        },
        CANCEL_RESERVATION: {
          target: 'Available',
          actions: ['assignClearReservation'],
        },
        RESERVATION_EXPIRED: {
          target: 'Available',
          actions: ['assignClearReservation'],
        },
        FAULT: {
          target: 'Faulted',
          actions: ['assignFault', 'assignClearReservation'],
        },
      },
    },

    // -----------------------------------------------------------------------
    // UNAVAILABLE - Taken out of service (maintenance, operator action)
    // -----------------------------------------------------------------------
    Unavailable: {
      entry: ['assignStatusUnavailable'],
      on: {
        SET_AVAIL: {
          target: 'Available',
        },
        FAULT: {
          target: 'Faulted',
          actions: ['assignFault'],
        },
        RESET: {
          target: 'Available',
        },
      },
    },

    // -----------------------------------------------------------------------
    // FAULTED - Hardware or software error
    // -----------------------------------------------------------------------
    Faulted: {
      entry: ['assignStatusFaulted'],
      on: {
        CLEAR: {
          target: 'Available',
          actions: ['assignClearFault', 'assignTransactionClear'],
        },
        RESET: {
          target: 'Available',
          actions: ['assignClearFault', 'assignTransactionClear'],
        },
      },
    },
  },
})

// -- Factory ----------------------------------------------------------------

export function createEvseMachine(evseId: number, connectorId: number) {
  return evseMachine.provide({
    delays: {
      preparingTimeout: ({ context }) => context.preparingTimeoutMs,
      finishingTimeout: ({ context }) => context.finishingTimeoutMs,
    },
  })
}

// -- Type exports for hooks / consumers ------------------------------------

export type EvseMachine = typeof evseMachine
export type { EvseInput }
