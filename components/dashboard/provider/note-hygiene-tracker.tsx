'use client'

import { useState, useEffect } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { AlertTriangle, CheckCircle, Clock } from 'lucide-react'
import { useAuth } from '@/lib/auth/context'
import Link from 'next/link'
import { Button } from '@/components/ui/button'

export function NoteHygieneTracker() {
  const { user } = useAuth()
  const [stats, setStats] = useState({
    completedNotes: 0,
    pendingNotes: 0,
    overdueNotes: 0,
    completionRate: 0,
  })
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!user?.uid) {
      setLoading(false)
      return
    }

    const fetchNoteStats = async () => {
      try {
        const response = await fetch(`/api/dashboard/provider?uid=${encodeURIComponent(user.uid)}`)
        const data = await response.json()

        if (data._error) {
          console.error('Provider dashboard API returned error:', data._error)
          setLoading(false)
          return
        }

        if (data.noteHygiene) {
          setStats(data.noteHygiene)
        }
      } catch (error) {
        console.error('Error fetching note hygiene stats:', error)
      } finally {
        setLoading(false)
      }
    }

    fetchNoteStats()
  }, [user])

  const totalNotes = stats.completedNotes + stats.pendingNotes + stats.overdueNotes

  if (loading) {
    return (
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-foreground">Note Hygiene</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="animate-pulse">
            <div className="h-2 bg-muted rounded mb-4"></div>
            <div className="space-y-3">
              <div className="h-4 bg-muted rounded w-full"></div>
              <div className="h-4 bg-muted rounded w-full"></div>
              <div className="h-4 bg-muted rounded w-full"></div>
            </div>
          </div>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="text-foreground">Note Hygiene</CardTitle>
        <Button variant="ghost" size="sm" asChild>
          <Link href="/dashboard/provider/notes">View All</Link>
        </Button>
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <div className="flex justify-between text-sm mb-2">
            <span className="text-muted-foreground">Completion Rate</span>
            <span className="font-medium text-foreground">{stats.completionRate}%</span>
          </div>
          <Progress value={stats.completionRate} className="h-2" />
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CheckCircle className="h-4 w-4 text-accent" />
              <span className="text-sm text-muted-foreground">Completed</span>
            </div>
            <span className="text-sm font-medium text-foreground">{stats.completedNotes}</span>
          </div>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-chart-4" />
              <span className="text-sm text-muted-foreground">Pending</span>
            </div>
            <span className="text-sm font-medium text-foreground">{stats.pendingNotes}</span>
          </div>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-destructive" />
              <span className="text-sm text-muted-foreground">Overdue ({'>'}48h)</span>
            </div>
            <span className="text-sm font-medium text-destructive">{stats.overdueNotes}</span>
          </div>
        </div>

        {totalNotes === 0 && (
          <div className="text-center py-4 text-sm text-muted-foreground">
            <p>No notes to track yet.</p>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
