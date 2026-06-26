'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import { useAuth } from '@/lib/auth/context'
import { adminFetch } from '@/lib/admin/client'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { toast } from 'sonner'

interface AdminUserDetail {
  user: {
    uid: string
    email: string
    first_name: string
    last_name: string
    display_name: string
    phone?: string | null
    user_type: 'provider' | 'patient'
    is_active: boolean
    onboarding_completed: boolean
    created_at: string
  }
  providerProfile?: {
    npi?: string | null
    credentials?: string | null
    bio?: string | null
    base_rate?: string | null
    session_length_minutes?: number | null
    timezone?: string | null
    practice_name?: string | null
    cal_com_username?: string | null
    stripe_connect_account_id?: string | null
    stripe_connect_status?: string | null
    stripe_onboarding_complete?: boolean
    stripe_charges_enabled?: boolean
    stripe_payouts_enabled?: boolean
    stripe_connected_at?: string | null
  } | null
  patientProfile?: {
    date_of_birth?: string | null
    primary_insurance?: string | null
    insurance_member_id?: string | null
    insurance_tier?: string | null
    stripe_customer_id?: string | null
    emergency_contact_name?: string | null
    emergency_contact_phone?: string | null
  } | null
  specialties?: string[]
  identityBadges?: string[]
  insurancePanels?: Array<{
    insurance_provider: string
    is_enabled: boolean
    rate_per_session?: string | null
  }>
  metrics?: {
    total_sessions?: number
    completed_sessions?: number
    cancelled_sessions?: number
  } | null
}

function DetailRow({ label, value }: { label: string; value?: string | number | null | boolean }) {
  return (
    <div className="space-y-1">
      <div className="text-xs font-semibold uppercase text-muted-foreground">{label}</div>
      <div className="text-sm">
        {value === null || value === undefined || value === '' ? 'N/A' : String(value)}
      </div>
    </div>
  )
}

