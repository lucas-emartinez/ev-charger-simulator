// ---------------------------------------------------------------------------
// UI Preferences Store
// ---------------------------------------------------------------------------
// Manages transient UI state: active navigation tab, console panel sizing,
// sidebar visibility, and message log filter criteria.
// ---------------------------------------------------------------------------

import { create } from 'zustand'

import type { MessageFilter } from './instance-store'

// -- Tab identifiers --------------------------------------------------------

const UI_TAB = {
  Dashboard: 'dashboard',
  Charger: 'charger',
  Scenarios: 'scenarios',
  Configuration: 'configuration',
  Advanced: 'advanced',
  Network: 'network',
} as const

type UiTab = (typeof UI_TAB)[keyof typeof UI_TAB]

// -- Store interface --------------------------------------------------------

interface UiStore {
  activeTab: UiTab
  consolePanelHeight: number
  sidebarCollapsed: boolean
  messageFilter: MessageFilter

  setActiveTab: (tab: UiTab) => void
  setConsolePanelHeight: (height: number) => void
  toggleSidebar: () => void
  setSidebarCollapsed: (collapsed: boolean) => void
  setMessageFilter: (filter: Partial<MessageFilter>) => void
  clearMessageFilter: () => void
}

// -- Store implementation ---------------------------------------------------

export const useUiStore = create<UiStore>((set) => ({
  activeTab: 'dashboard',
  consolePanelHeight: 250,
  sidebarCollapsed: false,
  messageFilter: {},

  setActiveTab: (tab) => set({ activeTab: tab }),

  setConsolePanelHeight: (height) =>
    set({ consolePanelHeight: Math.max(100, Math.min(800, height)) }),

  toggleSidebar: () =>
    set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),

  setSidebarCollapsed: (collapsed) =>
    set({ sidebarCollapsed: collapsed }),

  setMessageFilter: (filter) =>
    set((state) => ({
      messageFilter: { ...state.messageFilter, ...filter },
    })),

  clearMessageFilter: () => set({ messageFilter: {} }),
}))

// Re-export tab constant for external usage
export { UI_TAB }
export type { UiTab }
