'use client'

import { useState, useEffect } from 'react'
import { useAuth } from '@/lib/auth/context'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Plus,
  X,
  Loader2,
  CalendarClock,
  MoreVertical,
  Copy,
} from 'lucide-react'
import {
  format,
  startOfWeek,
  endOfWeek,
  startOfDay,
  endOfDay,
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  isWithinInterval,
  isSameDay,
  addDays,
  subMonths,
  addMonths,
  isSameMonth,
} from 'date-fns'
import Link from 'next/link'
import { toast } from 'sonner'

const weekDays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const generateTimeSlots = () => {
  const slots = []
  for (let hour = 0; hour < 24; hour++) {
    for (let minute = 0; minute < 60; minute += 15) {
      const period = hour >= 12 ? 'PM' : 'AM'
      const displayHour = hour === 0 ? 12 : hour > 12 ? hour - 12 : hour
      const displayMinute = minute.toString().padStart(2, '0')
      slots.push(`${displayHour}:${displayMinute} ${period}`)
    }
  }
  return slots
}

const allTimeSlots = generateTimeSlots()
const timeSlots = [
  '9:00 AM',
  '10:00 AM',
  '11:00 AM',
  '12:00 PM',
  '1:00 PM',
  '2:00 PM',
  '3:00 PM',
  '4:00 PM',
  '5:00 PM',
] // For schedule grid display

const timezones = [
  { value: 'Pacific/Honolulu', label: 'Pacific/Honolulu GMT -10:00' },

  { value: 'America/Anchorage', label: 'America/Anchorage GMT -9:00' },

  { value: 'America/Los_Angeles', label: 'America/Los Angeles GMT -8:00' },
  { value: 'America/Vancouver', label: 'America/Vancouver GMT -8:00' },

  { value: 'America/Denver', label: 'America/Denver GMT -7:00' },
  { value: 'America/Phoenix', label: 'America/Phoenix GMT -7:00' },

  { value: 'America/Chicago', label: 'America/Chicago GMT -6:00' },
  { value: 'America/Guatemala', label: 'America/Guatemala GMT -6:00' },
  { value: 'America/Managua', label: 'America/Managua GMT -6:00' },
  { value: 'America/Menominee', label: 'America/Menominee GMT -6:00' },
  { value: 'America/Merida', label: 'America/Merida GMT -6:00' },
  { value: 'America/Mexico_City', label: 'America/Mexico City GMT -6:00' },

  { value: 'America/Bogota', label: 'America/Bogota GMT -5:00' },
  { value: 'America/Havana', label: 'America/Havana GMT -5:00' },
  { value: 'America/Lima', label: 'America/Lima GMT -5:00' },
  { value: 'America/New_York', label: 'America/New York GMT -5:00' },
  { value: 'America/Toronto', label: 'America/Toronto GMT -5:00' },

  { value: 'America/Caracas', label: 'America/Caracas GMT -4:00' },
  { value: 'America/Halifax', label: 'America/Halifax GMT -4:00' },

  { value: 'America/Argentina/Buenos_Aires', label: 'America/Argentina/Buenos Aires GMT -3:00' },
  { value: 'America/Montevideo', label: 'America/Montevideo GMT -3:00' },
  { value: 'America/Santiago', label: 'America/Santiago GMT -3:00' },
  { value: 'America/Sao_Paulo', label: 'America/Sao Paulo GMT -3:00' },

  { value: 'Europe/Dublin', label: 'Europe/Dublin GMT +0:00' },
  { value: 'Europe/Lisbon', label: 'Europe/Lisbon GMT +0:00' },
  { value: 'Europe/London', label: 'Europe/London GMT +0:00' },
  { value: 'UTC', label: 'UTC GMT +0:00' },

  { value: 'Africa/Lagos', label: 'Africa/Lagos GMT +1:00' },
  { value: 'Europe/Amsterdam', label: 'Europe/Amsterdam GMT +1:00' },
  { value: 'Europe/Berlin', label: 'Europe/Berlin GMT +1:00' },
  { value: 'Europe/Brussels', label: 'Europe/Brussels GMT +1:00' },
  { value: 'Europe/Budapest', label: 'Europe/Budapest GMT +1:00' },
  { value: 'Europe/Copenhagen', label: 'Europe/Copenhagen GMT +1:00' },
  { value: 'Europe/Madrid', label: 'Europe/Madrid GMT +1:00' },
  { value: 'Europe/Oslo', label: 'Europe/Oslo GMT +1:00' },
  { value: 'Europe/Paris', label: 'Europe/Paris GMT +1:00' },
  { value: 'Europe/Prague', label: 'Europe/Prague GMT +1:00' },
  { value: 'Europe/Rome', label: 'Europe/Rome GMT +1:00' },
  { value: 'Europe/Stockholm', label: 'Europe/Stockholm GMT +1:00' },
  { value: 'Europe/Vienna', label: 'Europe/Vienna GMT +1:00' },
  { value: 'Europe/Warsaw', label: 'Europe/Warsaw GMT +1:00' },
  { value: 'Europe/Zurich', label: 'Europe/Zurich GMT +1:00' },

  { value: 'Africa/Cairo', label: 'Africa/Cairo GMT +2:00' },
  { value: 'Africa/Johannesburg', label: 'Africa/Johannesburg GMT +2:00' },
  { value: 'Asia/Jerusalem', label: 'Asia/Jerusalem GMT +2:00' },
  { value: 'Europe/Athens', label: 'Europe/Athens GMT +2:00' },
  { value: 'Europe/Bucharest', label: 'Europe/Bucharest GMT +2:00' },
  { value: 'Europe/Helsinki', label: 'Europe/Helsinki GMT +2:00' },
  { value: 'Europe/Kiev', label: 'Europe/Kiev GMT +2:00' },

  { value: 'Africa/Nairobi', label: 'Africa/Nairobi GMT +3:00' },
  { value: 'Asia/Baghdad', label: 'Asia/Baghdad GMT +3:00' },
  { value: 'Asia/Riyadh', label: 'Asia/Riyadh GMT +3:00' },
  { value: 'Europe/Istanbul', label: 'Europe/Istanbul GMT +3:00' },
  { value: 'Europe/Moscow', label: 'Europe/Moscow GMT +3:00' },

  { value: 'Asia/Tehran', label: 'Asia/Tehran GMT +3:30' },

  { value: 'Asia/Dubai', label: 'Asia/Dubai GMT +4:00' },

  { value: 'Asia/Karachi', label: 'Asia/Karachi GMT +5:00' },

  { value: 'Asia/Colombo', label: 'Asia/Colombo GMT +5:30' },
  { value: 'Asia/Kolkata', label: 'Asia/Kolkata GMT +5:30' },

  { value: 'Asia/Dhaka', label: 'Asia/Dhaka GMT +6:00' },

  { value: 'Asia/Bangkok', label: 'Asia/Bangkok GMT +7:00' },
  { value: 'Asia/Jakarta', label: 'Asia/Jakarta GMT +7:00' },

  { value: 'Asia/Hong_Kong', label: 'Asia/Hong Kong GMT +8:00' },
  { value: 'Asia/Kuala_Lumpur', label: 'Asia/Kuala Lumpur GMT +8:00' },
  { value: 'Asia/Manila', label: 'Asia/Manila GMT +8:00' },
  { value: 'Asia/Shanghai', label: 'Asia/Shanghai GMT +8:00' },
  { value: 'Asia/Singapore', label: 'Asia/Singapore GMT +8:00' },
  { value: 'Asia/Taipei', label: 'Asia/Taipei GMT +8:00' },
  { value: 'Australia/Perth', label: 'Australia/Perth GMT +8:00' },

  { value: 'Asia/Seoul', label: 'Asia/Seoul GMT +9:00' },
  { value: 'Asia/Tokyo', label: 'Asia/Tokyo GMT +9:00' },

  { value: 'Australia/Brisbane', label: 'Australia/Brisbane GMT +10:00' },

  { value: 'Australia/Adelaide', label: 'Australia/Adelaide GMT +10:30' },

  { value: 'Australia/Melbourne', label: 'Australia/Melbourne GMT +11:00' },
  { value: 'Australia/Sydney', label: 'Australia/Sydney GMT +11:00' },

  { value: 'Pacific/Fiji', label: 'Pacific/Fiji GMT +12:00' },

  { value: 'Pacific/Auckland', label: 'Pacific/Auckland GMT +13:00' },
]

