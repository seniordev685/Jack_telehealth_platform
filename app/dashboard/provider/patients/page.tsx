'use client'

import { useState, useEffect, useMemo } from 'react'
import { useAuth } from '@/lib/auth/context'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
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
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Label } from '@/components/ui/label'
import {
  Search,
  Filter,
  Calendar,
  MessageSquare,
  FileText,
  Users,
  // Plus,
  Loader2,
  User,
  Trash2,
  AlertTriangle,
  ShieldAlert,
} from 'lucide-react'
import Link from 'next/link'
import { LoadingSpinner } from '@/components/ui/loading-spinner'

interface AppointmentData {
  id: string
  appointmentId: string
  scheduledAt: string | Date
  duration?: number
  status?: string
  provider?: { name?: string }
}

interface Patient {
  id: string
  name: string
  email: string
  phone: string
  age?: number
  status: 'Active' | 'Inactive' | 'New'
  lastSession?: string
  nextSession?: string
  totalSessions: number
  primaryConcern?: string
  insurance?: string
  avatar?: string
  patientId: string
}

interface PatientProfile {
  displayName: string
  email: string
  phone?: string
  avatar?: string
  dateOfBirth?: string
  age?: number
  primaryInsurance?: string
  insuranceTier?: string
  emergencyContactName?: string
  emergencyContactPhone?: string
  stats?: {
    totalSessions?: number
    lastSession?: string
    nextSession?: string
  }
}

interface PatientSchedule {
  patientId: string
  appointments: AppointmentData[]
}

const statusColors: Record<string, string> = {
  Active: 'bg-green-100 text-green-700',
  Inactive: 'bg-gray-100 text-gray-700',
  New: 'bg-blue-100 text-blue-700',
}

