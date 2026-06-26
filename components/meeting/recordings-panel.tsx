'use client'

import { useState, useEffect } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  Download,
  PlayCircle,
  Clock,
  FileVideo,
  Loader2,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react'
import { Progress } from '@/components/ui/progress'
import { toast } from 'sonner'
import { format } from 'date-fns'
import { auth } from '@/lib/firebase/config'

interface Recording {
  recording_id: string
  livekit_recording_id: string
  recording_url: string
  duration_seconds: number | null
  file_size_bytes: number | null
  recording_status: 'processing' | 'completed' | 'failed'
  created_at: string
  completed_at: string | null
}

interface RecordingsPanelProps {
  appointmentId: string
}

export function RecordingsPanel({ appointmentId }: RecordingsPanelProps) {
  const [recordings, setRecordings] = useState<Recording[]>([])
  const [loading, setLoading] = useState(true)
  const [downloadingId, setDownloadingId] = useState<string | null>(null)
  const [downloadProgress, setDownloadProgress] = useState<number>(0)

  useEffect(() => {
    fetchRecordings()
  }, [appointmentId])

  const fetchRecordings = async () => {
    try {
      setLoading(true)
      const user = auth?.currentUser
      if (!user) {
        toast.error('Not authenticated')
        return
      }

      const token = await user.getIdToken()
      const response = await fetch(`/api/sessions/${appointmentId}/recordings`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      })

      if (response.ok) {
        const data = await response.json()
        setRecordings(data.recordings || [])
      } else {
        throw new Error('Failed to fetch recordings')
      }
    } catch (error) {
      console.error('Error fetching recordings:', error)
      toast.error('Failed to load recordings')
    } finally {
      setLoading(false)
    }
  }

  const handleDownload = async (recordingId: string, recording: Recording) => {
    try {
      setDownloadingId(recordingId)
      setDownloadProgress(0)
      const user = auth?.currentUser
      if (!user) {
        toast.error('Not authenticated')
        return
      }

      const token = await user.getIdToken()

      // Stream the file through our proxy to avoid CORS issues
      const response = await fetch(
        `/api/sessions/${appointmentId}/recordings/${recordingId}/stream`,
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
      const totalBytes = contentLength
        ? parseInt(contentLength, 10)
        : recording.file_size_bytes || 0

      if (!response.body || !totalBytes) {
        // Fallback: no streaming support or unknown size
        const blob = await response.blob()
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = `recording-${recordingId}.mp4`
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
      a.download = `recording-${recordingId}.mp4`
      a.click()
      URL.revokeObjectURL(url)

      setDownloadProgress(100)
      toast.success('Download complete')
    } catch (error: unknown) {
      const err = error instanceof Error ? error : { message: 'Failed to download recording' }
      console.error('Error downloading recording:', error)
      toast.error(err.message || 'Failed to download recording')
    } finally {
      setTimeout(() => {
        setDownloadingId(null)
        setDownloadProgress(0)
      }, 1500)
    }
  }

  const formatFileSize = (bytes: number | null) => {
    if (!bytes) return 'Unknown'
    const mb = bytes / (1024 * 1024)
    return `${mb.toFixed(2)} MB`
  }

  const formatDuration = (seconds: number | null) => {
    if (!seconds) return 'Unknown'
    const minutes = Math.floor(seconds / 60)
    const remainingSeconds = seconds % 60
    return `${minutes}:${remainingSeconds.toString().padStart(2, '0')}`
  }

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'completed':
        return <Badge className="bg-green-500">Completed</Badge>
      case 'processing':
        return <Badge className="bg-yellow-500">Processing</Badge>
      case 'failed':
        return <Badge variant="destructive">Failed</Badge>
      default:
        return <Badge variant="secondary">{status}</Badge>
    }
  }

  if (loading) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center py-8">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          <span className="ml-2 text-sm text-muted-foreground">Loading recordings...</span>
        </CardContent>
      </Card>
    )
  }

  if (recordings.length === 0) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center justify-center py-8">
          <FileVideo className="h-12 w-12 text-muted-foreground mb-2" />
          <p className="text-sm text-muted-foreground">No recordings available</p>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FileVideo className="h-5 w-5" />
          Session Recordings
        </CardTitle>
        <CardDescription>
          {recordings.length} {recordings.length === 1 ? 'recording' : 'recordings'} available
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="space-y-4">
          {recordings.map(recording => (
            <div
              key={recording.recording_id}
              className="flex items-center justify-between p-4 border rounded-lg hover:bg-accent/50 transition-colors"
            >
              <div className="flex-1">
                <div className="flex items-center gap-2 mb-2">
                  <PlayCircle className="h-4 w-4 text-muted-foreground" />
                  <span className="font-medium text-sm">
                    Recording {format(new Date(recording.created_at), "MMM d, yyyy 'at' h:mm a")}
                  </span>
                  {getStatusBadge(recording.recording_status)}
                </div>
                <div className="flex items-center gap-4 text-xs text-muted-foreground">
                  {recording.duration_seconds && (
                    <div className="flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {formatDuration(recording.duration_seconds)}
                    </div>
                  )}
                  {recording.file_size_bytes && (
                    <div className="flex items-center gap-1">
                      <FileVideo className="h-3 w-3" />
                      {formatFileSize(recording.file_size_bytes)}
                    </div>
                  )}
                  {recording.completed_at && (
                    <div>
                      Completed {format(new Date(recording.completed_at), "MMM d 'at' h:mm a")}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-col items-end gap-1">
                {recording.recording_status === 'completed' ? (
                  <div className="flex flex-col items-end gap-1">
                    <Button
                      size="sm"
                      onClick={() => handleDownload(recording.recording_id, recording)}
                      disabled={downloadingId === recording.recording_id}
                    >
                      {downloadingId === recording.recording_id ? (
                        downloadProgress >= 100 ? (
                          <>
                            <CheckCircle2 className="h-4 w-4 mr-2 text-green-300" />
                            Done
                          </>
                        ) : downloadProgress > 5 ? (
                          <>
                            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                            {downloadProgress}%
                          </>
                        ) : (
                          <>
                            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                            Preparing...
                          </>
                        )
                      ) : (
                        <>
                          <Download className="h-4 w-4 mr-2" />
                          Download
                        </>
                      )}
                    </Button>
                    {downloadingId === recording.recording_id &&
                      downloadProgress > 0 &&
                      downloadProgress < 100 && (
                        <Progress value={downloadProgress} className="w-24 h-1.5" />
                      )}
                  </div>
                ) : recording.recording_status === 'processing' ? (
                  <Button size="sm" disabled>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Processing...
                  </Button>
                ) : (
                  <Button size="sm" variant="destructive" disabled>
                    <AlertCircle className="h-4 w-4 mr-2" />
                    Failed
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}
