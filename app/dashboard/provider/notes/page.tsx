'use client'

import { useState, useEffect, useMemo } from 'react'
import { useAuth } from '@/lib/auth/context'
import { useRouter } from 'next/navigation'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Search,
  FileText,
  Clock,
  AlertCircle,
  CheckCircle,
  Plus,
  Save,
  X,
  Loader2,
  Sparkles,
} from 'lucide-react'
import { format } from 'date-fns'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { toast } from 'sonner'
import { LoadingSpinner } from '@/components/ui/loading-spinner'

interface PendingNote {
  id: string
  appointmentId: string
  patient: string
  patientId: string
  avatar?: string
  sessionDate: string
  sessionTime: string
  type: string
  hoursOverdue: number
  critical: boolean
  scheduledAt: Date
  hasAiDraft?: boolean
  aiDraft?: {
    subjective: string
    objective: string
    assessment: string
    plan: string
  }
}

interface CompletedNote {
  id: string
  appointmentId: string
  patient: string
  patientId: string
  avatar?: string
  sessionDate: string
  completedDate: string
  type: string
  summary: string
  noteId: string
}

interface SOAPNote {
  subjective: string
  objective: string
  assessment: string
  plan: string
}

interface NoteDetail {
  id: string
  noteId: string
  appointmentId?: string
  isStandalone?: boolean
  patient: {
    id: string
    name: string
    avatar?: string
  }
  scheduledAt: Date
  endedAt?: Date
  subjective: string
  objective: string
  assessment: string
  plan: string
  noteType: string
  isSigned: boolean
  signedAt?: Date
  createdAt: Date
  updatedAt: Date
}

interface Template {
  id: string
  providerId: string
  name: string
  description: string
  subjectiveTemplate: string
  objectiveTemplate: string
  assessmentTemplate: string
  planTemplate: string
  createdAt: Date
  updatedAt: Date
}

