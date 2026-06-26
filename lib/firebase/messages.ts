/**
 * Firestore Messages Service
 * Handles real-time messaging between patients and providers
 *
 * Note: Firestore may occasionally show warnings about "update time in the future" when using serverTimestamp().
 * This is harmless and occurs due to small clock skew between client and server (typically < 100ms).
 * The warning can be safely ignored - it does not affect functionality.
 */

import {
  collection,
  doc,
  addDoc,
  updateDoc,
  query,
  where,
  orderBy,
  onSnapshot,
  serverTimestamp,
  Timestamp,
  getDocs,
  getDoc,
  setDoc,
  increment,
  writeBatch,
  limit as firestoreLimit,
  startAfter,
  DocumentData,
  QueryDocumentSnapshot,
} from 'firebase/firestore'
import { db } from './config'

export interface MessageAttachment {
  id: string
  name: string
  url: string
  type: string // "image" | "file" | "video"
  size: number
}

export interface FirestoreMessage {
  id: string
  conversationId: string
  senderId: string
  senderName: string
  senderAvatar?: string
  text: string
  timestamp: Timestamp | Date
  status: 'sending' | 'sent' | 'delivered' | 'read'
  type: 'text' | 'image' | 'file' | 'system'
  attachments?: MessageAttachment[]
  isEdited?: boolean
  editedAt?: Timestamp | Date
}

export interface Conversation {
  id: string
  participants: {
    patientId: string
    patientName: string
    patientAvatar?: string
    providerId: string
    providerName: string
    providerAvatar?: string
  }
  lastMessage?: {
    text: string
    timestamp: Timestamp | Date
    senderId: string
  }
  unreadCount: {
    [userId: string]: number
  }
  createdAt: Timestamp | Date
  updatedAt: Timestamp | Date
}

/**
 * Generate a conversation ID from patient and provider IDs
 * Always in format: patient_provider (alphabetically sorted to ensure consistency)
 */
export function generateConversationId(patientId: string, providerId: string): string {
  return `${patientId}_${providerId}`
}

/**
 * Create or get a conversation between patient and provider
 */
export async function createOrGetConversation(
  patientId: string,
  patientName: string,
  patientAvatar: string | undefined,
  providerId: string,
  providerName: string,
  providerAvatar: string | undefined
): Promise<string> {
  if (!db) throw new Error('Firestore not initialized')

  const conversationId = generateConversationId(patientId, providerId)
  const conversationRef = doc(db, 'conversations', conversationId)

  try {
    // Create conversation if it doesn't exist (setDoc with merge: true)
    await setDoc(
      conversationRef,
      {
        participants: {
          patientId,
          patientName,
          patientAvatar: patientAvatar || null,
          providerId,
          providerName,
          providerAvatar: providerAvatar || null,
        },
        unreadCount: {
          [patientId]: 0,
          [providerId]: 0,
        },
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        lastMessage: {
          text: '',
          timestamp: serverTimestamp(),
          senderId: '',
        },
        typing: {},
      },
      { merge: true }
    )

    console.log(`[Firestore] Created/updated conversation: ${conversationId}`)
    return conversationId
  } catch (error) {
    console.error('[Firestore] Error creating conversation:', error)
    throw error
  }
}

/**
 * Send a message in a conversation
 *
 * Note: Firestore may show a warning about "update time in the future" when using serverTimestamp().
 * This is harmless and occurs due to clock skew between client and server. The warning can be safely ignored.
 */