interface Appointment {
  id: number | string
  appointmentId: string
  patient: string
  patientId: string
  patientEmail?: string
  avatar?: string
  time: string
  duration: number
  day: number
  type: string
  status: string
  scheduledAt: Date
  calComEventId?: string
  providerCalComUsername?: string
}

const statusColors: Record<string, string> = {
  confirmed: 'bg-green-100 text-green-700',
  booked: 'bg-green-100 text-green-700',
  active: 'bg-primary/20 text-primary',
  pending: 'bg-amber-100 text-amber-700',
  cancelled: 'bg-red-100 text-red-700',
  completed: 'bg-blue-100 text-blue-700',
  'in-progress': 'bg-primary/20 text-primary',
  needs_note: 'bg-chart-4/20 text-chart-4',
}

export default function SchedulePage() {
  const { user } = useAuth()
  const [currentWeek, setCurrentWeek] = useState(new Date())
  const [currentDay, setCurrentDay] = useState(new Date())
  const [currentMonth, setCurrentMonth] = useState(new Date())
  const [view, setView] = useState<'day' | 'week' | 'month'>('week')
  const [appointments, setAppointments] = useState<Appointment[]>([])
  const [availability, setAvailability] = useState<
    Array<{ dayOfWeek: number; startTime: string; endTime: string }>
  >([])
  const [refreshKey, setRefreshKey] = useState(0) // Force refresh trigger
  const [loading, setLoading] = useState(false)
  const [showAvailabilityDialog, setShowAvailabilityDialog] = useState(false)
  const [showRescheduleDialog, setShowRescheduleDialog] = useState(false)
  const [selectedAppointment, setSelectedAppointment] = useState<Appointment | null>(null)
  const [todayAppointments, setTodayAppointments] = useState<Appointment[]>([])
  const [stats, setStats] = useState({
    thisWeek: 0,
    availability: 0,
    utilization: 0,
  })

  const [availabilityForm, setAvailabilityForm] = useState<
    Record<number, Array<{ start: string; end: string }>>
  >({
    0: [], // Sunday
    1: [{ start: '9:00 AM', end: '5:00 PM' }], // Monday
    2: [{ start: '9:00 AM', end: '5:00 PM' }], // Tuesday
    3: [{ start: '9:00 AM', end: '5:00 PM' }], // Wednesday
    4: [{ start: '9:00 AM', end: '5:00 PM' }], // Thursday
    5: [{ start: '9:00 AM', end: '5:00 PM' }], // Friday
    6: [], // Saturday
  })
  const [timezone, setTimezone] = useState<string>('America/New_York')

  const getWeekDates = () => {
    const dates = []
    const startOfWeekDate = startOfWeek(currentWeek, { weekStartsOn: 0 })
    for (let i = 0; i < 7; i++) {
      dates.push(addDays(startOfWeekDate, i))
    }
    return dates
  }

  const weekDates = getWeekDates()

  const _getDayAppointments = (date: Date) => {
    const dayStart = startOfDay(date)
    const dayEnd = endOfDay(date)
    return appointments.filter(apt => {
      const aptDate = apt.scheduledAt
      return aptDate >= dayStart && aptDate <= dayEnd
    })
  }

  const getDateAppointments = (date: Date) => {
    return appointments.filter(apt => isSameDay(apt.scheduledAt, date))
  }

  const getMonthDays = () => {
    const monthStart = startOfMonth(currentMonth)
    const monthEnd = endOfMonth(currentMonth)
    const startDate = startOfWeek(monthStart, { weekStartsOn: 0 })
    const endDate = endOfWeek(monthEnd, { weekStartsOn: 0 })
    return eachDayOfInterval({ start: startDate, end: endDate })
  }

  const monthDays = getMonthDays()

  useEffect(() => {
    const loadExistingAvailability = async () => {
      if (!showAvailabilityDialog || !user?.uid) return

      try {
        const response = await fetch(
          `/api/provider/availability?providerId=${encodeURIComponent(user.uid)}`
        )
        const data = await response.json()

        if (data.availability && Array.isArray(data.availability)) {
          const newForm: Record<number, Array<{ start: string; end: string }>> = {
            0: [],
            1: [],
            2: [],
            3: [],
            4: [],
            5: [],
            6: [],
          }

          for (const avail of data.availability) {
            const day = avail.dayOfWeek
            if (!newForm[day]) {
              newForm[day] = []
            }

            const convertTo12Hour = (time24: string): string => {
              const [hours, minutes] = time24.split(':')
              const hour = parseInt(hours, 10)
              const period = hour >= 12 ? 'PM' : 'AM'
              const hour12 = hour % 12 || 12
              return `${hour12}:${minutes || '00'} ${period}`
            }

            newForm[day].push({
              start: convertTo12Hour(avail.startTime),
              end: convertTo12Hour(avail.endTime),
            })
          }

          setAvailabilityForm(newForm)
        }

        const profileResponse = await fetch(`/api/providers/${encodeURIComponent(user.uid)}`)
        const profileData = await profileResponse.json()
        if (profileData.provider?.timezone) {
          setTimezone(profileData.provider.timezone)
        }
      } catch (error) {
        console.error('Error loading existing availability:', error)
      }
    }

    loadExistingAvailability()
  }, [showAvailabilityDialog, user?.uid])

  useEffect(() => {
    const fetchScheduleData = async () => {
      if (!user?.uid) {
        setLoading(false)
        return
      }

      setLoading(true)
      try {
        let startDate: Date
        let endDate: Date

        let apiUrl = `/api/appointments/provider?providerId=${encodeURIComponent(user.uid)}`

        if (view === 'day') {
          startDate = startOfDay(currentDay)
          endDate = endOfDay(currentDay)
          apiUrl += `&startDate=${startDate.toISOString()}&endDate=${endDate.toISOString()}`
        } else if (view === 'month') {
          startDate = startOfMonth(currentMonth)
          endDate = endOfMonth(currentMonth)
          apiUrl += `&startDate=${startDate.toISOString()}&endDate=${endDate.toISOString()}`
        } else {
          startDate = startOfWeek(currentWeek, { weekStartsOn: 0 })
          endDate = endOfWeek(currentWeek, { weekStartsOn: 0 })
          apiUrl += `&weekStart=${startDate.toISOString()}`
        }

        const [appointmentsResponse, availabilityResponse] = await Promise.all([
          fetch(apiUrl),
          fetch(`/api/provider/availability?providerId=${encodeURIComponent(user.uid)}`),
        ])

        const data = await appointmentsResponse.json()
        const availabilityData = await availabilityResponse.json()

        if (data._error) {
          console.error('Provider appointments API returned error:', data._error)
          setAppointments([])
          setTodayAppointments([])
          setStats({
            thisWeek: 0,
            availability: 40,
            utilization: 0,
          })
          setLoading(false)
          return
        }

        const appointmentsList: Appointment[] = []
        const todayAppointmentsList: Appointment[] = []
        const today = new Date()
        const todayStart = startOfDay(today)
        const todayEnd = endOfDay(today)

        if (data.appointments) {
          for (const apt of data.appointments) {
            const scheduledAt = new Date(apt.scheduledAt)
            const timeStr = format(scheduledAt, 'h:mm a')
            const dayIndex = scheduledAt.getDay()

            const appointment: Appointment = {
              id: apt.id,
              appointmentId: apt.appointmentId,
              patient: apt.patient.name,
              patientId: apt.patient.id,
              patientEmail: apt.patient.email,
              avatar: apt.patient.avatarUrl,
              time: timeStr,
              duration: apt.duration,
              day: dayIndex,
              type: apt.type || 'Therapy Session',
              status: apt.status || 'booked',
              scheduledAt,
              calComEventId: apt.calComEventId,
              providerCalComUsername: apt.providerCalComUsername,
            }

            appointmentsList.push(appointment)

            if (isWithinInterval(scheduledAt, { start: todayStart, end: todayEnd })) {
              todayAppointmentsList.push(appointment)
            }
          }
        }

        setTodayAppointments(todayAppointmentsList)

        appointmentsList.sort((a, b) => a.scheduledAt.getTime() - b.scheduledAt.getTime())
        setAppointments(appointmentsList)

        if (availabilityData.availability) {
          setAvailability(availabilityData.availability)
        } else {
          setAvailability([])
        }

        if (data.stats) {
          setStats(data.stats)
        } else {
          setStats({
            thisWeek: 0,
            availability: 40,
            utilization: 0,
          })
        }
      } catch (error) {
        console.error('Error fetching schedule data:', error)
        setAppointments([])
        setTodayAppointments([])
        setAvailability([])
      } finally {
        setLoading(false)
      }
    }

    fetchScheduleData()
  }, [user, currentWeek, currentDay, currentMonth, view, refreshKey])

  const convertTo24Hour = (time12h: string): string => {
    const [time, period] = time12h.split(' ')
    const [hours, minutes] = time.split(':')
    let hour24 = parseInt(hours, 10)

    if (period === 'PM' && hour24 !== 12) {
      hour24 += 12
    } else if (period === 'AM' && hour24 === 12) {
      hour24 = 0
    }

    return `${String(hour24).padStart(2, '0')}:${minutes || '00'}`
  }

  const handleSetAvailability = async () => {
    if (!user?.uid) {
      toast.error('User not found')
      return
    }

    setLoading(true) // Start loading
    try {
      const existingResponse = await fetch(
        `/api/provider/availability?providerId=${encodeURIComponent(user.uid)}`
      )
      const existingData = await existingResponse.json()

      if (existingData.availability && existingData.availability.length > 0) {
        interface AvailabilityItem {
          id: string | number
        }
        const deletePromises = existingData.availability.map((av: AvailabilityItem) =>
          fetch(
            `/api/provider/availability?id=${av.id}&providerId=${encodeURIComponent(user.uid)}`,
            {
              method: 'DELETE',
            }
          )
        )
        await Promise.all(deletePromises)
      }

      const savePromises = []

      for (const [dayStr, timeSlots] of Object.entries(availabilityForm)) {
        const day = parseInt(dayStr, 10)

        if (timeSlots && timeSlots.length > 0) {
          for (const slot of timeSlots) {
            const startTime24 = convertTo24Hour(slot.start)
            const endTime24 = convertTo24Hour(slot.end)

            savePromises.push(
              fetch('/api/provider/availability', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                  providerId: user.uid,
                  dayOfWeek: day,
                  startTime: startTime24,
                  endTime: endTime24,
                  isRecurring: true,
                  skipCalComSync: true, // Skip Cal.com sync for individual saves
                }),
              })
            )
          }
        }
      }

      const saveResults = await Promise.all(savePromises)
      const saveErrors = saveResults.filter(r => !r.ok)

      if (saveErrors.length > 0) {
        throw new Error('Some availability settings failed to save')
      }

      try {
        await fetch('/api/provider/profile', {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            providerId: user.uid,
            timezone,
          }),
        })
      } catch (timezoneError) {
        console.warn('Failed to save timezone:', timezoneError)
      }

      const syncResponse = await fetch('/api/provider/availability/sync-cal-com', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          providerId: user.uid,
          timezone,
        }),
      })

      if (!syncResponse.ok) {
        const syncError = await syncResponse.json()
        console.warn('Cal.com sync failed:', syncError)
        toast.warning(
          'Availability saved to database, but Cal.com sync failed. Please check your Cal.com settings.'
        )
      } else {
        toast.success('Availability settings saved successfully and synced to Cal.com!')
      }

      try {
        await fetch('/api/provider/configure-cal-com', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            providerId: user.uid,
          }),
        })
      } catch (configError) {
        console.warn('Cal.com meeting link configuration failed:', configError)
      }

      setShowAvailabilityDialog(false)

      setAvailabilityForm({
        0: [],
        1: [{ start: '9:00 AM', end: '5:00 PM' }],
        2: [{ start: '9:00 AM', end: '5:00 PM' }],
        3: [{ start: '9:00 AM', end: '5:00 PM' }],
        4: [{ start: '9:00 AM', end: '5:00 PM' }],
        5: [{ start: '9:00 AM', end: '5:00 PM' }],
        6: [],
      })

      setRefreshKey(prev => prev + 1)
    } catch (error: unknown) {
      const err = error instanceof Error ? error : { message: 'Unknown error' }
      console.error('Error setting availability:', error)
      toast.error(err.message || 'Failed to save availability. Please try again.')
    } finally {
      setLoading(false) // Stop loading
    }
  }

  const toggleDayAvailability = (day: number) => {
    setAvailabilityForm(prev => {
      const newForm = { ...prev }
      if (newForm[day] && newForm[day].length > 0) {
        newForm[day] = []
      } else {
        newForm[day] = [{ start: '9:00 AM', end: '5:00 PM' }]
      }
      return newForm
    })
  }

  const addTimeSlot = (day: number) => {
    setAvailabilityForm(prev => {
      const newForm = { ...prev }
      if (!newForm[day]) {
        newForm[day] = []
      }
      newForm[day] = [...newForm[day], { start: '9:00 AM', end: '5:00 PM' }]
      return newForm
    })
  }

  const removeTimeSlot = (day: number, index: number) => {
    setAvailabilityForm(prev => {
      const newForm = { ...prev }
      if (newForm[day]) {
        newForm[day] = newForm[day].filter((_, i) => i !== index)
      }
      return newForm
    })
  }

  const copyTimeSlot = (day: number, index: number) => {
    setAvailabilityForm(prev => {
      const newForm = { ...prev }
      if (newForm[day] && newForm[day][index]) {
        const slotToCopy = newForm[day][index]
        newForm[day] = [...newForm[day], { ...slotToCopy }]
      }
      return newForm
    })
  }

  const updateTimeSlot = (day: number, index: number, field: 'start' | 'end', value: string) => {
    setAvailabilityForm(prev => {
      const newForm = { ...prev }
      if (newForm[day] && newForm[day][index]) {
        newForm[day] = newForm[day].map((slot, i) =>
          i === index ? { ...slot, [field]: value } : slot
        )
      }
      return newForm
    })
  }

  const timeTo24Hour = (time12h: string): string => {
    const [time, period] = time12h.split(' ')
    const [hours, minutes] = time.split(':')
    let hour24 = parseInt(hours, 10)
    if (period === 'PM' && hour24 !== 12) hour24 += 12
    else if (period === 'AM' && hour24 === 12) hour24 = 0
    return `${String(hour24).padStart(2, '0')}:${minutes || '00'}`
  }

  const _isTimeSlotAvailable = (dayIndex: number, time: string): boolean => {
    const time24 = timeTo24Hour(time)
    return availability.some(avail => {
      if (avail.dayOfWeek !== dayIndex) return false

      const start24 =
        typeof avail.startTime === 'string'
          ? avail.startTime.slice(0, 5)
          : format(new Date(`2000-01-01T${avail.startTime}`), 'HH:mm')
      const end24 =
        typeof avail.endTime === 'string'
          ? avail.endTime.slice(0, 5)
          : format(new Date(`2000-01-01T${avail.endTime}`), 'HH:mm')
      return time24 >= start24 && time24 < end24
    })
  }

  const timeToMinutes = (timeStr: string): number => {
    const [time, period] = timeStr.split(' ')
    const [hours, minutes] = time.split(':')
    let hour24 = parseInt(hours, 10)
    if (period === 'PM' && hour24 !== 12) hour24 += 12
    else if (period === 'AM' && hour24 === 12) hour24 = 0
    return hour24 * 60 + parseInt(minutes || '0', 10)
  }

  const getAppointmentsForSlot = (dayIndex: number, time: string) => {
    return appointments.filter(apt => {
      const weekStart = startOfWeek(currentWeek, { weekStartsOn: 0 })
      const targetDate = addDays(weekStart, dayIndex)
      const aptDate = startOfDay(apt.scheduledAt)
      const targetDay = startOfDay(targetDate)

      if (!isSameDay(aptDate, targetDay)) {
        return false
      }

      const aptMinutes = apt.scheduledAt.getHours() * 60 + apt.scheduledAt.getMinutes()
      const slotStartMinutes = timeToMinutes(time)
      const slotEndMinutes = slotStartMinutes + 60 // 1 hour slot

      return aptMinutes >= slotStartMinutes && aptMinutes < slotEndMinutes
    })
  }

  const getAppointmentsForDaySlot = (date: Date, time: string) => {
    return appointments.filter(apt => {
      const aptDate = startOfDay(apt.scheduledAt)
      const targetDate = startOfDay(date)

      if (!isSameDay(aptDate, targetDate)) {
        return false
      }

      const aptMinutes = apt.scheduledAt.getHours() * 60 + apt.scheduledAt.getMinutes()
      const slotStartMinutes = timeToMinutes(time)
      const slotEndMinutes = slotStartMinutes + 60 // 1 hour slot

      return aptMinutes >= slotStartMinutes && aptMinutes < slotEndMinutes
    })
  }

  const handlePrevious = () => {
    if (view === 'day') {
      setCurrentDay(addDays(currentDay, -1))
    } else if (view === 'month') {
      setCurrentMonth(subMonths(currentMonth, 1))
    } else {
      const newDate = new Date(currentWeek)
      newDate.setDate(newDate.getDate() - 7)
      setCurrentWeek(newDate)
    }
  }

  const handleNext = () => {
    if (view === 'day') {
      setCurrentDay(addDays(currentDay, 1))
    } else if (view === 'month') {
      setCurrentMonth(addMonths(currentMonth, 1))
    } else {
      const newDate = new Date(currentWeek)
      newDate.setDate(newDate.getDate() + 7)
      setCurrentWeek(newDate)
    }
  }

  const handleToday = () => {
    const today = new Date()
    if (view === 'day') {
      setCurrentDay(today)
    } else if (view === 'month') {
      setCurrentMonth(today)
    } else {
      setCurrentWeek(today)
    }
  }

  const handleReschedule = (appointment: Appointment, e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault()
      e.stopPropagation()
    }
    if (!appointment.providerCalComUsername || !appointment.calComEventId) {
      toast.error(
        'Rescheduling is not available for this appointment. Cal.com integration is not configured.'
      )
      return
    }
    if (!appointment.patientEmail) {
      toast.error('Patient email is required for rescheduling.')
      return
    }
    setSelectedAppointment(appointment)
    setShowRescheduleDialog(true)
  }

  const getViewTitle = () => {
    if (view === 'day') {
      return format(currentDay, 'MMMM d, yyyy')
    } else if (view === 'month') {
      return format(currentMonth, 'MMMM yyyy')
    } else {
      return `${format(weekDates[0], 'MMM d')} - ${format(weekDates[6], 'MMM d, yyyy')}`
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Schedule</h1>
          <p className="text-sm md:text-base text-muted-foreground">
            Manage your appointments and availability.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            onClick={() => setShowAvailabilityDialog(true)}
            className="w-full sm:w-auto"
          >
            Set Availability
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-4">
        <div className="lg:col-span-3">
          <Card>
            <CardHeader className="p-4 md:p-6">
              <div className="flex flex-col gap-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1 md:gap-2 flex-1 min-w-0">
                    <Button
                      variant="outline"
                      size="icon"
                      onClick={handlePrevious}
                      className="shrink-0 h-8 w-8 md:h-9 md:w-9"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </Button>
                    <CardTitle className="text-sm md:text-base lg:text-lg truncate px-1">
                      {getViewTitle()}
                    </CardTitle>
                    <Button
                      variant="outline"
                      size="icon"
                      onClick={handleNext}
                      className="shrink-0 h-8 w-8 md:h-9 md:w-9"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                  <Select
                    value={view}
                    onValueChange={(value: 'day' | 'week' | 'month') => setView(value)}
                  >
                    <SelectTrigger className="w-24 h-8 md:w-32 md:h-9 shrink-0 text-xs md:text-sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="day">Day</SelectItem>
                      <SelectItem value="week">Week</SelectItem>
                      <SelectItem value="month">Month</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleToday}
                  className="w-full md:w-auto md:self-start text-xs md:text-sm"
                >
                  Today
                </Button>
              </div>
            </CardHeader>
            <CardContent className="p-0 md:p-6">
              {loading ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2 className="h-8 w-8 animate-spin text-primary" />
                </div>
              ) : view === 'day' ? (
                <div className="overflow-x-auto">
                  <div className="min-w-[300px]">
                    <div className="grid grid-cols-2 border-b">
                      <div className="p-2 md:p-3 text-xs md:text-sm font-medium text-muted-foreground">
                        Time
                      </div>
                      <div className="p-2 md:p-3 text-center border-l">
                        <p className="text-xs md:text-sm font-medium text-muted-foreground">
                          {format(currentDay, 'EEE')}
                        </p>
                        <p className="text-base md:text-lg font-semibold text-primary">
                          {format(currentDay, 'MMM d')}
                        </p>
                      </div>
                    </div>
                    <div className="relative">
                      {timeSlots.map(time => {
                        const slotAppointments = getAppointmentsForDaySlot(currentDay, time)
                        const _dayIndex = currentDay.getDay()

                        return (
                          <div key={time} className="grid grid-cols-2 border-b">
                            <div className="p-2 md:p-3 text-xs md:text-sm text-muted-foreground">
                              {time}
                            </div>
                            <div className="border-l p-1 md:p-2 min-h-[60px]">
                              {slotAppointments.length > 0 ? (
                                <div className="space-y-1">
                                  {slotAppointments.map(appointment => (
                                    <div
                                      key={appointment.id}
                                      className="rounded-md bg-primary/10 border border-primary/20 p-2 hover:bg-primary/20 transition-colors"
                                    >
                                      <Link
                                        href={`/dashboard/provider/sessions/${appointment.appointmentId}`}
                                        className="block"
                                      >
                                        <p className="text-xs font-medium truncate">
                                          {appointment.patient}
                                        </p>
                                        <p className="text-xs text-muted-foreground truncate">
                                          {appointment.time}
                                        </p>
                                        <div className="flex items-center justify-between mt-1">
                                          <p className="text-xs text-muted-foreground">
                                            {appointment.duration} min
                                          </p>
                                          <Badge
                                            variant="secondary"
                                            className={`text-[10px] ${statusColors[appointment.status] || ''}`}
                                          >
                                            {appointment.status}
                                          </Badge>
                                        </div>
                                      </Link>
                                      {appointment.status !== 'completed' &&
                                        appointment.status !== 'cancelled' && (
                                          <DropdownMenu>
                                            <DropdownMenuTrigger asChild>
                                              <Button
                                                variant="ghost"
                                                size="icon"
                                                className="absolute top-1 right-1 h-5 w-5"
                                                onClick={e => e.stopPropagation()}
                                              >
                                                <MoreVertical className="h-3 w-3" />
                                              </Button>
                                            </DropdownMenuTrigger>
                                            <DropdownMenuContent align="end">
                                              <DropdownMenuItem
                                                onClick={e => handleReschedule(appointment, e)}
                                                className="cursor-pointer"
                                              >
                                                <CalendarClock className="mr-2 h-4 w-4" />
                                                Reschedule
                                              </DropdownMenuItem>
                                            </DropdownMenuContent>
                                          </DropdownMenu>
                                        )}
                                    </div>
                                  ))}
                                </div>
                              ) : null}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                </div>
              ) : view === 'week' ? (
                <div className="overflow-x-auto md:p-6">
                  <table className="w-full border-collapse table-fixed">
                    <thead>
                      <tr className="border-b">
                        <th className="p-1 text-[10px] font-medium text-muted-foreground text-left w-12 md:w-16 sticky left-0 bg-background"></th>
                        {weekDates.map((date, i) => (
                          <th key={i} className="p-1 text-center border-l w-[12.5%]">
                            <p className="text-[10px] font-medium text-muted-foreground truncate">
                              {weekDays[i]}
                            </p>
                            <p
                              className={`text-xs md:text-sm font-semibold ${
                                isSameDay(date, new Date()) ? 'text-primary' : ''
                              }`}
                            >
                              {date.getDate()}
                            </p>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {timeSlots.map(time => (
                        <tr key={time} className="border-b">
                          <td className="p-1 text-[9px] md:text-[10px] text-muted-foreground whitespace-nowrap sticky left-0 bg-background">
                            {time.replace(' ', '')}
                          </td>
                          {weekDates.map((date, dayIndex) => {
                            const slotAppointments = getAppointmentsForSlot(dayIndex, time)

                            return (
                              <td
                                key={dayIndex}
                                className="border-l p-0.5 min-h-[40px] md:min-h-[45px] align-top"
                              >
                                {slotAppointments.length > 0 ? (
                                  <div className="space-y-1">
                                    {slotAppointments.map(appointment => (
                                      <div
                                        key={appointment.id}
                                        className="rounded-md bg-primary/10 border border-primary/20 p-1 hover:bg-primary/20 transition-colors relative"
                                      >
                                        <Link
                                          href={`/dashboard/provider/sessions/${appointment.appointmentId}`}
                                          className="block"
                                        >
                                          <p className="text-xs font-medium truncate">
                                            {appointment.patient}
                                          </p>
                                          <p className="text-xs text-muted-foreground truncate">
                                            {appointment.time}
                                          </p>
                                          <div className="flex items-center gap-1 mt-1">
                                            <p className="text-[10px] text-muted-foreground">
                                              {appointment.duration}m
                                            </p>
                                            <Badge
                                              variant="secondary"
                                              className={`text-[9px] px-1 ${statusColors[appointment.status] || ''}`}
                                            >
                                              {appointment.status}
                                            </Badge>
                                          </div>
                                        </Link>
                                      </div>
                                    ))}
                                  </div>
                                ) : null}
                              </td>
                            )
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="overflow-x-auto md:p-6">
                  <table className="w-full border-collapse table-fixed">
                    <thead>
                      <tr className="border-b">
                        {weekDays.map(day => (
                          <th
                            key={day}
                            className="p-1 text-center border-l first:border-l-0 w-[14.28%]"
                          >
                            <p className="text-[9px] md:text-[10px] font-medium text-muted-foreground truncate">
                              {day}
                            </p>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {(() => {
                        const weeks = []
                        for (let i = 0; i < monthDays.length; i += 7) {
                          weeks.push(monthDays.slice(i, i + 7))
                        }
                        return weeks.map((week, weekIndex) => (
                          <tr key={weekIndex}>
                            {week.map((date, dayIndex) => {
                              const dateAppointments = getDateAppointments(date)
                              const isCurrentMonth = isSameMonth(date, currentMonth)
                              const isToday = isSameDay(date, new Date())

                              return (
                                <td
                                  key={dayIndex}
                                  className={`min-h-[70px] md:min-h-[100px] border-b border-l p-1 align-top ${
                                    !isCurrentMonth ? 'bg-muted/30' : ''
                                  } ${isToday ? 'bg-primary/5 border-primary' : ''}`}
                                >
                                  <p
                                    className={`text-xs font-medium mb-1 ${
                                      isToday
                                        ? 'text-primary'
                                        : isCurrentMonth
                                          ? ''
                                          : 'text-muted-foreground'
                                    }`}
                                  >
                                    {format(date, 'd')}
                                  </p>
                                  <div className="space-y-1">
                                    {dateAppointments.slice(0, 2).map(apt => (
                                      <Link
                                        key={apt.id}
                                        href={`/dashboard/provider/sessions/${apt.appointmentId}`}
                                        className="block text-[9px] p-0.5 rounded bg-primary/10 border border-primary/20 hover:bg-primary/20 transition-colors truncate"
                                        title={`${apt.patient} - ${apt.time}`}
                                      >
                                        <p className="truncate font-medium">{apt.patient}</p>
                                      </Link>
                                    ))}
                                    {dateAppointments.length > 2 && (
                                      <p className="text-[9px] text-muted-foreground">
                                        +{dateAppointments.length - 2}
                                      </p>
                                    )}
                                  </div>
                                </td>
                              )
                            })}
                          </tr>
                        ))
                      })()}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Today&apos;s Appointments</CardTitle>
              <CardDescription>{todayAppointments.length} sessions scheduled</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {todayAppointments.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-4">
                  No appointments today
                </p>
              ) : (
                todayAppointments.map(apt => (
                  <Link
                    key={apt.id}
                    href={`/dashboard/provider/sessions/${apt.appointmentId}`}
                    className="flex items-center gap-3 rounded-lg border p-3 hover:bg-muted/50 transition-colors"
                  >
                    <Avatar className="h-9 w-9">
                      <AvatarImage src={apt.avatar || '/placeholder.svg'} />
                      <AvatarFallback>{apt.patient.charAt(0)}</AvatarFallback>
                    </Avatar>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">{apt.patient}</p>
                      <div className="flex items-center gap-1 text-xs text-muted-foreground">
                        <Clock className="h-3 w-3" />
                        {apt.time}
                      </div>
                    </div>
                    <Badge variant="secondary" className={statusColors[apt.status] || ''}>
                      {apt.status}
                    </Badge>
                  </Link>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Quick Stats</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">This Week</span>
                <span className="font-semibold">{stats.thisWeek} sessions</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">Availability</span>
                <span className="font-semibold">{stats.availability} hours</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">Utilization</span>
                <span className="font-semibold text-primary">{stats.utilization}%</span>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {}
      <Dialog open={showAvailabilityDialog} onOpenChange={setShowAvailabilityDialog}>
        <DialogContent
          className="max-w-5xl w-[60vw] max-h-[90vh] overflow-y-auto"
          style={{ maxWidth: '70vw', width: '35vw' }}
        >
          <DialogHeader>
            <DialogTitle>Set Availability</DialogTitle>
            <DialogDescription>
              Configure your weekly availability schedule and timezone.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-6">
            {}
            <div className="space-y-2">
              <Label htmlFor="timezone" className="font-medium">
                Timezone
              </Label>
              <Select value={timezone} onValueChange={setTimezone}>
                <SelectTrigger id="timezone" className="w-full">
                  <SelectValue placeholder="Select timezone" />
                </SelectTrigger>
                <SelectContent className="max-h-[300px] overflow-y-auto">
                  {timezones.map(tz => (
                    <SelectItem key={tz.value} value={tz.value}>
                      {tz.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Your availability times will be displayed in this timezone.
              </p>
            </div>

            {}
            <div className="space-y-4">
              {weekDays.map((dayName, dayIndex) => {
                const isEnabled =
                  availabilityForm[dayIndex] && availabilityForm[dayIndex].length > 0
                return (
                  <div
                    key={dayIndex}
                    className="flex items-start gap-4 border-b pb-4 last:border-b-0"
                  >
                    <div className="flex items-center gap-3 min-w-[140px] flex-shrink-0">
                      <Switch
                        checked={isEnabled}
                        onCheckedChange={() => toggleDayAvailability(dayIndex)}
                      />
                      <Label className="font-medium cursor-pointer whitespace-nowrap">
                        {dayName}
                      </Label>
                    </div>
                    {isEnabled && (
                      <div className="flex-1 space-y-2 min-w-0">
                        {availabilityForm[dayIndex].map((slot, slotIndex) => (
                          <div key={slotIndex} className="flex items-center gap-2 flex-wrap">
                            <Select
                              value={slot.start}
                              onValueChange={value =>
                                updateTimeSlot(dayIndex, slotIndex, 'start', value)
                              }
                            >
                              <SelectTrigger className="w-[140px] flex-shrink-0">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent className="max-h-[300px]">
                                {allTimeSlots.map(time => (
                                  <SelectItem key={time} value={time}>
                                    {time}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            <span className="text-muted-foreground">-</span>
                            <Select
                              value={slot.end}
                              onValueChange={value =>
                                updateTimeSlot(dayIndex, slotIndex, 'end', value)
                              }
                            >
                              <SelectTrigger className="w-[140px] flex-shrink-0">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent className="max-h-[300px]">
                                {allTimeSlots.map(time => (
                                  <SelectItem key={time} value={time}>
                                    {time}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => copyTimeSlot(dayIndex, slotIndex)}
                              className="h-8 w-8"
                              title="Copy time slot"
                            >
                              <Copy className="h-4 w-4" />
                            </Button>
                            {availabilityForm[dayIndex].length > 1 && (
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => removeTimeSlot(dayIndex, slotIndex)}
                                className="h-8 w-8 text-destructive"
                                title="Remove time slot"
                              >
                                <X className="h-4 w-4" />
                              </Button>
                            )}
                          </div>
                        ))}
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => addTimeSlot(dayIndex)}
                          className="mt-2"
                        >
                          <Plus className="h-4 w-4 mr-2" />
                          Add time slot
                        </Button>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAvailabilityDialog(false)}>
              Cancel
            </Button>
            <Button disabled={loading} onClick={handleSetAvailability}>
              {loading ? 'Saving...' : 'Save Availability'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {}
      <Dialog open={showRescheduleDialog} onOpenChange={setShowRescheduleDialog}>
        <DialogContent
          className="max-w-[90vw] w-[90vw] max-h-[90vh] overflow-y-auto"
          style={{ maxWidth: '90vw', width: '90vw' }}
        >
          <DialogHeader>
            <DialogTitle>Reschedule Appointment</DialogTitle>
            <DialogDescription>
              Choose a new date and time for the appointment with {selectedAppointment?.patient}.
            </DialogDescription>
          </DialogHeader>
          <div className="py-4">
            {selectedAppointment?.providerCalComUsername &&
            selectedAppointment?.calComEventId &&
            selectedAppointment?.patientEmail ? (
              <div className="min-h-[600px] w-full">
                {(() => {
                  const duration = selectedAppointment.duration || 50
                  let eventType = `${duration}min`

                  if (duration <= 15) eventType = '15min'
                  else if (duration <= 30) eventType = '30min'
                  else if (duration <= 45) eventType = '45min'
                  else if (duration <= 50) eventType = '50min'
                  else if (duration <= 60) eventType = '60min'
                  else eventType = `${duration}min`

                  const rescheduleUrl = `https://cal.com/${selectedAppointment.providerCalComUsername}/${eventType}?rescheduleUid=${selectedAppointment.calComEventId}&rescheduledBy=${encodeURIComponent(selectedAppointment.patientEmail)}&theme=light`

                  return (
                    <iframe
                      src={rescheduleUrl}
                      style={{
                        width: '100%',
                        height: '100%',
                        minHeight: '600px',
                        border: 'none',
                        borderRadius: '8px',
                      }}
                      title="Reschedule Appointment"
                      allow="camera; microphone; geolocation"
                      sandbox="allow-same-origin allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox"
                    />
                  )
                })()}
              </div>
            ) : selectedAppointment?.providerCalComUsername ? (
              <div className="text-center py-12">
                <p className="text-muted-foreground mb-4">
                  Rescheduling link is not available for this appointment.
                </p>
                <p className="text-sm text-muted-foreground">
                  Please ensure the appointment has a Cal.com event ID and patient email.
                </p>
              </div>
            ) : (
              <div className="text-center py-12">
                <p className="text-muted-foreground">
                  Rescheduling is not available. Please configure Cal.com integration in your
                  settings.
                </p>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowRescheduleDialog(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