export default function NotesPage() {
  const { user } = useAuth()
  const router = useRouter()
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [patientName, setPatientName] = useState<string | null>(null)

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search)
      const sessionParam = params.get('session')
      const patientParam = params.get('patient')
      setSessionId(sessionParam)
      setPatientName(patientParam)
    }
  }, [])

  const [pendingNotes, setPendingNotes] = useState<PendingNote[]>([])
  const [completedNotes, setCompletedNotes] = useState<CompletedNote[]>([])
  const [loading, setLoading] = useState(true)
  const [refetching, setRefetching] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [activeTab, setActiveTab] = useState(sessionId ? 'pending' : 'pending')
  const [selectedNote, setSelectedNote] = useState<PendingNote | null>(null)
  const [soapNote, setSoapNote] = useState<SOAPNote>({
    subjective: '',
    objective: '',
    assessment: '',
    plan: '',
  })
  const [saving, setSaving] = useState(false)
  const [showDialog, setShowDialog] = useState(!!sessionId)
  const [success, setSuccess] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [showCreateDialog, setShowCreateDialog] = useState(false)
  const [createNotePatientId, setCreateNotePatientId] = useState<string>('')
  interface PatientOption {
    id: string
    patientId: string
    name: string
    email?: string
    avatar?: string
    [key: string]: unknown
  }
  const [patients, setPatients] = useState<PatientOption[]>([])
  const [loadingPatients, setLoadingPatients] = useState(false)

  const [viewNoteOpen, setViewNoteOpen] = useState(false)
  const [viewNoteLoading, setViewNoteLoading] = useState(false)
  const [viewNoteError, setViewNoteError] = useState<string | null>(null)
  const [viewNote, setViewNote] = useState<NoteDetail | null>(null)

  const [templates, setTemplates] = useState<Template[]>([])
  const [loadingTemplates, setLoadingTemplates] = useState(false)
  const [showTemplateDialog, setShowTemplateDialog] = useState(false)
  const [editingTemplate, setEditingTemplate] = useState<Template | null>(null)
  const [templateForm, setTemplateForm] = useState({
    name: '',
    description: '',
    subjectiveTemplate: '',
    objectiveTemplate: '',
    assessmentTemplate: '',
    planTemplate: '',
  })
  const [savingTemplate, setSavingTemplate] = useState(false)
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('')
  const [generatingAi, setGeneratingAi] = useState(false)

  const fetchSessionDetails = async (appointmentId: string) => {
    try {
      console.log(`[Notes] Fetching appointment details for appointmentId: ${appointmentId}`)

      const response = await fetch(`/api/appointments/${appointmentId}`)
      const data = await response.json()

      if (!response.ok || data.error) {
        console.error('[Notes] Failed to fetch appointment details:', data.error)
        toast.error(`Failed to load appointment: ${data.error || 'Unknown error'}`)
        return
      }

      console.log('[Notes] Fetched appointment data:', data)

      // Create a PendingNote object from the appointment data
      const pendingNote: PendingNote = {
        id: data.appointmentId,
        appointmentId: data.appointmentId,
        patient:
          patientName ||
          `${data.patient?.firstName || ''} ${data.patient?.lastName || ''}`.trim() ||
          'Patient',
        patientId: data.patient?.id || '',
        avatar: undefined,
        sessionDate: format(new Date(data.scheduledAt), 'MMM d, yyyy'),
        sessionTime: format(new Date(data.scheduledAt), 'h:mm a'),
        type: 'Therapy Session',
        hoursOverdue: 0,
        critical: false,
        scheduledAt: new Date(data.scheduledAt),
      }

      console.log('[Notes] Created pending note from appointment:', pendingNote)
      setSelectedNote(pendingNote)
      setShowDialog(true)
    } catch (error) {
      console.error('[Notes] Error fetching appointment details:', error)
      toast.error('Failed to load appointment details')
    }
  }

  useEffect(() => {
    const fetchNotes = async () => {
      if (!user?.uid) {
        setLoading(false)
        return
      }

      setLoading(true)
      try {
        const response = await fetch(
          `/api/provider/notes?providerId=${encodeURIComponent(user.uid)}`
        )
        const data = await response.json()

        if (data._error) {
          console.error('Provider notes API returned error:', data._error)
          setPendingNotes([])
          setCompletedNotes([])
          setLoading(false)
          return
        }

        if (data.pendingNotes) {
          const pending = data.pendingNotes.map((note: PendingNote) => ({
            ...note,
            scheduledAt: new Date(note.scheduledAt),
          }))
          setPendingNotes(pending)

          if (sessionId) {
            console.log('[Notes] Looking for session in pending notes:', sessionId)
            const foundNote = pending.find(
              (n: PendingNote) => n.appointmentId === sessionId || n.id === sessionId
            )
            if (foundNote) {
              console.log('[Notes] Found session in pending notes:', foundNote)
              setSelectedNote(foundNote)
              setShowDialog(true)
              // Pre-fill AI draft if available
              if (foundNote.hasAiDraft && foundNote.aiDraft) {
                setSoapNote({
                  subjective: foundNote.aiDraft.subjective,
                  objective: foundNote.aiDraft.objective,
                  assessment: foundNote.aiDraft.assessment,
                  plan: foundNote.aiDraft.plan,
                })
              }
            } else {
              // Session not found in pending notes, fetch it from appointments API
              console.log('[Notes] Session not in pending notes, fetching from API')
              fetchSessionDetails(sessionId)
            }
          }
        } else {
          console.log('[Notes] No pending notes from API')
          setPendingNotes([])
          // If no pending notes but we have a sessionId, still need to fetch it
          if (sessionId) {
            console.log('[Notes] No pending notes, fetching session from API:', sessionId)
            fetchSessionDetails(sessionId)
          }
        }

        if (data.completedNotes) {
          setCompletedNotes(data.completedNotes)
        } else {
          setCompletedNotes([])
        }
      } catch (error) {
        console.error('Error fetching notes:', error)
        setError('Failed to load notes')
        setPendingNotes([])
        setCompletedNotes([])
      } finally {
        setLoading(false)
      }
    }

    fetchNotes()
  }, [user, sessionId])

  useEffect(() => {
    const fetchPatients = async () => {
      if (!showCreateDialog || !user?.uid) return

      setLoadingPatients(true)
      try {
        const response = await fetch(
          `/api/provider/patients?providerId=${encodeURIComponent(user.uid)}`
        )
        const data = await response.json()
        if (data.patients) {
          setPatients(data.patients)
        } else {
          setPatients([])
        }
      } catch (error) {
        console.error('Error fetching patients:', error)
        setPatients([])
      } finally {
        setLoadingPatients(false)
      }
    }

    fetchPatients()
  }, [showCreateDialog, user])

  useEffect(() => {
    const fetchTemplates = async () => {
      if (!user?.uid) return

      setLoadingTemplates(true)
      try {
        const response = await fetch(
          `/api/provider/templates?providerId=${encodeURIComponent(user.uid)}`
        )
        const data = await response.json()
        if (data.templates) {
          setTemplates(data.templates)
        } else {
          setTemplates([])
        }
      } catch (error) {
        console.error('Error fetching templates:', error)
        setTemplates([])
      } finally {
        setLoadingTemplates(false)
      }
    }

    fetchTemplates()
  }, [user])

  const filteredPending = useMemo(() => {
    if (!searchQuery.trim()) return pendingNotes
    const query = searchQuery.toLowerCase()
    return pendingNotes.filter(
      note =>
        note.patient.toLowerCase().includes(query) ||
        note.type.toLowerCase().includes(query) ||
        note.appointmentId.toLowerCase().includes(query)
    )
  }, [pendingNotes, searchQuery])

  const filteredCompleted = useMemo(() => {
    if (!searchQuery.trim()) return completedNotes
    const query = searchQuery.toLowerCase()
    return completedNotes.filter(
      note =>
        note.patient.toLowerCase().includes(query) ||
        note.type.toLowerCase().includes(query) ||
        note.summary.toLowerCase().includes(query)
    )
  }, [completedNotes, searchQuery])

  const _handleSaveDraft = async () => {
    if (!selectedNote || !user?.uid) {
      console.error('[Notes] Cannot save draft - missing data:', {
        hasSelectedNote: !!selectedNote,
        hasUserId: !!user?.uid,
        selectedNote,
      })
      toast.error('Missing required data to save note')
      return
    }

    console.log('[Notes] Saving draft for appointment:', selectedNote.appointmentId)

    setSaving(true)
    setError(null)

    try {
      const response = await fetch('/api/provider/notes/save', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          appointmentId: selectedNote.appointmentId,
          providerId: user.uid,
          patientId: selectedNote.patientId,
          subjective: soapNote.subjective,
          objective: soapNote.objective,
          assessment: soapNote.assessment,
          plan: soapNote.plan,
          isSigned: false,
        }),
      })

      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(data.error || 'Failed to save draft')
      }

      toast.success(data.message || 'Draft saved successfully!')
      setSuccess(data.message || 'Draft saved successfully!')
    } catch (error: unknown) {
      const err = error as { message?: string }
      console.error('Error saving draft:', error)
      const errorMessage = err.message || 'Failed to save draft'
      setError(errorMessage)
      toast.error(errorMessage)
    } finally {
      setSaving(false)
    }
  }

  const handleCompleteNote = async () => {
    if (!selectedNote || !user?.uid) {
      console.error('[Notes] Cannot complete note - missing data:', {
        hasSelectedNote: !!selectedNote,
        hasUserId: !!user?.uid,
        selectedNote,
      })
      toast.error('Missing required data to complete note')
      return
    }

    if (!soapNote.subjective || !soapNote.objective || !soapNote.assessment || !soapNote.plan) {
      setError('Please fill in all SOAP sections')
      toast.error('Please fill in all SOAP sections')
      return
    }

    console.log('[Notes] Completing note for appointment:', selectedNote.appointmentId)

    setSaving(true)
    setError(null)

    try {
      const response = await fetch('/api/provider/notes/save', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          appointmentId: selectedNote.appointmentId,
          providerId: user.uid,
          patientId: selectedNote.patientId,
          subjective: soapNote.subjective,
          objective: soapNote.objective,
          assessment: soapNote.assessment,
          plan: soapNote.plan,
          isSigned: true,
        }),
      })

      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(data.error || 'Failed to complete note')
      }

      toast.success(data.message || 'Note completed successfully!')
      setSuccess(data.message || 'Note completed successfully!')
      setShowDialog(false)
      setSoapNote({ subjective: '', objective: '', assessment: '', plan: '' })
      setSelectedTemplateId('')
      setSelectedNote(null)

      if (user?.uid) {
        setRefetching(true)
        try {
          const fetchResponse = await fetch(
            `/api/provider/notes?providerId=${encodeURIComponent(user.uid)}`
          )
          const fetchData = await fetchResponse.json()
          if (fetchData.pendingNotes) {
            const pending = fetchData.pendingNotes.map((note: PendingNote) => ({
              ...note,
              scheduledAt: new Date(note.scheduledAt),
            }))
            setPendingNotes(pending)
          }
          if (fetchData.completedNotes) {
            setCompletedNotes(fetchData.completedNotes)
          }
        } finally {
          setRefetching(false)
        }
      }
    } catch (error: unknown) {
      const err = error instanceof Error ? error : { message: 'Failed to complete note' }
      console.error('Error completing note:', error)
      const errorMessage = err.message || 'Failed to complete note'
      setError(errorMessage)
      toast.error(errorMessage)
    } finally {
      setSaving(false)
    }
  }

  const handleUseTemplate = (template: Template) => {
    setSoapNote({
      subjective: template.subjectiveTemplate,
      objective: template.objectiveTemplate,
      assessment: template.assessmentTemplate,
      plan: template.planTemplate,
    })
    setSelectedTemplateId(template.id)
  }

  const handleCreateTemplate = () => {
    setEditingTemplate(null)
    setTemplateForm({
      name: '',
      description: '',
      subjectiveTemplate: '',
      objectiveTemplate: '',
      assessmentTemplate: '',
      planTemplate: '',
    })
    setShowTemplateDialog(true)
  }

  const handleEditTemplate = (template: Template) => {
    setEditingTemplate(template)
    setTemplateForm({
      name: template.name,
      description: template.description,
      subjectiveTemplate: template.subjectiveTemplate,
      objectiveTemplate: template.objectiveTemplate,
      assessmentTemplate: template.assessmentTemplate,
      planTemplate: template.planTemplate,
    })
    setShowTemplateDialog(true)
  }

  const handleSaveTemplate = async () => {
    if (!user?.uid || !templateForm.name) {
      toast.error('Please fill in the template name')
      return
    }

    setSavingTemplate(true)
    try {
      const url = '/api/provider/templates'
      const method = editingTemplate ? 'PUT' : 'POST'
      const body = editingTemplate
        ? { ...templateForm, templateId: editingTemplate.id, providerId: user.uid }
        : { ...templateForm, providerId: user.uid }

      const response = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })

      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(data.error || 'Failed to save template')
      }

      toast.success(data.message || 'Template saved successfully!')
      setShowTemplateDialog(false)

      // Refetch templates
      const fetchResponse = await fetch(
        `/api/provider/templates?providerId=${encodeURIComponent(user.uid)}`
      )
      const fetchData = await fetchResponse.json()
      if (fetchData.templates) {
        setTemplates(fetchData.templates)
      }
    } catch (error: unknown) {
      const err = error as { message?: string }
      console.error('Error saving template:', error)
      toast.error(err.message || 'Failed to save template')
    } finally {
      setSavingTemplate(false)
    }
  }

  const handleDeleteTemplate = async (template: Template) => {
    if (!user?.uid) return

    if (!confirm(`Are you sure you want to delete the template "${template.name}"?`)) {
      return
    }

    try {
      const response = await fetch(
        `/api/provider/templates?templateId=${encodeURIComponent(template.id)}&providerId=${encodeURIComponent(user.uid)}`,
        { method: 'DELETE' }
      )

      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(data.error || 'Failed to delete template')
      }

      toast.success(data.message || 'Template deleted successfully!')

      // Refetch templates
      const fetchResponse = await fetch(
        `/api/provider/templates?providerId=${encodeURIComponent(user.uid)}`
      )
      const fetchData = await fetchResponse.json()
      if (fetchData.templates) {
        setTemplates(fetchData.templates)
      }
    } catch (error: unknown) {
      const err = error as { message?: string }
      console.error('Error deleting template:', error)
      toast.error(err.message || 'Failed to delete template')
    }
  }

  const handleGenerateAiNote = async () => {
    if (!selectedNote || !user?.uid) return

    setGeneratingAi(true)
    try {
      const token = await user.getIdToken()

      // First check if there's a transcript available
      const transcriptRes = await fetch(
        `/api/sessions/${encodeURIComponent(selectedNote.appointmentId)}/transcript`,
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      )

      if (!transcriptRes.ok) {
        const transcriptError = await transcriptRes.json().catch(() => ({}))

        if (transcriptRes.status === 202) {
          toast.info('Transcript is still being processed. Please try again in a few minutes.')
        } else if (transcriptRes.status === 422 && transcriptError.status === 'empty') {
          // Transcript completed but no speech was detected — retrying won't help
          toast.error(
            'No speech was detected in the recording. The session may not have had audible audio, or the recording format could not be processed.'
          )
        } else if (transcriptRes.status === 404 || transcriptRes.status === 422) {
          // 404 = no transcript row exists, 422 with status='failed' = transcript failed (can retry)
          // In both cases, try to trigger transcription if a recording exists
          toast.info('Starting transcription — this may take a few minutes...')
          try {
            const retriggerRes = await fetch(
              `/api/sessions/${encodeURIComponent(selectedNote.appointmentId)}/transcript`,
              {
                method: 'POST',
                headers: { Authorization: `Bearer ${token}` },
              }
            )
            if (retriggerRes.ok || retriggerRes.status === 202) {
              toast.success(
                'Transcription started! Please try generating the AI note again in a few minutes.'
              )
            } else {
              const retriggerError = await retriggerRes.json().catch(() => ({}))
              if (retriggerRes.status === 404) {
                toast.error(
                  'No recording found for this session. To use AI notes, start a recording during the session.'
                )
              } else {
                toast.error(
                  retriggerError.error || 'Could not start transcription. Please try again later.'
                )
              }
            }
          } catch {
            toast.error('Could not start transcription. Please try again in a few minutes.')
          }
        } else {
          toast.error(transcriptError.error || 'Failed to check transcript. Please try again.')
        }
        return
      }

      const transcriptData = await transcriptRes.json()
      if (!transcriptData.transcript || transcriptData.transcript.trim() === '') {
        toast.error(
          'No speech was detected in the recording. The session may not have had audible audio, or the recording format could not be processed.'
        )
        return
      }

      // Generate AI note
      const response = await fetch('/api/ai/generate-notes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          appointmentId: selectedNote.appointmentId,
          transcript: transcriptData.transcript,
        }),
      })

      const data = await response.json()

      if (!response.ok || !data.success) {
        if (response.status === 403) {
          const msg = data.error?.includes('Patient')
            ? data.error
            : 'AI features are not enabled. Go to Settings > Practice to enable AI-Assisted Features.'
          toast.error(msg, { duration: 6000 })
          return
        }
        throw new Error(data.error || 'Failed to generate AI note')
      }

      // Fill the SOAP form with AI-generated content
      setSoapNote({
        subjective: data.soapNote.subjective,
        objective: data.soapNote.objective,
        assessment: data.soapNote.assessment,
        plan: data.soapNote.plan,
      })

      // Update the selected note to reflect AI draft availability
      setSelectedNote({
        ...selectedNote,
        hasAiDraft: true,
        aiDraft: data.soapNote,
      })

      toast.success('AI note draft generated! Review and edit before signing.')
    } catch (error: unknown) {
      const err = error as { message?: string }
      console.error('[Notes] AI generation error:', error)
      toast.error(err.message || 'Failed to generate AI note')
    } finally {
      setGeneratingAi(false)
    }
  }

  const handleOpenNote = (note: PendingNote) => {
    setSelectedNote(note)
    // Pre-fill with AI draft if available
    if (note.hasAiDraft && note.aiDraft) {
      setSoapNote({
        subjective: note.aiDraft.subjective,
        objective: note.aiDraft.objective,
        assessment: note.aiDraft.assessment,
        plan: note.aiDraft.plan,
      })
    } else {
      setSoapNote({ subjective: '', objective: '', assessment: '', plan: '' })
    }
    setSelectedTemplateId('')
    setShowDialog(true)
    setError(null)
    setSuccess(null)
  }

  const handleCreateStandaloneNote = async () => {
    if (!user?.uid || !createNotePatientId) {
      toast.error('Please select a patient')
      return
    }

    if (!soapNote.subjective || !soapNote.objective || !soapNote.assessment || !soapNote.plan) {
      toast.error('Please fill in all SOAP sections')
      return
    }

    setSaving(true)
    setError(null)

    try {
      const response = await fetch('/api/provider/notes/create-standalone', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          providerId: user.uid,
          patientId: createNotePatientId,
          subjective: soapNote.subjective,
          objective: soapNote.objective,
          assessment: soapNote.assessment,
          plan: soapNote.plan,
        }),
      })

      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(data.error || 'Failed to create note')
      }

      toast.success(data.message || 'Note created successfully!')
      setShowCreateDialog(false)
      setSoapNote({ subjective: '', objective: '', assessment: '', plan: '' })
      setSelectedTemplateId('')
      setCreateNotePatientId('')

      if (user?.uid) {
        setRefetching(true)
        try {
          const fetchResponse = await fetch(
            `/api/provider/notes?providerId=${encodeURIComponent(user.uid)}`
          )
          const fetchData = await fetchResponse.json()
          if (fetchData.completedNotes) {
            setCompletedNotes(fetchData.completedNotes)
          }
        } finally {
          setRefetching(false)
        }
      }
    } catch (error: unknown) {
      const err = error as { message?: string }
      console.error('Error creating note:', error)
      const errorMessage = err.message || 'Failed to create note'
      setError(errorMessage)
      toast.error(errorMessage)
    } finally {
      setSaving(false)
    }
  }

  const handleViewCompletedNote = async (note: CompletedNote) => {
    setViewNoteOpen(true)
    setViewNoteLoading(true)
    setViewNoteError(null)
    setViewNote(null)

    try {
      const response = await fetch(`/api/provider/notes/${encodeURIComponent(note.noteId)}`)
      const data = await response.json()

      if (!response.ok || !data.note) {
        throw new Error(data.error || 'Failed to load note')
      }

      const raw = data.note
      const normalized: NoteDetail = {
        ...raw,
        scheduledAt: new Date(raw.scheduledAt),
        endedAt: raw.endedAt ? new Date(raw.endedAt) : undefined,
        signedAt: raw.signedAt ? new Date(raw.signedAt) : undefined,
        createdAt: new Date(raw.createdAt),
        updatedAt: new Date(raw.updatedAt),
      }

      setViewNote(normalized)
    } catch (error: unknown) {
      const err = error as { message?: string }
      const message = err.message || 'Failed to load note'
      setViewNoteError(message)
      toast.error(message)
    } finally {
      setViewNoteLoading(false)
    }
  }

  if (loading) {
    return <LoadingSpinner message="Loading notes..." fullScreen />
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Session Notes</h1>
          <p className="text-muted-foreground">Document and manage your session notes.</p>
        </div>
        <Button onClick={() => setShowCreateDialog(true)} className="w-full sm:w-auto">
          <Plus className="mr-2 h-4 w-4" />
          Create Note
        </Button>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {success && (
        <Alert>
          <CheckCircle className="h-4 w-4" />
          <AlertDescription>{success}</AlertDescription>
        </Alert>
      )}

      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-100">
                <AlertCircle className="h-5 w-5 text-amber-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">{pendingNotes.length}</p>
                <p className="text-sm text-muted-foreground">Pending Notes</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-purple-100">
                <Sparkles className="h-5 w-5 text-purple-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">
                  {pendingNotes.filter(n => n.hasAiDraft).length}
                </p>
                <p className="text-sm text-muted-foreground">AI Drafts Ready</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-red-100">
                <Clock className="h-5 w-5 text-red-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">{pendingNotes.filter(n => n.critical).length}</p>
                <p className="text-sm text-muted-foreground">Overdue ({'>'}48h)</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-green-100">
                <CheckCircle className="h-5 w-5 text-green-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">{completedNotes.length}</p>
                <p className="text-sm text-muted-foreground">Completed This Week</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <TabsList>
            <TabsTrigger value="pending" className="relative">
              Pending
              {pendingNotes.length > 0 && (
                <span className="ml-2 flex h-5 w-5 items-center justify-center rounded-full bg-amber-500 text-xs text-white">
                  {pendingNotes.length}
                </span>
              )}
            </TabsTrigger>
            <TabsTrigger value="completed">Completed</TabsTrigger>
            <TabsTrigger value="templates">Templates</TabsTrigger>
          </TabsList>
          <div className="relative w-full sm:w-72">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search notes..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="pl-9"
            />
          </div>
        </div>

        <TabsContent value="pending">
          <Card>
            <CardHeader>
              <CardTitle>Pending Notes</CardTitle>
              <CardDescription>Sessions requiring documentation</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 relative">
              {refetching && (
                <div className="absolute inset-0 bg-background/80 backdrop-blur-sm flex items-center justify-center z-10 rounded-lg">
                  <div className="flex flex-col items-center gap-2">
                    <Loader2 className="h-8 w-8 animate-spin text-primary" />
                    <p className="text-sm text-muted-foreground">Updating notes...</p>
                  </div>
                </div>
              )}
              {filteredPending.length === 0 ? (
                <div className="text-center py-12 text-muted-foreground">
                  <CheckCircle className="h-12 w-12 mx-auto mb-4 opacity-50" />
                  <p>All notes are up to date!</p>
                </div>
              ) : (
                filteredPending.map(note => (
                  <div
                    key={note.id}
                    className="flex flex-col sm:flex-row sm:items-center sm:justify-between rounded-lg border p-4 hover:bg-muted/50 transition-colors gap-4"
                  >
                    <div className="flex items-start gap-3 flex-1 min-w-0">
                      <Avatar className="h-10 w-10 sm:h-12 sm:w-12 shrink-0">
                        <AvatarImage src={note.avatar} />
                        <AvatarFallback>
                          {note.patient
                            .split(' ')
                            .map(n => n[0])
                            .join('')
                            .toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-sm sm:text-base truncate mb-1">
                          {note.patient}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5 mb-1">
                          {note.critical ? (
                            <Badge variant="destructive" className="text-xs px-1.5 py-0.5">
                              <AlertCircle className="mr-1 h-3 w-3" />
                              <span className="whitespace-nowrap">
                                {note.hoursOverdue}h overdue
                              </span>
                            </Badge>
                          ) : (
                            <Badge
                              variant="secondary"
                              className="bg-amber-100 text-amber-700 text-xs px-1.5 py-0.5"
                            >
                              <Clock className="mr-1 h-3 w-3" />
                              <span className="whitespace-nowrap">{note.hoursOverdue}h ago</span>
                            </Badge>
                          )}
                          {note.hasAiDraft && (
                            <Badge
                              variant="secondary"
                              className="bg-purple-100 text-purple-700 text-xs px-1.5 py-0.5"
                            >
                              <Sparkles className="mr-1 h-3 w-3" />
                              <span className="whitespace-nowrap">AI Draft Ready</span>
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs sm:text-sm text-muted-foreground truncate">
                          {note.type}
                        </p>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {format(new Date(note.sessionDate), 'MMM d, yyyy')} at {note.sessionTime}
                        </p>
                      </div>
                    </div>
                    <Button
                      onClick={() => handleOpenNote(note)}
                      className={`w-full sm:w-auto shrink-0 ${note.hasAiDraft ? 'bg-purple-600 hover:bg-purple-700' : ''}`}
                    >
                      {note.hasAiDraft ? (
                        <>
                          <Sparkles className="mr-2 h-4 w-4" />
                          Review AI Draft
                        </>
                      ) : (
                        <>
                          <Plus className="mr-2 h-4 w-4" />
                          Add Note
                        </>
                      )}
                    </Button>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="completed">
          <Card>
            <CardHeader>
              <CardTitle>Completed Notes</CardTitle>
              <CardDescription>Previously documented sessions</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 relative">
              {refetching && (
                <div className="absolute inset-0 bg-background/80 backdrop-blur-sm flex items-center justify-center z-10 rounded-lg">
                  <div className="flex flex-col items-center gap-2">
                    <Loader2 className="h-8 w-8 animate-spin text-primary" />
                    <p className="text-sm text-muted-foreground">Updating notes...</p>
                  </div>
                </div>
              )}
              {filteredCompleted.length === 0 ? (
                <div className="text-center py-12 text-muted-foreground">
                  <FileText className="h-12 w-12 mx-auto mb-4 opacity-50" />
                  <p>No completed notes yet</p>
                </div>
              ) : (
                filteredCompleted.map(note => (
                  <div
                    key={note.id}
                    className="flex flex-col sm:flex-row sm:items-center sm:justify-between rounded-lg border p-4 hover:bg-muted/50 transition-colors gap-4"
                  >
                    <div className="flex items-start gap-3 flex-1 min-w-0">
                      <Avatar className="h-10 w-10 sm:h-12 sm:w-12 shrink-0">
                        <AvatarImage src={note.avatar} />
                        <AvatarFallback>
                          {note.patient
                            .split(' ')
                            .map(n => n[0])
                            .join('')
                            .toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-sm sm:text-base truncate mb-1">
                          {note.patient}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5 mb-1">
                          <Badge
                            variant="secondary"
                            className="bg-green-100 text-green-700 text-xs px-1.5 py-0.5"
                          >
                            <CheckCircle className="mr-1 h-3 w-3" />
                            <span className="whitespace-nowrap">Completed</span>
                          </Badge>
                        </div>
                        <p className="text-xs sm:text-sm text-muted-foreground truncate">
                          {note.type}
                        </p>
                        <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">
                          {note.summary}
                        </p>
                      </div>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleViewCompletedNote(note)}
                      className="w-full sm:w-auto shrink-0"
                    >
                      View Note
                    </Button>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="templates">
          <Card>
            <CardHeader>
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <CardTitle>Note Templates</CardTitle>
                  <CardDescription>Manage your custom note templates</CardDescription>
                </div>
                <Button onClick={handleCreateTemplate} className="w-full sm:w-auto shrink-0">
                  <Plus className="mr-2 h-4 w-4" />
                  Create Template
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {loadingTemplates ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                </div>
              ) : templates.length === 0 ? (
                <div className="text-center py-12 text-muted-foreground">
                  <FileText className="h-12 w-12 mx-auto mb-4 opacity-50" />
                  <p>No templates yet. Create your first template!</p>
                </div>
              ) : (
                templates.map(template => (
                  <div
                    key={template.id}
                    className="flex flex-col sm:flex-row sm:items-center sm:justify-between rounded-lg border p-4 hover:bg-muted/50 transition-colors gap-4"
                  >
                    <div className="flex items-start gap-3 flex-1 min-w-0">
                      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 shrink-0">
                        <FileText className="h-5 w-5 text-primary" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-sm sm:text-base truncate">{template.name}</p>
                        <p className="text-xs sm:text-sm text-muted-foreground truncate">
                          {template.description}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 w-full sm:w-auto">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleEditTemplate(template)}
                        className="flex-1 sm:flex-initial"
                      >
                        Edit
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleDeleteTemplate(template)}
                        className="text-destructive hover:text-destructive flex-1 sm:flex-initial"
                      >
                        Delete
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {}
      <Dialog open={showCreateDialog} onOpenChange={setShowCreateDialog}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Create New Note</DialogTitle>
            <DialogDescription>Create a standalone clinical note for a patient</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="patient-select">Select Patient</Label>
              {loadingPatients ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                </div>
              ) : (
                <Select value={createNotePatientId} onValueChange={setCreateNotePatientId}>
                  <SelectTrigger id="patient-select">
                    <SelectValue placeholder="Choose a patient..." />
                  </SelectTrigger>
                  <SelectContent>
                    {patients.map(patient => (
                      <SelectItem
                        key={String(patient.patientId || patient.id)}
                        value={String(patient.patientId || patient.id)}
                      >
                        {patient.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="template-select">Use Template (Optional)</Label>
              <Select
                value={selectedTemplateId}
                onValueChange={value => {
                  if (value) {
                    const template = templates.find(t => t.id === value)
                    if (template) {
                      handleUseTemplate(template)
                      toast.success(`Template "${template.name}" applied to note`)
                    }
                  } else {
                    setSelectedTemplateId('')
                  }
                }}
              >
                <SelectTrigger id="template-select">
                  <SelectValue placeholder="Start from scratch or choose a template..." />
                </SelectTrigger>
                <SelectContent>
                  {templates.map(template => (
                    <SelectItem key={template.id} value={template.id}>
                      {template.name}
                    </SelectItem>
                  ))}
                  {templates.length === 0 && (
                    <div className="p-2 text-sm text-muted-foreground text-center">
                      No templates available. Create one in the Templates tab.
                    </div>
                  )}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="create-subjective">Subjective</Label>
              <Textarea
                id="create-subjective"
                placeholder="Patient's reported symptoms, concerns, and feelings..."
                value={soapNote.subjective}
                onChange={e => setSoapNote({ ...soapNote, subjective: e.target.value })}
                rows={3}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="create-objective">Objective</Label>
              <Textarea
                id="create-objective"
                placeholder="Observable findings, behaviors, and clinical observations..."
                value={soapNote.objective}
                onChange={e => setSoapNote({ ...soapNote, objective: e.target.value })}
                rows={3}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="create-assessment">Assessment</Label>
              <Textarea
                id="create-assessment"
                placeholder="Clinical interpretation, diagnosis updates, progress evaluation..."
                value={soapNote.assessment}
                onChange={e => setSoapNote({ ...soapNote, assessment: e.target.value })}
                rows={3}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="create-plan">Plan</Label>
              <Textarea
                id="create-plan"
                placeholder="Treatment plan, interventions, follow-up recommendations..."
                value={soapNote.plan}
                onChange={e => setSoapNote({ ...soapNote, plan: e.target.value })}
                rows={3}
              />
            </div>
          </div>
          <DialogFooter className="flex-col sm:flex-row gap-2">
            <Button
              variant="outline"
              onClick={() => {
                setShowCreateDialog(false)
                setSoapNote({ subjective: '', objective: '', assessment: '', plan: '' })
                setSelectedTemplateId('')
                setCreateNotePatientId('')
              }}
              disabled={saving}
              className="w-full sm:w-auto"
            >
              <X className="mr-2 h-4 w-4" />
              Cancel
            </Button>
            <Button
              onClick={handleCreateStandaloneNote}
              disabled={saving || !createNotePatientId}
              className="w-full sm:w-auto"
            >
              <Save className="mr-2 h-4 w-4" />
              {saving ? 'Creating...' : 'Create Note'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {}
      <Dialog open={showDialog} onOpenChange={setShowDialog}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              Session Note - {selectedNote?.patient || patientName || 'Patient'}
            </DialogTitle>
            <DialogDescription>
              {selectedNote
                ? `${selectedNote.type} on ${format(new Date(selectedNote.sessionDate), 'MMM d, yyyy')} at ${selectedNote.sessionTime}`
                : 'Create a new session note'}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            {/* AI Assistant Section */}
            {selectedNote?.hasAiDraft && (
              <Alert className="border-purple-200 bg-purple-50">
                <Sparkles className="h-4 w-4 text-purple-600" />
                <AlertDescription className="text-purple-700">
                  This note was pre-filled by the AI assistant based on the session transcript.
                  Please review and edit before signing.
                </AlertDescription>
              </Alert>
            )}
            {selectedNote && !selectedNote.hasAiDraft && (
              <div className="flex items-center justify-between rounded-lg border border-dashed border-purple-300 bg-purple-50/50 p-3">
                <div className="flex items-center gap-2 text-sm text-purple-700">
                  <Sparkles className="h-4 w-4" />
                  <span>Generate a SOAP note draft from the session recording</span>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleGenerateAiNote}
                  disabled={generatingAi}
                  className="border-purple-300 text-purple-700 hover:bg-purple-100"
                >
                  {generatingAi ? (
                    <>
                      <Loader2 className="mr-2 h-3 w-3 animate-spin" />
                      Generating...
                    </>
                  ) : (
                    <>
                      <Sparkles className="mr-2 h-3 w-3" />
                      Generate AI Note
                    </>
                  )}
                </Button>
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="note-template-select">Use Template (Optional)</Label>
              <Select
                value={selectedTemplateId}
                onValueChange={value => {
                  if (value) {
                    const template = templates.find(t => t.id === value)
                    if (template) {
                      handleUseTemplate(template)
                      toast.success(`Template "${template.name}" applied to note`)
                    }
                  } else {
                    setSelectedTemplateId('')
                  }
                }}
              >
                <SelectTrigger id="note-template-select">
                  <SelectValue placeholder="Start from scratch or choose a template..." />
                </SelectTrigger>
                <SelectContent>
                  {templates.map(template => (
                    <SelectItem key={template.id} value={template.id}>
                      {template.name}
                    </SelectItem>
                  ))}
                  {templates.length === 0 && (
                    <div className="p-2 text-sm text-muted-foreground text-center">
                      No templates available. Create one in the Templates tab.
                    </div>
                  )}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="subjective">Subjective</Label>
              <Textarea
                id="subjective"
                placeholder="Patient's reported symptoms, concerns, and feelings..."
                value={soapNote.subjective}
                onChange={e => setSoapNote({ ...soapNote, subjective: e.target.value })}
                rows={3}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="objective">Objective</Label>
              <Textarea
                id="objective"
                placeholder="Observable findings, behaviors, and clinical observations..."
                value={soapNote.objective}
                onChange={e => setSoapNote({ ...soapNote, objective: e.target.value })}
                rows={3}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="assessment">Assessment</Label>
              <Textarea
                id="assessment"
                placeholder="Clinical interpretation, diagnosis updates, progress evaluation..."
                value={soapNote.assessment}
                onChange={e => setSoapNote({ ...soapNote, assessment: e.target.value })}
                rows={3}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="plan">Plan</Label>
              <Textarea
                id="plan"
                placeholder="Treatment plan, interventions, follow-up recommendations..."
                value={soapNote.plan}
                onChange={e => setSoapNote({ ...soapNote, plan: e.target.value })}
                rows={3}
              />
            </div>
          </div>
          <DialogFooter className="flex-col sm:flex-row gap-2">
            <Button
              variant="outline"
              onClick={() => setShowDialog(false)}
              disabled={saving}
              className="w-full sm:w-auto"
            >
              <X className="mr-2 h-4 w-4" />
              Cancel
            </Button>
            <Button onClick={handleCompleteNote} disabled={saving} className="w-full sm:w-auto">
              <Save className="mr-2 h-4 w-4" />
              {saving ? 'Saving...' : 'Complete Note'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {}
      <Dialog
        open={viewNoteOpen}
        onOpenChange={open => {
          setViewNoteOpen(open)
          if (!open) {
            setViewNote(null)
            setViewNoteError(null)
            setViewNoteLoading(false)
          }
        }}
      >
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {viewNote ? `Clinical Note - ${viewNote.patient.name}` : 'Clinical Note'}
            </DialogTitle>
            <DialogDescription>
              {viewNote
                ? viewNote.isStandalone
                  ? `Standalone note • ${format(viewNote.createdAt, 'MMM d, yyyy')}`
                  : `Session note • ${format(viewNote.scheduledAt, 'MMM d, yyyy')}`
                : 'View completed note details'}
            </DialogDescription>
          </DialogHeader>

          {viewNoteLoading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : viewNoteError ? (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>{viewNoteError}</AlertDescription>
            </Alert>
          ) : viewNote ? (
            <div className="space-y-6 py-2">
              <div className="flex items-center justify-between">
                <div className="text-sm text-muted-foreground">
                  {viewNote.isStandalone ? (
                    <span>Created: {format(viewNote.createdAt, "MMM d, yyyy 'at' h:mm a")}</span>
                  ) : (
                    <span>Session: {format(viewNote.scheduledAt, "MMM d, yyyy 'at' h:mm a")}</span>
                  )}
                </div>
                {viewNote.isSigned && (
                  <Badge variant="secondary" className="bg-green-100 text-green-700">
                    <CheckCircle className="mr-1 h-3 w-3" />
                    Signed
                  </Badge>
                )}
              </div>

              <div className="space-y-2">
                <Label>Subjective</Label>
                <div className="rounded-md border bg-muted/30 p-3 text-sm whitespace-pre-wrap">
                  {viewNote.subjective || '—'}
                </div>
              </div>
              <div className="space-y-2">
                <Label>Objective</Label>
                <div className="rounded-md border bg-muted/30 p-3 text-sm whitespace-pre-wrap">
                  {viewNote.objective || '—'}
                </div>
              </div>
              <div className="space-y-2">
                <Label>Assessment</Label>
                <div className="rounded-md border bg-muted/30 p-3 text-sm whitespace-pre-wrap">
                  {viewNote.assessment || '—'}
                </div>
              </div>
              <div className="space-y-2">
                <Label>Plan</Label>
                <div className="rounded-md border bg-muted/30 p-3 text-sm whitespace-pre-wrap">
                  {viewNote.plan || '—'}
                </div>
              </div>
            </div>
          ) : null}

          <DialogFooter className="flex-col sm:flex-row gap-2">
            {!viewNoteLoading && viewNote && !viewNote.isStandalone && viewNote.appointmentId && (
              <Button
                variant="outline"
                onClick={() =>
                  router.push(`/dashboard/provider/sessions/${viewNote.appointmentId}?view=note`)
                }
                className="w-full sm:w-auto"
              >
                View Session
              </Button>
            )}
            <Button
              variant="outline"
              onClick={() => setViewNoteOpen(false)}
              className="w-full sm:w-auto"
            >
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Template Management Dialog */}
      <Dialog open={showTemplateDialog} onOpenChange={setShowTemplateDialog}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingTemplate ? 'Edit Template' : 'Create New Template'}</DialogTitle>
            <DialogDescription>
              {editingTemplate
                ? 'Update your note template'
                : 'Create a custom template for your notes'}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="template-name">Template Name *</Label>
              <Input
                id="template-name"
                placeholder="e.g., CBT Session Note, Family Therapy"
                value={templateForm.name}
                onChange={e => setTemplateForm({ ...templateForm, name: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="template-description">Description</Label>
              <Textarea
                id="template-description"
                placeholder="Brief description of when to use this template"
                value={templateForm.description}
                onChange={e => setTemplateForm({ ...templateForm, description: e.target.value })}
                rows={2}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="template-subjective">Subjective Template</Label>
              <Textarea
                id="template-subjective"
                placeholder="Template text for Subjective section..."
                value={templateForm.subjectiveTemplate}
                onChange={e =>
                  setTemplateForm({ ...templateForm, subjectiveTemplate: e.target.value })
                }
                rows={3}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="template-objective">Objective Template</Label>
              <Textarea
                id="template-objective"
                placeholder="Template text for Objective section..."
                value={templateForm.objectiveTemplate}
                onChange={e =>
                  setTemplateForm({ ...templateForm, objectiveTemplate: e.target.value })
                }
                rows={3}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="template-assessment">Assessment Template</Label>
              <Textarea
                id="template-assessment"
                placeholder="Template text for Assessment section..."
                value={templateForm.assessmentTemplate}
                onChange={e =>
                  setTemplateForm({ ...templateForm, assessmentTemplate: e.target.value })
                }
                rows={3}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="template-plan">Plan Template</Label>
              <Textarea
                id="template-plan"
                placeholder="Template text for Plan section..."
                value={templateForm.planTemplate}
                onChange={e => setTemplateForm({ ...templateForm, planTemplate: e.target.value })}
                rows={3}
              />
            </div>
          </div>
          <DialogFooter className="flex-col sm:flex-row gap-2">
            <Button
              variant="outline"
              onClick={() => {
                setShowTemplateDialog(false)
                setEditingTemplate(null)
              }}
              disabled={savingTemplate}
              className="w-full sm:w-auto"
            >
              <X className="mr-2 h-4 w-4" />
              Cancel
            </Button>
            <Button
              onClick={handleSaveTemplate}
              disabled={savingTemplate || !templateForm.name}
              className="w-full sm:w-auto"
            >
              <Save className="mr-2 h-4 w-4" />
              {savingTemplate
                ? 'Saving...'
                : editingTemplate
                  ? 'Update Template'
                  : 'Create Template'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
