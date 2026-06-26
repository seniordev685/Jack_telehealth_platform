'use client'

import { useState, useEffect } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { ShieldAlert, ShieldCheck, ExternalLink } from 'lucide-react'
import Link from 'next/link'
import { useAuth } from '@/lib/auth/context'
import { formatDistanceToNow } from 'date-fns'

interface RiskFlag {
  id: number
  appointmentId: string
  patientId: string
  patientName: string
  patientAvatar?: string
  flags: Array<{
    category: string
    severity: 'low' | 'medium' | 'high'
    note: string
  }>
  reviewed: boolean
  createdAt: string
}

const severityColors = {
  high: 'bg-red-100 text-red-700 dark:bg-red-900/20 dark:text-red-400',
  medium: 'bg-amber-100 text-amber-700 dark:bg-amber-900/20 dark:text-amber-400',
  low: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/20 dark:text-yellow-400',
}

const categoryLabels: Record<string, string> = {
  suicidality: 'Suicidality',
  self_harm: 'Self-Harm',
  harm_to_others: 'Harm to Others',
  substance_use: 'Substance Use',
  crisis: 'Crisis',
}

export function RiskFlagsPanel() {
  const { user } = useAuth()
  const [flags, setFlags] = useState<RiskFlag[]>([])
  const [loading, setLoading] = useState(true)
  const [acknowledging, setAcknowledging] = useState<number | null>(null)

  useEffect(() => {
    const fetchFlags = async () => {
      if (!user?.uid) {
        setLoading(false)
        return
      }
      try {
        const response = await fetch(
          `/api/provider/risk-flags?providerId=${encodeURIComponent(user.uid)}`
        )
        if (response.ok) {
          const data = await response.json()
          setFlags((data.riskFlags || []).filter((f: RiskFlag) => !f.reviewed))
        }
      } catch {
        // Non-blocking
      } finally {
        setLoading(false)
      }
    }

    fetchFlags()
  }, [user?.uid])

  const handleAcknowledge = async (flagId: number) => {
    if (!user?.uid) return
    setAcknowledging(flagId)
    try {
      await fetch('/api/provider/risk-flags', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ flagId, providerId: user.uid }),
      })
      setFlags(prev => prev.filter(f => f.id !== flagId))
    } catch {
      // Ignore
    } finally {
      setAcknowledging(null)
    }
  }

  // Highest severity for a flag set
  const topSeverity = (flag: RiskFlag): 'high' | 'medium' | 'low' => {
    if (flag.flags.some(f => f.severity === 'high')) return 'high'
    if (flag.flags.some(f => f.severity === 'medium')) return 'medium'
    return 'low'
  }

  if (loading) return null
  if (flags.length === 0) return null

  return (
    <Card className="border-red-200 dark:border-red-900/40">
      <CardHeader className="pb-3">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-red-100 dark:bg-red-900/20">
            <ShieldAlert className="h-4 w-4 text-red-600 dark:text-red-400" />
          </div>
          <CardTitle className="text-base text-red-700 dark:text-red-400">
            Risk Flags Requiring Review
          </CardTitle>
          <Badge className="bg-red-100 text-red-700 dark:bg-red-900/20 dark:text-red-400 ml-auto">
            {flags.length}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {flags.map(flag => (
          <div
            key={flag.id}
            className="flex flex-col sm:flex-row sm:items-start gap-3 rounded-lg border border-red-100 dark:border-red-900/30 bg-red-50/50 dark:bg-red-900/10 p-3"
          >
            <Avatar className="h-9 w-9 shrink-0">
              <AvatarImage src={flag.patientAvatar} />
              <AvatarFallback>{flag.patientName.charAt(0)}</AvatarFallback>
            </Avatar>

            <div className="flex-1 min-w-0 space-y-1.5">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="font-medium text-sm">{flag.patientName}</p>
                <Badge className={severityColors[topSeverity(flag)]}>
                  {topSeverity(flag).charAt(0).toUpperCase() + topSeverity(flag).slice(1)} Risk
                </Badge>
                <span className="text-xs text-muted-foreground ml-auto">
                  {formatDistanceToNow(new Date(flag.createdAt), { addSuffix: true })}
                </span>
              </div>

              <div className="flex flex-wrap gap-1">
                {flag.flags.map((f, i) => (
                  <Badge key={i} variant="outline" className="text-xs">
                    {categoryLabels[f.category] || f.category}
                  </Badge>
                ))}
              </div>

              {flag.flags[0]?.note && (
                <p className="text-xs text-muted-foreground line-clamp-2">{flag.flags[0].note}</p>
              )}

              <div className="flex items-center gap-2 pt-1">
                <Button size="sm" variant="outline" className="h-7 text-xs" asChild>
                  <Link href={`/dashboard/provider/appointments/${flag.appointmentId}/notes`}>
                    <ExternalLink className="h-3 w-3 mr-1" />
                    View Session
                  </Link>
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 text-xs text-muted-foreground"
                  onClick={() => handleAcknowledge(flag.id)}
                  disabled={acknowledging === flag.id}
                >
                  <ShieldCheck className="h-3 w-3 mr-1" />
                  {acknowledging === flag.id ? 'Acknowledging...' : 'Acknowledge'}
                </Button>
              </div>
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}
