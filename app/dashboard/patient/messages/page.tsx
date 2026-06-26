'use client'

import { useState, useMemo, useRef, useEffect, useCallback } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Send, Search, Check, CheckCheck, Smile, X, ArrowLeft } from 'lucide-react'
import { format, isToday, isYesterday, isSameDay } from 'date-fns'
import { useAuth } from '@/lib/auth/context'
import { LoadingSpinner } from '@/components/ui/loading-spinner'
import { toast } from 'sonner'
import dynamic from 'next/dynamic'

const EmojiPicker = dynamic(() => import('emoji-picker-react'), { ssr: false })

import {
  subscribeToConversations,
  subscribeToMessages,
  loadOlderMessages,
  sendMessage as sendFirestoreMessage,
  markMessagesAsRead,
  updateTypingIndicator,
  subscribeToTyping,
  createOrGetConversation,
  subscribeToUserStatus,
  type UserStatusData,
  type Conversation as FirestoreConversation,
  type FirestoreMessage,
} from '@/lib/firebase/messages'
import { updateUserPresence, clearUserPresence } from '@/lib/firebase/presence'
import { updateDoc, doc } from 'firebase/firestore'
import { db } from '@/lib/firebase/config'
import { useFirestoreConnection } from '@/hooks/use-firestore-connection'
import { RefreshCw, AlertCircle } from 'lucide-react'
import { shouldRetry, getNextRetryDelay } from '@/lib/firebase/message-retry'

type MessageStatus = 'sending' | 'sent' | 'delivered' | 'read'

interface Message {
  id: number | string
  from: string
  text: string
  time: string
  timestamp: Date
  isMe: boolean
  conversationId: number | string
  status?: MessageStatus
}

interface Conversation {
  id: number | string
  name: string
  avatar: string
  lastMessage: string
  time: string
  unread: number
  online: boolean
  providerId?: string
  patientId?: string
  isNew?: boolean
}

interface FirestoreTimestamp {
  toDate: () => Date
}

function isFirestoreTimestamp(
  value: Date | FirestoreTimestamp | unknown
): value is FirestoreTimestamp {
  return (
    typeof value === 'object' &&
    value !== null &&
    'toDate' in value &&
    typeof (value as FirestoreTimestamp).toDate === 'function'
  )
}

function toDate(timestamp: Date | FirestoreTimestamp | unknown): Date {
  if (timestamp instanceof Date) return timestamp
  if (isFirestoreTimestamp(timestamp)) return timestamp.toDate()
  return new Date()
}

