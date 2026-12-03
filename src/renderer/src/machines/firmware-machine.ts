// ---------------------------------------------------------------------------
// Firmware Update State Machine
// ---------------------------------------------------------------------------
// XState v5 state machine that models the complete OCPP firmware update
// lifecycle. States map 1:1 to the OCPP FirmwareStatusEnumType values:
//
//   Idle -> Downloading -> Downloaded -> Installing -> Installed -> (reboot) -> Idle
//                |                           |
//           DownloadFailed            InstallationFailed
//
// Both "Downloading" and "Installing" simulate incremental progress using
// delayed self-transitions driven by the configured speed parameters.
// ---------------------------------------------------------------------------

import { setup, assign, type ActorRefFrom, type SnapshotFrom } from 'xstate'

// -- OCPP FirmwareStatusEnumType string literals ------------------------------

export type FirmwareStatusEnum =
  | 'Idle'
  | 'Downloading'
  | 'Downloaded'
  | 'DownloadFailed'
  | 'Installing'
  | 'Installed'
  | 'InstallationFailed'

// -- Context -----------------------------------------------------------------

export interface FirmwareContext {
  /** Location/URL of the firmware file */
  location: string | null
  /** Target firmware version */
  targetVersion: string | null
  /** Download progress 0-100 */
  downloadProgress: number
  /** Install progress 0-100 */
  installProgress: number
  /** Retrieve date/time (ISO 8601) */
  retrieveDate: string | null
  /** Retry count */
  retryCount: number
  /** Maximum retries */
  maxRetries: number
  /** Current firmware status string (matches OCPP FirmwareStatusEnumType) */
  firmwareStatus: FirmwareStatusEnum
  /** Error message if any */
  lastError: string | null
  /** Simulated download speed (% per tick) */
  downloadSpeedPctPerSec: number
  /** Simulated install speed (% per tick) */
  installSpeedPctPerSec: number
}

// -- Events ------------------------------------------------------------------

export type FirmwareEvent =
  | { type: 'DOWNLOAD_REQUEST'; location: string; version: string; retrieveDate?: string }
  | { type: 'DOWNLOAD_PROGRESS'; progress: number }
  | { type: 'DOWNLOAD_COMPLETE' }
  | { type: 'DOWNLOAD_FAILED'; error: string }
  | { type: 'INSTALL_REQUEST' }
  | { type: 'INSTALL_PROGRESS'; progress: number }
  | { type: 'INSTALL_COMPLETE' }
  | { type: 'INSTALL_FAILED'; error: string }
  | { type: 'REBOOT' }
  | { type: 'RETRY' }
  | { type: 'CANCEL' }
  | { type: 'RESET' }

// -- Defaults ----------------------------------------------------------------

const DEFAULT_CONTEXT: FirmwareContext = {
  location: null,
  targetVersion: null,
  downloadProgress: 0,
  installProgress: 0,
  retrieveDate: null,
  retryCount: 0,
  maxRetries: 3,
  firmwareStatus: 'Idle',
  lastError: null,
  downloadSpeedPctPerSec: 10,
  installSpeedPctPerSec: 5,
}

// -- Tick interval for progress simulation (ms) ------------------------------

const TICK_INTERVAL_MS = 1_000

// -- Machine -----------------------------------------------------------------

