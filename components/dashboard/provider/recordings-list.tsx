'use client'

import { useEffect, useState } from 'react'
import { auth } from '@/lib/firebase/config'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Video,
  Download,
  Trash2,
  Play,
  Clock,
  HardDrive,
  Calendar,
  // User,
  AlertCircle,
  CheckCircle2,
  Loader2,
} from 'lucide-react'
import { Progress } from '@/components/ui/progress'
import { toast } from 'sonner'
import { formatDistanceToNow } from 'date-fns'

interface Recording {
  id: string
  appointmentId: string
  status: string
  startedAt: string
  endedAt: string | null
  recordingUrl: string | null
  fileSizeBytes: number | null
  durationSeconds: number | null
  appointmentDate: string
  providerName: string
  patientName: string
}

export function RecordingsList() {
  const [recordings, setRecordings] = useState<Recording[]>([])
  const [loading, setLoading] = useState(true)
  const [deleting, setDeleting] = useState<string | null>(null)
  const [downloadingId, setDownloadingId] = useState<string | null>(null)
  const [downloadProgress, setDownloadProgress] = useState<number>(0)
  const [filter, setFilter] = useState<string>('all')

  useEffect(() => {
    fetchRecordings()
  }, [filter])

  async function fetchRecordings() {
    try {
      setLoading(true)
      const user = auth?.currentUser
      if (!user) {
        toast.error('Please sign in to view recordings')
        return
      }

      const token = await user.getIdToken()
      const url = filter === 'all' ? '/api/recordings' : `/api/recordings?status=${filter}`

      const response = await fetch(url, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      })

      if (!response.ok) {
        throw new Error('Failed to fetch recordings')
      }

      const data = await response.json()
      setRecordings(data.recordings || [])
    } catch (error) {
      console.error('Error fetching recordings:', error)
      toast.error('Failed to load recordings')
    } finally {
      setLoading(false)
    }
  }

  async function deleteRecording(id: string) {
    if (!confirm('Are you sure you want to delete this recording? This action cannot be undone.')) {
      return
    }

    try {
      setDeleting(id)
      const user = auth?.currentUser
      if (!user) {
        toast.error('Please sign in to delete recordings')
        return
      }

      const token = await user.getIdToken()
      const response = await fetch(`/api/recordings/${id}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      })

      if (!response.ok) {
        throw new Error('Failed to delete recording')
      }

      toast.success('Recording deleted successfully')
      setRecordings(prev => prev.filter(r => r.id !== id))
    } catch (error) {
      console.error('Error deleting recording:', error)
      toast.error('Failed to delete recording')
    } finally {
      setDeleting(null)
    }
  }

  async function handleDownload(recording: Recording) {
    try {
      setDownloadingId(recording.id)
      setDownloadProgress(0)

      const user = auth?.currentUser
      if (!user) {
        toast.error('Please sign in to download recordings')
        return
      }

      const token = await user.getIdToken()

      // Stream the file through our proxy to avoid CORS issues
      const response = await fetch(
        `/api/sessions/${recording.appointmentId}/recordings/${recording.id}/stream`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      )

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ error: 'Download failed' }))
        throw new Error(errorData.error || 'Failed to download recording')
      }

      const contentLength = response.headers.get('content-length')
      const totalBytes = contentLength ? parseInt(contentLength, 10) : recording.fileSizeBytes || 0

      if (!response.body || !totalBytes) {
        // Fallback: no streaming support or unknown size
        const blob = await response.blob()
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = `recording-${recording.appointmentId}.mp4`
        a.click()
        URL.revokeObjectURL(url)
        setDownloadProgress(100)
        toast.success('Download complete')
        return
      }

      const reader = response.body.getReader()
      const chunks: Uint8Array[] = []
      let receivedBytes = 0

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        chunks.push(value)
        receivedBytes += value.length
        const percent = Math.min(Math.round((receivedBytes / totalBytes) * 100), 99)
        setDownloadProgress(percent)
      }

      // Combine chunks and trigger download
      const blob = new Blob(chunks as BlobPart[], { type: 'video/mp4' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `recording-${recording.appointmentId}.mp4`
      a.click()
      URL.revokeObjectURL(url)

      setDownloadProgress(100)
      toast.success('Download complete')
    } catch (error) {
      console.error('Error downloading recording:', error)
      toast.error('Failed to download recording')
    } finally {
      setTimeout(() => {
        setDownloadingId(null)
        setDownloadProgress(0)
      }, 1500)
    }
  }

  function formatFileSize(bytes: number | null): string {
    if (!bytes) return 'N/A'
    const mb = bytes / (1024 * 1024)
    return `${mb.toFixed(2)} MB`
  }

  function formatDuration(seconds: number | null): string {
    if (!seconds) return 'N/A'
    const mins = Math.floor(seconds / 60)
    const secs = seconds % 60
    return `${mins}:${secs.toString().padStart(2, '0')}`
  }

  function getStatusBadge(status: string) {
    switch (status) {
      case 'completed':
        return (
          <Badge className="bg-green-500">
            <CheckCircle2 className="mr-1 h-3 w-3" />
            Completed
          </Badge>
        )
      case 'recording':
        return (
          <Badge className="bg-blue-500">
            <Loader2 className="mr-1 h-3 w-3 animate-spin" />
            Recording
          </Badge>
        )
      case 'processing':
        return (
          <Badge className="bg-yellow-500">
            <Loader2 className="mr-1 h-3 w-3 animate-spin" />
            Processing
          </Badge>
        )
      case 'failed':
        return (
          <Badge variant="destructive">
            <AlertCircle className="mr-1 h-3 w-3" />
            Failed
          </Badge>
        )
      default:
        return <Badge variant="secondary">{status}</Badge>
    }
  }

  if (loading) {
    return (
      <div className="space-y-4">
        {[...Array(3)].map((_, i) => (
          <Card key={i}>
            <CardHeader>
              <Skeleton className="h-6 w-48" />
            </CardHeader>
            <CardContent>
              <Skeleton className="h-20 w-full" />
            </CardContent>
          </Card>
        ))}
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Filter tabs */}
      <div className="flex gap-2">
        <Button
          variant={filter === 'all' ? 'default' : 'outline'}
          size="sm"
          onClick={() => setFilter('all')}
        >
          All
        </Button>
        <Button
          variant={filter === 'completed' ? 'default' : 'outline'}
          size="sm"
          onClick={() => setFilter('completed')}
        >
          Completed
        </Button>
        <Button
          variant={filter === 'recording' ? 'default' : 'outline'}
          size="sm"
          onClick={() => setFilter('recording')}
        >
          Active
        </Button>
      </div>

      {/* Recordings list */}
      {recordings.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12">
            <Video className="h-12 w-12 text-muted-foreground mb-4" />
            <p className="text-lg font-medium text-muted-foreground">No recordings found</p>
            <p className="text-sm text-muted-foreground mt-2">
              Session recordings will appear here once you start recording
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {recordings.map(recording => (
            <Card key={recording.id}>
              <CardHeader>
                <div className="flex items-start justify-between">
                  <div className="space-y-1">
                    <CardTitle className="flex items-center gap-2">
                      <Video className="h-5 w-5" />
                      Session with {recording.patientName}
                    </CardTitle>
                    <div className="flex items-center gap-4 text-sm text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <Calendar className="h-4 w-4" />
                        {new Date(recording.appointmentDate).toLocaleDateString()}
                      </span>
                      <span className="flex items-center gap-1">
                        <Clock className="h-4 w-4" />
                        {formatDistanceToNow(new Date(recording.startedAt), { addSuffix: true })}
                      </span>
                    </div>
                  </div>
                  {getStatusBadge(recording.status)}
                </div>
              </CardHeader>
              <CardContent>
                <div className="flex items-center justify-between">
                  <div className="flex gap-6 text-sm">
                    <div className="flex items-center gap-2">
                      <Clock className="h-4 w-4 text-muted-foreground" />
                      <span>{formatDuration(recording.durationSeconds)}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <HardDrive className="h-4 w-4 text-muted-foreground" />
                      <span>{formatFileSize(recording.fileSizeBytes)}</span>
                    </div>
                  </div>

                  <div className="flex gap-2">
                    {recording.status === 'completed' && recording.recordingUrl && (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => window.open(recording.recordingUrl!, '_blank')}
                        >
                          <Play className="h-4 w-4 mr-1" />
                          Play
                        </Button>
                        <div className="flex flex-col items-end gap-1">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleDownload(recording)}
                            disabled={downloadingId === recording.id}
                          >
                            {downloadingId === recording.id ? (
                              downloadProgress >= 100 ? (
                                <>
                                  <CheckCircle2 className="h-4 w-4 mr-1 text-green-500" />
                                  Done
                                </>
                              ) : downloadProgress > 5 ? (
                                <>
                                  <Loader2 className="h-4 w-4 mr-1 animate-spin" />
                                  {downloadProgress}%
                                </>
                              ) : (
                                <>
                                  <Loader2 className="h-4 w-4 mr-1 animate-spin" />
                                  Preparing...
                                </>
                              )
                            ) : (
                              <>
                                <Download className="h-4 w-4 mr-1" />
                                Download
                              </>
                            )}
                          </Button>
                          {downloadingId === recording.id &&
                            downloadProgress > 0 &&
                            downloadProgress < 100 && (
                              <Progress value={downloadProgress} className="w-24 h-1.5" />
                            )}
                        </div>
                      </>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => deleteRecording(recording.id)}
                      disabled={deleting === recording.id}
                    >
                      {deleting === recording.id ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Trash2 className="h-4 w-4" />
                      )}
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