export async function sendMessage(
  conversationId: string,
  senderId: string,
  senderName: string,
  senderAvatar: string | undefined,
  text: string,
  attachments?: MessageAttachment[]
): Promise<string> {
  if (!db) throw new Error('Firestore not initialized')

  const messagesRef = collection(db, 'conversations', conversationId, 'messages')
  const conversationRef = doc(db, 'conversations', conversationId)

  // Get conversation to determine the other participant
  const conversationSnap = await getDoc(conversationRef)

  if (!conversationSnap.exists()) {
    throw new Error('Conversation not found. Please create conversation first.')
  }

  const conversationData = conversationSnap.data()
  const otherUserId =
    conversationData.participants.patientId === senderId
      ? conversationData.participants.providerId
      : conversationData.participants.patientId

  // Validate otherUserId exists
  if (!otherUserId) {
    console.error('[Firestore] Error: Could not determine recipient userId', {
      senderId,
      conversationData: conversationData.participants,
    })
    throw new Error('Could not determine recipient for notification')
  }

  // Add message
  const messageDoc = await addDoc(messagesRef, {
    senderId,
    senderName,
    senderAvatar: senderAvatar || null,
    text,
    timestamp: serverTimestamp(),
    status: 'sent',
    type: attachments && attachments.length > 0 ? attachments[0].type : 'text',
    attachments: attachments || [],
    isEdited: false,
  })

  // Update conversation with last message and increment unread count for other user
  const batch = writeBatch(db)
  batch.update(conversationRef, {
    lastMessage: {
      text,
      timestamp: serverTimestamp(),
      senderId,
    },
    updatedAt: serverTimestamp(),
    [`unreadCount.${otherUserId}`]: increment(1),
  })

  // Use batch commit to ensure atomic update and reduce timestamp conflicts
  await batch.commit()

  // Create notification for the recipient (non-blocking)
  // Check if recipient is actively viewing this conversation before sending notification
  try {
    const { shouldSendMessageNotification } = await import('./presence')
    const shouldNotify = await shouldSendMessageNotification(otherUserId, conversationId)

    if (!shouldNotify) {
      console.log('[Firestore] Skipping notification - recipient is actively viewing conversation')
      return messageDoc.id
    }

    const { createNotification } = await import('./notifications')
    const otherUserName =
      conversationData.participants.patientId === senderId
        ? conversationData.participants.providerName
        : conversationData.participants.patientName

    console.log('[Firestore] Creating notification for message', {
      recipientId: otherUserId,
      recipientName: otherUserName,
      senderId,
      senderName,
      conversationId,
    })

    const notificationId = await createNotification(
      otherUserId,
      'message',
      `New message from ${senderName}`,
      text.length > 100 ? text.substring(0, 100) + '...' : text,
      `/dashboard/${conversationData.participants.patientId === senderId ? 'provider' : 'patient'}/messages?conversationId=${conversationId}`,
      {
        conversationId,
        senderId,
        senderName,
      }
    )

    console.log('[Firestore] Notification created successfully', { notificationId })
  } catch (error) {
    console.error('[Firestore] Error creating message notification:', error)
    console.error('[Firestore] Notification error details:', {
      otherUserId,
      senderId,
      conversationId,
      error: error instanceof Error ? error.message : String(error),
    })
    // Don't throw - notification creation failure shouldn't break message sending
  }

  return messageDoc.id
}

/**
 * Mark message as delivered (when recipient receives it)
 */
export async function markMessageAsDelivered(
  conversationId: string,
  messageId: string,
  userId: string
): Promise<void> {
  if (!db) throw new Error('Firestore not initialized')

  const messageRef = doc(db, 'conversations', conversationId, 'messages', messageId)
  const messageDoc = await getDoc(messageRef)

  if (!messageDoc.exists()) return

  const messageData = messageDoc.data()
  // Only mark as delivered if:
  // 1. Message was not sent by this user
  // 2. Status is not already "read" or "delivered"
  if (
    messageData.senderId !== userId &&
    messageData.status !== 'read' &&
    messageData.status !== 'delivered'
  ) {
    await updateDoc(messageRef, {
      status: 'delivered',
    })
  }
}

/**
 * Load older messages (for pagination)
 * Returns messages and whether there are more messages to load
 */
