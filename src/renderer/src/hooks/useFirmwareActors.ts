// ---------------------------------------------------------------------------
// Firmware Actor Manager (module-level singleton per instanceId)
// ---------------------------------------------------------------------------
// Provides a shared firmware XState actor so both the UI (FirmwareTab) and
// the OCPP side-effect handler (useOcppConnection) operate on the SAME actor.
//
// Usage:
//   const { state, stateName, send, getActor } = useFirmwareActors(instanceId)
// ---------------------------------------------------------------------------

import { useState, useEffect, useCallback } from 'react'
import { createActor, type AnyActorRef } from 'xstate'
import { firmwareMachine, type FirmwareEvent, type FirmwareContext } from '@/machines/firmware-machine'

const actorMap = new Map<string, AnyActorRef>()

/** Get or create the singleton firmware actor for an instance. */
export function getFirmwareActor(instanceId: string): AnyActorRef {
  let actor = actorMap.get(instanceId)
  if (!actor) {
    actor = createActor(firmwareMachine)
    actor.start()
    actorMap.set(instanceId, actor)
  }
  return actor
}

/** Clean up when a charger instance is permanently removed. */
export function cleanupFirmwareActor(instanceId: string): void {
  const actor = actorMap.get(instanceId)
  if (actor) {
    actor.stop()
    actorMap.delete(instanceId)
  }
}

/**
 * React hook that subscribes to the shared firmware actor for a given instance.
 * Both the FirmwareTab UI and the OCPP side-effect handler share this actor.
 */
export function useFirmwareActors(instanceId: string) {
  const actor = getFirmwareActor(instanceId)
  const [state, setState] = useState<FirmwareContext>(() => actor.getSnapshot().context as FirmwareContext)
  const [stateName, setStateName] = useState<string>(() => String(actor.getSnapshot().value))

  useEffect(() => {
    const sub = actor.subscribe((snapshot) => {
      setState(snapshot.context as FirmwareContext)
      setStateName(String(snapshot.value))
    })
    // Sync initial state in case it changed before subscription
    setState(actor.getSnapshot().context as FirmwareContext)
    setStateName(String(actor.getSnapshot().value))

    return () => sub.unsubscribe()
  }, [actor])

  const send = useCallback((event: FirmwareEvent) => {
    actor.send(event)
  }, [actor])

  return { state, stateName, send, getActor: () => actor }
}