export default function AdminUserDetailPage() {
  const params = useParams<{ uid: string }>()
  const { user } = useAuth()
  const [data, setData] = useState<AdminUserDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  const updateUserFields = async (updates: {
    is_active?: boolean
    onboarding_completed?: boolean
  }) => {
    if (!user || !data) return

    setSaving(true)
    try {
      const response = await adminFetch(`/api/admin/users/${data.user.uid}`, user, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      })

      if (!response.ok) {
        const payload = await response.json().catch(() => ({}))
        throw new Error(payload.error || 'Failed to update user')
      }

      setData(prev =>
        prev
          ? {
              ...prev,
              user: {
                ...prev.user,
                ...updates,
              },
            }
          : prev
      )

      return true
    } catch (error) {
      toast.error('Failed to update user', {
        description: error instanceof Error ? error.message : 'Unexpected error.',
      })
      return false
    } finally {
      setSaving(false)
    }
  }

  useEffect(() => {
    if (!user || !params?.uid) return

    const load = async () => {
      try {
        const response = await adminFetch(`/api/admin/users/${params.uid}`, user)
        if (!response.ok) {
          throw new Error('Failed to load admin user detail')
        }
        setData((await response.json()) as AdminUserDetail)
      } catch (error) {
        console.error('Failed to load admin user detail:', error)
      } finally {
        setLoading(false)
      }
    }

    load()
  }, [params?.uid, user])

  const toggleUserStatus = async () => {
    if (!data) return

    const nextStatus = !data.user.is_active
    const updated = await updateUserFields({ is_active: nextStatus })
    if (updated) {
      toast.success(nextStatus ? 'User activated' : 'User deactivated')
    }
  }

  const toggleOnboardingStatus = async () => {
    if (!data) return

    const nextStatus = !data.user.onboarding_completed
    const updated = await updateUserFields({ onboarding_completed: nextStatus })
    if (updated) {
      toast.success(nextStatus ? 'Onboarding marked complete' : 'Onboarding reopened')
    }
  }

  if (loading) {
    return <div className="text-sm text-muted-foreground">Loading user detail...</div>
  }

  if (!data) {
    return <div className="text-sm text-destructive">User detail could not be loaded.</div>
  }

  const providerBlockers =
    data.user.user_type === 'provider'
      ? [
          !data.providerProfile?.npi && 'Missing NPI',
          !data.providerProfile?.cal_com_username && 'Missing calendar sync',
          !data.providerProfile?.stripe_connect_account_id && 'Missing Stripe Connect account',
          data.providerProfile?.stripe_connect_account_id &&
            !data.providerProfile?.stripe_onboarding_complete &&
            'Stripe onboarding incomplete',
          data.providerProfile?.stripe_connect_account_id &&
            !data.providerProfile?.stripe_payouts_enabled &&
            'Stripe payouts not enabled',
        ].filter((value): value is string => Boolean(value))
      : []

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">
            {data.user.first_name} {data.user.last_name}
          </h1>
          <p className="text-muted-foreground">
            {data.user.email} · {data.user.user_type}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Badge
            variant="outline"
            className={
              data.user.is_active
                ? 'border-green-200 bg-green-50 text-green-800'
                : 'border-red-200 bg-red-50 text-red-800'
            }
          >
            {data.user.is_active ? 'Active' : 'Inactive'}
          </Badge>
          <Badge
            variant="outline"
            className={
              data.user.onboarding_completed
                ? 'border-blue-200 bg-blue-50 text-blue-800'
                : 'border-orange-200 bg-orange-50 text-orange-800'
            }
          >
            {data.user.onboarding_completed ? 'Onboarding Complete' : 'Onboarding In Progress'}
          </Badge>
          <Button type="button" variant="outline" onClick={toggleUserStatus} disabled={saving}>
            {saving ? 'Saving...' : data.user.is_active ? 'Deactivate User' : 'Activate User'}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={toggleOnboardingStatus}
            disabled={saving}
          >
            {saving
              ? 'Saving...'
              : data.user.onboarding_completed
                ? 'Reopen Onboarding'
                : 'Mark Onboarding Complete'}
          </Button>
          <Button asChild variant="ghost">
            <Link href="/dashboard/admin/users">Back to users</Link>
          </Button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Account Summary</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <DetailRow label="UID" value={data.user.uid} />
            <DetailRow label="Joined" value={new Date(data.user.created_at).toLocaleDateString()} />
            <DetailRow label="Display name" value={data.user.display_name} />
            <DetailRow label="Phone" value={data.user.phone} />
            <DetailRow
              label="Onboarding complete"
              value={data.user.onboarding_completed ? 'Yes' : 'No'}
            />
            <DetailRow label="Completed sessions" value={data.metrics?.completed_sessions ?? 0} />
          </CardContent>
        </Card>

        {data.user.user_type === 'provider' ? (
          <Card>
            <CardHeader>
              <CardTitle>Provider Review Queue</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {providerBlockers.length ? (
                providerBlockers.map(blocker => (
                  <div
                    key={blocker}
                    className="rounded-md border border-orange-200 bg-orange-50 px-3 py-2 text-sm text-orange-900"
                  >
                    {blocker}
                  </div>
                ))
              ) : (
                <div className="rounded-md border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-900">
                  No current onboarding blockers.
                </div>
              )}
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle>Patient Snapshot</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <DetailRow label="Insurance" value={data.patientProfile?.primary_insurance} />
              <DetailRow label="Insurance tier" value={data.patientProfile?.insurance_tier} />
              <DetailRow
                label="Emergency contact"
                value={data.patientProfile?.emergency_contact_name}
              />
              <DetailRow
                label="Emergency phone"
                value={data.patientProfile?.emergency_contact_phone}
              />
            </CardContent>
          </Card>
        )}
      </div>

      {data.user.user_type === 'provider' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Operations Detail</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <DetailRow label="NPI" value={data.providerProfile?.npi} />
              <DetailRow label="Credentials" value={data.providerProfile?.credentials} />
              <DetailRow label="Practice" value={data.providerProfile?.practice_name} />
              <DetailRow label="Timezone" value={data.providerProfile?.timezone} />
              <DetailRow label="Base rate" value={data.providerProfile?.base_rate} />
              <DetailRow
                label="Session length"
                value={data.providerProfile?.session_length_minutes}
              />
              <DetailRow
                label="Calendar sync"
                value={data.providerProfile?.cal_com_username || 'Not connected'}
              />
              <DetailRow
                label="Stripe status"
                value={data.providerProfile?.stripe_connect_status || 'Not connected'}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Clinical Profile</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <div className="text-xs font-semibold uppercase text-muted-foreground">
                  Specialties
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {data.specialties?.length ? (
                    data.specialties.map(specialty => <Badge key={specialty}>{specialty}</Badge>)
                  ) : (
                    <span className="text-sm text-muted-foreground">No specialties listed.</span>
                  )}
                </div>
              </div>
              <div>
                <div className="text-xs font-semibold uppercase text-muted-foreground">
                  Identity badges
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {data.identityBadges?.length ? (
                    data.identityBadges.map(badge => <Badge key={badge}>{badge}</Badge>)
                  ) : (
                    <span className="text-sm text-muted-foreground">No identity badges found.</span>
                  )}
                </div>
              </div>
              <div>
                <div className="text-xs font-semibold uppercase text-muted-foreground">
                  Insurance panels
                </div>
                <div className="mt-2 space-y-2">
                  {data.insurancePanels?.length ? (
                    data.insurancePanels.map(panel => (
                      <div key={panel.insurance_provider} className="text-sm">
                        {panel.insurance_provider} · {panel.is_enabled ? 'Enabled' : 'Disabled'} ·{' '}
                        {panel.rate_per_session || 'No custom rate'}
                      </div>
                    ))
                  ) : (
                    <span className="text-sm text-muted-foreground">No panels configured.</span>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  )
}