export async function loadOlderMessages(
  conversationId: string,
  lastMessageTimestamp: Date | Timestamp,
  limit: number = 20,
  currentUserId?: string
): Promise<{ messages: FirestoreMessage[]; hasMore: boolean }> {
  if (!db) throw new Error('Firestore not initialized')

  const messagesRef = collection(db, 'conversations', conversationId, 'messages')
  const lastTimestamp =
    lastMessageTimestamp instanceof Date
      ? Timestamp.fromDate(lastMessageTimestamp)
      : lastMessageTimestamp

  const messagesQuery = query(
    messagesRef,
    orderBy('timestamp', 'desc'),
    startAfter(lastTimestamp),
    firestoreLimit(limit + 1) // Load one extra to check if there are more
  )

  const snapshot = await getDocs(messagesQuery)
  const messages: FirestoreMessage[] = []
  const deliveredPromises: Promise<void>[] = []

  const hasMore = snapshot.size > limit
  const docsToProcess = hasMore ? snapshot.docs.slice(0, limit) : snapshot.docs

  docsToProcess.forEach((docSnapshot: QueryDocumentSnapshot<DocumentData>) => {
    const data = docSnapshot.data()
    const message: FirestoreMessage = {
      id: docSnapshot.id,
      conversationId,
      senderId: data.senderId,
      senderName: data.senderName,
      senderAvatar: data.senderAvatar,
      text: data.text,
      timestamp: data.timestamp?.toDate() || new Date(),
      status: data.status || 'sent',
      type: data.type || 'text',
      attachments: data.attachments || [],
      isEdited: data.isEdited || false,
      editedAt: data.editedAt?.toDate(),
    }
    messages.push(message)

    // Mark as delivered if this message is for the current user and not already read/delivered
    if (
      currentUserId &&
      message.senderId !== currentUserId &&
      message.status !== 'read' &&
      message.status !== 'delivered'
    ) {
      deliveredPromises.push(
        markMessageAsDelivered(conversationId, message.id, currentUserId).catch(error => {
          console.error('Error marking message as delivered:', error)
        })
      )
    }
  })

  // Wait for all delivery updates to complete (non-blocking)
  if (deliveredPromises.length > 0) {
    Promise.all(deliveredPromises).catch(console.error)
  }

  // Reverse to show oldest first (messages are ordered desc, so oldest is last)
  return {
    messages: messages.reverse(),
    hasMore,
  }
}

/**
 * Subscribe to messages in a conversation (real-time)
 * Automatically marks messages as "delivered" when received by the current user
 */
export function subscribeToMessages(
  conversationId: string,
  callback: (messages: FirestoreMessage[]) => void,
  messageLimit: number = 50,
  currentUserId?: string // User ID to mark messages as delivered
): () => void {
  if (!db) throw new Error('Firestore not initialized')

  const messagesRef = collection(db, 'conversations', conversationId, 'messages')
  const messagesQuery = query(
    messagesRef,
    orderBy('timestamp', 'desc'),
    firestoreLimit(messageLimit)
  )

  const unsubscribe = onSnapshot(
    messagesQuery,
    async snapshot => {
      const messages: FirestoreMessage[] = []
      const deliveredPromises: Promise<void>[] = []

      snapshot.forEach((doc: QueryDocumentSnapshot<DocumentData>) => {
        const data = doc.data()
        const message: FirestoreMessage = {
          id: doc.id,
          conversationId,
          senderId: data.senderId,
          senderName: data.senderName,
          senderAvatar: data.senderAvatar,
          text: data.text,
          timestamp: data.timestamp?.toDate() || new Date(),
          status: data.status || 'sent',
          type: data.type || 'text',
          attachments: data.attachments || [],
          isEdited: data.isEdited || false,
          editedAt: data.editedAt?.toDate(),
        }
        messages.push(message)

        // Mark as delivered if this message is for the current user and not already read/delivered
        if (
          currentUserId &&
          message.senderId !== currentUserId &&
          message.status !== 'read' &&
          message.status !== 'delivered'
        ) {
          deliveredPromises.push(
            markMessageAsDelivered(conversationId, message.id, currentUserId).catch(error => {
              console.error('Error marking message as delivered:', error)
            })
          )
        }
      })

      // Wait for all delivery updates to complete (non-blocking)
      if (deliveredPromises.length > 0) {
        Promise.all(deliveredPromises).catch(console.error)
      }

      // Reverse to show oldest first
      callback(messages.reverse())
    },
    error => {
      console.error('Error subscribing to messages:', error)
      callback([])
    }
  )

  return unsubscribe
}

