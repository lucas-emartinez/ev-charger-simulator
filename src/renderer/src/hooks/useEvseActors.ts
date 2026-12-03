// ---------------------------------------------------------------------------
// EVSE Actor Manager Hook
// ---------------------------------------------------------------------------
// Creates and manages XState actors for each EVSE. Syncs actor state back
// to the instance store so the rest of the UI can read from a single
// source of truth without needing XState-aware selectors.
//
// IMPORTANT: Actor maps are module-level singletons keyed by instanceId.
// Multiple components call useOcppConnection() → useEvseActors() but they
// all share the SAME actor map. This avoids the bug where connect() fills
// one component's actorsRef while onMessage fires from another component's
// empty actorsRef.
// ---------------------------------------------------------------------------

import { useCallback, useEffect } from 'react'
import { createActor, type AnyActorRef } from 'xstate'
import { evseMachine, type EvseEvent } from '@/machines/evse-machine'
import { useInstanceStore } from '@/stores/instance-store'
import type { EvseStatus } from '@/types/evse'

type EvseActorMap = Map<number, AnyActorRef>

// Module-level singleton: one actor map per instanceId, shared across all
// components that call useEvseActors(instanceId).
const allActorMaps = new Map<string, EvseActorMap>()

function getActorMap(instanceId: string): EvseActorMap {
  let map = allActorMaps.get(instanceId)
  if (!map) {
    map = new Map()
    allActorMaps.set(instanceId, map)
  }
  return map
}

/**
 * Clean up all actors for a given instance. Call when a charger tab
 * is permanently removed so we don't leak actors.
 */
export function cleanupEvseActors(instanceId: string): void {
  const map = allActorMaps.get(instanceId)
  if (map) {
    for (const actor of map.values()) {
      actor.stop()
    }
    map.clear()
    allActorMaps.delete(instanceId)
  }
}

/**
 * Manages a set of XState EVSE actors (one per configured EVSE).
 * Automatically syncs actor context changes -> instance store.
 *
 * Returns a stable API for sending events to specific EVSE actors.
 */
export function useEvseActors(instanceId: string) {
  /**
   * Initialize actors for the current EVSE config.
   * Stops any existing actors first, then creates fresh ones.
   *
   * Reads evseConfigs directly from the store (not from render-cycle selector)
   * to avoid stale closure issues when called imperatively from connect().
   */
  const initActors = useCallback(() => {
    const store = useInstanceStore.getState()
    const evseConfigs = store.instances[instanceId]?.config.evses ?? []
    const actors = getActorMap(instanceId)

    // Stop existing actors
    for (const actor of actors.values()) {
      actor.stop()
    }
    actors.clear()

    // Also re-init the instance store evses
    store.initEvses(instanceId, evseConfigs)

    // Create one actor per EVSE
    for (const evseConfig of evseConfigs) {
      const connectorId = evseConfig.connectors[0]?.id ?? 1

      const actor = createActor(evseMachine, {
        input: { evseId: evseConfig.id, connectorId },
      })

      // Subscribe to state changes and sync to instance store
      actor.subscribe((snapshot) => {
        const ctx = snapshot.context
        const currentStore = useInstanceStore.getState()

        // Sync status
        currentStore.updateEvseStatus(instanceId, ctx.evseId, ctx.status as EvseStatus)

        // Sync metrics
        currentStore.updateEvseMetrics(instanceId, ctx.evseId, {
          powerKw: ctx.powerKw,
          energyWh: ctx.energyWh,
          soc: ctx.soc,
        })

        // Sync error code
        if (ctx.errorCode !== 'NoError') {
          currentStore.setEvseFault(instanceId, ctx.evseId, ctx.errorCode)
        }
      })

      actor.start()
      actors.set(evseConfig.id, actor)
    }
  }, [instanceId])

  /**
   * Send an event to a specific EVSE actor.
   */
  const sendEvent = useCallback((evseId: number, event: EvseEvent) => {
    const actor = getActorMap(instanceId).get(evseId)
    if (actor) {
      actor.send(event)
    }
  }, [instanceId])

  /**
   * Send an event to ALL EVSE actors.
   */
  const sendToAll = useCallback((event: EvseEvent) => {
    for (const actor of getActorMap(instanceId).values()) {
      actor.send(event)
    }
  }, [instanceId])

  /**
   * Get current XState snapshot for a specific EVSE.
   */
  const getSnapshot = useCallback((evseId: number) => {
    return getActorMap(instanceId).get(evseId)?.getSnapshot()
  }, [instanceId])

  /**
   * Get current state name for a specific EVSE.
   */
  const getStateName = useCallback((evseId: number): string | null => {
    const snapshot = getActorMap(instanceId).get(evseId)?.getSnapshot()
    if (!snapshot) return null
    return String(snapshot.value)
  }, [instanceId])

  /**
   * Check if an actor exists for a given EVSE.
   */
  const hasActor = useCallback((evseId: number): boolean => {
    return getActorMap(instanceId).has(evseId)
  }, [instanceId])

  // Cleanup on unmount — only if this is the last consumer
  // (actors persist in the module-level map until explicitly cleaned up
  // via cleanupEvseActors, which mirrors cleanupInstanceRefs)
  useEffect(() => {
    return () => {
      // Don't clean up here — other components may still be mounted.
      // Cleanup happens via cleanupEvseActors() when the charger tab
      // is permanently removed.
    }
  }, [])

  return {
    initActors,
    sendEvent,
    sendToAll,
    getSnapshot,
    getStateName,
    hasActor,
  }
}
