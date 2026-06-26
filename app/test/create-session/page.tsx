'use client'

import { useState } from 'react'

export default function CreateTestSessionPage() {
  const [loading, setLoading] = useState(false)
  interface Appointment {
    id: string
    appointmentId: string
    scheduledAt: string | Date
    durationMinutes: number
    status: string
    roomId?: string
    [key: string]: unknown
  }
  const [result, setResult] = useState<{
    success: boolean
    message: string
    appointment?: Appointment
  } | null>(null)

  async function handleCreateSession() {
    setLoading(true)
    setResult(null)

    try {
      const response = await fetch('/api/test/create-session', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
      })

      const data = await response.json()

      if (response.ok) {
        setResult({
          success: true,
          message: data.message || 'Session created successfully!',
          appointment: data.appointment,
        })
      } else {
        setResult({
          success: false,
          message: data.error || data.details || 'Failed to create session',
        })
      }
    } catch (error: unknown) {
      const err = error instanceof Error ? error : { message: 'Unknown error' }
      setResult({
        success: false,
        message: err.message || 'An error occurred',
      })
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-white rounded-lg shadow-lg p-8">
        <h1 className="text-2xl font-bold text-gray-900 mb-2">Create Test Session</h1>
        <p className="text-gray-600 mb-6">
          Click the button below to create a test session between the test patient and provider,
          scheduled to start in 5 minutes.
        </p>

        <button
          onClick={handleCreateSession}
          disabled={loading}
          className="w-full bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white font-semibold py-3 px-4 rounded-lg transition-colors duration-200"
        >
          {loading ? 'Creating Session...' : 'Create Session (5 min from now)'}
        </button>

        {result && (
          <div
            className={`mt-6 p-4 rounded-lg ${
              result.success
                ? 'bg-green-50 border border-green-200'
                : 'bg-red-50 border border-red-200'
            }`}
          >
            <p className={`font-semibold ${result.success ? 'text-green-800' : 'text-red-800'}`}>
              {result.success ? '✓ Success' : '✗ Error'}
            </p>
            <p className={`mt-2 ${result.success ? 'text-green-700' : 'text-red-700'}`}>
              {result.message}
            </p>
            {result.success && result.appointment && (
              <div className="mt-4 pt-4 border-t border-green-200">
                <p className="text-sm text-green-700 font-medium mb-2">Appointment Details:</p>
                <div className="text-sm text-green-600 space-y-1">
                  <p>
                    <span className="font-medium">ID:</span> {result.appointment.appointmentId}
                  </p>
                  <p>
                    <span className="font-medium">Scheduled At:</span>{' '}
                    {new Date(result.appointment.scheduledAt as string | Date).toLocaleString()}
                  </p>
                  <p>
                    <span className="font-medium">Duration:</span>{' '}
                    {String(result.appointment.durationMinutes)} minutes
                  </p>
                  <p>
                    <span className="font-medium">Status:</span> {String(result.appointment.status)}
                  </p>
                  {result.appointment.roomId && (
                    <p>
                      <span className="font-medium">Room ID:</span>{' '}
                      {String(result.appointment.roomId)}
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
