'use client'

import { useState, useEffect } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { FileText } from 'lucide-react'
import Link from 'next/link'
import { useAuth } from '@/lib/auth/context'

interface Action {
  id: number | string
  type: 'note' | 'verification'
  title: string
  description: string
  icon: typeof FileText
  priority: 'high' | 'medium' | 'low'
  href: string
  appointmentId?: string
}

const priorityColors = {
  high: 'bg-destructive/20 text-destructive',
  medium: 'bg-chart-4/20 text-chart-4',
  low: 'bg-muted text-muted-foreground',
}

export function ActionRequired() {
  const { user } = useAuth()
  const [actions, setActions] = useState<Action[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!user?.uid) {
      setLoading(false)
      return
    }

    const fetchActions = async () => {
      try {
        const response = await fetch(`/api/dashboard/provider?uid=${encodeURIComponent(user.uid)}`)
        const data = await response.json()

        if (data._error) {
          console.error('Provider dashboard API returned error:', data._error)
          setLoading(false)
          return
        }

        if (data.actionRequired) {
          interface ActionData {
            id: string
            type: string
            title: string
            description: string
            priority?: string
            createdAt?: string
            appointmentIdForLink?: string
          }
          const formattedActions: Action[] = data.actionRequired.map((action: ActionData) => ({
            id: action.id,
            type: action.type,
            title: action.title,
            description: action.description,
            icon: FileText,
            priority: action.priority,
            href: `/dashboard/provider/notes?appointmentId=${action.appointmentIdForLink}`,
            appointmentId: action.appointmentIdForLink,
          }))
          setActions(formattedActions)
        }
      } catch (error) {
        console.error('Error fetching action required:', error)
      } finally {
        setLoading(false)
      }
    }

    fetchActions()
  }, [user])

  if (loading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Action Required</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {[1, 2, 3].map(i => (
              <div
                key={i}
                className="flex items-center justify-between p-4 rounded-lg border border-border animate-pulse"
              >
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 bg-muted rounded-full"></div>
                  <div>
                    <div className="h-4 bg-muted rounded w-32 mb-2"></div>
                    <div className="h-3 bg-muted rounded w-48"></div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    )
  }

  if (actions.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Action Required</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-center py-8 text-muted-foreground">
            <p>No actions required at this time.</p>
            <p className="text-sm mt-2">You&apos;re all caught up!</p>
          </div>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <div className="flex items-center gap-2">
          <CardTitle className="text-foreground">Action Required</CardTitle>
          <Badge variant="destructive" className="rounded-full">
            {actions.length}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {actions.map(action => (
          <div
            key={action.id}
            className="flex items-center justify-between p-4 rounded-lg border border-border bg-card"
          >
            <div className="flex items-center gap-3">
              <div
                className={`flex h-10 w-10 items-center justify-center rounded-full ${priorityColors[action.priority as keyof typeof priorityColors]}`}
              >
                <action.icon className="h-5 w-5" />
              </div>
              <div>
                <p className="font-medium text-foreground">{action.title}</p>
                <p className="text-sm text-muted-foreground">{action.description}</p>
              </div>
            </div>
            <Button size="sm" variant="outline" asChild>
              <Link href={action.href}>Take Action</Link>
            </Button>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}