export default function PatientsPage() {
  const { user } = useAuth()
  const router = useRouter()
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [patients, setPatients] = useState<Patient[]>([])
  const [loading, setLoading] = useState(false)
  const [stats, setStats] = useState({
    total: 0,
    active: 0,
    new: 0,
    sessionsThisWeek: 0,
  })

  const [showProfileModal, setShowProfileModal] = useState(false)
  const [selectedPatientProfile, setSelectedPatientProfile] = useState<PatientProfile | null>(null)
  const [loadingProfile, setLoadingProfile] = useState(false)
  const [deletePopoverOpen, setDeletePopoverOpen] = useState<string | null>(null) // Track which patient's delete popover is open
  const [riskPatientIds, setRiskPatientIds] = useState<Set<string>>(new Set())
  const [showScheduleModal, setShowScheduleModal] = useState(false)
  const [selectedPatientSchedule, setSelectedPatientSchedule] = useState<PatientSchedule | null>(
    null
  )
  const [loadingSchedule, setLoadingSchedule] = useState(false)

  useEffect(() => {
    const fetchPatients = async () => {
      if (!user?.uid) {
        setLoading(false)
        return
      }

      setLoading(true)
      try {
        const response = await fetch(
          `/api/provider/patients?providerId=${encodeURIComponent(user.uid)}`
        )
        const data = await response.json()

        if (data._error) {
          console.error('Provider patients API returned error:', data._error)
          setPatients([])
          setStats({
            total: 0,
            active: 0,
            new: 0,
            sessionsThisWeek: 0,
          })
          setLoading(false)
          return
        }

        if (data.patients) {
          setPatients(data.patients)
        } else {
          setPatients([])
        }

        // Fetch unreviewed risk flags to badge patient cards
        try {
          const flagsResponse = await fetch(
            `/api/provider/risk-flags?providerId=${encodeURIComponent(user.uid)}`
          )
          if (flagsResponse.ok) {
            const flagsData = await flagsResponse.json()
            const patientIdsWithFlags = new Set<string>(
              (flagsData.riskFlags || [])
                .filter((f: { reviewed: boolean }) => !f.reviewed)
                .map((f: { patientId: string }) => f.patientId)
            )
            setRiskPatientIds(patientIdsWithFlags)
          }
        } catch {
          // Non-blocking — risk flags are informational
        }

        if (data.stats) {
          setStats(data.stats)
        } else {
          setStats({
            total: 0,
            active: 0,
            new: 0,
            sessionsThisWeek: 0,
          })
        }
      } catch (error) {
        console.error('Error fetching patients:', error)
        setPatients([])
        setStats({
          total: 0,
          active: 0,
          new: 0,
          sessionsThisWeek: 0,
        })
      } finally {
        setLoading(false)
      }
    }

    fetchPatients()
  }, [user])

  const filteredPatients = useMemo(() => {
    let filtered = patients.filter(
      patient =>
        patient.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        patient.email.toLowerCase().includes(searchQuery.toLowerCase())
    )

    if (statusFilter !== 'all') {
      filtered = filtered.filter(
        patient => patient.status.toLowerCase() === statusFilter.toLowerCase()
      )
    }

    return filtered
  }, [patients, searchQuery, statusFilter])

  if (loading) {
    return <LoadingSpinner message="Loading patients..." fullScreen />
  }

  const handleViewProfile = async (patientId: string) => {
    setLoadingProfile(true)
    setShowProfileModal(true)
    try {
      const response = await fetch(`/api/patients/${patientId}`)
      const data = await response.json()
      if (data.patient) {
        setSelectedPatientProfile(data.patient)
      } else {
        toast.error('Failed to load patient profile')
        setShowProfileModal(false)
      }
    } catch (error: unknown) {
      const err = error instanceof Error ? error : { message: 'Unknown error' }
      console.error('Error fetching patient profile:', err)
      toast.error('Failed to load patient profile')
      setShowProfileModal(false)
    } finally {
      setLoadingProfile(false)
    }
  }

  const handleRemovePatient = async (patientId: string) => {
    if (!user?.uid) {
      toast.error('You must be logged in to remove a patient')
      return
    }

    try {
      setLoading(true)
      setDeletePopoverOpen(null) // Close the popover
      const response = await fetch(
        `/api/provider/remove-patient?patientId=${encodeURIComponent(patientId)}&providerId=${encodeURIComponent(user.uid)}`,
        {
          method: 'DELETE',
        }
      )

      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(data.error || 'Failed to remove patient')
      }

      toast.success(data.message || 'Patient removed successfully!')

      if (user?.uid) {
        const fetchResponse = await fetch(
          `/api/provider/patients?providerId=${encodeURIComponent(user.uid)}`
        )
        const fetchData = await fetchResponse.json()
        if (fetchData.patients) {
          setPatients(fetchData.patients)
        }
        if (fetchData.stats) {
          setStats(fetchData.stats)
        }
      }
    } catch (error: unknown) {
      const err = error instanceof Error ? error : { message: 'Unknown error' }
      console.error('Error removing patient:', error)
      toast.error(`Failed to remove patient: ${err.message || 'Unknown error'}`)
    } finally {
      setLoading(false)
    }
  }

  const handleScheduleSession = async (patientId: string) => {
    setLoadingSchedule(true)
    setShowScheduleModal(true)
    try {
      const response = await fetch(
        `/api/appointments/patient?patientId=${encodeURIComponent(patientId)}&providerId=${encodeURIComponent(user?.uid || '')}`
      )
      const data = await response.json()
      if (data.appointments) {
        setSelectedPatientSchedule({
          patientId,
          appointments: data.appointments,
        })
      } else {
        setSelectedPatientSchedule({ patientId, appointments: [] })
      }
    } catch (error: unknown) {
      console.error('Error fetching patient schedule:', error)
      toast.error('Failed to load patient schedule')
      setShowScheduleModal(false)
    } finally {
      setLoadingSchedule(false)
    }
  }

  const handleViewNotes = (patientId: string) => {
    router.push(`/dashboard/provider/notes?patientId=${patientId}`)
  }

  const handleSendMessage = (patientId: string) => {
    router.push(`/dashboard/provider/messages?patientId=${patientId}`)
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Patients</h1>
          <p className="text-muted-foreground">Manage your patient roster and records.</p>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
                <Users className="h-5 w-5 text-primary" />
              </div>
              <div>
                <p className="text-2xl font-bold">{stats.total}</p>
                <p className="text-sm text-muted-foreground">Total Patients</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-green-100">
                <Users className="h-5 w-5 text-green-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">{stats.active}</p>
                <p className="text-sm text-muted-foreground">Active</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-100">
                <Users className="h-5 w-5 text-blue-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">{stats.new}</p>
                <p className="text-sm text-muted-foreground">New This Month</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-100">
                <Calendar className="h-5 w-5 text-amber-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">{stats.sessionsThisWeek}</p>
                <p className="text-sm text-muted-foreground">Sessions This Week</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-col gap-4">
            <div>
              <CardTitle>Patient Roster</CardTitle>
              <CardDescription>View and manage all your patients</CardDescription>
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Search patients..."
                  className="pl-9 w-full"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                />
              </div>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-full sm:w-32">
                  <Filter className="mr-2 h-4 w-4" />
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All</SelectItem>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="inactive">Inactive</SelectItem>
                  <SelectItem value="new">New</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : filteredPatients.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <p>No patients found.</p>
              <p className="text-sm mt-2">
                {searchQuery || statusFilter !== 'all'
                  ? 'Try adjusting your search or filters.'
                  : 'Add your first patient to get started.'}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredPatients.map(patient => (
                <div
                  key={patient.id}
                  className="flex flex-col sm:flex-row sm:items-center sm:justify-between rounded-lg border p-4 hover:bg-muted/50 transition-colors gap-4"
                >
                  <div className="flex items-center gap-3 sm:gap-4 min-w-0 flex-1">
                    <Avatar
                      className="h-10 w-10 sm:h-12 sm:w-12 shrink-0 cursor-pointer hover:ring-2 hover:ring-primary transition-all"
                      onClick={() => handleViewProfile(patient.patientId)}
                    >
                      <AvatarImage src={patient.avatar || '/placeholder.svg'} />
                      <AvatarFallback>
                        {patient.name
                          .split(' ')
                          .map(n => n[0])
                          .join('')}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p
                          className="font-medium cursor-pointer hover:text-primary hover:underline transition-colors truncate"
                          onClick={() => handleViewProfile(patient.patientId)}
                        >
                          {patient.name}
                        </p>
                        <Badge variant="secondary" className={statusColors[patient.status]}>
                          {patient.status}
                        </Badge>
                        {riskPatientIds.has(patient.patientId) && (
                          <Badge className="bg-red-100 text-red-700 dark:bg-red-900/20 dark:text-red-400 gap-1">
                            <ShieldAlert className="h-3 w-3" />
                            Risk Flag
                          </Badge>
                        )}
                      </div>
                      <p className="text-sm text-muted-foreground truncate">
                        {patient.primaryConcern}
                      </p>
                      <div className="flex items-center gap-2 sm:gap-4 mt-1 text-xs text-muted-foreground flex-wrap">
                        <span className="whitespace-nowrap">{patient.totalSessions} sessions</span>
                        <span className="hidden sm:inline">•</span>
                        <span className="truncate">{patient.insurance}</span>
                        {patient.nextSession && (
                          <>
                            <span className="hidden sm:inline">•</span>
                            <span className="whitespace-nowrap">
                              Next: {new Date(patient.nextSession).toLocaleDateString()}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 sm:gap-2 justify-end sm:justify-start shrink-0">
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleScheduleSession(patient.patientId)}
                      title="View Schedule"
                      className="h-8 w-8 sm:h-10 sm:w-10"
                    >
                      <Calendar className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleViewNotes(patient.patientId)}
                      title="View Notes"
                      className="h-8 w-8 sm:h-10 sm:w-10"
                    >
                      <FileText className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleSendMessage(patient.patientId)}
                      title="Send Message"
                      className="h-8 w-8 sm:h-10 sm:w-10"
                    >
                      <MessageSquare className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleViewProfile(patient.patientId)}
                      title="View Profile"
                      className="h-8 w-8 sm:h-10 sm:w-10"
                    >
                      <User className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                    </Button>
                    <Popover
                      open={deletePopoverOpen === patient.patientId}
                      onOpenChange={open => setDeletePopoverOpen(open ? patient.patientId : null)}
                    >
                      <PopoverTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          title="Remove Patient"
                          className="h-8 w-8 sm:h-10 sm:w-10 text-destructive hover:text-destructive hover:bg-destructive/10"
                        >
                          <Trash2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent className="w-80" align="end">
                        <div className="space-y-4">
                          <div className="flex items-start gap-3">
                            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-destructive/10">
                              <AlertTriangle className="h-5 w-5 text-destructive" />
                            </div>
                            <div className="flex-1">
                              <h4 className="font-semibold">Remove Patient</h4>
                              <p className="text-sm text-muted-foreground mt-1">
                                Are you sure you want to remove{' '}
                                <span className="font-medium">{patient.name}</span> from your
                                roster? This action cannot be undone.
                              </p>
                            </div>
                          </div>
                          <div className="flex gap-2 justify-end">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setDeletePopoverOpen(null)}
                            >
                              Cancel
                            </Button>
                            <Button
                              variant="destructive"
                              size="sm"
                              onClick={() => handleRemovePatient(patient.patientId)}
                              disabled={loading}
                            >
                              {loading ? (
                                <>
                                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                  Removing...
                                </>
                              ) : (
                                'Remove'
                              )}
                            </Button>
                          </div>
                        </div>
                      </PopoverContent>
                    </Popover>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {}
      <Dialog open={showScheduleModal} onOpenChange={setShowScheduleModal}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Patient Schedule</DialogTitle>
            <DialogDescription>View upcoming and past appointments</DialogDescription>
          </DialogHeader>
          {loadingSchedule ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : selectedPatientSchedule && selectedPatientSchedule.appointments ? (
            <div className="space-y-4">
              {selectedPatientSchedule.appointments.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  <Calendar className="h-12 w-12 mx-auto mb-4 text-muted-foreground/50" />
                  <p>No appointments scheduled</p>
                </div>
              ) : (
                <>
                  <div className="space-y-3">
                    {selectedPatientSchedule.appointments.map((apt: AppointmentData) => (
                      <Link
                        key={apt.id}
                        href={`/dashboard/provider/sessions/${apt.appointmentId}`}
                        className="flex items-center justify-between rounded-lg border p-4 hover:bg-muted/50 transition-colors"
                      >
                        <div className="flex items-center gap-4">
                          <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-primary/10">
                            <Calendar className="h-6 w-6 text-primary" />
                          </div>
                          <div>
                            <p className="font-medium">
                              {new Date(apt.scheduledAt).toLocaleDateString('en-US', {
                                weekday: 'short',
                                month: 'short',
                                day: 'numeric',
                                year: 'numeric',
                              })}
                            </p>
                            <p className="text-sm text-muted-foreground">
                              {new Date(apt.scheduledAt).toLocaleTimeString('en-US', {
                                hour: 'numeric',
                                minute: '2-digit',
                              })}{' '}
                              • {apt.duration || 50} minutes
                            </p>
                          </div>
                        </div>
                        <Badge
                          variant="secondary"
                          className={
                            apt.status === 'completed'
                              ? 'bg-blue-100 text-blue-700'
                              : apt.status === 'cancelled'
                                ? 'bg-red-100 text-red-700'
                                : apt.status === 'active' || apt.status === 'in-progress'
                                  ? 'bg-primary/20 text-primary'
                                  : 'bg-green-100 text-green-700'
                          }
                        >
                          {apt.status}
                        </Badge>
                      </Link>
                    ))}
                  </div>
                </>
              )}
            </div>
          ) : (
            <div className="text-center py-8 text-muted-foreground">
              <p>Failed to load schedule</p>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowScheduleModal(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {}
      <Dialog open={showProfileModal} onOpenChange={setShowProfileModal}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Patient Profile</DialogTitle>
            <DialogDescription>View patient information and statistics</DialogDescription>
          </DialogHeader>
          {loadingProfile ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : selectedPatientProfile ? (
            <div className="space-y-6">
              {}
              <div className="flex items-center gap-4 pb-4 border-b">
                <Avatar className="h-16 w-16">
                  <AvatarImage src={selectedPatientProfile.avatar} />
                  <AvatarFallback>
                    {selectedPatientProfile.displayName
                      .split(' ')
                      .map((n: string) => n[0])
                      .join('')}
                  </AvatarFallback>
                </Avatar>
                <div>
                  <h3 className="text-xl font-semibold">{selectedPatientProfile.displayName}</h3>
                  <p className="text-sm text-muted-foreground">{selectedPatientProfile.email}</p>
                  {selectedPatientProfile.phone && (
                    <p className="text-sm text-muted-foreground">{selectedPatientProfile.phone}</p>
                  )}
                </div>
              </div>

              {}
              <div className="space-y-4">
                <h4 className="font-semibold">Personal Information</h4>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label className="text-muted-foreground">Date of Birth</Label>
                    <p className="font-medium">
                      {selectedPatientProfile.dateOfBirth
                        ? new Date(selectedPatientProfile.dateOfBirth).toLocaleDateString()
                        : 'Not provided'}
                    </p>
                  </div>
                  {selectedPatientProfile.age && (
                    <div>
                      <Label className="text-muted-foreground">Age</Label>
                      <p className="font-medium">{selectedPatientProfile.age} years old</p>
                    </div>
                  )}
                  <div>
                    <Label className="text-muted-foreground">Insurance</Label>
                    <p className="font-medium">
                      {selectedPatientProfile.primaryInsurance || 'Self Pay'}
                    </p>
                  </div>
                  {selectedPatientProfile.insuranceTier && (
                    <div>
                      <Label className="text-muted-foreground">Insurance Tier</Label>
                      <p className="font-medium capitalize">
                        {selectedPatientProfile.insuranceTier}
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {}
              {(selectedPatientProfile.emergencyContactName ||
                selectedPatientProfile.emergencyContactPhone) && (
                <div className="space-y-4">
                  <h4 className="font-semibold">Emergency Contact</h4>
                  <div className="grid grid-cols-2 gap-4">
                    {selectedPatientProfile.emergencyContactName && (
                      <div>
                        <Label className="text-muted-foreground">Contact Name</Label>
                        <p className="font-medium">{selectedPatientProfile.emergencyContactName}</p>
                      </div>
                    )}
                    {selectedPatientProfile.emergencyContactPhone && (
                      <div>
                        <Label className="text-muted-foreground">Contact Phone</Label>
                        <p className="font-medium">
                          {selectedPatientProfile.emergencyContactPhone}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {}
              <div className="space-y-4">
                <h4 className="font-semibold">Session Statistics</h4>
                <div className="grid grid-cols-3 gap-4">
                  <div className="p-4 rounded-lg border bg-muted/50">
                    <Label className="text-muted-foreground text-xs">Total Sessions</Label>
                    <p className="text-2xl font-bold mt-1">
                      {selectedPatientProfile.stats?.totalSessions || 0}
                    </p>
                  </div>
                  <div className="p-4 rounded-lg border bg-muted/50">
                    <Label className="text-muted-foreground text-xs">Last Session</Label>
                    <p className="text-sm font-medium mt-1">
                      {selectedPatientProfile.stats?.lastSession
                        ? new Date(selectedPatientProfile.stats.lastSession).toLocaleDateString()
                        : 'Never'}
                    </p>
                  </div>
                  <div className="p-4 rounded-lg border bg-muted/50">
                    <Label className="text-muted-foreground text-xs">Next Session</Label>
                    <p className="text-sm font-medium mt-1">
                      {selectedPatientProfile.stats?.nextSession
                        ? new Date(selectedPatientProfile.stats.nextSession).toLocaleDateString()
                        : 'Not scheduled'}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="text-center py-8 text-muted-foreground">
              <p>Failed to load patient profile</p>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowProfileModal(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