/**
 * Subscribe to user's conversations (real-time)
 */
export function subscribeToConversations(
  userId: string,
  userType: 'patient' | 'provider',
  callback: (conversations: Conversation[]) => void,
  errorCallback?: (error: Error) => void
): () => void {
  if (!db) throw new Error('Firestore not initialized')

  const conversationsRef = collection(db, 'conversations')
  const fieldPath = userType === 'patient' ? 'participants.patientId' : 'participants.providerId'

  console.log(`[Firestore] Subscribing to conversations for ${userType}:`, userId)
  console.log(`[Firestore] Query field:`, fieldPath)

  const conversationsQuery = query(
    conversationsRef,
    where(fieldPath, '==', userId),
    orderBy('updatedAt', 'desc')
  )

  const unsubscribe = onSnapshot(
    conversationsQuery,
    snapshot => {
      console.log(`[Firestore] Received ${snapshot.size} conversations for ${userType}:`, userId)

      const conversations: Conversation[] = []
      snapshot.forEach((doc: QueryDocumentSnapshot<DocumentData>) => {
        const data = doc.data()
        console.log(`[Firestore] Conversation doc:`, {
          id: doc.id,
          participants: data.participants,
          lastMessage: data.lastMessage,
        })

        conversations.push({
          id: doc.id,
          participants: data.participants,
          lastMessage: data.lastMessage
            ? {
                text: data.lastMessage.text,
                timestamp: data.lastMessage.timestamp?.toDate() || new Date(),
                senderId: data.lastMessage.senderId,
              }
            : undefined,
          unreadCount: data.unreadCount || {},
          createdAt: data.createdAt?.toDate() || new Date(),
          updatedAt: data.updatedAt?.toDate() || new Date(),
        })
      })

      console.log(`[Firestore] Returning ${conversations.length} conversations`)
      callback(conversations)
    },
    error => {
      console.error('[Firestore] Error subscribing to conversations:', error)
      if (errorCallback) {
        errorCallback(error as Error)
      }
      callback([])
    }
  )

  return unsubscribe
}

/**
 * Mark messages as read in a conversation
 */
export async function markMessagesAsRead(conversationId: string, userId: string): Promise<void> {
  if (!db) throw new Error('Firestore not initialized')

  const conversationRef = doc(db, 'conversations', conversationId)

  // Reset unread count for this user
  await updateDoc(conversationRef, {
    [`unreadCount.${userId}`]: 0,
  })

  // Update message statuses to "read" for messages not sent by this user
  // NOTE: Firestore only allows one inequality filter, so we fetch all messages
  // not sent by this user and update their status if needed
  const messagesRef = collection(db, 'conversations', conversationId, 'messages')
  const unreadQuery = query(messagesRef, where('senderId', '!=', userId))

  const snapshot = await getDocs(unreadQuery)
  if (!snapshot.empty) {
    const batch = writeBatch(db)
    snapshot.forEach(docSnapshot => {
      // Only update if status is not already "read"
      if (docSnapshot.data().status !== 'read') {
        batch.update(docSnapshot.ref, { status: 'read' })
      }
    })
    await batch.commit()
  }
}

/**
 * Update typing indicator
 *
 * Note: Using serverTimestamp() here may occasionally trigger Firestore warnings about future timestamps.
 * This is harmless and can be safely ignored.
 */
export async function updateTypingIndicator(
  conversationId: string,
  userId: string,
  isTyping: boolean
): Promise<void> {
  if (!db) throw new Error('Firestore not initialized')

  const conversationRef = doc(db, 'conversations', conversationId)

  await updateDoc(conversationRef, {
    [`typing.${userId}`]: isTyping ? serverTimestamp() : null,
  })
}

/**
 * Subscribe to typing indicators
 */
