'use client'

import { useState, useEffect } from 'react'
import { doc, onSnapshot, getDoc } from 'firebase/firestore'
import { db } from '@/lib/firebase/config'

export type ConnectionStatus = 'connected' | 'disconnected' | 'reconnecting' | 'unknown'

/**
 * Hook to track Firestore connection status
 * Uses a test document subscription to detect connection state
 */
export function useFirestoreConnection(): ConnectionStatus {
  const [status, setStatus] = useState<ConnectionStatus>('unknown')

  useEffect(() => {
    if (!db) {
      setStatus('disconnected')
      return
    }

    // Use a test document to detect connection state
    // Firestore will automatically handle connection state through snapshots
    const testDocRef = doc(db, '_connection_test', 'status')
    let lastConnected = true
    let reconnectTimeout: NodeJS.Timeout | null = null

    const unsubscribe = onSnapshot(
      testDocRef,
      () => {
        // Snapshot received means we're connected
        if (!lastConnected) {
          setStatus('connected')
          lastConnected = true
          if (reconnectTimeout) {
            clearTimeout(reconnectTimeout)
            reconnectTimeout = null
          }
        } else {
          setStatus('connected')
        }
      },
      _error => {
        // Error means we're disconnected
        if (lastConnected) {
          setStatus('reconnecting')
          lastConnected = false

          // After 5 seconds of no connection, mark as disconnected
          reconnectTimeout = setTimeout(() => {
            setStatus('disconnected')
          }, 5000)
        } else {
          setStatus('disconnected')
        }
      }
    )

    // Initial check
    getDoc(testDocRef)
      .then(() => {
        setStatus('connected')
        lastConnected = true
      })
      .catch(() => {
        setStatus('disconnected')
        lastConnected = false
      })

    return () => {
      unsubscribe()
      if (reconnectTimeout) {
        clearTimeout(reconnectTimeout)
      }
    }
  }, [])

  return status
}
