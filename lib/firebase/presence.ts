/**
 * User presence tracking for optimizing notifications
 * Tracks which page a user is currently viewing to avoid redundant notifications
 */

import { doc, setDoc, onSnapshot, serverTimestamp } from 'firebase/firestore'
import { db } from './config'

export type PageLocation =
  | 'messages'
  | 'notifications'
  | 'dashboard'
  | 'appointments'
  | 'sessions'
  | 'other'

interface UserPresence {
  userId: string
  currentPage: PageLocation
  conversationId?: string // If on messages page, which conversation
  lastActive: unknown // Firebase Timestamp
  isOnline: boolean
}

/**
 * Update user's current page location
 */
export async function updateUserPresence(
  userId: string,
  currentPage: PageLocation,
  conversationId?: string
): Promise<void> {
  if (!db) {
    console.warn('[Presence] Firestore not initialized')
    return
  }

  try {
    const presenceRef = doc(db, 'user_presence', userId)
    await setDoc(
      presenceRef,
      {
        userId,
        currentPage,
        conversationId: conversationId || null,
        lastActive: serverTimestamp(),
        isOnline: true,
      },
      { merge: true }
    )
  } catch (error) {
    console.error('[Presence] Error updating user presence:', error)
  }
}

/**
 * Mark user as offline (clear presence)
 */
export async function clearUserPresence(userId: string): Promise<void> {
  if (!db) return

  try {
    const presenceRef = doc(db, 'user_presence', userId)
    await setDoc(
      presenceRef,
      {
        isOnline: false,
        lastActive: serverTimestamp(),
      },
      { merge: true }
    )
  } catch (error) {
    console.error('[Presence] Error clearing user presence:', error)
  }
}

/**
 * Get user's current presence (for checking before sending notifications)
 */
export async function getUserPresence(userId: string): Promise<UserPresence | null> {
  if (!db) return null

  try {
    const presenceRef = doc(db, 'user_presence', userId)

    return new Promise(resolve => {
      const unsubscribe = onSnapshot(
        presenceRef,
        snapshot => {
          unsubscribe() // Unsubscribe immediately after first read

          if (snapshot.exists()) {
            resolve(snapshot.data() as UserPresence)
          } else {
            resolve(null)
          }
        },
        error => {
          console.error('[Presence] Error getting user presence:', error)
          unsubscribe()
          resolve(null)
        }
      )
    })
  } catch (error) {
    console.error('[Presence] Error getting user presence:', error)
    return null
  }
}

/**
 * Check if user should receive a message notification
 * Returns false if user is actively viewing the conversation
 */
export async function shouldSendMessageNotification(
  userId: string,
  conversationId: string
): Promise<boolean> {
  const presence = await getUserPresence(userId)

  if (!presence) return true // User offline or no presence data, send notification
  if (!presence.isOnline) return true // User offline, send notification

  // Don't send notification if user is on messages page viewing this conversation
  if (presence.currentPage === 'messages' && presence.conversationId === conversationId) {
    console.log(
      `[Presence] Skipping notification for ${userId} - actively viewing conversation ${conversationId}`
    )
    return false
  }

  return true
}