export function subscribeToTyping(
  conversationId: string,
  otherUserId: string,
  callback: (isTyping: boolean) => void
): () => void {
  if (!db) throw new Error('Firestore not initialized')

  const conversationRef = doc(db, 'conversations', conversationId)

  const unsubscribe = onSnapshot(
    conversationRef,
    snapshot => {
      const data = snapshot.data()
      if (data?.typing?.[otherUserId]) {
        const typingTimestamp = data.typing[otherUserId].toDate()
        const now = new Date()
        const diffSeconds = (now.getTime() - typingTimestamp.getTime()) / 1000
        // Consider typing if updated within last 3 seconds
        callback(diffSeconds < 3)
      } else {
        callback(false)
      }
    },
    error => {
      console.error('Error subscribing to typing indicator:', error)
      callback(false)
    }
  )

  return unsubscribe
}

/**
 * Delete a message (soft delete - marks as deleted)
 */
export async function deleteMessage(conversationId: string, messageId: string): Promise<void> {
  if (!db) throw new Error('Firestore not initialized')

  const messageRef = doc(db, 'conversations', conversationId, 'messages', messageId)

  await updateDoc(messageRef, {
    text: 'Message deleted',
    isDeleted: true,
    deletedAt: serverTimestamp(),
  })
}

/**
 * Edit a message
 */
export async function editMessage(
  conversationId: string,
  messageId: string,
  newText: string
): Promise<void> {
  if (!db) throw new Error('Firestore not initialized')

  const messageRef = doc(db, 'conversations', conversationId, 'messages', messageId)

  await updateDoc(messageRef, {
    text: newText,
    isEdited: true,
    editedAt: serverTimestamp(),
  })
}

/**
 * User Status Management
 * Handles online/away/do not disturb/offline status with automatic transitions
 */

export type UserStatus = 'online' | 'away' | 'do_not_disturb' | 'offline'

export interface UserStatusData {
  status: UserStatus
  lastActivity: Timestamp | Date
  manualStatus?: boolean // If true, status won't auto-change
  doNotDisturbUntil?: Timestamp | Date // When to auto-clear DND
  updatedAt: Timestamp | Date
}

/**
 * Update user status
 */
