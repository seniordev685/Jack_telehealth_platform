'use client'

import * as React from 'react'
import { X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'

interface MultiSelectBadgeProps {
  options: string[]
  selected: string[]
  onChange: (selected: string[]) => void
  placeholder?: string
  className?: string
  badgeVariant?: 'default' | 'secondary' | 'destructive' | 'outline' | 'purple'
  badgeClassName?: string
}

export function MultiSelectBadge({
  options,
  selected,
  onChange,
  placeholder = 'Select items...',
  className = '',
  badgeVariant = 'secondary',
  badgeClassName = '',
}: MultiSelectBadgeProps) {
  const inputRef = React.useRef<HTMLInputElement>(null)
  const containerRef = React.useRef<HTMLDivElement>(null)
  const [open, setOpen] = React.useState(false)
  const [inputValue, setInputValue] = React.useState('')

  const handleUnselect = (item: string) => {
    onChange(selected.filter(s => s !== item))
  }

  const handleSelect = (option: string) => {
    setInputValue('')
    onChange([...selected, option])
    // Keep focus on input after selection
    inputRef.current?.focus()
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Delete' || e.key === 'Backspace') {
      if (inputValue === '' && selected.length > 0) {
        onChange(selected.slice(0, -1))
      }
    }
    if (e.key === 'Escape') {
      inputRef.current?.blur()
      setOpen(false)
    }
  }

  // Filter options based on search input and already selected items
  const selectables = options.filter(option => {
    if (selected.includes(option)) return false
    if (inputValue.trim() === '') return true
    return option.toLowerCase().includes(inputValue.toLowerCase())
  })

  // Close dropdown when clicking outside
  React.useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <div className="group rounded-md border border-input px-3 py-2 text-sm ring-offset-background focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 min-h-[42px]">
        <div className="flex flex-wrap gap-1.5">
          {selected.map(item => {
            const variant = badgeVariant === 'purple' ? 'secondary' : badgeVariant
            const purpleClass =
              badgeVariant === 'purple'
                ? 'bg-purple-100 text-purple-700 hover:bg-purple-200 dark:bg-purple-900 dark:text-purple-100'
                : ''

            return (
              <Badge
                key={item}
                variant={variant}
                className={`rounded-sm ${purpleClass} ${badgeClassName}`}
              >
                {item}
                <button
                  className="ml-1 rounded-full outline-none ring-offset-background focus:ring-2 focus:ring-ring focus:ring-offset-2"
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      handleUnselect(item)
                    }
                  }}
                  onMouseDown={e => {
                    e.preventDefault()
                    e.stopPropagation()
                  }}
                  onClick={() => handleUnselect(item)}
                  type="button"
                >
                  <X className="h-3 w-3 text-muted-foreground hover:text-foreground" />
                </button>
              </Badge>
            )
          })}
          <input
            ref={inputRef}
            value={inputValue}
            onChange={e => setInputValue(e.target.value)}
            onKeyDown={handleKeyDown}
            onFocus={() => setOpen(true)}
            placeholder={selected.length === 0 ? placeholder : ''}
            className="ml-1 flex-1 bg-transparent outline-none placeholder:text-muted-foreground min-w-[120px]"
          />
        </div>
      </div>

      {open && selectables.length > 0 && (
        <div className="absolute top-full left-0 right-0 z-50 mt-2 rounded-md border bg-popover text-popover-foreground shadow-md animate-in fade-in-0 zoom-in-95">
          <div className="max-h-[200px] overflow-auto p-1">
            {selectables.map(option => (
              <div
                key={option}
                onClick={() => handleSelect(option)}
                className="relative flex cursor-pointer select-none items-center rounded-sm px-2 py-1.5 text-sm outline-none hover:bg-accent hover:text-accent-foreground transition-colors"
              >
                {option}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
