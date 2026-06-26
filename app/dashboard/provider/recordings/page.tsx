import { RecordingsList } from '@/components/dashboard/provider/recordings-list'

export default function RecordingsPage() {
  return (
    <div className="container mx-auto py-8 space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Session Recordings</h1>
        <p className="text-muted-foreground mt-2">
          View, download, and manage your session recordings
        </p>
      </div>

      <RecordingsList />
    </div>
  )
}
