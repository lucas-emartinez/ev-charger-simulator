// ---------------------------------------------------------------------------
// Local Authorization List Store
// ---------------------------------------------------------------------------
// Stores RFID/token entries sent via SendLocalList (OCPP 1.6) or
// SendLocalList (OCPP 2.0.1). Used for offline authorization when the
// charger cannot reach the CSMS.
// ---------------------------------------------------------------------------

export interface LocalAuthEntry {
  idTag: string
  status: 'Accepted' | 'Blocked' | 'Expired' | 'Invalid' | 'ConcurrentTx'
  expiryDate?: string
  parentIdTag?: string
}

interface LocalAuthState {
  version: number
  entries: Map<string, LocalAuthEntry>
}

const state: LocalAuthState = {
  version: 0,
  entries: new Map(),
}

/**
 * Process a SendLocalList request.
 * updateType: 'Full' replaces entire list, 'Differential' merges.
 */
function updateList(
  listVersion: number,
  updateType: 'Full' | 'Differential',
  localAuthorizationList?: Array<{
    idTag: string | { idToken: string; type?: string }
    idTagInfo?: { status: string; expiryDate?: string; parentIdTag?: string }
  }>,
): void {
  if (updateType === 'Full') {
    state.entries.clear()
  }

  if (localAuthorizationList) {
    for (const entry of localAuthorizationList) {
      // Normalize idTag (v1.6 = string, v2.0.1 = {idToken, type})
      const tag = typeof entry.idTag === 'string'
        ? entry.idTag
        : entry.idTag?.idToken ?? ''

      if (!tag) continue

      const info = entry.idTagInfo
      if (info?.status === 'Invalid' && updateType === 'Differential') {
        // Differential + Invalid = remove entry
        state.entries.delete(tag)
      } else {
        state.entries.set(tag, {
          idTag: tag,
          status: (info?.status as LocalAuthEntry['status']) ?? 'Accepted',
          expiryDate: info?.expiryDate,
          parentIdTag: info?.parentIdTag,
        })
      }
    }
  }

  state.version = listVersion
}

/**
 * Authorize a tag against the local list.
 * Returns the entry if found and not expired, null otherwise.
 */
function authorize(idTag: string): LocalAuthEntry | null {
  const entry = state.entries.get(idTag)
  if (!entry) return null

  // Check expiry
  if (entry.expiryDate && new Date(entry.expiryDate) < new Date()) {
    return { ...entry, status: 'Expired' }
  }

  return entry
}

function getVersion(): number {
  return state.version
}

function getEntryCount(): number {
  return state.entries.size
}

function clear(): void {
  state.entries.clear()
  state.version = 0
}

export const localAuthStore = {
  updateList,
  authorize,
  getVersion,
  getEntryCount,
  clear,
}
