'use client'

import { useState, useEffect } from 'react'
import { useAuth } from '@/lib/auth/context'
import { useRouter } from 'next/navigation'
import {
  updateProfile,
  reauthenticateWithCredential,
  EmailAuthProvider,
  updatePassword,
  deleteUser,
} from 'firebase/auth'
import { auth } from '@/lib/firebase/config'
import { updateUserAvatarInConversations } from '@/lib/firebase/messages'
import { toast } from 'sonner'
import { formatPhone } from '@/lib/utils'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Separator } from '@/components/ui/separator'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
// import { Badge } from '@/components/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { MultiSelectBadge } from '@/components/ui/multi-select-badge'
import {
  User,
  Building,
  CreditCard,
  Shield,
  Bell,
  Camera,
  Plus,
  Check,
  X,
  AlertCircle,
  CheckCircle2,
  Wallet,
  Video,
} from 'lucide-react'
import { uploadVideo, deleteVideo } from '@/lib/firebase/storage'
import { LoadingSpinner } from '@/components/ui/loading-spinner'
import { StripeConnectCard } from '@/components/dashboard/provider/stripe-connect-card'

const defaultSpecialties = [
  'Anxiety',
  'Depression',
  'Trauma & PTSD',
  'Relationship Issues',
  'Grief & Loss',
  'LGBTQ+ Issues',
  'Work Stress',
  'Family Therapy',
  'Addiction',
  'Eating Disorders',
  'OCD',
  'Bipolar Disorder',
  'Personality Disorders',
  'Self-Esteem',
]

const defaultIdentityBadges = [
  'LGBTQ+ Affirming',
  'BIPOC Provider',
  'Christian Therapist',
  'Spanish Speaking',
  'Veterans Specialist',
  "Women's Issues",
  "Men's Issues",
  'Culturally Sensitive',
]

const credentialOptions = ['MD', 'PhD', 'PsyD', 'LCSW', 'LMFT', 'LPC', 'NP'] as const

const credentialMap: Record<string, (typeof credentialOptions)[number]> = {
  md: 'MD',
  phd: 'PhD',
  psyd: 'PsyD',
  lcsw: 'LCSW',
  lmft: 'LMFT',
  lpc: 'LPC',
  np: 'NP',
}

interface InsuranceProvider {
  id: string
  name: string
  baseRate?: number
}

interface InsurancePanel {
  id: string
  name: string
  enabled: boolean
  rate?: number
}

function normalizeCredential(value?: string | null): string {
  if (!value) return ''
  const normalized = value.replace(/\./g, '').trim().toLowerCase()
  return credentialMap[normalized] || value
}

