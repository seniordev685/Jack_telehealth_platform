'use client'

import { useEffect, useState, useRef } from 'react'
import { auth } from '@/lib/firebase/config'
import { toast } from 'sonner'

interface PatientWaitingNotification {
  appointmentId: string
  patientName: string
  message: string
  timestamp: Date
}

// Global singleton to prevent multiple polling instances
let globalPollingInterval: NodeJS.Timeout | null = null
let globalPollingActive = false
let globalInstanceCount = 0

/**
 * Hook to check for patients waiting in sessions
 * Polls the server every 10 seconds for provider
 * Shows notification only ONCE per waiting patient
 * STOPS polling when provider is in an active session
 * USES SINGLETON PATTERN to prevent multiple polling instances
 */
export function usePatientWaitingNotification(options?: {
  enabled?: boolean
  inActiveSession?: boolean
}) {
  const [waitingPatients, setWaitingPatients] = useState<PatientWaitingNotification[]>([])
  const [isChecking, setIsChecking] = useState(false)
  const enabled = options?.enabled ?? true
  const inActiveSession = options?.inActiveSession ?? false
  const instanceIdRef = useRef(Math.random().toString(36).substring(7))

  // Track which patients we've already notified about
  const notifiedPatientsRef = useRef<Set<string>>(new Set())
  // Track consecutive empty responses to reduce polling frequency
  const emptyResponseCountRef = useRef(0)

  useEffect(() => {
    // Don't poll if disabled or provider is in an active session
    if (!enabled || inActiveSession) {
      console.log(`[${instanceIdRef.current}] Patient waiting notification polling disabled:`, {
        enabled,
        inActiveSession,
      })
      return
    }

    // Increment instance count
    globalInstanceCount++
    const myInstanceId = instanceIdRef.current
    console.log(
      `[${myInstanceId}] Starting patient waiting notification (total instances: ${globalInstanceCount})`
    )

    // If global polling is already active, don't start another one
    if (globalPollingActive && globalPollingInterval) {
      console.log(`[${myInstanceId}] Global polling already active, skipping`)
      return () => {
        globalInstanceCount--
        console.log(`[${myInstanceId}] Cleanup - remaining instances: ${globalInstanceCount}`)
      }
    }

    globalPollingActive = true
    let currentPollInterval = 10000 // Start with 10 seconds

    const checkForWaitingPatients = async () => {
      if (!auth?.currentUser || isChecking) return

      try {
        setIsChecking(true)
        const token = await auth.currentUser.getIdToken()

        // Add timeout to prevent hanging requests (especially in dev mode)
        const controller = new AbortController()
        const timeoutId = setTimeout(() => controller.abort(), 15000) // 15 second timeout

        const response = await fetch('/api/notifications/patient-waiting', {
          headers: {
            Authorization: `Bearer ${token}`,
          },
          signal: controller.signal,
        })

        clearTimeout(timeoutId)

        // Handle non-OK responses gracefully
        if (!response.ok) {
          // Don't spam console for auth errors or server errors
          if (response.status === 401) {
            console.log('Patient waiting notification: Authentication required')
          } else if (response.status === 500) {
            const errorData = await response.json().catch(() => ({ error: 'Server error' }))
            console.warn('Patient waiting notification API error:', errorData.error)
          }
          return
        }

        const data = await response.json()
        const newWaiting = data.waitingPatients || []

        if (newWaiting.length === 0) {
          // No waiting patients - increase counter
          emptyResponseCountRef.current++

          // After 5 empty responses (50 seconds), slow down polling to 30 seconds
          if (emptyResponseCountRef.current >= 5 && currentPollInterval === 10000) {
            if (globalPollingInterval) clearInterval(globalPollingInterval)
            currentPollInterval = 30000
            console.log(
              `[${myInstanceId}] No waiting patients detected. Reducing poll frequency to 30s`
            )
            globalPollingInterval = setInterval(checkForWaitingPatients, currentPollInterval)
          }
        } else {
          // Reset counter and ensure fast polling when patients are waiting
          emptyResponseCountRef.current = 0
          if (currentPollInterval !== 10000) {
            if (globalPollingInterval) clearInterval(globalPollingInterval)
            currentPollInterval = 10000
            console.log(
              `[${myInstanceId}] Waiting patients detected. Restoring poll frequency to 10s`
            )
            globalPollingInterval = setInterval(checkForWaitingPatients, currentPollInterval)
          }
        }

        // Check for new waiting patients (ones we haven't notified about yet)
        for (const patient of newWaiting) {
          const wasNotified = notifiedPatientsRef.current.has(patient.appointmentId)

          if (!wasNotified) {
            // Mark as notified FIRST to prevent duplicate notifications
            notifiedPatientsRef.current.add(patient.appointmentId)

            // Show toast notification with action button - ONLY ONCE
            toast.info(patient.message, {
              duration: 10000,
              action: {
                label: 'Join Session',
                onClick: () => {
                  window.location.href = `/dashboard/provider/sessions/${patient.appointmentId}`
                },
              },
            })

            // Play notification sound (optional)
            try {
              const audio = new Audio('/notification-sound.mp3')
              audio.volume = 0.5
              audio.play().catch(() => {
                // Ignore audio play errors (browser might block autoplay)
              })
            } catch (_err) {
              // Ignore audio errors
            }
          }
        }

        // Clean up notified patients that are no longer waiting
        const currentAppointmentIds = new Set(
          newWaiting.map((p: PatientWaitingNotification) => p.appointmentId)
        )
        const notifiedArray = Array.from(notifiedPatientsRef.current)
        for (const appointmentId of notifiedArray) {
          if (!currentAppointmentIds.has(appointmentId)) {
            // Patient is no longer waiting, remove from notified set
            notifiedPatientsRef.current.delete(appointmentId)
          }
        }

        setWaitingPatients(newWaiting)
      } catch (error: unknown) {
        const err = error instanceof Error ? error : { name: undefined, message: 'Unknown error' }
        // Handle network errors gracefully without spamming console
        if (err.name === 'AbortError') {
          // Request timed out - likely dev mode being slow
          console.log('Patient waiting notification: Request timed out (dev mode)')
        } else if (err.name === 'TypeError' && err.message?.includes('fetch')) {
          // Network error - likely server not responding or CORS issue
          console.log('Patient waiting notification: Network error (server may be starting up)')
        } else {
          console.warn('Error checking for waiting patients:', err.message || error)
        }
      } finally {
        setIsChecking(false)
      }
    }

    // Initial check
    checkForWaitingPatients()

    // Start polling every 10 seconds
    globalPollingInterval = setInterval(checkForWaitingPatients, currentPollInterval)

    return () => {
      globalInstanceCount--
      console.log(`[${myInstanceId}] Cleanup - remaining instances: ${globalInstanceCount}`)

      // Only stop polling if this is the last instance
      if (globalInstanceCount === 0) {
        if (globalPollingInterval) {
          clearInterval(globalPollingInterval)
          globalPollingInterval = null
        }
        globalPollingActive = false
        console.log(`[${myInstanceId}] Last instance cleaned up, stopping global polling`)
      }
    }
  }, [enabled, inActiveSession]) // Removed isChecking from dependencies to prevent re-triggering

  return { waitingPatients }
}
