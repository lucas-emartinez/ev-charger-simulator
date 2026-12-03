import * as React from 'react'
import { cn } from '@/lib/cn'

const buttonVariants = {
  variant: {
    default: 'bg-primary text-white hover:bg-primary-hover active:bg-primary-dim',
    secondary:
      'bg-surface text-text border border-border hover:bg-surface-hover hover:border-border-hover active:bg-surface-active',
    destructive: 'bg-error text-white hover:brightness-110 active:bg-error-dim',
    outline:
      'border border-border bg-transparent text-text hover:bg-surface-hover hover:border-border-hover active:bg-surface-active',
    ghost: 'bg-transparent text-text-muted hover:bg-surface-hover hover:text-text active:bg-surface-active',
    link: 'bg-transparent text-primary underline-offset-4 hover:underline hover:text-primary-hover'
  },
  size: {
    sm: 'h-8 px-3 text-xs gap-1.5 rounded',
    default: 'h-9 px-4 text-sm gap-2 rounded-md',
    lg: 'h-11 px-6 text-sm gap-2.5 rounded-md',
    icon: 'h-9 w-9 rounded-md'
  }
} as const

type ButtonVariant = keyof typeof buttonVariants.variant
type ButtonSize = keyof typeof buttonVariants.size

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'default', size = 'default', ...props }, ref) => {
    return (
      <button
        ref={ref}
        className={cn(
          'inline-flex items-center justify-center font-medium transition-colors duration-150',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background',
          'disabled:pointer-events-none disabled:opacity-50',
          buttonVariants.variant[variant],
          buttonVariants.size[size],
          className
        )}
        {...props}
      />
    )
  }
)
Button.displayName = 'Button'

export { Button, type ButtonProps, type ButtonVariant, type ButtonSize }