export default function ProviderSettingsPage() {
  const { user } = useAuth()
  const _router = useRouter()

  const [profileData, setProfileData] = useState({
    firstName: '',
    lastName: '',
    title: 'PhD',
    npi: '',
    email: '',
    phone: '',
    bio: '',
    specialties: [] as string[],
    identityBadges: [] as string[],
    avatarUrl: '',
  })

  const [practiceData, setPracticeData] = useState({
    practiceName: '',
    baseRate: '200',
    videoSessions: true,
    voiceOnlySessions: true,
    textBasedSessions: false,
    sessionRecording: false,
    aiConsent: false,
  })

  const [calComStatus, setCalComStatus] = useState<{
    isConnected: boolean
    username: string | null
    email: string | null
    isOAuth: boolean
    loading: boolean
  }>({
    isConnected: false,
    username: null,
    email: null,
    isOAuth: false,
    loading: true,
  })

  const [insurancePanels, setInsurancePanels] = useState<
    Array<{
      id: string
      name: string
      enabled: boolean
      rate?: number // Read-only, queried from insurance API
    }>
  >([])
  const [availableInsurances, setAvailableInsurances] = useState<
    Array<{
      id: string
      name: string
      baseRate: number
    }>
  >([])
  const [showAddInsuranceDialog, setShowAddInsuranceDialog] = useState(false)
  const [loadingInsurances, setLoadingInsurances] = useState(false)
  const [newInsuranceForm, setNewInsuranceForm] = useState({ name: '', id: '' })

  const [passwordData, setPasswordData] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  })

  const [notifications, setNotifications] = useState({
    email: true,
    sms: false,
    newAppointments: true,
    cancellations: true,
    noteReminders: true,
    payments: true,
  })

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [phoneError, setPhoneError] = useState<string | null>(null)

  const [introductionVideoUrl, setIntroductionVideoUrl] = useState<string | null>(null)
  const [videoUploadMethod, setVideoUploadMethod] = useState<'upload' | 'url'>('upload')
  const [videoFile, setVideoFile] = useState<File | null>(null)
  const [videoUrlInput, setVideoUrlInput] = useState('')
  const [videoUrlError, setVideoUrlError] = useState<string | null>(null)
  const [uploadingVideo, setUploadingVideo] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [videoPreview, setVideoPreview] = useState<string | null>(null)

  const [_stripeAccountStatus, setStripeAccountStatus] = useState<{
    connected: boolean
    accountId: string | null
    detailsSubmitted: boolean
    chargesEnabled: boolean
    payoutsEnabled: boolean
    email?: string
    country?: string
    type?: string
  } | null>(null)
  const [_loadingStripeStatus, setLoadingStripeStatus] = useState(false)
  const [_connectingStripe, setConnectingStripe] = useState(false)

  useEffect(() => {
    const loadAvailableInsurances = async () => {
      try {
        const response = await fetch('/api/insurance/rates')
        if (response.ok) {
          const data = await response.json()
          setAvailableInsurances(data.providers || [])

          if (insurancePanels.length === 0 && data.providers) {
            const initialPanels = data.providers.map((p: InsuranceProvider) => ({
              id: p.id,
              name: p.name,
              enabled: false,
              rate: p.baseRate, // Queried from insurance API
            }))
            setInsurancePanels(initialPanels)
          }
        }
      } catch (error) {
        console.error('Error loading available insurances:', error)
      }
    }
    loadAvailableInsurances()
  }, [])

  // Handle OAuth callback (Cal.com connection success/error)
  useEffect(() => {
    if (typeof window === 'undefined') return

    const urlParams = new URLSearchParams(window.location.search)
    const calcomSuccess = urlParams.get('calcom_connected')
    const calcomError = urlParams.get('calcom_error')

    if (calcomSuccess === 'true') {
      toast.success('Cal.com account connected successfully!')
      // Reload Cal.com status
      loadCalComStatus()
      // Clean up URL params
      window.history.replaceState({}, '', window.location.pathname)
    } else if (calcomError) {
      toast.error(`Cal.com connection failed: ${calcomError}`)
      // Clean up URL params
      window.history.replaceState({}, '', window.location.pathname)
    }
  }, [])

  useEffect(() => {
    const loadData = async () => {
      if (!user?.uid) return

      setLoading(true)
      try {
        const response = await fetch(`/api/provider/settings?providerId=${user.uid}`)
        if (!response.ok) {
          throw new Error('Failed to fetch provider settings')
        }

        const data = await response.json()

        // Load Cal.com connection status
        loadCalComStatus()

        const credentials = data.profile?.credentials || ''
        const titleValue = normalizeCredential(credentials) || 'PhD'

        setProfileData({
          firstName: data.profile?.firstName || '',
          lastName: data.profile?.lastName || '',
          title: titleValue,
          npi: data.profile?.npi || '',
          email: data.profile?.email || user.email || '',
          phone: data.profile?.phone || '',
          bio: data.profile?.bio || '',
          specialties: data.profile?.specialties || [],
          identityBadges: data.profile?.identityBadges || [],
          avatarUrl: data.profile?.avatarUrl || user.photoURL || '',
        })

        const videoUrl = data.profile?.introductionVideoUrl || null
        setIntroductionVideoUrl(videoUrl)

        if (videoUrl) {
          setVideoUrlInput(videoUrl)
          setVideoUploadMethod('url')
        }

        setPracticeData({
          practiceName: data.practice?.practiceName || '',
          baseRate: data.practice?.baseRate || '200',
          videoSessions: data.practice?.videoSessions !== false,
          voiceOnlySessions: data.practice?.voiceOnlySessions !== false,
          textBasedSessions: data.practice?.textBasedSessions || false,
          sessionRecording: data.practice?.sessionRecording || false,
          aiConsent: data.practice?.aiConsent || false,
        })

        let insurances = availableInsurances
        if (insurances.length === 0) {
          try {
            const insResponse = await fetch('/api/insurance/rates')
            if (insResponse.ok) {
              const insData = await insResponse.json()
              insurances = insData.providers || []
              setAvailableInsurances(insurances)
            }
          } catch (error) {
            console.error('Error loading available insurances:', error)
          }
        }

        if (
          data.insurancePanels &&
          Array.isArray(data.insurancePanels) &&
          data.insurancePanels.length > 0
        ) {
          const panelsWithRates = await Promise.all(
            data.insurancePanels.map(async (panel: InsurancePanel) => {
              if (panel.enabled && panel.id) {
                try {
                  const rateResponse = await fetch(`/api/insurance/rates?provider=${panel.id}`)
                  if (rateResponse.ok) {
                    const rateData = await rateResponse.json()
                    return { ...panel, rate: rateData.baseRate }
                  }
                } catch (error) {
                  console.error(`Error fetching rate for ${panel.id}:`, error)
                }
              }
              return panel
            })
          )

          const existingPanelIds = new Set(panelsWithRates.map(p => p.id))
          const allPanels = [
            ...panelsWithRates,
            ...insurances
              .filter(ins => !existingPanelIds.has(ins.id))
              .map(ins => ({
                id: ins.id,
                name: ins.name,
                enabled: false,
                rate: ins.baseRate,
              })),
          ]
          setInsurancePanels(allPanels)
        } else {
          if (insurances.length > 0) {
            const initialPanels = insurances.map((ins: InsuranceProvider) => ({
              id: ins.id,
              name: ins.name,
              enabled: false,
              rate: ins.baseRate,
            }))
            setInsurancePanels(initialPanels)
          }
        }

        if (data.notifications) {
          setNotifications({
            email: data.notifications.email !== false,
            sms: data.notifications.sms || false,
            newAppointments: data.notifications.newAppointments !== false,
            cancellations: data.notifications.cancellations !== false,
            noteReminders: data.notifications.noteReminders !== false,
            payments: data.notifications.payments !== false,
          })
        }
      } catch (error) {
        console.error('Error loading data:', error)

        if (user) {
          const displayName = user.displayName || ''
          const names = displayName.split(' ')
          setProfileData(prev => ({
            ...prev,
            firstName: names[0] || '',
            lastName: names.slice(1).join(' ') || '',
            email: user.email || '',
            avatarUrl: user.photoURL || '',
          }))
        }
      } finally {
        setLoading(false)
      }
    }

    if (user) {
      loadData()
    }
  }, [user])

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    if (file.size > 2 * 1024 * 1024) {
      setError('File size must be less than 2MB')
      return
    }

    const reader = new FileReader()
    reader.onloadend = () => {
      setProfileData(prev => ({ ...prev, avatarUrl: reader.result as string }))
    }
    reader.readAsDataURL(file)
  }

  const handleVideoFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    const allowedTypes = ['video/mp4', 'video/webm', 'video/quicktime', 'video/x-msvideo']
    if (!allowedTypes.includes(file.type)) {
      setError('Invalid file type. Allowed types: MP4, WebM, MOV, AVI')
      return
    }

    const maxSizeMB = 100
    const maxSizeBytes = maxSizeMB * 1024 * 1024
    if (file.size > maxSizeBytes) {
      setError(`File size must be less than ${maxSizeMB}MB`)
      return
    }

    setVideoFile(file)
    setError(null)

    const previewUrl = URL.createObjectURL(file)
    setVideoPreview(previewUrl)
  }

  // Validate YouTube and Vimeo URLs
  const isValidVideoUrl = (url: string): boolean => {
    const trimmedUrl = url.trim().toLowerCase()

    // YouTube patterns
    const youtubePatterns = [
      /^(https?:\/\/)?(www\.)?(youtube\.com|youtu\.be)\/.+$/,
      /^(https?:\/\/)?(www\.)?youtube\.com\/watch\?v=.+$/,
      /^(https?:\/\/)?(www\.)?youtube\.com\/embed\/.+$/,
      /^(https?:\/\/)?youtu\.be\/.+$/,
    ]

    // Vimeo patterns
    const vimeoPatterns = [
      /^(https?:\/\/)?(www\.)?vimeo\.com\/.+$/,
      /^(https?:\/\/)?player\.vimeo\.com\/video\/.+$/,
    ]

    return (
      youtubePatterns.some(pattern => pattern.test(trimmedUrl)) ||
      vimeoPatterns.some(pattern => pattern.test(trimmedUrl))
    )
  }

  // Convert YouTube URL to embed format
  const getYouTubeEmbedUrl = (url: string): string | null => {
    const trimmedUrl = url.trim()

    // Extract video ID from various YouTube URL formats
    let videoId = null

    // Format: https://www.youtube.com/watch?v=VIDEO_ID
    const watchMatch = trimmedUrl.match(/[?&]v=([^&]+)/)
    if (watchMatch) {
      videoId = watchMatch[1]
    }

    // Format: https://youtu.be/VIDEO_ID
    const shortMatch = trimmedUrl.match(/youtu\.be\/([^?&]+)/)
    if (shortMatch) {
      videoId = shortMatch[1]
    }

    // Format: https://www.youtube.com/embed/VIDEO_ID
    const embedMatch = trimmedUrl.match(/youtube\.com\/embed\/([^?&]+)/)
    if (embedMatch) {
      videoId = embedMatch[1]
    }

    return videoId ? `https://www.youtube.com/embed/${videoId}` : null
  }

  // Convert Vimeo URL to embed format
  const getVimeoEmbedUrl = (url: string): string | null => {
    const trimmedUrl = url.trim()

    // Extract video ID from various Vimeo URL formats
    let videoId = null

    // Format: https://vimeo.com/VIDEO_ID
    const vimeoMatch = trimmedUrl.match(/vimeo\.com\/(\d+)/)
    if (vimeoMatch) {
      videoId = vimeoMatch[1]
    }

    // Format: https://player.vimeo.com/video/VIDEO_ID
    const playerMatch = trimmedUrl.match(/player\.vimeo\.com\/video\/(\d+)/)
    if (playerMatch) {
      videoId = playerMatch[1]
    }

    return videoId ? `https://player.vimeo.com/video/${videoId}` : null
  }

  // Get embed URL for YouTube or Vimeo
  const getEmbedUrl = (url: string): string | null => {
    const lowerUrl = url.toLowerCase()

    if (lowerUrl.includes('youtube.com') || lowerUrl.includes('youtu.be')) {
      return getYouTubeEmbedUrl(url)
    }

    if (lowerUrl.includes('vimeo.com')) {
      return getVimeoEmbedUrl(url)
    }

    return null
  }

  // Check if URL is a direct video file (not YouTube or Vimeo)
  const isDirectVideoFile = (url: string): boolean => {
    const lowerUrl = url.toLowerCase()
    return (
      !lowerUrl.includes('youtube.com') &&
      !lowerUrl.includes('youtu.be') &&
      !lowerUrl.includes('vimeo.com')
    )
  }

  const handleVideoUpload = async () => {
    if (!user?.uid) return

    if (videoUploadMethod === 'url') {
      if (!videoUrlInput.trim()) {
        setError('Please enter a video URL')
        setVideoUrlError('Please enter a video URL')
        toast.error('Please enter a video URL')
        return
      }

      // Validate URL is YouTube or Vimeo
      if (!isValidVideoUrl(videoUrlInput.trim())) {
        const errorMsg = 'Please enter a valid YouTube or Vimeo URL'
        setError(errorMsg)
        setVideoUrlError(errorMsg)
        toast.error(errorMsg)
        return
      }

      try {
        setUploadingVideo(true)
        setError(null)
        setVideoUrlError(null)

        const token = await user.getIdToken()
        const formData = new FormData()
        formData.append('videoUrl', videoUrlInput.trim())

        const response = await fetch(`/api/provider/introduction-video?providerId=${user.uid}`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
          },
          body: formData,
        })

        if (!response.ok) {
          const errorData = await response.json()
          throw new Error(errorData.error || 'Failed to save video URL')
        }

        const data = await response.json()
        setIntroductionVideoUrl(data.videoUrl)
        setVideoUrlInput('')
        toast.success('Introduction video URL saved successfully!')
      } catch (err: unknown) {
        const errorMessage = err instanceof Error ? err.message : 'Failed to save video URL'
        setError(errorMessage)
        toast.error(errorMessage)
      } finally {
        setUploadingVideo(false)
      }
    } else {
      if (!videoFile) {
        setError('Please select a video file')
        return
      }

      try {
        setUploadingVideo(true)
        setError(null)
        setUploadProgress(0)

        const storagePath = `providers/${user.uid}/introduction-video-${Date.now()}.${videoFile.name.split('.').pop()}`
        const downloadURL = await uploadVideo(videoFile, storagePath, progress => {
          setUploadProgress(progress)
        })

        const token = await user.getIdToken()
        const formData = new FormData()
        formData.append('videoUrl', downloadURL)

        const response = await fetch(`/api/provider/introduction-video?providerId=${user.uid}`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
          },
          body: formData,
        })

        if (!response.ok) {
          const errorData = await response.json()
          throw new Error(errorData.error || 'Failed to save video URL to database')
        }

        const data = await response.json()
        setIntroductionVideoUrl(data.videoUrl)
        setVideoFile(null)
        if (videoPreview) {
          URL.revokeObjectURL(videoPreview)
          setVideoPreview(null)
        }
        toast.success('Introduction video uploaded successfully!')
      } catch (err: unknown) {
        const errorMessage = err instanceof Error ? err.message : 'Failed to upload video'
        setError(errorMessage)
        toast.error(errorMessage)
      } finally {
        setUploadingVideo(false)
        setUploadProgress(0)
      }
    }
  }

  const handleDeleteVideo = async () => {
    if (!user?.uid || !introductionVideoUrl) return

    if (!confirm('Are you sure you want to delete your introduction video?')) {
      return
    }

    try {
      setUploadingVideo(true)
      setError(null)

      if (
        introductionVideoUrl.includes('firebasestorage.googleapis.com') ||
        introductionVideoUrl.includes('storage.googleapis.com')
      ) {
        try {
          console.log('Deleting video from Firebase Storage:', introductionVideoUrl)
          await deleteVideo(introductionVideoUrl)
          console.log('Successfully deleted video from Firebase Storage')
        } catch (storageError: unknown) {
          console.error('Error deleting video from Firebase Storage (client-side):', storageError)
        }
      }

      const token = await user.getIdToken()
      const response = await fetch(`/api/provider/introduction-video?providerId=${user.uid}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      })

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || 'Failed to delete video')
      }

      setIntroductionVideoUrl(null)
      setVideoFile(null)
      if (videoPreview) {
        URL.revokeObjectURL(videoPreview)
        setVideoPreview(null)
      }
      toast.success('Introduction video deleted successfully!')
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to delete video'
      setError(errorMessage)
      toast.error(errorMessage)
    } finally {
      setUploadingVideo(false)
    }
  }

  const handleSaveProfile = async () => {
    if (!user?.uid) return

    if (profileData.phone) {
      try {
        const phoneCheck = await fetch(
          `/api/check-phone?phone=${encodeURIComponent(profileData.phone)}&excludeUid=${user.uid}`
        )
        const phoneData = await phoneCheck.json()
        if (!phoneData.available) {
          setPhoneError('This phone number is already registered. Please use a different number.')
          return
        }
      } catch {
        // non-blocking
      }
    }
    setPhoneError(null)

    setSaving(true)
    setError(null)
    setSuccess(null)

    try {
      // Check if profile needs updating (name or avatar)
      const newDisplayName = `${profileData.firstName} ${profileData.lastName}`.trim()
      const newPhotoURL = profileData.avatarUrl || null

      const displayNameChanged = user.displayName !== newDisplayName
      const photoURLChanged = (user.photoURL || null) !== newPhotoURL

      if (displayNameChanged || photoURLChanged) {
        console.log('[Settings] Updating Firebase Auth profile:', {
          displayNameChanged,
          photoURLChanged,
        })

        await updateProfile(user, {
          displayName: newDisplayName,
          photoURL: newPhotoURL || undefined,
        })

        // Update avatar in all Firestore conversations whenever avatar changes
        if (photoURLChanged) {
          try {
            await updateUserAvatarInConversations(user.uid, newPhotoURL, 'provider')
            console.log('[Settings] Successfully updated provider avatar in conversations')
          } catch (conversationError) {
            console.error('[Settings] Failed to update avatar in conversations:', conversationError)
            // Don't fail the entire save if this fails
          }
        }
      }

      const response = await fetch(
        `/api/provider/settings?providerId=${user.uid}&section=profile`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            phone: profileData.phone,
            bio: profileData.bio,
            specialties: profileData.specialties,
            identityBadges: profileData.identityBadges,
            avatarUrl: profileData.avatarUrl,
          }),
        }
      )

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || 'Failed to update profile')
      }

      setSuccess('Profile updated successfully!')
      toast.success('Profile updated successfully!')
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to update profile'
      setError(errorMessage)
      toast.error(errorMessage)
    } finally {
      setSaving(false)
    }
  }

  const handleSavePractice = async () => {
    if (!user?.uid) return

    setSaving(true)
    setError(null)
    setSuccess(null)

    try {
      const response = await fetch(
        `/api/provider/settings?providerId=${user.uid}&section=practice`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            practiceName: practiceData.practiceName,
            baseRate: practiceData.baseRate,
            videoSessions: practiceData.videoSessions,
            voiceOnlySessions: practiceData.voiceOnlySessions,
            textBasedSessions: practiceData.textBasedSessions,
            sessionRecording: practiceData.sessionRecording,
            aiConsent: practiceData.aiConsent,
          }),
        }
      )

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || 'Failed to save practice settings')
      }

      setSuccess('Practice settings saved successfully!')
      toast.success('Practice settings saved successfully!')
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to save practice settings'
      setError(errorMessage)
      toast.error(errorMessage)
    } finally {
      setSaving(false)
    }
  }

  const handleSaveInsurance = async () => {
    if (!user?.uid) return

    setSaving(true)
    setError(null)
    setSuccess(null)

    try {
      const response = await fetch(
        `/api/provider/settings?providerId=${user.uid}&section=insurance`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ insurancePanels }),
        }
      )

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || 'Failed to save insurance panels')
      }

      setSuccess('Insurance panels updated successfully!')
      toast.success('Insurance panels updated successfully!')
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to save insurance panels'
      setError(errorMessage)
      toast.error(errorMessage)
    } finally {
      setSaving(false)
    }
  }

  const handleUpdatePassword = async () => {
    if (!user?.email) return

    if (passwordData.newPassword !== passwordData.confirmPassword) {
      setError('New passwords do not match')
      return
    }

    if (passwordData.newPassword.length < 6) {
      setError('Password must be at least 6 characters')
      return
    }

    setSaving(true)
    setError(null)
    setSuccess(null)

    try {
      const credential = EmailAuthProvider.credential(user.email, passwordData.currentPassword)
      await reauthenticateWithCredential(user, credential)
      await updatePassword(user, passwordData.newPassword)

      setSuccess('Password updated successfully!')
      setPasswordData({ currentPassword: '', newPassword: '', confirmPassword: '' })
      toast.success('Password updated successfully!')
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to update password'
      setError(errorMessage)
      toast.error(errorMessage)
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteAccount = async () => {
    if (!user || !auth) return

    const confirmMessage =
      'Are you sure you want to delete your account? This will permanently delete:\n\n• Your provider profile\n• All your session data\n• Your Cal.com integration\n• All patient connections\n\nThis action CANNOT be undone.'

    if (!confirm(confirmMessage)) {
      return
    }

    // Double confirmation for safety
    const finalConfirm = prompt('Type "DELETE" to confirm account deletion:')
    if (finalConfirm !== 'DELETE') {
      toast.error('Account deletion cancelled')
      return
    }

    setSaving(true)
    setError(null)

    try {
      // Delete user data from database (marks as inactive and cleans up provider profile)
      await fetch(`/api/users/${user.uid}`, {
        method: 'DELETE',
      })

      // Delete from Firebase Auth
      await deleteUser(user)

      // Clear local storage
      if (typeof window !== 'undefined') {
        localStorage.clear()
      }

      toast.success('Account deleted successfully')

      // Redirect to home page
      window.location.href = '/'
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to delete account'
      setError(errorMessage)
      toast.error(errorMessage)
      setSaving(false)
    }
  }

  const loadCalComStatus = async () => {
    if (!user?.uid) return

    setCalComStatus(prev => ({ ...prev, loading: true }))

    try {
      const response = await fetch(`/api/provider/settings?providerId=${user.uid}`)
      if (!response.ok) {
        throw new Error('Failed to fetch Cal.com status')
      }

      const data = await response.json()
      const calComUsername = data.practice?.calComUsername || null
      const hasOAuthToken = data.practice?.hasCalComOAuth || false

      setCalComStatus({
        isConnected: !!calComUsername || hasOAuthToken,
        username: calComUsername,
        email: null, // Email not stored in provider_profiles, can be fetched from Cal.com API if needed
        isOAuth: hasOAuthToken,
        loading: false,
      })
    } catch (err: unknown) {
      console.error('Failed to load Cal.com status:', err)
      setCalComStatus(prev => ({ ...prev, loading: false }))
    }
  }

  const handleConnectCalCom = async () => {
    if (!user) return

    setSaving(true)
    setError(null)

    try {
      // Get Firebase auth token
      const token = await user.getIdToken()
      if (!token) {
        throw new Error('You must be logged in to connect Cal.com')
      }

      // Call OAuth initiation endpoint
      const response = await fetch('/api/auth/calcom/initiate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          redirectPath: '/dashboard/provider/settings',
        }),
      })

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || 'Failed to initiate Cal.com connection')
      }

      const data = await response.json()

      if (data.authUrl) {
        // Redirect to Cal.com OAuth page
        window.location.href = data.authUrl
      } else {
        throw new Error('No authorization URL received')
      }
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to connect Cal.com'
      setError(errorMessage)
      toast.error(errorMessage)
      setSaving(false)
    }
  }

  const _handleChangeCalComAccount = async () => {
    if (!user?.uid) return

    if (
      !confirm(
        'Are you sure you want to change your Cal.com account? This will disconnect your current account and let you connect a different one.'
      )
    ) {
      return
    }

    setSaving(true)
    setError(null)

    try {
      // First, disconnect the current account
      const disconnectResponse = await fetch(
        `/api/provider/disconnect-cal-com?providerId=${user.uid}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
        }
      )

      if (!disconnectResponse.ok) {
        const errorData = await disconnectResponse.json()
        throw new Error(errorData.error || 'Failed to disconnect current Cal.com account')
      }

      // Update status to disconnected
      setCalComStatus({
        isConnected: false,
        username: null,
        email: null,
        isOAuth: false,
        loading: false,
      })

      toast.success('Current account disconnected. Redirecting to connect new account...')

      // Wait a moment for user to see the toast
      await new Promise(resolve => setTimeout(resolve, 1000))

      // Now initiate OAuth flow for new account
      const token = await user.getIdToken()
      if (!token) {
        throw new Error('You must be logged in to connect Cal.com')
      }

      const response = await fetch('/api/auth/calcom/initiate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          redirectPath: '/dashboard/provider/settings',
        }),
      })

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || 'Failed to initiate Cal.com connection')
      }

      const data = await response.json()

      if (data.authUrl) {
        // Redirect to Cal.com OAuth page
        window.location.href = data.authUrl
      } else {
        throw new Error('No authorization URL received')
      }
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to change Cal.com account'
      setError(errorMessage)
      toast.error(errorMessage)
      setSaving(false)
    }
  }

  const handleDisconnectCalCom = async () => {
    if (!user?.uid) return

    if (
      !confirm(
        'Are you sure you want to disconnect your Cal.com account? This will remove your scheduling integration.'
      )
    ) {
      return
    }

    setSaving(true)
    setError(null)

    try {
      const response = await fetch(`/api/provider/disconnect-cal-com?providerId=${user.uid}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      })

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || 'Failed to disconnect Cal.com')
      }

      setCalComStatus({
        isConnected: false,
        username: null,
        email: null,
        isOAuth: false,
        loading: false,
      })

      toast.success('Cal.com account disconnected successfully')
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to disconnect Cal.com'
      setError(errorMessage)
      toast.error(errorMessage)
    } finally {
      setSaving(false)
    }
  }

  const handleSaveNotifications = async () => {
    if (!user?.uid) return

    setSaving(true)
    setError(null)
    setSuccess(null)

    try {
      const response = await fetch(
        `/api/provider/settings?providerId=${user.uid}&section=notifications`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ notifications }),
        }
      )

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || 'Failed to save notification preferences')
      }

      setSuccess('Notification preferences saved!')
      toast.success('Notification preferences saved!')
    } catch (err: unknown) {
      const errorMessage =
        err instanceof Error ? err.message : 'Failed to save notification preferences'
      setError(errorMessage)
      toast.error(errorMessage)
    } finally {
      setSaving(false)
    }
  }

  const _handleRemoveSpecialty = (specialty: string) => {
    setProfileData(prev => ({
      ...prev,
      specialties: prev.specialties.filter(s => s !== specialty),
    }))
  }

  const _handleRemoveBadge = (badge: string) => {
    setProfileData(prev => ({
      ...prev,
      identityBadges: prev.identityBadges.filter(b => b !== badge),
    }))
  }

  const handleAddInsurance = async () => {
    if (!newInsuranceForm.id || !newInsuranceForm.name) {
      setError('Please select an insurance provider')
      return
    }

    if (insurancePanels.some(p => p.id === newInsuranceForm.id)) {
      setError('This insurance provider is already in your panels')
      return
    }

    setLoadingInsurances(true)
    try {
      const rateResponse = await fetch(`/api/insurance/rates?provider=${newInsuranceForm.id}`)
      if (!rateResponse.ok) {
        throw new Error('Failed to fetch insurance rate')
      }
      const rateData = await rateResponse.json()

      const newPanel = {
        id: newInsuranceForm.id,
        name: newInsuranceForm.name,
        enabled: true,
        rate: rateData.baseRate, // Rate from insurance provider
      }

      setInsurancePanels([...insurancePanels, newPanel])
      setNewInsuranceForm({ name: '', id: '' })
      setShowAddInsuranceDialog(false)
      await handleSaveInsurance()
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Failed to add insurance panel'
      setError(errorMessage)
    } finally {
      setLoadingInsurances(false)
    }
  }

  const loadStripeAccountStatus = async () => {
    if (!user?.uid) return

    setLoadingStripeStatus(true)
    try {
      const token = await user.getIdToken()
      const response = await fetch('/api/stripe/connect/account-status', {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      })

      if (!response.ok) {
        let errorMessage = 'Failed to fetch Stripe account status'
        try {
          const errorData = await response.json()
          errorMessage = errorData.error || errorMessage
        } catch {
          errorMessage = response.statusText || errorMessage
        }
        console.warn('Stripe account status fetch failed:', errorMessage, response.status)

        setStripeAccountStatus({
          connected: false,
          accountId: null,
          detailsSubmitted: false,
          chargesEnabled: false,
          payoutsEnabled: false,
        })
        return
      }

      const data = await response.json()
      setStripeAccountStatus(data)
    } catch (error: unknown) {
      console.error('Error loading Stripe account status:', error)

      setStripeAccountStatus({
        connected: false,
        accountId: null,
        detailsSubmitted: false,
        chargesEnabled: false,
        payoutsEnabled: false,
      })
    } finally {
      setLoadingStripeStatus(false)
    }
  }

  const _handleCreateStripeAccount = async () => {
    if (!user?.uid) return

    setConnectingStripe(true)
    try {
      const token = await user.getIdToken()
      const response = await fetch('/api/stripe/connect/create-account', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          email: user.email,
          country: 'US',
          type: 'express',
        }),
      })

      if (!response.ok) {
        const errorData = await response.json()
        const errorMsg = errorData.error || 'Failed to create Stripe account'

        if (errorMsg.includes('Stripe Connect is not enabled')) {
          const detailedError =
            'Stripe Connect is not enabled on your Stripe account. Please enable it in your Stripe Dashboard first. See the guide for step-by-step instructions.'
          setError(detailedError)
          toast.error(detailedError, {
            duration: 10000,
            action: {
              label: 'Open Guide',
              onClick: () => window.open('https://dashboard.stripe.com/settings/connect', '_blank'),
            },
          })
          throw new Error(errorMsg)
        }

        throw new Error(errorMsg)
      }

      await handleConnectStripeAccount()
    } catch (error: unknown) {
      const errorMsg = error instanceof Error ? error.message : 'Failed to create Stripe account'
      if (!errorMsg.includes('Stripe Connect is not enabled')) {
        setError(errorMsg)
        toast.error(errorMsg)
      }
    } finally {
      setConnectingStripe(false)
    }
  }

  const handleConnectStripeAccount = async () => {
    if (!user?.uid) return

    setConnectingStripe(true)
    try {
      const token = await user.getIdToken()
      const baseUrl = window.location.origin
      const response = await fetch('/api/stripe/connect/account-link', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          refresh_url: `${baseUrl}/dashboard/provider/settings?tab=payments`,
          return_url: `${baseUrl}/dashboard/provider/settings?tab=payments&connected=true`,
        }),
      })

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || 'Failed to create account link')
      }

      const data = await response.json()

      window.location.href = data.url
    } catch (error: unknown) {
      const errorMessage =
        error instanceof Error ? error.message : 'Failed to connect Stripe account'
      setError(errorMessage)
      toast.error(errorMessage)
      setConnectingStripe(false)
    }
  }

  useEffect(() => {
    if (user?.uid) {
      loadStripeAccountStatus()
    }
  }, [user?.uid])

  const syncBankAccounts = async () => {
    if (!user?.uid) return

    try {
      const token = await user.getIdToken()
      const response = await fetch('/api/stripe/connect/sync-bank-accounts', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      })

      if (response.ok) {
        const data = await response.json()
        if (data.synced > 0) {
          toast.success(`Synced ${data.synced} bank account(s) from Stripe`)
        }
      }
    } catch (error: unknown) {
      console.error('Error syncing bank accounts:', error)
    }
  }

  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search)
    if (urlParams.get('connected') === 'true') {
      toast.success('Stripe account connected successfully!')
      loadStripeAccountStatus()

      setTimeout(() => {
        syncBankAccounts()
      }, 2000)

      window.history.replaceState({}, '', window.location.pathname)
    }
  }, [])

  if (!user) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <p className="text-muted-foreground">Please sign in to view settings.</p>
      </div>
    )
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Settings</h1>
          <p className="text-muted-foreground">Manage your practice settings and preferences.</p>
        </div>
        <LoadingSpinner message="Loading settings..." fullScreen />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Settings</h1>
        <p className="text-muted-foreground">Manage your practice settings and preferences.</p>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {success && (
        <Alert>
          <CheckCircle2 className="h-4 w-4" />
          <AlertDescription>{success}</AlertDescription>
        </Alert>
      )}

      <Tabs defaultValue="profile" className="space-y-6">
        <TabsList className="grid w-full grid-cols-2 lg:w-auto lg:grid-cols-6">
          <TabsTrigger value="profile" className="gap-2">
            <User className="h-4 w-4" />
            <span className="hidden sm:inline">Profile</span>
          </TabsTrigger>
          <TabsTrigger value="practice" className="gap-2">
            <Building className="h-4 w-4" />
            <span className="hidden sm:inline">Practice</span>
          </TabsTrigger>
          <TabsTrigger value="insurance" className="gap-2">
            <CreditCard className="h-4 w-4" />
            <span className="hidden sm:inline">Insurance</span>
          </TabsTrigger>
          <TabsTrigger value="payments" className="gap-2">
            <Wallet className="h-4 w-4" />
            <span className="hidden sm:inline">Payments</span>
          </TabsTrigger>
          <TabsTrigger value="security" className="gap-2">
            <Shield className="h-4 w-4" />
            <span className="hidden sm:inline">Security</span>
          </TabsTrigger>
          <TabsTrigger value="notifications" className="gap-2">
            <Bell className="h-4 w-4" />
            <span className="hidden sm:inline">Notifications</span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="profile">
          <Card>
            <CardHeader>
              <CardTitle>Profile Information</CardTitle>
              <CardDescription>Update your professional profile and credentials.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="flex items-center gap-6">
                <Avatar className="h-24 w-24">
                  <AvatarImage src={profileData.avatarUrl || '/placeholder.svg'} />
                  <AvatarFallback>
                    {profileData.firstName[0]}
                    {profileData.lastName[0]}
                  </AvatarFallback>
                </Avatar>
                <div className="space-y-2">
                  <input
                    type="file"
                    id="photo-upload"
                    accept="image/jpeg,image/png,image/gif"
                    className="hidden"
                    onChange={handlePhotoUpload}
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => document.getElementById('photo-upload')?.click()}
                  >
                    <Camera className="mr-2 h-4 w-4" />
                    Change Photo
                  </Button>
                  <p className="text-xs text-muted-foreground">
                    Professional headshot recommended. Max 2MB.
                  </p>
                </div>
              </div>

              <Separator />

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="firstName">First Name</Label>
                  <Input
                    id="firstName"
                    value={profileData.firstName}
                    disabled
                    className="bg-muted cursor-not-allowed"
                  />
                  <p className="text-xs text-muted-foreground">
                    Set during onboarding and cannot be changed
                  </p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="lastName">Last Name</Label>
                  <Input
                    id="lastName"
                    value={profileData.lastName}
                    disabled
                    className="bg-muted cursor-not-allowed"
                  />
                  <p className="text-xs text-muted-foreground">
                    Set during onboarding and cannot be changed
                  </p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="title">Professional Title</Label>
                  <Select value={profileData.title || 'PhD'} disabled>
                    <SelectTrigger className="bg-muted cursor-not-allowed">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {credentialOptions.map(credential => (
                        <SelectItem key={credential} value={credential}>
                          {credential}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    Set during onboarding and cannot be changed
                  </p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="npi">NPI Number</Label>
                  <Input
                    id="npi"
                    value={profileData.npi}
                    disabled
                    className="bg-muted cursor-not-allowed"
                  />
                  <p className="text-xs text-muted-foreground">
                    Set during onboarding and cannot be changed
                  </p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="email">Email</Label>
                  <Input
                    id="email"
                    type="email"
                    value={profileData.email}
                    disabled
                    className="bg-muted"
                  />
                  <p className="text-xs text-muted-foreground">This is your account email</p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="phone">Phone Number</Label>
                  <Input
                    id="phone"
                    type="tel"
                    value={profileData.phone}
                    onChange={e => {
                      setPhoneError(null)
                      setProfileData({ ...profileData, phone: formatPhone(e.target.value) })
                    }}
                    placeholder="(555) 123-4567"
                    className={phoneError ? 'border-destructive' : ''}
                  />
                  {phoneError && <p className="text-xs text-destructive">{phoneError}</p>}
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="bio">Professional Bio</Label>
                <Textarea
                  id="bio"
                  rows={4}
                  value={profileData.bio}
                  onChange={e => setProfileData({ ...profileData, bio: e.target.value })}
                />
              </div>

              <div className="space-y-2">
                <Label>Specialties</Label>
                <MultiSelectBadge
                  options={defaultSpecialties}
                  selected={profileData.specialties}
                  onChange={specialties => setProfileData({ ...profileData, specialties })}
                  placeholder="Select specialties..."
                  badgeVariant="secondary"
                />
                <p className="text-xs text-muted-foreground">
                  Select all specialties that apply to your practice
                </p>
              </div>

              <div className="space-y-2">
                <Label>Identity Badges</Label>
                <MultiSelectBadge
                  options={defaultIdentityBadges}
                  selected={profileData.identityBadges}
                  onChange={identityBadges => setProfileData({ ...profileData, identityBadges })}
                  placeholder="Select identity badges..."
                  badgeVariant="purple"
                />
                <p className="text-xs text-muted-foreground">
                  Identity badges help patients find providers who understand their unique needs.
                </p>
              </div>

              <Separator />

              <div className="space-y-4">
                <div className="space-y-2">
                  <Label>Introduction Video</Label>
                  <p className="text-sm text-muted-foreground">
                    Upload a short introduction video to help patients get to know you. You can
                    upload a video file or paste a YouTube/Vimeo URL.
                  </p>
                </div>

                {introductionVideoUrl && (
                  <div className="space-y-2">
                    <div className="aspect-video rounded-lg overflow-hidden bg-black">
                      {isDirectVideoFile(introductionVideoUrl) ? (
                        <video
                          src={introductionVideoUrl}
                          controls
                          className="w-full h-full object-contain"
                          preload="metadata"
                        >
                          Your browser does not support the video tag.
                        </video>
                      ) : (
                        <iframe
                          src={getEmbedUrl(introductionVideoUrl) || introductionVideoUrl}
                          className="w-full h-full"
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                          allowFullScreen
                          title="Introduction Video"
                        />
                      )}
                    </div>
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={handleDeleteVideo}
                      disabled={uploadingVideo}
                    >
                      {uploadingVideo ? 'Deleting...' : 'Delete Video'}
                    </Button>
                  </div>
                )}

                {!introductionVideoUrl && (
                  <div className="space-y-4">
                    <div className="flex gap-2">
                      <Button
                        variant={videoUploadMethod === 'upload' ? 'default' : 'outline'}
                        size="sm"
                        onClick={() => setVideoUploadMethod('upload')}
                      >
                        Upload File
                      </Button>
                      <Button
                        variant={videoUploadMethod === 'url' ? 'default' : 'outline'}
                        size="sm"
                        onClick={() => setVideoUploadMethod('url')}
                      >
                        Use URL (YouTube/Vimeo)
                      </Button>
                    </div>

                    {videoUploadMethod === 'upload' ? (
                      <div className="space-y-4">
                        <div>
                          <input
                            type="file"
                            id="video-upload"
                            accept="video/mp4,video/webm,video/quicktime,video/x-msvideo"
                            className="hidden"
                            onChange={handleVideoFileSelect}
                          />
                          <Button
                            variant="outline"
                            onClick={() => document.getElementById('video-upload')?.click()}
                            disabled={uploadingVideo}
                          >
                            <Video className="mr-2 h-4 w-4" />
                            Select Video File
                          </Button>
                          <p className="text-xs text-muted-foreground mt-2">
                            Maximum file size: 100MB. Supported formats: MP4, WebM, MOV, AVI
                          </p>
                        </div>

                        {videoFile && (
                          <div className="space-y-2">
                            <p className="text-sm font-medium">Selected: {videoFile.name}</p>
                            <p className="text-xs text-muted-foreground">
                              Size: {(videoFile.size / (1024 * 1024)).toFixed(2)} MB
                            </p>
                            {videoPreview && (
                              <div className="aspect-video rounded-lg overflow-hidden bg-black">
                                <video
                                  src={videoPreview}
                                  controls
                                  className="w-full h-full object-contain"
                                  preload="metadata"
                                >
                                  Your browser does not support the video tag.
                                </video>
                              </div>
                            )}
                            {uploadProgress > 0 && uploadProgress < 100 && (
                              <div className="space-y-1">
                                <div className="flex justify-between text-xs">
                                  <span>Uploading...</span>
                                  <span>{Math.round(uploadProgress)}%</span>
                                </div>
                                <div className="h-2 bg-muted rounded-full overflow-hidden">
                                  <div
                                    className="h-full bg-primary transition-all"
                                    style={{ width: `${uploadProgress}%` }}
                                  />
                                </div>
                              </div>
                            )}
                            <Button onClick={handleVideoUpload} disabled={uploadingVideo}>
                              {uploadingVideo ? 'Uploading...' : 'Upload Video'}
                            </Button>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-4">
                        <div className="space-y-2">
                          <Label htmlFor="videoUrl">Video URL</Label>
                          <Input
                            id="videoUrl"
                            placeholder="https://www.youtube.com/watch?v=... or https://vimeo.com/..."
                            value={videoUrlInput}
                            onChange={e => {
                              setVideoUrlInput(e.target.value)
                              if (videoUrlError) setVideoUrlError(null)
                            }}
                            disabled={uploadingVideo}
                            className={videoUrlError ? 'border-destructive' : ''}
                          />
                          {videoUrlError ? (
                            <p className="text-xs text-destructive flex items-center gap-1">
                              <AlertCircle className="h-3 w-3" />
                              {videoUrlError}
                            </p>
                          ) : (
                            <p className="text-xs text-muted-foreground">
                              Only YouTube and Vimeo URLs are supported
                            </p>
                          )}
                          <div className="space-y-1">
                            <p className="text-xs font-medium text-muted-foreground">
                              Supported formats:
                            </p>
                            <ul className="text-xs text-muted-foreground space-y-0.5 ml-4">
                              <li>• YouTube: youtube.com/watch?v=... or youtu.be/...</li>
                              <li>• Vimeo: vimeo.com/...</li>
                            </ul>
                          </div>
                        </div>
                        <Button
                          onClick={handleVideoUpload}
                          disabled={uploadingVideo || !videoUrlInput.trim()}
                        >
                          {uploadingVideo ? 'Saving...' : 'Save Video URL'}
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <Separator />

              <div className="flex justify-end">
                <Button onClick={handleSaveProfile} disabled={saving}>
                  {saving ? 'Saving...' : 'Save Changes'}
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="practice">
          <Card>
            <CardHeader>
              <CardTitle>Practice Settings</CardTitle>
              <CardDescription>Configure your practice details and availability.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="practiceName">Practice Name</Label>
                  <Input
                    id="practiceName"
                    value={practiceData.practiceName}
                    onChange={e =>
                      setPracticeData({ ...practiceData, practiceName: e.target.value })
                    }
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="baseRate">Base Rate (per hour)</Label>
                  <Input
                    id="baseRate"
                    type="number"
                    value={practiceData.baseRate}
                    onChange={e => setPracticeData({ ...practiceData, baseRate: e.target.value })}
                  />
                </div>
              </div>

              <Separator />

              <div className="space-y-4">
                <h3 className="font-medium">Cal.com Integration</h3>
                <p className="text-sm text-muted-foreground">
                  Manage your Cal.com scheduling integration for patient appointments
                </p>

                {calComStatus.loading ? (
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <LoadingSpinner />
                    <span>Loading Cal.com status...</span>
                  </div>
                ) : calComStatus.isConnected ? (
                  <div className="space-y-4">
                    <Alert className="border-green-200 bg-green-50">
                      <CheckCircle2 className="h-4 w-4 text-green-600" />
                      <AlertDescription className="text-green-800">
                        <div className="space-y-1">
                          <p>
                            <strong>Cal.com Connected</strong>
                          </p>
                          {calComStatus.username && (
                            <p className="text-sm">Username: {calComStatus.username}</p>
                          )}
                          {calComStatus.email && (
                            <p className="text-sm">Email: {calComStatus.email}</p>
                          )}
                          <p className="text-sm">
                            Connection Type:{' '}
                            {calComStatus.isOAuth ? 'OAuth (Secure)' : 'API Key (Legacy)'}
                          </p>
                        </div>
                      </AlertDescription>
                    </Alert>
                    <div className="flex flex-col gap-2">
                      <div className="flex">
                        <Button
                          variant="destructive"
                          onClick={handleDisconnectCalCom}
                          disabled={saving}
                        >
                          {saving ? 'Disconnecting...' : 'Disconnect Cal.com'}
                        </Button>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        You can change your connected Cal.com account at any time. Your event types
                        and scheduling preferences will need to be reconfigured after connecting a
                        new account.
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <Alert>
                      <AlertCircle className="h-4 w-4" />
                      <AlertDescription>
                        <p>
                          <strong>Cal.com Not Connected</strong>
                        </p>
                        <p className="text-sm mt-1">
                          Connect your Cal.com account to enable automated scheduling and calendar
                          management for patient appointments.
                        </p>
                      </AlertDescription>
                    </Alert>
                    <Button onClick={handleConnectCalCom} disabled={saving}>
                      {saving ? 'Connecting...' : 'Connect Cal.com'}
                    </Button>
                  </div>
                )}
              </div>

              <Separator />

              <div className="space-y-4">
                <h3 className="font-medium">Session Preferences</h3>
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label>Video Sessions</Label>
                    <p className="text-sm text-muted-foreground">Allow video therapy sessions</p>
                  </div>
                  <Switch
                    checked={practiceData.videoSessions}
                    onCheckedChange={checked =>
                      setPracticeData({ ...practiceData, videoSessions: checked })
                    }
                  />
                </div>
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label>Voice-Only Sessions</Label>
                    <p className="text-sm text-muted-foreground">
                      Allow audio-only therapy sessions
                    </p>
                  </div>
                  <Switch
                    checked={practiceData.voiceOnlySessions}
                    onCheckedChange={checked =>
                      setPracticeData({ ...practiceData, voiceOnlySessions: checked })
                    }
                  />
                </div>
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label>Text-Based Sessions</Label>
                    <p className="text-sm text-muted-foreground">Allow messaging-based therapy</p>
                  </div>
                  <Switch
                    checked={practiceData.textBasedSessions}
                    onCheckedChange={checked =>
                      setPracticeData({ ...practiceData, textBasedSessions: checked })
                    }
                  />
                </div>
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label>Session Recording</Label>
                    <p className="text-sm text-muted-foreground">
                      Enable session recording (with consent)
                    </p>
                  </div>
                  <Switch
                    checked={practiceData.sessionRecording}
                    onCheckedChange={checked =>
                      setPracticeData({ ...practiceData, sessionRecording: checked })
                    }
                  />
                </div>
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label>AI-Assisted Features</Label>
                    <p className="text-sm text-muted-foreground">
                      Enable AI-generated SOAP note drafts from session recordings
                    </p>
                  </div>
                  <Switch
                    checked={practiceData.aiConsent}
                    onCheckedChange={checked =>
                      setPracticeData({ ...practiceData, aiConsent: checked })
                    }
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <Button onClick={handleSavePractice} disabled={saving}>
                  {saving ? 'Saving...' : 'Save Changes'}
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="insurance">
          <Card>
            <CardHeader>
              <CardTitle>Insurance Panels</CardTitle>
              <CardDescription>
                Select which insurance plans you accept. Rates are provided by the insurance company
                and cannot be modified.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {insurancePanels.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  <p>No insurance panels added yet.</p>
                  <p className="text-sm mt-2">Click "Add Insurance Panel" to get started.</p>
                </div>
              ) : (
                insurancePanels.map((panel, index) => (
                  <div
                    key={panel.id || panel.name}
                    className="flex items-center justify-between rounded-lg border p-4"
                  >
                    <div className="flex items-center gap-4">
                      <Switch
                        checked={panel.enabled}
                        onCheckedChange={checked => {
                          const newPanels = [...insurancePanels]
                          newPanels[index].enabled = checked
                          setInsurancePanels(newPanels)
                          handleSaveInsurance()
                        }}
                      />
                      <div>
                        <p className="font-medium">{panel.name}</p>
                        <p className="text-sm text-muted-foreground">
                          {panel.enabled ? (
                            <span className="flex items-center gap-1 text-green-600">
                              <Check className="h-3 w-3" /> Accepting
                            </span>
                          ) : (
                            <span className="flex items-center gap-1 text-muted-foreground">
                              <X className="h-3 w-3" /> Not accepting
                            </span>
                          )}
                        </p>
                      </div>
                    </div>
                    {panel.rate && (
                      <div className="text-right">
                        <p className="text-sm text-muted-foreground">Insurance Rate</p>
                        <p className="font-medium">${panel.rate}/session</p>
                        <p className="text-xs text-muted-foreground">Set by insurance</p>
                      </div>
                    )}
                  </div>
                ))
              )}
              <Button
                variant="outline"
                className="w-full bg-transparent"
                onClick={() => setShowAddInsuranceDialog(true)}
              >
                <Plus className="mr-2 h-4 w-4" />
                Add Insurance Panel
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="payments">
          <StripeConnectCard />
        </TabsContent>

        <TabsContent value="security">
          <Card>
            <CardHeader>
              <CardTitle>Security Settings</CardTitle>
              <CardDescription>Manage your password and account security.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="currentPassword">Current Password</Label>
                  <Input
                    id="currentPassword"
                    type="password"
                    value={passwordData.currentPassword}
                    onChange={e =>
                      setPasswordData({ ...passwordData, currentPassword: e.target.value })
                    }
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="newPassword">New Password</Label>
                  <Input
                    id="newPassword"
                    type="password"
                    value={passwordData.newPassword}
                    onChange={e =>
                      setPasswordData({ ...passwordData, newPassword: e.target.value })
                    }
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="confirmPassword">Confirm New Password</Label>
                  <Input
                    id="confirmPassword"
                    type="password"
                    value={passwordData.confirmPassword}
                    onChange={e =>
                      setPasswordData({ ...passwordData, confirmPassword: e.target.value })
                    }
                  />
                </div>
              </div>
              <div className="flex justify-end">
                <Button onClick={handleUpdatePassword} disabled={saving}>
                  {saving ? 'Updating...' : 'Update Password'}
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card className="border-destructive">
            <CardHeader>
              <CardTitle className="text-destructive">Danger Zone</CardTitle>
              <CardDescription>
                Permanently delete your account and all associated data.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>
                  <strong>Warning:</strong> Account deletion is permanent and cannot be undone. All
                  your data, including your provider profile, session history, and patient
                  connections will be permanently deleted.
                </AlertDescription>
              </Alert>
              <div className="pt-2">
                <Button variant="destructive" onClick={handleDeleteAccount} disabled={saving}>
                  {saving ? 'Deleting...' : 'Delete Account Permanently'}
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="notifications">
          <Card>
            <CardHeader>
              <CardTitle>Notification Preferences</CardTitle>
              <CardDescription>Configure how and when you receive notifications.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label>Email Notifications</Label>
                  <p className="text-sm text-muted-foreground">Receive notifications via email</p>
                </div>
                <Switch
                  checked={notifications.email}
                  onCheckedChange={checked =>
                    setNotifications({ ...notifications, email: checked })
                  }
                />
              </div>
              <Separator />
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label>SMS Alerts</Label>
                  <p className="text-sm text-muted-foreground">Receive urgent alerts via text</p>
                </div>
                <Switch
                  checked={notifications.sms}
                  onCheckedChange={checked => setNotifications({ ...notifications, sms: checked })}
                />
              </div>
              <Separator />
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label>New Appointment Alerts</Label>
                  <p className="text-sm text-muted-foreground">
                    Get notified when patients book appointments
                  </p>
                </div>
                <Switch
                  checked={notifications.newAppointments}
                  onCheckedChange={checked =>
                    setNotifications({ ...notifications, newAppointments: checked })
                  }
                />
              </div>
              <Separator />
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label>Cancellation Alerts</Label>
                  <p className="text-sm text-muted-foreground">
                    Get notified when appointments are cancelled
                  </p>
                </div>
                <Switch
                  checked={notifications.cancellations}
                  onCheckedChange={checked =>
                    setNotifications({ ...notifications, cancellations: checked })
                  }
                />
              </div>
              <Separator />
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label>Note Reminders</Label>
                  <p className="text-sm text-muted-foreground">
                    Remind me to complete session notes
                  </p>
                </div>
                <Switch
                  checked={notifications.noteReminders}
                  onCheckedChange={checked =>
                    setNotifications({ ...notifications, noteReminders: checked })
                  }
                />
              </div>
              <Separator />
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label>Payment Notifications</Label>
                  <p className="text-sm text-muted-foreground">
                    Get notified about payments and payouts
                  </p>
                </div>
                <Switch
                  checked={notifications.payments}
                  onCheckedChange={checked =>
                    setNotifications({ ...notifications, payments: checked })
                  }
                />
              </div>
              <div className="flex justify-end pt-4">
                <Button onClick={handleSaveNotifications} disabled={saving}>
                  {saving ? 'Saving...' : 'Save Preferences'}
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {}
      <Dialog open={showAddInsuranceDialog} onOpenChange={setShowAddInsuranceDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Insurance Panel</DialogTitle>
            <DialogDescription>
              Select an insurance provider to add to your panels. Rates are provided by the
              insurance company.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="insuranceSelect">Insurance Provider</Label>
              <Select
                value={newInsuranceForm.id}
                onValueChange={value => {
                  const selected = availableInsurances.find(ins => ins.id === value)
                  setNewInsuranceForm({
                    id: value,
                    name: selected?.name || '',
                  })
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select an insurance provider" />
                </SelectTrigger>
                <SelectContent>
                  {availableInsurances
                    .filter(ins => !insurancePanels.some(p => p.id === ins.id))
                    .map(ins => (
                      <SelectItem key={ins.id} value={ins.id}>
                        {ins.name} (Base Rate: ${ins.baseRate}/session)
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                The rate shown is provided by the insurance company and cannot be modified.
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAddInsuranceDialog(false)}>
              Cancel
            </Button>
            <Button
              onClick={handleAddInsurance}
              disabled={loadingInsurances || !newInsuranceForm.id}
            >
              {loadingInsurances ? 'Loading...' : 'Add Panel'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
