'use client'

import { Toaster as Sonner } from 'sonner'
import { CheckCircle2, XCircle, Info, AlertCircle } from 'lucide-react'

type ToasterProps = React.ComponentProps<typeof Sonner>

const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      position="top-right"
      expand={true}
      richColors
      closeButton
      toastOptions={{
        duration: 4000,
        classNames: {
          toast:
            'group toast group-[.toaster]:bg-card group-[.toaster]:text-card-foreground group-[.toaster]:border group-[.toaster]:border-border group-[.toaster]:shadow-xl group-[.toaster]:rounded-lg group-[.toaster]:backdrop-blur-sm',
          description: 'group-[.toast]:text-muted-foreground group-[.toast]:text-sm',
          actionButton:
            'group-[.toast]:bg-primary group-[.toast]:text-primary-foreground group-[.toast]:hover:bg-primary/90 group-[.toast]:rounded-md group-[.toast]:font-medium',
          cancelButton:
            'group-[.toast]:bg-muted group-[.toast]:text-muted-foreground group-[.toast]:hover:bg-muted/80 group-[.toast]:rounded-md',
          success:
            'group-[.toast]:bg-gradient-to-r group-[.toast]:from-green-50 group-[.toast]:to-emerald-50 group-[.toast]:dark:from-green-950/30 group-[.toast]:dark:to-emerald-950/30 group-[.toast]:border-green-200 group-[.toast]:dark:border-green-800 group-[.toast]:shadow-green-100/50 group-[.toast]:dark:shadow-green-900/20',
          error:
            'group-[.toast]:bg-gradient-to-r group-[.toast]:from-red-50 group-[.toast]:to-rose-50 group-[.toast]:dark:from-red-950/30 group-[.toast]:dark:to-rose-950/30 group-[.toast]:border-red-200 group-[.toast]:dark:border-red-800 group-[.toast]:shadow-red-100/50 group-[.toast]:dark:shadow-red-900/20',
          info: 'group-[.toast]:bg-gradient-to-r group-[.toast]:from-blue-50 group-[.toast]:to-cyan-50 group-[.toast]:dark:from-blue-950/30 group-[.toast]:dark:to-cyan-950/30 group-[.toast]:border-blue-200 group-[.toast]:dark:border-blue-800',
          warning:
            'group-[.toast]:bg-gradient-to-r group-[.toast]:from-amber-50 group-[.toast]:to-yellow-50 group-[.toast]:dark:from-amber-950/30 group-[.toast]:dark:to-yellow-950/30 group-[.toast]:border-amber-200 group-[.toast]:dark:border-amber-800',
        },
      }}
      icons={{
        success: <CheckCircle2 className="h-5 w-5 text-green-600 dark:text-green-400" />,
        error: <XCircle className="h-5 w-5 text-red-600 dark:text-red-400" />,
        info: <Info className="h-5 w-5 text-blue-600 dark:text-blue-400" />,
        warning: <AlertCircle className="h-5 w-5 text-amber-600 dark:text-amber-400" />,
      }}
      {...props}
    />
  )
}

export { Toaster }
