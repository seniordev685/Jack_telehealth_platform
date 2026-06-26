import { Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'

interface LoadingSpinnerProps {
  message?: string
  className?: string
  size?: 'sm' | 'md' | 'lg'
  fullScreen?: boolean
}

export function LoadingSpinner({
  message = 'Loading...',
  className,
  size = 'md',
  fullScreen = false,
}: LoadingSpinnerProps) {
  const sizeClasses = {
    sm: 'h-4 w-4',
    md: 'h-8 w-8',
    lg: 'h-12 w-12',
  }

  const containerClasses = fullScreen
    ? 'flex items-center justify-center min-h-[400px]'
    : 'flex items-center justify-center'

  return (
    <div className={cn(containerClasses, className)}>
      <div className="text-center">
        <Loader2 className={cn('animate-spin text-primary mx-auto mb-4', sizeClasses[size])} />
        {message && <p className="text-muted-foreground">{message}</p>}
      </div>
    </div>
  )
}