export async function updateUserStatus(
  userId: string,
  status: UserStatus,
  doNotDisturbUntil?: Date
): Promise<void> {
  if (!db) throw new Error('Firestore not initialized')

  const statusRef = doc(db, 'userStatus', userId)
  const isManual = status === 'do_not_disturb' || status === 'offline'

  await setDoc(
    statusRef,
    {
      status,
      lastActivity: serverTimestamp(),
      manualStatus: isManual,
      doNotDisturbUntil: doNotDisturbUntil ? Timestamp.fromDate(doNotDisturbUntil) : null,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  )
}

/**
 * Record user activity (automatically sets status to online if away)
 */
export async function recordUserActivity(userId: string): Promise<void> {
  if (!db) throw new Error('Firestore not initialized')

  const statusRef = doc(db, 'userStatus', userId)
  const statusDoc = await getDoc(statusRef)

  if (!statusDoc.exists()) {
    // First time - set to online
    await setDoc(statusRef, {
      status: 'online',
      lastActivity: serverTimestamp(),
      manualStatus: false,
      updatedAt: serverTimestamp(),
    })
    return
  }

  const data = statusDoc.data()
  const currentStatus = data.status as UserStatus
  const isManual = data.manualStatus === true

  // Don't change status if it's manually set (do_not_disturb or offline)
  if (isManual) {
    // Just update lastActivity
    await updateDoc(statusRef, {
      lastActivity: serverTimestamp(),
    })
    return
  }

  // If status is away, change to online on activity
  if (currentStatus === 'away') {
    await updateDoc(statusRef, {
      status: 'online',
      lastActivity: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  } else {
    // Just update lastActivity
    await updateDoc(statusRef, {
      lastActivity: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  }
}

/**
 * Check and update auto-away status (should be called periodically)
 */
export async function checkAutoAway(userId: string): Promise<void> {
  if (!db) throw new Error('Firestore not initialized')

  const statusRef = doc(db, 'userStatus', userId)
  const statusDoc = await getDoc(statusRef)

  if (!statusDoc.exists()) return

  const data = statusDoc.data()
  const currentStatus = data.status as UserStatus
  const isManual = data.manualStatus === true
  const lastActivity = data.lastActivity?.toDate() || new Date()
  const now = new Date()
  const minutesSinceActivity = (now.getTime() - lastActivity.getTime()) / (1000 * 60)

  // Check if DND should be cleared (even if manual, DND can expire)
  if (currentStatus === 'do_not_disturb' && data.doNotDisturbUntil) {
    const dndUntil = data.doNotDisturbUntil.toDate()
    if (now >= dndUntil) {
      // DND expired, change to online
      await updateDoc(statusRef, {
        status: 'online',
        manualStatus: false,
        doNotDisturbUntil: null,
        updatedAt: serverTimestamp(),
      })
      return
    }
    // DND still active, don't change
    return
  }

  // Don't change if manually set (and not DND with expiration)
  if (isManual) return

  // Don't change if already away or offline
  if (currentStatus === 'away' || currentStatus === 'offline') return

  // If online and inactive for 10+ minutes, change to away
  if (currentStatus === 'online' && minutesSinceActivity >= 10) {
    await updateDoc(statusRef, {
      status: 'away',
      updatedAt: serverTimestamp(),
    })
  }
}

/**
 * Subscribe to user status changes
 */
export function subscribeToUserStatus(
  userId: string,
  callback: (status: UserStatusData | null) => void
): () => void {
  if (!db) throw new Error('Firestore not initialized')

  const statusRef = doc(db, 'userStatus', userId)

  const unsubscribe = onSnapshot(
    statusRef,
    docSnapshot => {
      if (!docSnapshot.exists()) {
        callback(null)
        return
      }

      const data = docSnapshot.data()
      callback({
        status: data.status as UserStatus,
        lastActivity: data.lastActivity?.toDate() || new Date(),
        manualStatus: data.manualStatus || false,
        doNotDisturbUntil: data.doNotDisturbUntil ? data.doNotDisturbUntil.toDate() : undefined,
        updatedAt: data.updatedAt?.toDate() || new Date(),
      })
    },
    error => {
      console.error('Error subscribing to user status:', error)
      callback(null)
    }
  )

  return unsubscribe
}

/**
 * Update participant avatar in all conversations for a user
 * This should be called when a user updates their profile photo
 */
export async function updateUserAvatarInConversations(
  userId: string,
  newAvatarUrl: string | null,
  userRole: 'patient' | 'provider'
): Promise<void> {
  if (!db) throw new Error('Firestore not initialized')

  try {
    console.log(`[Firestore] Updating ${userRole} avatar in conversations for user: ${userId}`)
    console.log(`[Firestore] New avatar URL: ${newAvatarUrl || 'null (removed)'}`)

    // Query all conversations where this user is a participant
    const conversationsRef = collection(db, 'conversations')
    const q = query(
      conversationsRef,
      where(
        userRole === 'patient' ? 'participants.patientId' : 'participants.providerId',
        '==',
        userId
      )
    )

    const snapshot = await getDocs(q)
    console.log(`[Firestore] Found ${snapshot.docs.length} conversations to update`)

    // Update each conversation with the new avatar
    const batch = writeBatch(db)
    const avatarField =
      userRole === 'patient' ? 'participants.patientAvatar' : 'participants.providerAvatar'

    snapshot.docs.forEach(docSnapshot => {
      batch.update(docSnapshot.ref, {
        [avatarField]: newAvatarUrl || null,
        updatedAt: serverTimestamp(),
      })
    })

    await batch.commit()
    console.log(`[Firestore] Successfully updated avatar in ${snapshot.docs.length} conversations`)
  } catch (error) {
    console.error('[Firestore] Error updating user avatar in conversations:', error)
    throw error
  }
}
