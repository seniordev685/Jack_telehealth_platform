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
import {
  Bell,
  Lock,
  User,
  CreditCard,
  Shield,
  Camera,
  AlertCircle,
  CheckCircle2,
  Trash2,
  Eye,
  EyeOff,
  Plus,
  Loader2,
} from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Badge } from '@/components/ui/badge'
import { PaymentMethodForm } from '@/components/stripe/payment-method-form'

interface PaymentMethodRow {
  id: string | number
  type?: string
  last4?: string
  expiry?: string
  isDefault?: boolean
  cardholderName?: string
}

export default function PatientSettingsPage() {
  const { user } = useAuth()
  const _router = useRouter()

  const [profileData, setProfileData] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    dateOfBirth: '',
    timezone: 'est',
    avatarUrl: '',
    primaryInsurance: '',
    insuranceMemberId: '',
    insuranceTier: 'basic',
  })

  const [notifications, setNotifications] = useState({
    email: true,
    sms: false,
    newAppointments: true,
    cancellations: true,
    payments: true,
  })

  const [privacy, setPrivacy] = useState({
    profileVisibility: true,
    sessionRecording: false,
    dataSharing: false,
    showEmail: true,
    showPhone: false,
  })

  const [passwordData, setPasswordData] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  })

  const [showPassword, setShowPassword] = useState({
    current: false,
    new: false,
    confirm: false,
  })

  const [paymentMethods, setPaymentMethods] = useState<
    Array<{
      id: string
      type: string
      last4: string
      expiry: string
      isDefault: boolean
      cardholderName?: string
    }>
  >([])
  const [showAddCardDialog, setShowAddCardDialog] = useState(false)
  const [loadingPaymentMethods, setLoadingPaymentMethods] = useState(false)

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [phoneError, setPhoneError] = useState<string | null>(null)

  useEffect(() => {
    if (user) {
      setProfileData({
        firstName: user.displayName?.split(' ')[0] || '',
        lastName: user.displayName?.split(' ').slice(1).join(' ') || '',
        email: user.email || '',
        phone: '',
        dateOfBirth: '',
        timezone: 'est',
        avatarUrl: user.photoURL || '',
        primaryInsurance: '',
        insuranceMemberId: '',
        insuranceTier: 'basic',
      })

      setLoading(true)
      fetch(`/api/patient/settings?patientId=${user.uid}`)
        .then(res => {
          if (!res.ok) {
            throw new Error('Failed to fetch patient data')
          }
          return res.json()
        })
        .then(data => {
          if (data && !data.error) {
            if (data.profile) {
              setProfileData({
                firstName: data.profile.firstName || '',
                lastName: data.profile.lastName || '',
                email: data.profile.email || user.email || '',
                phone: data.profile.phone || '',
                dateOfBirth: data.profile.dateOfBirth || '',
                timezone: data.profile.timezone || 'est',
                avatarUrl: data.profile.avatarUrl || user.photoURL || '',
                primaryInsurance: data.profile.primaryInsurance || '',
                insuranceMemberId: data.profile.insuranceMemberId || '',
                insuranceTier: data.profile.insuranceTier || 'basic',
              })
            }

            if (data.notifications) {
              setNotifications({
                email: data.notifications.email !== false,
                sms: data.notifications.sms || false,
                newAppointments: data.notifications.newAppointments !== false,
                cancellations: data.notifications.cancellations !== false,
                payments: data.notifications.payments !== false,
              })
            }

            if (data.privacySettings) {
              setPrivacy(data.privacySettings)
            }
          } else if (data.error) {
            console.error('Error loading patient data:', data.error)
            setError('Failed to load patient data from database')
          }
        })
        .catch(err => {
          console.error('Error fetching patient data:', err)
          setError('Failed to load patient data')
        })
        .finally(() => {
          setLoading(false)
        })

      loadPaymentMethods()
    }
  }, [user])

  const loadPaymentMethods = async () => {
    if (!user?.uid) return

    setLoadingPaymentMethods(true)
    try {
      const token = await user.getIdToken()
      const response = await fetch('/api/stripe/payment-methods/list', {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      })

      if (response.ok) {
        const data = await response.json()
        setPaymentMethods(
          (data.paymentMethods || []).map((pm: PaymentMethodRow) => ({
            id: String(pm.id),
            type: pm.type,
            last4: pm.last4,
            expiry: pm.expiry,
            isDefault: pm.isDefault || false,
            cardholderName: pm.cardholderName || '',
          }))
        )
      }
    } catch (error) {
      console.error('Error loading payment methods:', error)
    } finally {
      setLoadingPaymentMethods(false)
    }
  }

  const handleProfileChange = (field: string, value: string) => {
    setProfileData(prev => ({ ...prev, [field]: value }))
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
      const newPhotoURL =
        profileData.avatarUrl && !profileData.avatarUrl.startsWith('data:')
          ? profileData.avatarUrl
          : null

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
            await updateUserAvatarInConversations(user.uid, newPhotoURL, 'patient')
            console.log('[Settings] Successfully updated patient avatar in conversations')
          } catch (conversationError) {
            console.error('[Settings] Failed to update avatar in conversations:', conversationError)
            // Don't fail the entire save if this fails
          }
        }
      }

      const response = await fetch(`/api/patient/settings?patientId=${user.uid}&section=profile`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          firstName: profileData.firstName,
          lastName: profileData.lastName,
          phone: profileData.phone,
          dateOfBirth: profileData.dateOfBirth,
          timezone: profileData.timezone,
          avatarUrl: profileData.avatarUrl,
          primaryInsurance: profileData.primaryInsurance,
          insuranceMemberId: profileData.insuranceMemberId,
          insuranceTier: profileData.insuranceTier,
        }),
      })

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || 'Failed to update profile')
      }

      if (user) {
        await user.reload()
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

  const handleSaveNotifications = async () => {
    if (!user?.uid) return

    setSaving(true)
    setError(null)
    setSuccess(null)

    try {
      const response = await fetch(
        `/api/patient/settings?patientId=${user.uid}&section=notifications`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ notifications }),
        }
      )

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || 'Failed to update notification preferences')
      }

      setSuccess('Notification preferences updated!')
      toast.success('Notification preferences updated!')
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to update notifications'
      setError(errorMessage)
      toast.error(errorMessage)
    } finally {
      setSaving(false)
    }
  }

  const handleUpdatePassword = async () => {
    if (!user || !auth) return

    setSaving(true)
    setError(null)
    setSuccess(null)

    try {
      if (passwordData.newPassword !== passwordData.confirmPassword) {
        throw new Error('New passwords do not match')
      }

      if (passwordData.newPassword.length < 6) {
        throw new Error('Password must be at least 6 characters')
      }

      if (user.email) {
        const credential = EmailAuthProvider.credential(user.email, passwordData.currentPassword)
        await reauthenticateWithCredential(user, credential)
      }

      await updatePassword(user, passwordData.newPassword)

      setPasswordData({
        currentPassword: '',
        newPassword: '',
        confirmPassword: '',
      })

      setSuccess('Password updated successfully!')
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to update password'
      setError(errorMessage)
    } finally {
      setSaving(false)
    }
  }

  const handleSavePrivacy = async () => {
    if (!user) return

    setSaving(true)
    setError(null)

    try {
      const response = await fetch('/api/users/update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          uid: user.uid,
          privacySettings: privacy,
        }),
      })

      if (!response.ok) {
        throw new Error('Failed to update privacy settings')
      }

      setSuccess('Privacy settings updated!')
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to update privacy settings'
      setError(errorMessage)
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteAccount = async () => {
    if (!user || !auth) return

    if (!confirm('Are you sure you want to delete your account? This action cannot be undone.')) {
      return
    }

    setSaving(true)
    setError(null)

    try {
      await fetch(`/api/users/${user.uid}`, {
        method: 'DELETE',
      })

      await deleteUser(user)

      if (typeof window !== 'undefined') {
        localStorage.clear()
      }

      window.location.href = '/'
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to delete account'
      setError(errorMessage)
      setSaving(false)
    }
  }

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

  const _formatCardNumber = (value: string) => {
    const v = value.replace(/\s+/g, '').replace(/[^0-9]/gi, '')
    const matches = v.match(/\d{4,16}/g)
    const match = (matches && matches[0]) || ''
    const parts = []
    for (let i = 0, len = match.length; i < len; i += 4) {
      parts.push(match.substring(i, i + 4))
    }
    if (parts.length) {
      return parts.join(' ')
    } else {
      return v
    }
  }

  const _detectCardType = (cardNumber: string): string => {
    const number = cardNumber.replace(/\s/g, '')
    if (/^4/.test(number)) return 'Visa'
    if (/^5[1-5]/.test(number)) return 'Mastercard'
    if (/^3[47]/.test(number)) return 'American Express'
    if (/^6/.test(number)) return 'Discover'
    return 'Visa'
  }

  const handleAddCardSuccess = async () => {
    setShowAddCardDialog(false)
    await loadPaymentMethods()
    setSuccess('Payment method added successfully!')
    toast.success('Payment method added successfully!')
  }

  const handleDeleteCard = async (cardId: string) => {
    if (!user?.uid) {
      toast.error('You must be signed in to delete a payment method')
      return
    }

    if (!confirm('Are you sure you want to delete this payment method?')) {
      return
    }

    try {
      const token = await user.getIdToken()
      const response = await fetch(`/api/stripe/payment-methods/delete?id=${cardId}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      })

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || 'Failed to delete payment method')
      }

      await loadPaymentMethods()
      setSuccess('Payment method deleted successfully!')
      toast.success('Payment method deleted successfully!')
    } catch (error: unknown) {
      const err = error as { message?: string }
      console.error('Error deleting card:', error)
      setError(err.message || 'Failed to delete payment method')
      toast.error((error as { message?: string }).message || 'Failed to delete payment method')
    }
  }

  const handleSetDefault = async (cardId: string) => {
    if (!user?.uid) {
      toast.error('You must be signed in to set a default payment method')
      return
    }

    try {
      const token = await user.getIdToken()
      const response = await fetch('/api/stripe/payment-methods/set-default', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          paymentMethodId: cardId,
        }),
      })

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || 'Failed to set default payment method')
      }

      await loadPaymentMethods()
      setSuccess('Default payment method updated!')
      toast.success('Default payment method updated!')
    } catch (error: unknown) {
      const err = error as { message?: string }
      console.error('Error setting default card:', error)
      setError(err.message || 'Failed to set default payment method')
      toast.error((error as { message?: string }).message || 'Failed to set default payment method')
    }
  }

  const getUserInitials = () => {
    if (profileData.firstName && profileData.lastName) {
      return `${profileData.firstName[0]}${profileData.lastName[0]}`.toUpperCase()
    }
    if (user?.displayName) {
      const names = user.displayName.split(' ')
      if (names.length >= 2) {
        return `${names[0][0]}${names[names.length - 1][0]}`.toUpperCase()
      }
      return user.displayName.substring(0, 2).toUpperCase()
    }
    if (user?.email) {
      return user.email.substring(0, 2).toUpperCase()
    }
    return 'U'
  }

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
          <p className="text-muted-foreground">Manage your account preferences and settings.</p>
        </div>
        <div className="flex items-center justify-center min-h-[400px]">
          <div className="text-center">
            <Loader2 className="h-8 w-8 animate-spin text-primary mx-auto mb-4" />
            <p className="text-muted-foreground">Loading settings...</p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Settings</h1>
        <p className="text-muted-foreground">Manage your account preferences and settings.</p>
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
        <TabsList className="grid w-full grid-cols-2 lg:w-auto lg:grid-cols-5">
          <TabsTrigger value="profile" className="gap-2">
            <User className="h-4 w-4" />
            <span className="hidden sm:inline">Profile</span>
          </TabsTrigger>
          <TabsTrigger value="security" className="gap-2">
            <Lock className="h-4 w-4" />
            <span className="hidden sm:inline">Security</span>
          </TabsTrigger>
          <TabsTrigger value="billing" className="gap-2">
            <CreditCard className="h-4 w-4" />
            <span className="hidden sm:inline">Billing</span>
          </TabsTrigger>
          <TabsTrigger value="notifications" className="gap-2">
            <Bell className="h-4 w-4" />
            <span className="hidden sm:inline">Notifications</span>
          </TabsTrigger>
          <TabsTrigger value="privacy" className="gap-2">
            <Shield className="h-4 w-4" />
            <span className="hidden sm:inline">Privacy</span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="profile">
          <Card>
            <CardHeader>
              <CardTitle>Profile Information</CardTitle>
              <CardDescription>Update your personal details and profile picture.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="flex items-center gap-6">
                <Avatar className="h-20 w-20">
                  <AvatarImage src={profileData.avatarUrl || user.photoURL || ''} />
                  <AvatarFallback>{getUserInitials()}</AvatarFallback>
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
                  <p className="text-xs text-muted-foreground">JPG, PNG or GIF. Max 2MB.</p>
                </div>
              </div>

              <Separator />

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="firstName">First Name</Label>
                  <Input
                    id="firstName"
                    value={profileData.firstName}
                    onChange={e => handleProfileChange('firstName', e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="lastName">Last Name</Label>
                  <Input
                    id="lastName"
                    value={profileData.lastName}
                    onChange={e => handleProfileChange('lastName', e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="email">Email</Label>
                  <Input
                    id="email"
                    type="email"
                    value={profileData.email}
                    disabled
                    className="bg-muted cursor-not-allowed"
                  />
                  <p className="text-xs text-muted-foreground">
                    Email cannot be changed. Contact support if you need to update your email
                    address.
                  </p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="phone">Phone Number</Label>
                  <Input
                    id="phone"
                    type="tel"
                    value={profileData.phone}
                    onChange={e => {
                      setPhoneError(null)
                      handleProfileChange('phone', formatPhone(e.target.value))
                    }}
                    placeholder="(555) 123-4567"
                    className={phoneError ? 'border-destructive' : ''}
                  />
                  {phoneError && <p className="text-xs text-destructive">{phoneError}</p>}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="dob">Date of Birth</Label>
                  <Input
                    id="dob"
                    type="date"
                    value={profileData.dateOfBirth}
                    onChange={e => handleProfileChange('dateOfBirth', e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="timezone">Timezone</Label>
                  <Select
                    value={profileData.timezone}
                    onValueChange={value => handleProfileChange('timezone', value)}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="pst">Pacific Time (PST)</SelectItem>
                      <SelectItem value="mst">Mountain Time (MST)</SelectItem>
                      <SelectItem value="cst">Central Time (CST)</SelectItem>
                      <SelectItem value="est">Eastern Time (EST)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <Separator />

              <div className="space-y-4">
                <h3 className="text-lg font-semibold">Insurance Information</h3>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="primaryInsurance">Primary Insurance</Label>
                    <Select
                      value={profileData.primaryInsurance}
                      onValueChange={value => handleProfileChange('primaryInsurance', value)}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select insurance provider" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="aetna">Aetna</SelectItem>
                        <SelectItem value="bcbs">Blue Cross Blue Shield</SelectItem>
                        <SelectItem value="cigna">Cigna</SelectItem>
                        <SelectItem value="united">United Healthcare</SelectItem>
                        <SelectItem value="humana">Humana</SelectItem>
                        <SelectItem value="none">None / Self-pay</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  {profileData.primaryInsurance && profileData.primaryInsurance !== 'none' && (
                    <>
                      <div className="space-y-2">
                        <Label htmlFor="insuranceMemberId">Insurance Member ID</Label>
                        <Input
                          id="insuranceMemberId"
                          value={profileData.insuranceMemberId}
                          onChange={e => handleProfileChange('insuranceMemberId', e.target.value)}
                          placeholder="Member ID"
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="insuranceTier">Insurance Tier</Label>
                        <Select
                          value={profileData.insuranceTier}
                          onValueChange={value => handleProfileChange('insuranceTier', value)}
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="basic">Basic</SelectItem>
                            <SelectItem value="standard">Standard</SelectItem>
                            <SelectItem value="premium">Premium</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </>
                  )}
                </div>
              </div>

              <div className="flex justify-end">
                <Button onClick={handleSaveProfile} disabled={saving}>
                  {saving ? 'Saving...' : 'Save Changes'}
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="security">
          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Change Password</CardTitle>
                <CardDescription>Update your account password to keep it secure.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="currentPassword">Current Password</Label>
                  <div className="relative">
                    <Input
                      id="currentPassword"
                      type={showPassword.current ? 'text' : 'password'}
                      value={passwordData.currentPassword}
                      onChange={e =>
                        setPasswordData(prev => ({ ...prev, currentPassword: e.target.value }))
                      }
                      className="pr-10"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="absolute right-0 top-0 h-full px-3"
                      onClick={() => setShowPassword(prev => ({ ...prev, current: !prev.current }))}
                    >
                      {showPassword.current ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </Button>
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="newPassword">New Password</Label>
                  <div className="relative">
                    <Input
                      id="newPassword"
                      type={showPassword.new ? 'text' : 'password'}
                      value={passwordData.newPassword}
                      onChange={e =>
                        setPasswordData(prev => ({ ...prev, newPassword: e.target.value }))
                      }
                      className="pr-10"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="absolute right-0 top-0 h-full px-3"
                      onClick={() => setShowPassword(prev => ({ ...prev, new: !prev.new }))}
                    >
                      {showPassword.new ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Must be at least 8 characters with letters and numbers
                  </p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="confirmPassword">Confirm New Password</Label>
                  <div className="relative">
                    <Input
                      id="confirmPassword"
                      type={showPassword.confirm ? 'text' : 'password'}
                      value={passwordData.confirmPassword}
                      onChange={e =>
                        setPasswordData(prev => ({ ...prev, confirmPassword: e.target.value }))
                      }
                      className="pr-10"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="absolute right-0 top-0 h-full px-3"
                      onClick={() => setShowPassword(prev => ({ ...prev, confirm: !prev.confirm }))}
                    >
                      {showPassword.confirm ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </Button>
                  </div>
                </div>
                <div className="flex justify-end">
                  <Button onClick={handleUpdatePassword} disabled={saving}>
                    {saving ? 'Updating...' : 'Update Password'}
                  </Button>
                </div>
              </CardContent>
            </Card>

            {}
          </div>
        </TabsContent>

        <TabsContent value="billing">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Payment Methods</CardTitle>
                <CardDescription>
                  Manage your payment methods and billing information.
                </CardDescription>
              </div>
              <Dialog open={showAddCardDialog} onOpenChange={setShowAddCardDialog}>
                <DialogTrigger asChild>
                  <Button size="sm">
                    <Plus className="mr-2 h-4 w-4" />
                    Add Card
                  </Button>
                </DialogTrigger>
                <DialogContent className="sm:max-w-[500px]">
                  <DialogHeader>
                    <DialogTitle>Add Payment Method</DialogTitle>
                    <DialogDescription>
                      Add a new credit or debit card to your account securely.
                    </DialogDescription>
                  </DialogHeader>
                  <PaymentMethodForm
                    onSuccess={handleAddCardSuccess}
                    onCancel={() => setShowAddCardDialog(false)}
                    setAsDefault={paymentMethods.length === 0}
                  />
                </DialogContent>
              </Dialog>
            </CardHeader>
            <CardContent>
              {loadingPaymentMethods ? (
                <div className="text-center py-8 text-muted-foreground">
                  <p>Loading payment methods...</p>
                </div>
              ) : paymentMethods.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  <p>No payment methods added yet.</p>
                  <p className="text-sm mt-2">Click "Add Card" to add a payment method.</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {paymentMethods.map(method => (
                    <div
                      key={method.id}
                      className="flex items-center justify-between p-4 rounded-lg border"
                    >
                      <div className="flex items-center gap-4">
                        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-foreground">
                          <CreditCard className="h-5 w-5 text-background" />
                        </div>
                        <div>
                          <p className="font-medium">
                            {method.type} ending in {method.last4}
                          </p>
                          <p className="text-sm text-muted-foreground">
                            Expires {method.expiry}
                            {method.cardholderName && ` • ${method.cardholderName}`}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        {method.isDefault ? (
                          <Badge variant="secondary">Default</Badge>
                        ) : (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleSetDefault(method.id)}
                          >
                            Set as Default
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDeleteCard(method.id)}
                          className="text-destructive hover:text-destructive"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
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
                    Get notified when appointments are booked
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
                  <Label>Payment Notifications</Label>
                  <p className="text-sm text-muted-foreground">
                    Get notified about payments and billing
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

        <TabsContent value="privacy">
          <Card>
            <CardHeader>
              <CardTitle>Privacy Settings</CardTitle>
              <CardDescription>Control your data and privacy preferences.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label>Profile Visibility</Label>
                  <p className="text-sm text-muted-foreground">
                    Allow providers to view your profile
                  </p>
                </div>
                <Switch
                  checked={privacy.profileVisibility}
                  onCheckedChange={checked =>
                    setPrivacy(prev => ({ ...prev, profileVisibility: checked }))
                  }
                />
              </div>
              <Separator />
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label>Session Recording Consent</Label>
                  <p className="text-sm text-muted-foreground">
                    Allow providers to record sessions
                  </p>
                </div>
                <Switch
                  checked={privacy.sessionRecording}
                  onCheckedChange={checked =>
                    setPrivacy(prev => ({ ...prev, sessionRecording: checked }))
                  }
                />
              </div>
              <Separator />
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label>Data Sharing</Label>
                  <p className="text-sm text-muted-foreground">
                    Share anonymized data for research
                  </p>
                </div>
                <Switch
                  checked={privacy.dataSharing}
                  onCheckedChange={checked =>
                    setPrivacy(prev => ({ ...prev, dataSharing: checked }))
                  }
                />
              </div>
              <Separator />
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label>Show Email to Providers</Label>
                  <p className="text-sm text-muted-foreground">
                    Allow providers to see your email address
                  </p>
                </div>
                <Switch
                  checked={privacy.showEmail}
                  onCheckedChange={checked => setPrivacy(prev => ({ ...prev, showEmail: checked }))}
                />
              </div>
              <Separator />
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label>Show Phone to Providers</Label>
                  <p className="text-sm text-muted-foreground">
                    Allow providers to see your phone number
                  </p>
                </div>
                <Switch
                  checked={privacy.showPhone}
                  onCheckedChange={checked => setPrivacy(prev => ({ ...prev, showPhone: checked }))}
                />
              </div>
              <Separator />
              <div className="pt-4">
                <div className="flex justify-end">
                  <Button onClick={handleSavePrivacy} disabled={saving} className="mr-4">
                    {saving ? 'Saving...' : 'Save Privacy Settings'}
                  </Button>
                </div>
              </div>
              <Separator />
              <div className="pt-4">
                <Button variant="destructive" onClick={handleDeleteAccount} disabled={saving}>
                  {saving ? 'Deleting...' : 'Delete Account'}
                </Button>
                <p className="mt-2 text-sm text-muted-foreground">
                  This action is irreversible. All your data will be permanently deleted.
                </p>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}
