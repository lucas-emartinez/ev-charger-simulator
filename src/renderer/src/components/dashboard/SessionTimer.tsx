import { useState, useEffect } from 'react'
import { formatDuration } from '@/lib/formatters'
import { Timer } from 'lucide-react'

interface SessionTimerProps {
  startTime: number | null
}

export function SessionTimer({ startTime }: SessionTimerProps) {
  const [elapsed, setElapsed] = useState(0)

  useEffect(() => {
    if (!startTime) {
      setElapsed(0)
      return
    }

    const interval = setInterval(() => {
      setElapsed(Date.now() - startTime)
    }, 1000)

    return () => clearInterval(interval)
  }, [startTime])

  if (!startTime) return null

  return (
    <div className="flex items-center gap-1.5 text-[10px] text-text-muted">
      <Timer className="h-3 w-3" />
      <span className="font-mono">{formatDuration(elapsed)}</span>
    </div>
  )
}