export default function MessagesPage() {
  const { user } = useAuth()
  const connectionStatus = useFirestoreConnection()
  const [conversationsList, setConversationsList] = useState<Conversation[]>([])
  const [selectedConversation, setSelectedConversation] = useState<Conversation | null>(null)
  const [message, setMessage] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [messageSearchQuery, setMessageSearchQuery] = useState('')
  const [messages, setMessages] = useState<Message[]>([])
  const [isSending] = useState(false)
  const [isTyping, setIsTyping] = useState(false)
  const [loading, setLoading] = useState(true)
  const [showEmojiPicker, setShowEmojiPicker] = useState(false)
  const [providerStatus, setProviderStatus] = useState<UserStatusData | null>(null)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const _messagesContainerRef = useRef<HTMLDivElement>(null)
  const typingTimeoutRef = useRef<NodeJS.Timeout | undefined>(undefined)
  const messageInputRef = useRef<HTMLTextAreaElement>(null)
  const [providersFromAppointments, setProvidersFromAppointments] = useState<
    Array<{ id: string; name: string; avatar: string }>
  >([])
  const [hasMoreMessages, setHasMoreMessages] = useState(true)
  const [loadingOlderMessages, setLoadingOlderMessages] = useState(false)
  const [failedMessages, setFailedMessages] = useState<
    Array<{
      id: string
      text: string
      conversationId: string
      retryCount: number
      retryAt?: Date
    }>
  >([])
  const retryTimeoutsRef = useRef<Map<string, NodeJS.Timeout>>(new Map())
  const [providerStatusMap, setProviderStatusMap] = useState<Map<string, UserStatusData>>(new Map())

  const providersFromAppointmentsRef = useRef(providersFromAppointments)
  const selectedConversationRef = useRef(selectedConversation)

  useEffect(() => {
    providersFromAppointmentsRef.current = providersFromAppointments
  }, [providersFromAppointments])

  useEffect(() => {
    selectedConversationRef.current = selectedConversation
  }, [selectedConversation])

  useEffect(() => {
    const fetchProviders = async () => {
      if (!user?.uid) return

      try {
        console.log('[Patient Messages] Fetching appointments for patient:', user.uid)
        const response = await fetch(`/api/appointments?uid=${encodeURIComponent(user.uid)}`)
        const data = await response.json()
        console.log('[Patient Messages] Appointments API response:', data)

        if (data.appointments && Array.isArray(data.appointments)) {
          const providersMap = new Map()
          const providersToFetch: string[] = []

          interface AppointmentData {
            appointmentId: string
            providerId: string
            providerName: string
            providerAvatar?: string | null
          }
          data.appointments.forEach((apt: AppointmentData) => {
            console.log('[Patient Messages] Processing appointment:', {
              appointmentId: apt.appointmentId,
              providerId: apt.providerId,
              providerName: apt.providerName,
              providerAvatar: apt.providerAvatar,
            })
            if (apt.providerId && !providersMap.has(apt.providerId)) {
              const avatar =
                apt.providerAvatar &&
                apt.providerAvatar !== null &&
                apt.providerAvatar !== undefined &&
                String(apt.providerAvatar).trim() !== ''
                  ? String(apt.providerAvatar).trim()
                  : undefined

              console.log(
                `[Patient Messages] Provider ${apt.providerId} avatar from appointments:`,
                {
                  raw: apt.providerAvatar,
                  processed: avatar,
                  type: typeof apt.providerAvatar,
                }
              )

              providersMap.set(apt.providerId, {
                id: apt.providerId,
                name: apt.providerName || 'Unknown Provider',
                avatar: avatar || '',
              })

              if (apt.providerId) {
                providersToFetch.push(apt.providerId)
              }
            }
          })

          if (providersToFetch.length > 0) {
            console.log(
              `[Patient Messages] Fetching latest avatars for ${providersToFetch.length} providers`
            )
            const avatarPromises = providersToFetch.map(async providerId => {
              try {
                const providerResponse = await fetch(
                  `/api/providers/${providerId}?_t=${Date.now()}`
                )
                const providerData = await providerResponse.json()
                console.log(`[Patient Messages] Provider ${providerId} API response:`, {
                  hasProvider: !!providerData.provider,
                  avatar: providerData.provider?.avatar,
                  avatarUrl: providerData.provider?.avatarUrl,
                })
                const avatar = providerData.provider?.avatar || providerData.provider?.avatarUrl
                if (avatar && avatar.trim() !== '') {
                  const existing = providersMap.get(providerId)
                  if (existing) {
                    const oldAvatar = existing.avatar
                    existing.avatar = avatar.trim()
                    providersMap.set(providerId, existing)
                    if (oldAvatar !== existing.avatar) {
                      console.log(`[Patient Messages] Updated avatar for provider ${providerId}:`, {
                        old: oldAvatar,
                        new: existing.avatar,
                      })
                    }
                  }
                } else {
                  console.warn(`[Patient Messages] No avatar found for provider ${providerId}`)
                }
              } catch (error) {
                console.error(
                  `[Patient Messages] Error fetching avatar for provider ${providerId}:`,
                  error
                )
              }
            })
            await Promise.all(avatarPromises)
          }

          const providersList = Array.from(providersMap.values())
          console.log('[Patient Messages] Extracted providers:', providersList)
          setProvidersFromAppointments(providersList)
        } else {
          console.warn('[Patient Messages] No appointments found in response')
          setProvidersFromAppointments([])
        }
      } catch (error) {
        console.error('[Patient Messages] Error fetching providers from appointments:', error)
        toast.error('Failed to load conversation partners. Please refresh the page.')
        setProvidersFromAppointments([])
      }
    }

    fetchProviders()
  }, [user?.uid])

  const handleConversationsUpdate = useCallback(
    (firestoreConversations: FirestoreConversation[]) => {
      console.log(
        '[Patient Messages] Firestore conversations received:',
        firestoreConversations.length
      )

      const existingConvMap = new Map()
      const currentProviders = providersFromAppointmentsRef.current
      const currentSelectedConv = selectedConversationRef.current

      const mappedConversations = firestoreConversations.map(conv => {
        const conversation = {
          id: conv.id,
          name: conv.participants.providerName || 'Provider',
          avatar:
            conv.participants.providerAvatar && conv.participants.providerAvatar.trim() !== ''
              ? conv.participants.providerAvatar
              : '',
          lastMessage: conv.lastMessage?.text || '',
          time: conv.lastMessage?.timestamp
            ? format(toDate(conv.lastMessage.timestamp), 'h:mm a')
            : '',
          unread: conv.unreadCount[user?.uid || ''] || 0,
          online: true, // Will be updated by provider status subscription
          providerId: conv.participants.providerId || '',
        }
        existingConvMap.set(conv.participants.providerId, conversation)
        return conversation
      })

      const providersMap = new Map(
        currentProviders.map((p: { id: string; name: string; avatar: string }) => [p.id, p])
      )

      const updatedConversations = mappedConversations.map(conv => {
        const provider = providersMap.get(conv.providerId) as
          | { id: string; name: string; avatar: string }
          | undefined
        const latestAvatar =
          provider?.avatar && provider.avatar.trim() !== '' ? provider.avatar.trim() : null

        // Get online status from the status map
        const providerStatus = providerStatusMap.get(conv.providerId)
        const isOnline = providerStatus?.status === 'online'

        if (latestAvatar && latestAvatar !== conv.avatar) {
          if (db) {
            const conversationRef = doc(db, 'conversations', conv.id)
            updateDoc(conversationRef, {
              'participants.providerAvatar': latestAvatar,
            }).catch(error => {
              console.error(
                `[Patient Messages] Error updating Firestore conversation avatar:`,
                error
              )
            })
          }

          return {
            ...conv,
            avatar: latestAvatar,
            online: isOnline,
          }
        }

        // If no avatar update but need to update online status
        if (conv.online !== isOnline) {
          return {
            ...conv,
            online: isOnline,
          }
        }

        if ((!conv.avatar || conv.avatar.trim() === '') && latestAvatar) {
          if (db) {
            const conversationRef = doc(db, 'conversations', conv.id)
            updateDoc(conversationRef, {
              'participants.providerAvatar': latestAvatar,
            }).catch(error => {
              console.error(
                `[Patient Messages] Error updating Firestore conversation avatar:`,
                error
              )
            })
          }

          return {
            ...conv,
            avatar: latestAvatar,
            online: isOnline,
          }
        }

        return {
          ...conv,
          online: isOnline,
        }
      })

      // Also update online status for providers without conversations
      const combinedList: Conversation[] = [...updatedConversations]
      currentProviders.forEach((provider: { id: string; name: string; avatar: string }) => {
        if (!existingConvMap.has(provider.id)) {
          const providerStatus = providerStatusMap.get(provider.id)
          const isOnline = providerStatus?.status === 'online'

          combinedList.push({
            id: `${user?.uid}_${provider.id}`, // Temporary ID
            name: provider.name,
            avatar: provider.avatar,
            lastMessage: 'Start a conversation',
            time: '',
            unread: 0,
            online: isOnline,
            providerId: provider.id,
            isNew: true, // Flag to create conversation on click
          } as Conversation)
        }
      })

      combinedList.sort((a, b) => {
        if (a.isNew && !b.isNew) return 1
        if (!a.isNew && b.isNew) return -1
        return 0
      })

      setConversationsList(combinedList)

      if (currentSelectedConv) {
        const updatedConv = combinedList.find(
          c => c.id === currentSelectedConv.id || String(c.id) === String(currentSelectedConv.id)
        )
        if (updatedConv && updatedConv.avatar !== currentSelectedConv.avatar) {
          setSelectedConversation(updatedConv)
        }
      }

      if (combinedList.length > 0 && !currentSelectedConv) {
        setSelectedConversation(combinedList[0])
      }

      setLoading(false)
    },
    [user?.uid, providerStatusMap]
  )

  // Subscribe to status updates for all providers
  useEffect(() => {
    const providerIds = providersFromAppointments.map(p => p.id)
    if (providerIds.length === 0) return

    const unsubscribers: (() => void)[] = []

    providerIds.forEach(providerId => {
      const unsubscribe = subscribeToUserStatus(providerId, status => {
        setProviderStatusMap(prev => {
          const newMap = new Map(prev)
          if (status) {
            newMap.set(providerId, status)
          } else {
            newMap.delete(providerId)
          }
          return newMap
        })
      })
      unsubscribers.push(unsubscribe)
    })

    return () => {
      unsubscribers.forEach(unsubscribe => unsubscribe())
    }
  }, [providersFromAppointments])

  useEffect(() => {
    if (!user?.uid) {
      setLoading(false)
      return
    }

    setLoading(true)
    console.log('[Patient Messages] Starting Firestore subscription for patient:', user.uid)

    const unsubscribe = subscribeToConversations(
      user.uid,
      'patient',
      handleConversationsUpdate,
      error => {
        console.error('[Patient Messages] Error in Firestore subscription:', error)
        setLoading(false)
      }
    )

    return () => {
      console.log('[Patient Messages] Cleaning up Firestore subscription')
      unsubscribe()
    }
  }, [user?.uid, handleConversationsUpdate])

  const handleMessagesUpdate = useCallback(
    (firestoreMessages: FirestoreMessage[]) => {
      if (!user?.uid) return

      const mappedMessages: Message[] = firestoreMessages.map((msg, idx) => ({
        id: String(msg.id || idx + 1),
        from: msg.senderName || 'Unknown',
        text: msg.text || '',
        time: msg.timestamp ? format(toDate(msg.timestamp), 'h:mm a') : '',
        timestamp: msg.timestamp ? toDate(msg.timestamp) : new Date(),
        isMe: msg.senderId === user.uid,
        conversationId: msg.conversationId || '',
        status: msg.status,
      }))

      setMessages(mappedMessages)

      if (firestoreMessages.length < 50) {
        setHasMoreMessages(false)
      }
    },
    [user?.uid]
  )

  useEffect(() => {
    if (!user?.uid) return

    updateUserPresence(
      user.uid,
      'messages',
      selectedConversation?.id ? String(selectedConversation.id) : undefined
    )

    return () => {
      clearUserPresence(user.uid)
    }
  }, [user?.uid, selectedConversation?.id])

  useEffect(() => {
    if (!selectedConversation || !user?.uid) {
      setMessages([])
      setHasMoreMessages(true)
      return
    }

    setHasMoreMessages(true)

    const unsubscribe = subscribeToMessages(
      selectedConversation.id as string,
      handleMessagesUpdate,
      50, // Load last 50 messages
      user.uid // Pass current user ID for delivery tracking
    )

    markMessagesAsRead(selectedConversation.id as string, user.uid).catch(error => {
      console.error('Error marking messages as read:', error)
    })

    return () => {
      unsubscribe()
    }
  }, [selectedConversation?.id, user?.uid, handleMessagesUpdate])

  const handleLoadOlderMessages = async () => {
    if (!selectedConversation || !user?.uid || loadingOlderMessages || !hasMoreMessages) return

    const oldestMessage = messages[0]
    if (!oldestMessage) return

    setLoadingOlderMessages(true)

    try {
      const result = await loadOlderMessages(
        selectedConversation.id as string,
        oldestMessage.timestamp,
        20, // Load 20 older messages at a time
        user.uid
      )

      if (result.messages.length > 0) {
        const mappedOlderMessages = result.messages.map((msg, idx) => ({
          id: messages.length + idx + 1,
          from: msg.senderName,
          text: msg.text,
          time: format(toDate(msg.timestamp), 'h:mm a'),
          timestamp: toDate(msg.timestamp),
          isMe: msg.senderId === user.uid,
          conversationId: msg.conversationId,
          status: msg.status,
        }))

        const viewport = document.querySelector('[data-slot="scroll-area-viewport"]') as HTMLElement
        const scrollHeight = viewport?.scrollHeight || 0
        const scrollTop = viewport?.scrollTop || 0

        setMessages(prev => [...mappedOlderMessages, ...prev])

        setTimeout(() => {
          if (viewport) {
            const newScrollHeight = viewport.scrollHeight
            const heightDiff = newScrollHeight - scrollHeight
            viewport.scrollTop = scrollTop + heightDiff
          }
        }, 0)
      }

      setHasMoreMessages(result.hasMore)
    } catch (error) {
      console.error('Error loading older messages:', error)
      toast.error('Failed to load older messages')
    } finally {
      setLoadingOlderMessages(false)
    }
  }

  useEffect(() => {
    if (!selectedConversation || !hasMoreMessages) return

    let viewport: HTMLElement | null = null
    let cleanup: (() => void) | null = null

    const timeout = setTimeout(() => {
      viewport = document.querySelector('[data-slot="scroll-area-viewport"]') as HTMLElement
      if (!viewport) return

      const handleScroll = () => {
        if (viewport && viewport.scrollTop < 100 && hasMoreMessages && !loadingOlderMessages) {
          handleLoadOlderMessages()
        }
      }

      viewport.addEventListener('scroll', handleScroll, { passive: true })
      cleanup = () => {
        viewport?.removeEventListener('scroll', handleScroll)
      }
    }, 100)

    return () => {
      clearTimeout(timeout)
      if (cleanup) cleanup()
    }
  }, [selectedConversation, hasMoreMessages, loadingOlderMessages])

  const handleTypingUpdate = useCallback((isTyping: boolean) => {
    setIsTyping(isTyping)
  }, [])

  useEffect(() => {
    if (!selectedConversation || !user?.uid) {
      setIsTyping(false)
      return
    }

    const providerId = (selectedConversation.id as string).split('_')[1]

    if (!providerId) {
      setIsTyping(false)
      return
    }

    const unsubscribe = subscribeToTyping(
      selectedConversation.id as string,
      providerId,
      handleTypingUpdate
    )

    return () => {
      unsubscribe()
    }
  }, [selectedConversation?.id, user?.uid, handleTypingUpdate])

  const handleProviderStatusUpdate = useCallback((status: UserStatusData | null) => {
    setProviderStatus(status)
  }, [])

  useEffect(() => {
    if (!selectedConversation) {
      setProviderStatus(null)
      return
    }

    const providerId = selectedConversation?.providerId
    if (!providerId) return

    const unsubscribe = subscribeToUserStatus(providerId, handleProviderStatusUpdate)

    return () => {
      unsubscribe()
    }
  }, [selectedConversation?.providerId, handleProviderStatusUpdate])

  const filteredConversations = useMemo(() => {
    if (!searchQuery.trim()) {
      return conversationsList
    }
    const query = searchQuery.toLowerCase()
    return conversationsList.filter(
      conv =>
        conv.name.toLowerCase().includes(query) || conv.lastMessage.toLowerCase().includes(query)
    )
  }, [searchQuery, conversationsList])

  const conversationMessages = useMemo(() => {
    if (!selectedConversation) return []

    let filtered = messages
      .filter(msg => {
        const msgConvId =
          typeof msg.conversationId === 'number' ? msg.conversationId : Number(msg.conversationId)
        const selectedConvId =
          typeof selectedConversation.id === 'number'
            ? selectedConversation.id
            : Number(selectedConversation.id)
        return msgConvId === selectedConvId || msg.conversationId === selectedConversation.id
      })
      .sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime())

    if (messageSearchQuery.trim()) {
      const query = messageSearchQuery.toLowerCase()
      filtered = filtered.filter(
        msg => msg.text.toLowerCase().includes(query) || msg.from.toLowerCase().includes(query)
      )
    }

    return filtered.map((msg, index) => {
      const prevMsg = filtered[index - 1]
      const showDateSeparator = !prevMsg || !isSameDay(msg.timestamp, prevMsg.timestamp)
      const showAvatar =
        !prevMsg ||
        prevMsg.isMe !== msg.isMe ||
        msg.timestamp.getTime() - prevMsg.timestamp.getTime() > 5 * 60 * 1000 // 5 minutes

      return {
        ...msg,
        showDateSeparator,
        showAvatar,
        isGrouped: !showAvatar && !msg.isMe,
      }
    })
  }, [messages, selectedConversation, messageSearchQuery])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [conversationMessages])

  const handleSelectConversation = async (conversation: Conversation) => {
    if (conversation.isNew && conversation.providerId) {
      try {
        const providerId = conversation.providerId
        const provider = providersFromAppointments.find(p => p.id === providerId)

        if (provider && user?.uid) {
          let providerAvatar =
            provider.avatar && provider.avatar.trim() !== '' ? provider.avatar : undefined

          if (!providerAvatar && providerId) {
            try {
              console.log(
                `[Patient Messages] Fetching avatar for provider ${providerId} before creating conversation`
              )
              const providerResponse = await fetch(`/api/providers/${providerId}`)
              const providerData = await providerResponse.json()
              const avatar = providerData.provider?.avatar || providerData.provider?.avatarUrl
              if (avatar && avatar.trim() !== '') {
                providerAvatar = avatar
                console.log(
                  `[Patient Messages] Fetched avatar for provider ${providerId}:`,
                  providerAvatar
                )
              } else {
                console.warn(`[Patient Messages] No avatar found for provider ${providerId}`)
              }
            } catch (error) {
              console.error('[Patient Messages] Error fetching provider avatar:', error)
            }
          }

          const conversationId = await createOrGetConversation(
            user.uid,
            user.displayName || 'Patient',
            user.photoURL || undefined,
            providerId,
            provider.name,
            providerAvatar
          )

          const updatedConv = {
            ...conversation,
            id: conversationId,
            isNew: false,
          }
          setSelectedConversation(updatedConv)
          return
        }
      } catch (error) {
        console.error('Error creating conversation:', error)
        toast.error('Failed to start conversation. Please try again.')
        return
      }
    }

    setSelectedConversation(conversation)

    if (conversation.unread > 0) {
      setConversationsList(prev =>
        prev.map(conv => (conv.id === conversation.id ? { ...conv, unread: 0 } : conv))
      )

      setSelectedConversation(prev => (prev ? { ...prev, unread: 0 } : null))
    }
  }

  const retryFailedMessage = async (failedMessage: (typeof failedMessages)[0]) => {
    if (!selectedConversation || !user) return

    const messageId = failedMessage.id
    setFailedMessages(prev => prev.filter(m => m.id !== messageId))

    const timeout = retryTimeoutsRef.current.get(messageId)
    if (timeout) {
      clearTimeout(timeout)
      retryTimeoutsRef.current.delete(messageId)
    }

    try {
      await sendFirestoreMessage(
        failedMessage.conversationId,
        user.uid,
        user.displayName || 'Patient',
        user.photoURL || undefined,
        failedMessage.text
      )

      toast.success('Message sent successfully!')
    } catch (error) {
      console.error('Error retrying message:', error)
      const newRetryCount = failedMessage.retryCount + 1

      if (shouldRetry(newRetryCount)) {
        const retryDelay = getNextRetryDelay(newRetryCount)
        const retryAt = new Date(Date.now() + retryDelay)

        setFailedMessages(prev => [
          ...prev,
          {
            ...failedMessage,
            retryCount: newRetryCount,
            retryAt,
          },
        ])

        const timeoutId = setTimeout(() => {
          retryFailedMessage({
            ...failedMessage,
            retryCount: newRetryCount,
            retryAt,
          })
        }, retryDelay)

        retryTimeoutsRef.current.set(messageId, timeoutId)
        toast.error(`Message failed. Retrying in ${Math.ceil(retryDelay / 1000)}s...`)
      } else {
        toast.error('Message failed after multiple attempts. Please try again manually.')
        setFailedMessages(prev => [
          ...prev,
          {
            ...failedMessage,
            retryCount: newRetryCount,
          },
        ])
      }
    }
  }

  const handleSendMessage = async () => {
    if (!message.trim() || !selectedConversation || !user) return

    const messageText = message.trim()
    const tempMessageId = `temp_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`

    setMessage('')

    if (messageInputRef.current) {
      messageInputRef.current.style.height = 'auto'
    }

    requestAnimationFrame(() => {
      if (messageInputRef.current) {
        messageInputRef.current.focus()
      }
    })

    let conversationId = selectedConversation.id as string
    if (selectedConversation.isNew) {
      handleSelectConversation(selectedConversation).then(() => {
        conversationId = selectedConversation.id as string
      })
    }

    sendFirestoreMessage(
      conversationId,
      user.uid,
      user.displayName || 'Patient',
      user.photoURL || undefined,
      messageText
    ).catch(error => {
      console.error('Error sending message:', error)

      const failedMessage = {
        id: tempMessageId,
        text: messageText,
        conversationId: selectedConversation.id as string,
        retryCount: 0,
      }

      if (connectionStatus === 'connected') {
        const retryDelay = getNextRetryDelay(0)
        const retryAt = new Date(Date.now() + retryDelay)

        setFailedMessages(prev => [
          ...prev,
          {
            ...failedMessage,
            retryAt,
          },
        ])

        const timeoutId = setTimeout(() => {
          retryFailedMessage({
            ...failedMessage,
            retryAt,
          })
        }, retryDelay)

        retryTimeoutsRef.current.set(tempMessageId, timeoutId)
        toast.error(`Message failed. Retrying in ${Math.ceil(retryDelay / 1000)}s...`)
      } else {
        setFailedMessages(prev => [...prev, failedMessage])
        toast.error('Message failed. Will retry when connection is restored.')
      }
    })
  }

  useEffect(() => {
    if (connectionStatus === 'connected' && failedMessages.length > 0) {
      failedMessages.forEach(failedMessage => {
        const timeout = retryTimeoutsRef.current.get(failedMessage.id)
        if (!timeout) {
          retryFailedMessage(failedMessage)
        }
      })
    }
  }, [connectionStatus, failedMessages])

  useEffect(() => {
    return () => {
      retryTimeoutsRef.current.forEach(timeout => clearTimeout(timeout))
      retryTimeoutsRef.current.clear()
    }
  }, [])

  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setMessage(e.target.value)

    const textarea = e.target
    textarea.style.height = 'auto'
    textarea.style.height = `${Math.min(textarea.scrollHeight, 120)}px`

    if (!selectedConversation || !user?.uid) return

    updateTypingIndicator(selectedConversation.id as string, user.uid, true).catch(console.error)

    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current)
    }

    typingTimeoutRef.current = setTimeout(() => {
      updateTypingIndicator(selectedConversation.id as string, user.uid, false).catch(console.error)
    }, 3000)
  }

  const handleKeyPress = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSendMessage()
    }
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Messages</h1>
          <p className="text-muted-foreground">Communicate with your care providers.</p>
        </div>
        <LoadingSpinner message="Loading conversations..." fullScreen />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Messages</h1>
        <p className="text-muted-foreground">Communicate with your care providers.</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-3 h-[calc(100vh-14rem)]">
        {/* Conversations List - Hidden on mobile when conversation selected */}
        <Card
          className={`lg:col-span-1 h-[calc(100vh-14rem)] ${selectedConversation ? 'hidden lg:block' : 'block'}`}
        >
          <CardHeader className="py-4">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search conversations..."
                className="pl-9"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
              />
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <ScrollArea className="h-[calc(100vh-22rem)]">
              {filteredConversations.length === 0 ? (
                <div className="p-4 text-center text-sm text-muted-foreground">
                  No conversations found
                </div>
              ) : (
                filteredConversations.map(conversation => (
                  <button
                    key={conversation.id}
                    onClick={() => handleSelectConversation(conversation)}
                    className={`w-full flex items-center gap-3 p-4 hover:bg-muted/50 transition-colors border-b border-border ${
                      selectedConversation &&
                      (selectedConversation.id === conversation.id ||
                        String(selectedConversation.id) === String(conversation.id))
                        ? 'bg-muted/50'
                        : ''
                    }`}
                  >
                    <div className="relative">
                      <Avatar className="h-12 w-12">
                        <AvatarImage
                          src={conversation.avatar || '/placeholder.svg'}
                          alt={conversation.name}
                        />
                        <AvatarFallback>{conversation.name.charAt(0)}</AvatarFallback>
                      </Avatar>
                      {conversation.online && (
                        <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full bg-green-500 border-2 border-background"></span>
                      )}
                    </div>
                    <div className="flex-1 min-w-0 text-left">
                      <div className="flex items-center justify-between">
                        <p className="font-medium text-foreground truncate">{conversation.name}</p>
                        <span className="text-xs text-muted-foreground">{conversation.time}</span>
                      </div>
                      <p className="text-sm text-muted-foreground truncate">
                        {conversation.lastMessage}
                      </p>
                    </div>
                    {conversation.unread > 0 && (
                      <Badge className="ml-2 bg-primary text-primary-foreground">
                        {conversation.unread}
                      </Badge>
                    )}
                  </button>
                ))
              )}
            </ScrollArea>
          </CardContent>
        </Card>

        {/* Message View - Hidden on mobile when no conversation selected */}
        <Card
          className={`lg:col-span-2 flex flex-col h-[calc(100vh-14rem)] ${!selectedConversation ? 'hidden lg:flex' : 'flex'}`}
        >
          {selectedConversation ? (
            <>
              <CardHeader className="py-4 border-b border-border">
                <div className="flex items-center justify-between gap-3">
                  {/* Back button for mobile */}
                  <Button
                    variant="ghost"
                    size="icon"
                    className="lg:hidden shrink-0"
                    onClick={() => setSelectedConversation(null)}
                  >
                    <ArrowLeft className="h-5 w-5" />
                  </Button>
                  <div className="flex items-center gap-3 flex-1 min-w-0">
                    <Avatar className="h-10 w-10 shrink-0">
                      <AvatarImage
                        src={selectedConversation.avatar || '/placeholder.svg'}
                        alt={selectedConversation.name}
                      />
                      <AvatarFallback>{selectedConversation.name.charAt(0)}</AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <CardTitle className="text-base truncate">
                        {selectedConversation.name}
                      </CardTitle>
                      <p className="text-xs text-muted-foreground">
                        {providerStatus?.status === 'online'
                          ? 'Online'
                          : providerStatus?.status === 'away'
                            ? 'Away'
                            : providerStatus?.status === 'do_not_disturb'
                              ? 'Do not disturb'
                              : 'Offline'}
                      </p>
                    </div>
                  </div>
                  <div className="relative hidden sm:block">
                    <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      placeholder="Search..."
                      className="pl-8 h-8 w-32 lg:w-48 text-sm"
                      value={messageSearchQuery}
                      onChange={e => setMessageSearchQuery(e.target.value)}
                    />
                    {messageSearchQuery && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="absolute right-1 top-1/2 -translate-y-1/2 h-6 w-6 p-0"
                        onClick={() => setMessageSearchQuery('')}
                      >
                        <X className="h-3 w-3" />
                      </Button>
                    )}
                  </div>
                </div>
              </CardHeader>
              <CardContent className="flex-1 overflow-hidden p-0 bg-muted/20">
                <ScrollArea className="h-full">
                  <div className="p-4 space-y-1">
                    {loadingOlderMessages && (
                      <div className="flex justify-center py-2">
                        <LoadingSpinner message="Loading older messages..." />
                      </div>
                    )}
                    {!hasMoreMessages && messages.length > 0 && (
                      <div className="flex justify-center py-2">
                        <p className="text-xs text-muted-foreground">No more messages</p>
                      </div>
                    )}
                    {conversationMessages.length === 0 ? (
                      <div className="text-center py-8 text-muted-foreground">
                        {messageSearchQuery ? (
                          <div>
                            <p>No messages found matching "{messageSearchQuery}"</p>
                            <Button
                              variant="link"
                              size="sm"
                              onClick={() => setMessageSearchQuery('')}
                              className="mt-2"
                            >
                              Clear search
                            </Button>
                          </div>
                        ) : (
                          <p>No messages yet. Start the conversation!</p>
                        )}
                      </div>
                    ) : (
                      <>
                        {conversationMessages.map((msg, _index) => {
                          const showDateSeparator = msg.showDateSeparator
                          const dateLabel = isToday(msg.timestamp)
                            ? 'Today'
                            : isYesterday(msg.timestamp)
                              ? 'Yesterday'
                              : format(msg.timestamp, 'MMMM d, yyyy')

                          return (
                            <div key={msg.id}>
                              {showDateSeparator && (
                                <div className="flex items-center justify-center my-4">
                                  <div className="bg-muted/50 text-muted-foreground text-xs px-3 py-1 rounded-full">
                                    {dateLabel}
                                  </div>
                                </div>
                              )}
                              <div
                                className={`flex items-end gap-2 mb-1 ${msg.isMe ? 'justify-end' : 'justify-start'}`}
                              >
                                <div
                                  className={`group relative max-w-[70%] rounded-2xl px-3 py-2 ${
                                    msg.isMe
                                      ? 'bg-[#DCF8C6] text-foreground rounded-br-sm'
                                      : 'bg-background text-foreground rounded-bl-sm shadow-sm'
                                  }`}
                                >
                                  <p className="text-sm whitespace-pre-wrap break-words">
                                    {messageSearchQuery
                                      ? msg.text
                                          .split(
                                            new RegExp(
                                              `(${messageSearchQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`,
                                              'gi'
                                            )
                                          )
                                          .map((part, i) =>
                                            part.toLowerCase() ===
                                            messageSearchQuery.toLowerCase() ? (
                                              <mark
                                                key={i}
                                                className="bg-yellow-200 text-yellow-900 px-0.5 rounded"
                                              >
                                                {part}
                                              </mark>
                                            ) : (
                                              part
                                            )
                                          )
                                      : msg.text}
                                  </p>
                                  <span
                                    className={`text-[10px] ${
                                      msg.isMe ? 'text-[#667781]' : 'text-muted-foreground'
                                    } float-right ml-2 mt-1`}
                                  >
                                    {msg.time}
                                  </span>
                                  {msg.isMe && (
                                    <div className="inline-block ml-1">
                                      {msg.status === 'sending' || msg.status === 'sent' ? (
                                        <Check className="h-3 w-3 inline text-[#667781]" />
                                      ) : msg.status === 'delivered' ? (
                                        <CheckCheck className="h-3 w-3 inline text-[#667781]" />
                                      ) : msg.status === 'read' ? (
                                        <CheckCheck className="h-3 w-3 inline text-blue-500" />
                                      ) : (
                                        <Check className="h-3 w-3 inline text-[#667781] opacity-50" />
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </div>
                          )
                        })}
                        {isTyping && (
                          <div className="flex items-end gap-2 mb-1">
                            <Avatar className="h-6 w-6 mb-1">
                              <AvatarImage
                                src={selectedConversation.avatar || '/placeholder.svg'}
                                alt={selectedConversation.name}
                              />
                              <AvatarFallback className="text-xs">
                                {selectedConversation.name.charAt(0)}
                              </AvatarFallback>
                            </Avatar>
                            <div className="bg-background rounded-2xl rounded-bl-sm shadow-sm px-4 py-3">
                              <div className="flex gap-1">
                                <div
                                  className="w-2 h-2 bg-muted-foreground rounded-full animate-bounce"
                                  style={{ animationDelay: '0ms' }}
                                ></div>
                                <div
                                  className="w-2 h-2 bg-muted-foreground rounded-full animate-bounce"
                                  style={{ animationDelay: '150ms' }}
                                ></div>
                                <div
                                  className="w-2 h-2 bg-muted-foreground rounded-full animate-bounce"
                                  style={{ animationDelay: '300ms' }}
                                ></div>
                              </div>
                            </div>
                          </div>
                        )}
                        <div ref={messagesEndRef} />
                      </>
                    )}
                  </div>
                </ScrollArea>
              </CardContent>
              <div className="p-3 border-t border-border bg-background relative">
                {showEmojiPicker && (
                  <div className="absolute bottom-16 right-4 z-50">
                    <EmojiPicker
                      onEmojiClick={emojiData => {
                        setMessage(prev => prev + emojiData.emoji)
                        setShowEmojiPicker(false)
                      }}
                      width={350}
                      height={400}
                    />
                  </div>
                )}
                {failedMessages.length > 0 &&
                  failedMessages.some(m => m.conversationId === selectedConversation?.id) && (
                    <div className="mb-2 p-2 bg-yellow-50 border border-yellow-200 rounded-md">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <AlertCircle className="h-4 w-4 text-yellow-600" />
                          <p className="text-sm text-yellow-800">
                            {
                              failedMessages.filter(
                                m => m.conversationId === selectedConversation?.id
                              ).length
                            }{' '}
                            message(s) failed to send
                          </p>
                        </div>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            failedMessages
                              .filter(m => m.conversationId === selectedConversation?.id)
                              .forEach(m => retryFailedMessage(m))
                          }}
                          className="h-7 text-yellow-800 hover:text-yellow-900"
                        >
                          <RefreshCw className="h-3 w-3 mr-1" />
                          Retry All
                        </Button>
                      </div>
                    </div>
                  )}
                <div className="flex items-end gap-2">
                  <div className="flex-1 relative">
                    <Textarea
                      ref={messageInputRef}
                      placeholder="Type a message..."
                      value={message}
                      onChange={handleInputChange}
                      onKeyDown={handleKeyPress}
                      className="min-h-[44px] max-h-[120px] rounded-2xl pr-12 bg-muted/50 border-0 focus-visible:ring-2 focus-visible:ring-primary resize-none py-3 px-4"
                      rows={1}
                    />
                    <Button
                      variant="ghost"
                      size="icon"
                      className="absolute right-1 top-1/2 -translate-y-1/2 h-8 w-8 rounded-full"
                      title="Emoji"
                      onClick={() => setShowEmojiPicker(!showEmojiPicker)}
                      type="button"
                    >
                      <Smile className="h-4 w-4 text-muted-foreground" />
                    </Button>
                  </div>
                  <Button
                    onClick={handleSendMessage}
                    disabled={isSending || !message.trim()}
                    className="h-10 w-10 rounded-full bg-primary hover:bg-primary/90"
                    size="icon"
                  >
                    <Send className="h-5 w-5" />
                  </Button>
                </div>
              </div>
            </>
          ) : (
            <div className="flex items-center justify-center h-full">
              <div className="text-center">
                <p className="text-muted-foreground">Select a conversation to start messaging</p>
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}
