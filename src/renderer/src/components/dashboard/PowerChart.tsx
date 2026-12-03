import { useRef, useMemo } from 'react'
import { AreaChart, Area, XAxis, YAxis, ResponsiveContainer } from 'recharts'

interface PowerChartProps {
  powerHistory: { time: number; power: number }[]
  maxPowerKw: number
  className?: string
}

export function PowerChart({ powerHistory, maxPowerKw, className }: PowerChartProps) {
  const data = useMemo(() => {
    const last60 = powerHistory.slice(-60)
    return last60.map((p, i) => ({
      idx: i,
      power: p.power,
    }))
  }, [powerHistory])

  if (data.length < 2) {
    return (
      <div className={`flex h-full items-center justify-center text-[10px] text-text-dim ${className ?? ''}`}>
        Waiting for data...
      </div>
    )
  }

  return (
    <div className={className}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 2, right: 0, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="powerGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--color-primary)" stopOpacity={0.3} />
              <stop offset="100%" stopColor="var(--color-primary)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <YAxis
            domain={[0, maxPowerKw * 1.1]}
            hide
          />
          <XAxis hide dataKey="idx" />
          <Area
            type="monotone"
            dataKey="power"
            stroke="var(--color-primary)"
            strokeWidth={1.5}
            fill="url(#powerGradient)"
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}
