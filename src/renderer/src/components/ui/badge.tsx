import * as React from 'react'
import { cn } from '@/lib/cn'

const badgeVariants = {
  default: 'bg-surface-active text-text-muted',
  secondary: 'bg-surface text-text-muted border border-border',
  destructive: 'bg-error/10 text-error',
  outline: 'border border-border text-text-muted bg-transparent',
  success: 'bg-success/10 text-success',
  warning: 'bg-warning/10 text-warning',
  info: 'bg-info/10 text-info'
} as const

type BadgeVariant = keyof typeof badgeVariants

interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant
}

const Badge = React.forwardRef<HTMLSpanElement, BadgeProps>(
  ({ className, variant = 'default', ...props }, ref) => {
    return (
      <span
        ref={ref}
        className={cn(
          'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors',
          badgeVariants[variant],
          className
        )}
        {...props}
      />
    )
  }
)
Badge.displayName = 'Badge'

export { Badge, type BadgeProps, type BadgeVariant }
