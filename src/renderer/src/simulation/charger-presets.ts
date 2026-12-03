// ---------------------------------------------------------------------------
// Charger Model Presets
// ---------------------------------------------------------------------------
// Predefined charger hardware profiles for realistic BootNotification
// simulation. Each preset defines the vendor, model, EVSE topology, and
// connector configuration matching real-world hardware specifications.
//
// These presets are a curated subset of common commercial charger models.
// Connector types use OCPP 2.0.1 enum values.
// ---------------------------------------------------------------------------

import type { EvseConfig, ChargerType } from '@/types/charger'

export interface ChargerPreset {
  /** Display name */
  name: string
  /** Manufacturer / vendor name (sent in BootNotification) */
  vendor: string
  /** Model name (sent in BootNotification) */
  model: string
  /** Charger category for grouping */
  category: 'ac' | 'dc_fast' | 'dc_ultrafast'
  /** Total station output power in kW */
  totalPowerKw: number
  /** Charger type */
  chargerType: ChargerType
  /** EVSE + connector topology */
  evses: EvseConfig[]
}

export const CHARGER_PRESETS: ChargerPreset[] = [
  // -- AC Level 2 ----------------------------------------------------------
  {
    name: 'Wallbox Pulsar Plus (22kW)',
    vendor: 'Wallbox',
    model: 'Pulsar Plus',
    category: 'ac',
    totalPowerKw: 22,
    chargerType: 'AC',
    evses: [
      { id: 1, connectors: [{ id: 1, type: 'sType2', maxPowerKw: 22, maxVoltage: 400, maxAmperage: 32, phaseConfig: { count: 3 } }] },
    ],
  },
  {
    name: 'ABB Terra AC Wallbox (22kW)',
    vendor: 'ABB',
    model: 'Terra AC Wallbox',
    category: 'ac',
    totalPowerKw: 22,
    chargerType: 'AC',
    evses: [
      { id: 1, connectors: [{ id: 1, type: 'sType2', maxPowerKw: 22, maxVoltage: 400, maxAmperage: 32, phaseConfig: { count: 3 } }] },
    ],
  },
  {
    name: 'ABB Terra AC W7 (7.4kW)',
    vendor: 'ABB',
    model: 'Terra AC W7-T-0',
    category: 'ac',
    totalPowerKw: 7.4,
    chargerType: 'AC',
    evses: [
      { id: 1, connectors: [{ id: 1, type: 'sType2', maxPowerKw: 7.4, maxVoltage: 230, maxAmperage: 32, phaseConfig: { count: 1 } }] },
    ],
  },
  {
    name: 'EVBox Elvi (22kW)',
    vendor: 'EVBox',
    model: 'Elvi',
    category: 'ac',
    totalPowerKw: 22,
    chargerType: 'AC',
    evses: [
      { id: 1, connectors: [{ id: 1, type: 'sType2', maxPowerKw: 22, maxVoltage: 400, maxAmperage: 32, phaseConfig: { count: 3 } }] },
    ],
  },
  {
    name: 'Schneider EVlink Parking (2x22kW)',
    vendor: 'Schneider Electric',
    model: 'EVlink Parking',
    category: 'ac',
    totalPowerKw: 44,
    chargerType: 'AC',
    evses: [
      { id: 1, connectors: [{ id: 1, type: 'sType2', maxPowerKw: 22, maxVoltage: 400, maxAmperage: 32, phaseConfig: { count: 3 } }] },
      { id: 2, connectors: [{ id: 1, type: 'sType2', maxPowerKw: 22, maxVoltage: 400, maxAmperage: 32, phaseConfig: { count: 3 } }] },
    ],
  },
  {
    name: 'Growatt THOR 11kW',
    vendor: 'Growatt',
    model: 'THOR 11AS-P',
    category: 'ac',
    totalPowerKw: 11,
    chargerType: 'AC',
    evses: [
      { id: 1, connectors: [{ id: 1, type: 'sType2', maxPowerKw: 11, maxVoltage: 400, maxAmperage: 16, phaseConfig: { count: 3 } }] },
    ],
  },

  // -- DC Fast -------------------------------------------------------------
  {
    name: 'ABB Terra 54 (50kW)',
    vendor: 'ABB',
    model: 'Terra 54',
    category: 'dc_fast',
    totalPowerKw: 50,
    chargerType: 'DC',
    evses: [
      { id: 1, connectors: [{ id: 1, type: 'cCCS2', maxPowerKw: 50, maxVoltage: 500, maxAmperage: 125 }] },
    ],
  },
  {
    name: 'ABB Terra 124 (120kW)',
    vendor: 'ABB',
    model: 'Terra 124',
    category: 'dc_fast',
    totalPowerKw: 120,
    chargerType: 'DC',
    evses: [
      { id: 1, connectors: [{ id: 1, type: 'cCCS2', maxPowerKw: 120, maxVoltage: 920, maxAmperage: 200 }] },
    ],
  },
  {
    name: 'Tritium RTM75 (75kW)',
    vendor: 'Tritium',
    model: 'RTM75',
    category: 'dc_fast',
    totalPowerKw: 75,
    chargerType: 'DC',
    evses: [
      { id: 1, connectors: [{ id: 1, type: 'cCCS2', maxPowerKw: 75, maxVoltage: 500, maxAmperage: 150 }] },
    ],
  },
  {
    name: 'Wallbox Supernova (65kW)',
    vendor: 'Wallbox',
    model: 'Supernova',
    category: 'dc_fast',
    totalPowerKw: 65,
    chargerType: 'DC',
    evses: [
      { id: 1, connectors: [{ id: 1, type: 'cCCS2', maxPowerKw: 65, maxVoltage: 500, maxAmperage: 150 }] },
    ],
  },
  {
    name: 'Circontrol Raption 50 (50kW)',
    vendor: 'Circontrol',
    model: 'Raption 50',
    category: 'dc_fast',
    totalPowerKw: 50,
    chargerType: 'DC',
    evses: [
      { id: 1, connectors: [{ id: 1, type: 'cCCS2', maxPowerKw: 50, maxVoltage: 500, maxAmperage: 125 }] },
    ],
  },
  {
    name: 'EVBox Troniq 100 (100kW)',
    vendor: 'EVBox',
    model: 'Troniq 100',
    category: 'dc_fast',
    totalPowerKw: 100,
    chargerType: 'DC',
    evses: [
      { id: 1, connectors: [{ id: 1, type: 'cCCS2', maxPowerKw: 100, maxVoltage: 920, maxAmperage: 200 }] },
    ],
  },

  // -- DC Ultrafast --------------------------------------------------------
  {
    name: 'Tritium PKM150 (150kW)',
    vendor: 'Tritium',
    model: 'PKM150',
    category: 'dc_ultrafast',
    totalPowerKw: 150,
    chargerType: 'DC',
    evses: [
      { id: 1, connectors: [{ id: 1, type: 'cCCS2', maxPowerKw: 150, maxVoltage: 920, maxAmperage: 350 }] },
    ],
  },
  {
    name: 'ABB Terra HP 350 (2x175kW)',
    vendor: 'ABB',
    model: 'Terra HP 350',
    category: 'dc_ultrafast',
    totalPowerKw: 350,
    chargerType: 'DC',
    evses: [
      { id: 1, connectors: [{ id: 1, type: 'cCCS2', maxPowerKw: 175, maxVoltage: 920, maxAmperage: 350 }] },
      { id: 2, connectors: [{ id: 1, type: 'cCCS2', maxPowerKw: 175, maxVoltage: 920, maxAmperage: 350 }] },
    ],
  },
  {
    name: 'Alpitronic Hypercharger 300 (2x300kW)',
    vendor: 'Alpitronic',
    model: 'Hypercharger 300',
    category: 'dc_ultrafast',
    totalPowerKw: 300,
    chargerType: 'DC',
    evses: [
      { id: 1, connectors: [{ id: 1, type: 'cCCS2', maxPowerKw: 300, maxVoltage: 920, maxAmperage: 500 }] },
      { id: 2, connectors: [{ id: 1, type: 'cCCS2', maxPowerKw: 300, maxVoltage: 920, maxAmperage: 500 }] },
    ],
  },
  {
    name: 'Wallbox Hypernova (2x200kW)',
    vendor: 'Wallbox',
    model: 'Hypernova',
    category: 'dc_ultrafast',
    totalPowerKw: 400,
    chargerType: 'DC',
    evses: [
      { id: 1, connectors: [{ id: 1, type: 'cCCS2', maxPowerKw: 200, maxVoltage: 920, maxAmperage: 400 }] },
      { id: 2, connectors: [{ id: 1, type: 'cCCS2', maxPowerKw: 200, maxVoltage: 920, maxAmperage: 400 }] },
    ],
  },
  {
    name: 'Tesla Supercharger V4 (350kW)',
    vendor: 'Tesla',
    model: 'Supercharger V4',
    category: 'dc_ultrafast',
    totalPowerKw: 350,
    chargerType: 'DC',
    evses: [
      { id: 1, connectors: [{ id: 1, type: 'cCCS2', maxPowerKw: 350, maxVoltage: 920, maxAmperage: 615 }] },
    ],
  },
  {
    name: 'Siemens Sicharge D (2x160kW)',
    vendor: 'Siemens',
    model: 'Sicharge D',
    category: 'dc_ultrafast',
    totalPowerKw: 320,
    chargerType: 'DC',
    evses: [
      { id: 1, connectors: [{ id: 1, type: 'cCCS2', maxPowerKw: 160, maxVoltage: 920, maxAmperage: 200 }] },
      { id: 2, connectors: [{ id: 1, type: 'cCCS2', maxPowerKw: 160, maxVoltage: 920, maxAmperage: 200 }] },
    ],
  },
  {
    name: 'Kempower C-Series C400 (2x200kW)',
    vendor: 'Kempower',
    model: 'C-Series C400',
    category: 'dc_ultrafast',
    totalPowerKw: 400,
    chargerType: 'DC',
    evses: [
      { id: 1, connectors: [{ id: 1, type: 'cCCS2', maxPowerKw: 200, maxVoltage: 920, maxAmperage: 400 }] },
      { id: 2, connectors: [{ id: 1, type: 'cCCS2', maxPowerKw: 200, maxVoltage: 920, maxAmperage: 400 }] },
    ],
  },
]

/** Category labels for grouping in the UI */
export const CATEGORY_LABELS: Record<ChargerPreset['category'], string> = {
  ac: 'AC Level 2',
  dc_fast: 'DC Fast (25–150 kW)',
  dc_ultrafast: 'DC Ultrafast (150+ kW)',
}
