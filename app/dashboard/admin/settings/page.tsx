'use client'

import { useEffect, useState } from 'react'
import { useAuth } from '@/lib/auth/context'
import { adminFetch } from '@/lib/admin/client'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Shield, Settings as SettingsIcon, Loader2, Info } from 'lucide-react'
import { toast } from 'sonner'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'

const EDITABLE_SETTING_KEYS = new Set([
  'platform_fee_percent',
  'alert_livekit_drop_rate_threshold_pct',
  'alert_api_latency_threshold_ms',
  'alert_api_errors_per_hour_threshold',
  'alert_stripe_failure_rate_threshold_pct',
  'alert_cooldown_minutes',
  'admin_alert_webhook_url',
  'admin_alert_email_to',
  'payment_issue_notification_webhook_url',
  'support_ticket_webhook_url',
])

export default function AdminSettingsPage() {
  const { user } = useAuth()
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [editableValues, setEditableValues] = useState<Record<string, string>>({})

  useEffect(() => {
    if (!user) return

    const fetchSettings = async () => {
      setLoading(true)
      try {
        const res = await adminFetch('/api/admin/auth/check', user)
        if (res.ok) {
          const authData = await res.json()

          const settingsRes = await adminFetch('/api/admin/settings', user)
          if (settingsRes.ok) {
            const json = await settingsRes.json()
            setData({
              ...json,
              admin: { ...authData, uid: user.uid }, // Ensure UID is present
            })
            setEditableValues(
              Object.fromEntries(
                (json.systemSettings || [])
                  .filter((setting: any) => EDITABLE_SETTING_KEYS.has(setting.setting_key))
                  .map((setting: any) => [setting.setting_key, setting.setting_value || ''])
              )
            )
          } else {
            setData({ admin: { ...authData, uid: user.uid }, systemSettings: [] }) // Provide empty settings for regular admin
          }
        } else {
          setData(null)
        }
      } catch (error) {
        console.error('Failed to fetch admin settings:', error)
        setData(null)
      } finally {
        setLoading(false)
      }
    }

    fetchSettings()
  }, [user])

  if (loading && !data) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="text-center">
          <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading settings...</p>
        </div>
      </div>
    )
  }

  if (!data) {
    return (
      <div className="rounded-lg border bg-card p-8 text-center shadow-sm">
        <h3 className="text-lg font-medium text-destructive">Failed to load settings</h3>
      </div>
    )
  }

  const editableSettings =
    data.systemSettings?.filter((setting: any) => EDITABLE_SETTING_KEYS.has(setting.setting_key)) ||
    []
  const readOnlySettings =
    data.systemSettings?.filter(
      (setting: any) => !EDITABLE_SETTING_KEYS.has(setting.setting_key)
    ) || []

  const handleSaveSettings = async () => {
    const isSuperAdmin = data?.admin?.role === 'super_admin'
    if (!user || !isSuperAdmin) return

    setSaving(true)
    try {
      const settingsToSave = Array.from(EDITABLE_SETTING_KEYS)
        .map((key: string) => {
          const existingSetting = editableSettings.find((s: any) => s.setting_key === key)
          let defaultDescription = ''
          if (!existingSetting?.description) {
            if (key === 'platform_fee_percent')
              defaultDescription = 'Percentage fee to deduct from provider payouts.'
            if (key === 'alert_livekit_drop_rate_threshold_pct')
              defaultDescription =
                'Threshold percentage for LiveKit call drops to trigger an alert.'
            if (key === 'alert_api_latency_threshold_ms')
              defaultDescription = 'Threshold in ms for API latency to trigger an alert.'
            if (key === 'alert_api_errors_per_hour_threshold')
              defaultDescription = 'Number of API errors per hour to trigger an alert.'
            if (key === 'alert_cooldown_minutes')
              defaultDescription = 'Cooldown time in minutes between alerts.'
            if (key === 'admin_alert_webhook_url')
              defaultDescription = 'Webhook URL to send general system alerts.'
            if (key === 'admin_alert_email_to')
              defaultDescription =
                'Comma-separated email addresses to receive system alert emails (requires RESEND_API_KEY).'
            if (key === 'payment_issue_notification_webhook_url')
              defaultDescription = 'Webhook URL to send payment issue notifications.'
            if (key === 'support_ticket_webhook_url')
              defaultDescription = 'Webhook URL to send escalated support tickets.'
          }
          return {
            setting_key: key,
            setting_value: editableValues[key] ?? '',
            description: existingSetting?.description || defaultDescription,
          }
        })
        .filter(s => s.setting_value !== '')

      if (settingsToSave.length === 0) {
        toast.info('No values to save')
        setSaving(false)
        return
      }

      const response = await adminFetch('/api/admin/settings', user, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          settings: settingsToSave,
        }),
      })

      if (!response.ok) {
        const payload = await response.json().catch(() => ({}))
        toast.error('Failed to update settings', {
          description: payload.error || 'Please try again.',
        })
        return
      }

      const refreshedRes = await adminFetch('/api/admin/settings', user)
      if (refreshedRes.ok) {
        const json = await refreshedRes.json()
        setData((prev: any) => ({
          ...prev,
          systemSettings: json.systemSettings,
        }))
      }
      toast.success('Settings updated')
    } catch (error) {
      toast.error('Failed to update settings', {
        description: error instanceof Error ? error.message : 'Unexpected error.',
      })
    } finally {
      setSaving(false)
    }
  }

  const isSuperAdmin = data?.admin?.role === 'super_admin'

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Admin Settings</h1>
        <p className="text-muted-foreground">
          Manage your admin profile and global platform configurations.
        </p>
      </div>

      {!isSuperAdmin && (
        <Alert>
          <Info className="h-4 w-4" />
          <AlertTitle>Read-only Mode</AlertTitle>
          <AlertDescription>
            You are viewing settings in read-only mode. Only users with the{' '}
            <span className="font-mono bg-muted px-1 rounded">SUPER_ADMIN</span> role can view or
            update global platform configurations.
          </AlertDescription>
        </Alert>
      )}

      {(loading || saving) && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          {saving ? 'Saving settings...' : 'Loading settings...'}
        </div>
      )}

      <div className="relative grid gap-6 overflow-hidden rounded-lg">
        {(loading || saving) && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-background/60 backdrop-blur-[1px]">
            <div className="flex items-center gap-2 rounded-md border bg-background px-3 py-2 text-sm text-muted-foreground shadow-sm">
              <Loader2 className="h-4 w-4 animate-spin" />
              {saving ? 'Saving admin settings...' : 'Loading admin settings...'}
            </div>
          </div>
        )}
        {/* Profile Settings */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Shield className="h-5 w-5 text-primary" />
              Administrator Profile
            </CardTitle>
            <CardDescription>
              Your current access level and credentials on The Fortress platform.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label>Email</Label>
              <Input type="email" disabled value={user?.email || ''} className="bg-muted" />
              <p className="text-xs text-muted-foreground">
                Email changes must be processed through support.
              </p>
            </div>

            <div className="space-y-2">
              <Label>Role Assignment</Label>
              <Input
                type="text"
                disabled
                value={data?.admin?.role?.toUpperCase() || ''}
                className="bg-muted"
              />
            </div>

            <div className="space-y-2">
              <Label>User ID (UID)</Label>
              <Input
                type="text"
                disabled
                value={user?.uid || ''}
                className="bg-muted font-mono text-xs"
              />
            </div>
          </CardContent>
        </Card>

        {/* Global Settings */}
        <Card className={!isSuperAdmin ? 'opacity-50 pointer-events-none' : ''}>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <SettingsIcon className="h-5 w-5 text-primary" />
              Global Platform Variables
            </CardTitle>
            <CardDescription>
              Update alert thresholds, payout settings, and webhook destinations.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-semibold">Operational Settings</h3>
                  <p className="text-xs text-muted-foreground">
                    These values are saved to `system_settings` immediately.
                  </p>
                </div>
                {isSuperAdmin && (
                  <Button type="button" onClick={handleSaveSettings} disabled={loading || saving}>
                    {saving ? 'Saving...' : 'Save Changes'}
                  </Button>
                )}
              </div>
              {Array.from(EDITABLE_SETTING_KEYS).map((setting_key: string) => {
                const setting = editableSettings.find(
                  (s: any) => s.setting_key === setting_key
                ) || { setting_key, description: '' }
                let defaultDescription = ''
                if (!setting.description) {
                  if (setting_key === 'platform_fee_percent')
                    defaultDescription = 'Percentage fee to deduct from provider payouts.'
                  if (setting_key === 'alert_livekit_drop_rate_threshold_pct')
                    defaultDescription =
                      'Threshold percentage for LiveKit call drops to trigger an alert.'
                  if (setting_key === 'alert_api_latency_threshold_ms')
                    defaultDescription = 'Threshold in ms for API latency to trigger an alert.'
                  if (setting_key === 'alert_api_errors_per_hour_threshold')
                    defaultDescription = 'Number of API errors per hour to trigger an alert.'
                  if (setting_key === 'alert_cooldown_minutes')
                    defaultDescription = 'Cooldown time in minutes between alerts.'
                  if (setting_key === 'admin_alert_webhook_url')
                    defaultDescription = 'Webhook URL to send general system alerts.'
                  if (setting_key === 'payment_issue_notification_webhook_url')
                    defaultDescription = 'Webhook URL to send payment issue notifications.'
                  if (setting_key === 'support_ticket_webhook_url')
                    defaultDescription = 'Webhook URL to send escalated support tickets.'
                }

                return (
                  <div key={setting.setting_key} className="space-y-1">
                    <Label className="uppercase text-xs font-semibold">
                      {setting.setting_key.replace(/_/g, ' ')}
                    </Label>
                    <Input
                      type="text"
                      disabled={saving || !isSuperAdmin}
                      value={editableValues[setting.setting_key] ?? ''}
                      onChange={event =>
                        setEditableValues(prev => ({
                          ...prev,
                          [setting.setting_key]: event.target.value,
                        }))
                      }
                      className={!isSuperAdmin ? 'bg-muted' : ''}
                      placeholder={`Enter value for ${setting.setting_key.replace(/_/g, ' ')}`}
                    />
                    <p className="text-xs text-muted-foreground">
                      {setting.description || defaultDescription}
                    </p>
                  </div>
                )
              })}
            </div>

            {readOnlySettings.length > 0 && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-sm font-semibold">Read-only Settings</h3>
                  <p className="text-xs text-muted-foreground">
                    These values are visible here but remain locked in the admin UI.
                  </p>
                </div>
                {readOnlySettings.map((setting: any) => (
                  <div key={setting.setting_key} className="space-y-1">
                    <Label className="uppercase text-xs font-semibold">
                      {setting.setting_key.replace(/_/g, ' ')}
                    </Label>
                    <Input
                      type="text"
                      disabled
                      value={setting.setting_value}
                      className="bg-muted"
                    />
                    <p className="text-xs text-muted-foreground">{setting.description}</p>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
