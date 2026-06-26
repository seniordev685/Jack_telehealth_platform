'use client'

import { useState, useEffect } from 'react'
import {
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuItem,
} from '@/components/ui/dropdown-menu'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Circle, CircleDot, Moon } from 'lucide-react'
import { useAuth } from '@/lib/auth/context'
import {
  updateUserStatus,
  subscribeToUserStatus,
  type UserStatus,
  type UserStatusData,
} from '@/lib/firebase/messages'
import { addMinutes, addHours, startOfTomorrow } from 'date-fns'

interface UserStatusMenuProps {
  children?: React.ReactNode
}

export function UserStatusMenu({ children: _children }: UserStatusMenuProps) {
  const { user } = useAuth()
  const [currentStatus, setCurrentStatus] = useState<UserStatusData | null>(null)
  const [showDndDialog, setShowDndDialog] = useState(false)
  const [dndDate, setDndDate] = useState<string>('')
  const [dndTime, setDndTime] = useState<string>('01:30')

  useEffect(() => {
    if (!user?.uid) return

    const unsubscribe = subscribeToUserStatus(user.uid, status => {
      setCurrentStatus(status)
    })

    return () => {
      unsubscribe()
    }
  }, [user?.uid])

  const handleStatusChange = async (status: UserStatus, dndUntil?: Date) => {
    if (!user?.uid) return

    try {
      await updateUserStatus(user.uid, status, dndUntil)
    } catch (error) {
      console.error('Error updating status:', error)
    }
  }

  const handleDndDuration = async (duration: string) => {
    if (!user?.uid) return

    let dndUntil: Date | undefined

    switch (duration) {
      case "don't_clear":
        dndUntil = undefined
        break
      case '30_mins':
        dndUntil = addMinutes(new Date(), 30)
        break
      case '1_hour':
        dndUntil = addHours(new Date(), 1)
        break
      case '2_hours':
        dndUntil = addHours(new Date(), 2)
        break
      case 'tomorrow':
        dndUntil = startOfTomorrow()
        break
      case 'custom':
        setShowDndDialog(true)
        return
      default:
        dndUntil = undefined
    }

    await handleStatusChange('do_not_disturb', dndUntil)
  }

  const handleCustomDnd = async () => {
    if (!user?.uid || !dndDate || !dndTime) return

    const dateTime = new Date(`${dndDate}T${dndTime}`)
    if (isNaN(dateTime.getTime())) {
      alert('Invalid date/time')
      return
    }

    await handleStatusChange('do_not_disturb', dateTime)
    setShowDndDialog(false)
    setDndDate('')
    setDndTime('01:30')
  }

  const getStatusIcon = (status: UserStatus) => {
    switch (status) {
      case 'online':
        return <Circle className="h-3 w-3 text-green-500 fill-green-500" />
      case 'away':
        return <Circle className="h-3 w-3 text-yellow-500 fill-yellow-500" />
      case 'do_not_disturb':
        return <Moon className="h-3 w-3 text-red-500" />
      case 'offline':
        return <Circle className="h-3 w-3 text-gray-400" />
      default:
        return <Circle className="h-3 w-3 text-gray-400" />
    }
  }

  const status = currentStatus?.status || 'offline'

  return (
    <>
      <DropdownMenuItem onClick={() => handleStatusChange('online')} className="cursor-pointer">
        <div className="flex items-center gap-2 w-full">
          {getStatusIcon('online')}
          <span>Online</span>
          {status === 'online' && <CircleDot className="h-4 w-4 ml-auto" />}
        </div>
      </DropdownMenuItem>

      <DropdownMenuItem onClick={() => handleStatusChange('away')} className="cursor-pointer">
        <div className="flex items-center gap-2 w-full">
          {getStatusIcon('away')}
          <span>Away</span>
          {status === 'away' && <CircleDot className="h-4 w-4 ml-auto" />}
        </div>
      </DropdownMenuItem>

      <DropdownMenuSub>
        <DropdownMenuSubTrigger className="cursor-pointer">
          <div className="flex items-center gap-2 w-full">
            {getStatusIcon('do_not_disturb')}
            <span>Do not disturb</span>
            {status === 'do_not_disturb' && <CircleDot className="h-4 w-4 ml-auto" />}
          </div>
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent className="z-[100]">
          <DropdownMenuItem
            onClick={() => handleDndDuration("don't_clear")}
            className="cursor-pointer"
          >
            Don't clear
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => handleDndDuration('30_mins')} className="cursor-pointer">
            30 mins
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => handleDndDuration('1_hour')} className="cursor-pointer">
            1 hour
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => handleDndDuration('2_hours')} className="cursor-pointer">
            2 hours
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => handleDndDuration('tomorrow')}
            className="cursor-pointer"
          >
            Tomorrow
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => handleDndDuration('custom')} className="cursor-pointer">
            Choose date and time
          </DropdownMenuItem>
        </DropdownMenuSubContent>
      </DropdownMenuSub>

      <DropdownMenuItem onClick={() => handleStatusChange('offline')} className="cursor-pointer">
        <div className="flex items-center gap-2 w-full">
          {getStatusIcon('offline')}
          <span>Offline</span>
          {status === 'offline' && <CircleDot className="h-4 w-4 ml-auto" />}
        </div>
      </DropdownMenuItem>

      <Dialog open={showDndDialog} onOpenChange={setShowDndDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Disable notifications until</DialogTitle>
            <DialogDescription>
              Choose when to automatically clear Do not disturb status
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid gap-2">
              <Label htmlFor="date">Date</Label>
              <Input
                id="date"
                type="date"
                value={dndDate}
                onChange={e => setDndDate(e.target.value)}
                min={new Date().toISOString().split('T')[0]}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="time">Time</Label>
              <Input
                id="time"
                type="time"
                value={dndTime}
                onChange={e => setDndTime(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowDndDialog(false)}>
              Cancel
            </Button>
            <Button onClick={handleCustomDnd}>Disable Notifications</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
