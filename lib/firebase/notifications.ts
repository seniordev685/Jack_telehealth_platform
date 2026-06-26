/**
 * Firestore Notifications Service
 * Handles real-time notifications for users
 */

import {
  collection,
  doc,
  addDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  onSnapshot,
  serverTimestamp,
  Timestamp,
  getDocs,
  getDoc,
  limit as firestoreLimit,
  DocumentData,
  QueryDocumentSnapshot,
  writeBatch,
} from 'firebase/firestore'
import { db } from './config'

export type NotificationType =
  | 'appointment'
  | 'appointment_reminder'
  | 'appointment_cancelled'
  | 'message'
  | 'payment'
  | 'payment_failed'
  | 'note_reminder'
  | 'system'

export interface FirestoreNotification {
  id: string
  userId: string
  type: NotificationType
  title: string
  message: string
  isRead: boolean
  readAt?: Timestamp | Date
  actionUrl?: string
  metadata?: {
    [key: string]: unknown
  }
  createdAt: Timestamp | Date
  updatedAt: Timestamp | Date
}

/**
 * Create a notification for a user
 */
export async function createNotification(
  userId: string,
  type: NotificationType,
  title: string,
  message: string,
  actionUrl?: string,
  metadata?: { [key: string]: unknown }
): Promise<string> {
  if (!db) throw new Error('Firestore not initialized')

  const notificationsRef = collection(db, 'notifications')

  const notificationData = {
    userId,
    type,
    title,
    message,
    isRead: false,
    actionUrl: actionUrl || null,
    metadata: metadata || {},
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }

  const docRef = await addDoc(notificationsRef, notificationData)

  // Also save to PostgreSQL for persistence and querying
  try {
    await fetch('/api/notifications/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId,
        type,
        title,
        message,
        actionUrl,
        metadata,
      }),
    })
  } catch (error) {
    console.error('Error saving notification to PostgreSQL:', error)
    // Don't throw - Firestore notification is created, PostgreSQL is optional
  }

  return docRef.id
}

/**
 * Mark notification as read
 */
export async function markNotificationAsRead(
  notificationId: string,
  userId: string
): Promise<void> {
  if (!db) throw new Error('Firestore not initialized')

  const notificationRef = doc(db, 'notifications', notificationId)

  // Verify the notification belongs to the user
  const notificationDoc = await getDoc(notificationRef)

  if (!notificationDoc.exists()) {
    throw new Error('Notification not found')
  }

  const notificationData = notificationDoc.data()
  if (notificationData.userId !== userId) {
    throw new Error('Unauthorized')
  }

  await updateDoc(notificationRef, {
    isRead: true,
    readAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })

  // Also update PostgreSQL
  try {
    await fetch('/api/notifications/mark-read', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ notificationId, userId }),
    })
  } catch (error) {
    console.error('Error updating notification in PostgreSQL:', error)
  }
}

/**
 * Mark all notifications as read for a user
 */
export async function markAllNotificationsAsRead(userId: string): Promise<void> {
  if (!db) throw new Error('Firestore not initialized')

  const notificationsRef = collection(db, 'notifications')
  const unreadQuery = query(
    notificationsRef,
    where('userId', '==', userId),
    where('isRead', '==', false)
  )

  const snapshot = await getDocs(unreadQuery)

  if (snapshot.empty) return

  const batch = writeBatch(db)
  snapshot.docs.forEach(doc => {
    batch.update(doc.ref, {
      isRead: true,
      readAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  })

  await batch.commit()

  // Also update PostgreSQL
  try {
    await fetch('/api/notifications/mark-all-read', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId }),
    })
  } catch (error) {
    console.error('Error updating notifications in PostgreSQL:', error)
  }
}

/**
 * Subscribe to real-time notifications for a user
 */
export function subscribeToNotifications(
  userId: string,
  callback: (notifications: FirestoreNotification[]) => void,
  limit: number = 50
): () => void {
  if (!db) throw new Error('Firestore not initialized')

  const notificationsRef = collection(db, 'notifications')
  const notificationsQuery = query(
    notificationsRef,
    where('userId', '==', userId),
    orderBy('createdAt', 'desc'),
    firestoreLimit(limit)
  )

  const unsubscribe = onSnapshot(
    notificationsQuery,
    snapshot => {
      const notifications: FirestoreNotification[] = []

      snapshot.forEach((doc: QueryDocumentSnapshot<DocumentData>) => {
        const data = doc.data()
        notifications.push({
          id: doc.id,
          userId: data.userId,
          type: data.type,
          title: data.title,
          message: data.message,
          isRead: data.isRead || false,
          readAt: data.readAt?.toDate(),
          actionUrl: data.actionUrl,
          metadata: data.metadata || {},
          createdAt: data.createdAt?.toDate() || new Date(),
          updatedAt: data.updatedAt?.toDate() || new Date(),
        })
      })

      callback(notifications)
    },
    error => {
      console.error('Error subscribing to notifications:', error)
      callback([])
    }
  )

  return unsubscribe
}

/**
 * Get unread notification count for a user
 */
export function subscribeToUnreadCount(
  userId: string,
  callback: (count: number) => void
): () => void {
  if (!db) throw new Error('Firestore not initialized')

  const notificationsRef = collection(db, 'notifications')
  const unreadQuery = query(
    notificationsRef,
    where('userId', '==', userId),
    where('isRead', '==', false)
  )

  const unsubscribe = onSnapshot(
    unreadQuery,
    snapshot => {
      callback(snapshot.size)
    },
    error => {
      console.error('Error subscribing to unread count:', error)
      callback(0)
    }
  )

  return unsubscribe
}

/**
 * Delete a notification
 */
export async function deleteNotification(notificationId: string, userId: string): Promise<void> {
  if (!db) throw new Error('Firestore not initialized')

  const notificationRef = doc(db, 'notifications', notificationId)

  // Verify ownership
  const notificationDoc = await getDoc(notificationRef)

  if (!notificationDoc.exists()) {
    throw new Error('Notification not found')
  }

  const notificationData = notificationDoc.data()
  if (notificationData.userId !== userId) {
    throw new Error('Unauthorized')
  }

  // Delete from Firestore
  await deleteDoc(notificationRef)

  // Delete from PostgreSQL
  try {
    await fetch('/api/notifications/delete', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ notificationId, userId }),
    })
  } catch (error) {
    console.error('Error deleting notification from PostgreSQL:', error)
  }
}