export const firmwareMachine = setup({
  types: {
    context: {} as FirmwareContext,
    events: {} as FirmwareEvent,
  },

  actions: {
    assignDownloadRequest: assign({
      location: ({ event }) => {
        if (event.type !== 'DOWNLOAD_REQUEST') return null
        return event.location
      },
      targetVersion: ({ event }) => {
        if (event.type !== 'DOWNLOAD_REQUEST') return null
        return event.version
      },
      retrieveDate: ({ event }) => {
        if (event.type !== 'DOWNLOAD_REQUEST') return null
        return event.retrieveDate ?? null
      },
      downloadProgress: 0,
      installProgress: 0,
      lastError: null,
      firmwareStatus: 'Downloading' as const,
    }),

    assignDownloadProgress: assign({
      downloadProgress: ({ event }) => {
        if (event.type !== 'DOWNLOAD_PROGRESS') return 0
        return Math.min(100, Math.max(0, event.progress))
      },
    }),

    assignDownloadComplete: assign({
      downloadProgress: 100,
      firmwareStatus: 'Downloaded' as const,
    }),

    assignDownloadFailed: assign({
      lastError: ({ event }) => {
        if (event.type !== 'DOWNLOAD_FAILED') return null
        return event.error
      },
      firmwareStatus: 'DownloadFailed' as const,
    }),

    assignInstallRequest: assign({
      installProgress: 0,
      lastError: null,
      firmwareStatus: 'Installing' as const,
    }),

    assignInstallProgress: assign({
      installProgress: ({ event }) => {
        if (event.type !== 'INSTALL_PROGRESS') return 0
        return Math.min(100, Math.max(0, event.progress))
      },
    }),

    assignInstallComplete: assign({
      installProgress: 100,
      firmwareStatus: 'Installed' as const,
    }),

    assignInstallFailed: assign({
      lastError: ({ event }) => {
        if (event.type !== 'INSTALL_FAILED') return null
        return event.error
      },
      firmwareStatus: 'InstallationFailed' as const,
    }),

    assignFirmwareStatus: assign({
      firmwareStatus: (_, params: { status: FirmwareStatusEnum }) => params.status,
    }),

    incrementRetry: assign({
      retryCount: ({ context }) => context.retryCount + 1,
    }),

    resetProgress: assign({
      downloadProgress: 0,
      installProgress: 0,
      lastError: null,
    }),

    resetAll: assign({
      location: null,
      targetVersion: null,
      downloadProgress: 0,
      installProgress: 0,
      retrieveDate: null,
      retryCount: 0,
      firmwareStatus: 'Idle' as const,
      lastError: null,
    }),
  },

  guards: {
    canRetry: ({ context }) => context.retryCount < context.maxRetries,
    isDownloadComplete: ({ context }) => context.downloadProgress >= 100,
    isInstallComplete: ({ context }) => context.installProgress >= 100,
  },

  delays: {
    PROGRESS_TICK: TICK_INTERVAL_MS,
  },
}).createMachine({
  id: 'firmware',
  initial: 'Idle',
  context: { ...DEFAULT_CONTEXT },

  // -- Global RESET transition (available from any state) -------------------
  on: {
    RESET: {
      target: '.Idle',
      actions: 'resetAll',
    },
  },

  states: {
    // -- Idle ---------------------------------------------------------------
    Idle: {
      entry: assign({ firmwareStatus: 'Idle' as const }),
      on: {
        DOWNLOAD_REQUEST: {
          target: 'Downloading',
          actions: 'assignDownloadRequest',
        },
      },
    },

    // -- Downloading --------------------------------------------------------
    Downloading: {
      entry: assign({ firmwareStatus: 'Downloading' as const }),

      after: {
        PROGRESS_TICK: [
          {
            guard: 'isDownloadComplete',
            target: 'Downloaded',
            actions: 'assignDownloadComplete',
          },
          {
            target: 'Downloading',
            actions: assign({
              downloadProgress: ({ context }) =>
                Math.min(100, context.downloadProgress + context.downloadSpeedPctPerSec),
            }),
            reenter: true,
          },
        ],
      },

      on: {
        DOWNLOAD_PROGRESS: {
          actions: 'assignDownloadProgress',
        },
        DOWNLOAD_COMPLETE: {
          target: 'Downloaded',
          actions: 'assignDownloadComplete',
        },
        DOWNLOAD_FAILED: {
          target: 'DownloadFailed',
          actions: 'assignDownloadFailed',
        },
        CANCEL: {
          target: 'Idle',
          actions: 'resetAll',
        },
      },
    },

    // -- Downloaded ---------------------------------------------------------
    Downloaded: {
      entry: assign({ firmwareStatus: 'Downloaded' as const }),
      on: {
        INSTALL_REQUEST: {
          target: 'Installing',
          actions: 'assignInstallRequest',
        },
        CANCEL: {
          target: 'Idle',
          actions: 'resetAll',
        },
      },
    },

    // -- Installing ---------------------------------------------------------
    Installing: {
      entry: assign({ firmwareStatus: 'Installing' as const }),

      after: {
        PROGRESS_TICK: [
          {
            guard: 'isInstallComplete',
            target: 'Installed',
            actions: 'assignInstallComplete',
          },
          {
            target: 'Installing',
            actions: assign({
              installProgress: ({ context }) =>
                Math.min(100, context.installProgress + context.installSpeedPctPerSec),
            }),
            reenter: true,
          },
        ],
      },

      on: {
        INSTALL_PROGRESS: {
          actions: 'assignInstallProgress',
        },
        INSTALL_COMPLETE: {
          target: 'Installed',
          actions: 'assignInstallComplete',
        },
        INSTALL_FAILED: {
          target: 'InstallationFailed',
          actions: 'assignInstallFailed',
        },
      },
    },

    // -- Installed ----------------------------------------------------------
    Installed: {
      entry: assign({ firmwareStatus: 'Installed' as const }),
      on: {
        REBOOT: {
          target: 'Idle',
          actions: 'resetAll',
        },
      },
    },

    // -- DownloadFailed -----------------------------------------------------
    DownloadFailed: {
      entry: assign({ firmwareStatus: 'DownloadFailed' as const }),
      on: {
        RETRY: {
          target: 'Downloading',
          guard: 'canRetry',
          actions: ['incrementRetry', 'resetProgress'],
        },
        CANCEL: {
          target: 'Idle',
          actions: 'resetAll',
        },
      },
    },

    // -- InstallationFailed -------------------------------------------------
    InstallationFailed: {
      entry: assign({ firmwareStatus: 'InstallationFailed' as const }),
      on: {
        RETRY: {
          target: 'Installing',
          guard: 'canRetry',
          actions: ['incrementRetry', 'resetProgress'],
        },
        CANCEL: {
          target: 'Idle',
          actions: 'resetAll',
        },
      },
    },
  },
})

// -- Derived types for external consumers -----------------------------------

export type FirmwareMachine = typeof firmwareMachine
export type FirmwareActor = ActorRefFrom<FirmwareMachine>
export type FirmwareSnapshot = SnapshotFrom<FirmwareMachine>
