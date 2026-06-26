'use client'

import { useState, useMemo, useRef, useEffect, useCallback } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  Send,
  Search,
  Check,
  CheckCheck,
  ArrowLeft,
  Smile,
  X,
  Wifi,
  Loader2,
  WifiOff,
} from 'lucide-react'
import { format, isToday, isYesterday, isSameDay } from 'date-fns'
import { useAuth } from '@/lib/auth/context'
import { LoadingSpinner } from '@/components/ui/loading-spinner'
import { toast } from 'sonner'
import dynamic from 'next/dynamic'

const EmojiPicker = dynamic(() => import('emoji-picker-react'), { ssr: false })

import {
  subscribeToConversations,
  subscribeToMessages,
  sendMessage as sendFirestoreMessage,
  markMessagesAsRead,
  updateTypingIndicator,
  subscribeToTyping,
  createOrGetConversation,
  subscribeToUserStatus,
  type UserStatusData,
  type FirestoreMessage,
} from '@/lib/firebase/messages'
import { updateUserPresence, clearUserPresence } from '@/lib/firebase/presence'
import { useFirestoreConnection } from '@/hooks/use-firestore-connection'
import { RefreshCw, AlertCircle } from 'lucide-react'
import { shouldRetry, getNextRetryDelay } from '@/lib/firebase/message-retry'

type MessageStatus = 'sending' | 'sent' | 'delivered' | 'read'

interface Message {
  id: number
  from: string
  text: string
  time: string
  timestamp: Date
  isMe: boolean
  status?: MessageStatus
}

interface PatientData {
  patientId: string
  name: string
  avatar?: string
  avatarUrl?: string
  id?: string
}

// Use the exported FirestoreMessage type from lib/firebase/messages

interface Conversation {
  id: string
  name: string
  avatar: string
  lastMessage: string
  time: string
  unread: number
  online: boolean
  patientId?: string
  providerId?: string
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

export default function ProviderMessagesPage() {
  const { user } = useAuth()
  const connectionStatus = useFirestoreConnection()
  const router = useRouter()
  const searchParams = useSearchParams()
  const patientId = searchParams.get('patientId')

  const [conversationsList, setConversationsList] = useState<Conversation[]>([])
  const [selectedConversation, setSelectedConversation] = useState<Conversation | null>(null)
  const [message, setMessage] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [messageSearchQuery, setMessageSearchQuery] = useState('')
  const [messages, setMessages] = useState<Message[]>([])
  const [isSending] = useState(false)
  const [isTyping, setIsTyping] = useState(false)
  const [showEmojiPicker, setShowEmojiPicker] = useState(false)
  const [patientStatus, setPatientStatus] = useState<UserStatusData | null>(null)
  const [loading, setLoading] = useState(true)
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
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const _messagesContainerRef = useRef<HTMLDivElement>(null)
  const typingTimeoutRef = useRef<NodeJS.Timeout | undefined>(undefined)
  const messageInputRef = useRef<HTMLTextAreaElement>(null)
  const [_hasMoreMessages, _setHasMoreMessages] = useState(true)
  const [_loadingOlderMessages, _setLoadingOlderMessages] = useState(false)
  interface PatientFromAppointment {
    id: string
    name: string
    avatar?: string
    patientId: string
  }
  const [patientsFromAppointments, setPatientsFromAppointments] = useState<
    PatientFromAppointment[]
  >([])

  useEffect(() => {
    const fetchPatients = async () => {
      if (!user?.uid) return

      console.log('[Provider Messages] Fetching patients for provider:', user.uid)

      try {
        const response = await fetch(
          `/api/provider/patients?providerId=${encodeURIComponent(user.uid)}`
        )
        const data = await response.json()

        console.log('[Provider Messages] Patients API response:', data)

        if (data.patients) {
          const mappedPatients = data.patients.map((p: PatientData) => {
            const avatar =
              p.avatar &&
              p.avatar !== null &&
              p.avatar !== undefined &&
              String(p.avatar).trim() !== ''
                ? String(p.avatar).trim()
                : p.avatarUrl &&
                    p.avatarUrl !== null &&
                    p.avatarUrl !== undefined &&
                    String(p.avatarUrl).trim() !== ''
                  ? String(p.avatarUrl).trim()
                  : ''

            console.log(`[Provider Messages] Patient ${p.patientId} avatar from appointments:`, {
              raw: p.avatar,
              processed: avatar,
              type: typeof p.avatar,
            })

            return {
              id: p.patientId,
              name: p.name,
              avatar: avatar,
              patientId: p.patientId,
            }
          })

          const patientsToFetch = mappedPatients.filter(
            (p: PatientData) => !p.avatar || p.avatar.trim() === ''
          )
          if (patientsToFetch.length > 0) {
            console.log(
              `[Provider Messages] Fetching avatars for ${patientsToFetch.length} patients`
            )
            const avatarPromises = patientsToFetch.map(async (patient: PatientData) => {
              try {
                const patientResponse = await fetch(`/api/users/${patient.patientId}`)
                const patientData = await patientResponse.json()
                console.log(`[Provider Messages] Patient ${patient.patientId} API response:`, {
                  hasData: !!patientData,
                  avatarUrl: patientData.avatarUrl,
                })
                const avatar =
                  patientData.avatarUrl && patientData.avatarUrl.trim() !== ''
                    ? patientData.avatarUrl.trim()
                    : undefined
                if (avatar) {
                  const existing = mappedPatients.find((p: PatientData) => p.id === patient.id)
                  if (existing) {
                    existing.avatar = avatar
                    console.log(
                      `[Provider Messages] Updated avatar for patient ${patient.id}:`,
                      avatar
                    )
                  }
                } else {
                  console.warn(`[Provider Messages] No avatar found for patient ${patient.id}`)
                }
              } catch (error) {
                console.error(
                  `[Provider Messages] Error fetching avatar for patient ${patient.id}:`,
                  error
                )
              }
            })
            await Promise.all(avatarPromises)
          }

          console.log('[Provider Messages] Mapped patients:', mappedPatients)
          setPatientsFromAppointments(mappedPatients)
        } else {
          console.warn('[Provider Messages] No patients found in response')
          setPatientsFromAppointments([])
        }
      } catch (error) {
        console.error('[Provider Messages] Error fetching patients from appointments:', error)
        toast.error('Failed to load patients. Please refresh the page.')
        setPatientsFromAppointments([])
      }
    }

    fetchPatients()
  }, [user?.uid])

  useEffect(() => {
    if (!user?.uid) {
      setLoading(false)
      return
    }

    setLoading(true)
    console.log('[Provider Messages] Starting Firestore subscription for provider:', user.uid)

    const unsubscribe = subscribeToConversations(
      user.uid,
      'provider',
      firestoreConversations => {
        console.log(
          '[Provider Messages] Firestore conversations received:',
          firestoreConversations.length
        )
        console.log('[Provider Messages] Raw Firestore conversations:', firestoreConversations)

        const existingConvMap = new Map()

        const mappedConversations = firestoreConversations.map(conv => {
          console.log('[Provider Messages] Processing Firestore conversation:', {
            id: conv.id,
            participants: conv.participants,
            lastMessage: conv.lastMessage,
          })

          const conversation = {
            id: conv.id,
            name: conv.participants.patientName,
            avatar:
              conv.participants.patientAvatar && conv.participants.patientAvatar.trim() !== ''
                ? conv.participants.patientAvatar
                : '',
            lastMessage: conv.lastMessage?.text || '',
            time: conv.lastMessage?.timestamp
              ? format(toDate(conv.lastMessage.timestamp), 'h:mm a')
              : '',
            unread: conv.unreadCount[user.uid] || 0,
            online: false,
            patientId: conv.participants.patientId,
          }
          existingConvMap.set(conv.participants.patientId, conversation)
          return conversation
        })

        console.log('[Provider Messages] Mapped conversations from Firestore:', mappedConversations)
        console.log('[Provider Messages] Patients from appointments:', patientsFromAppointments)

        const patientsMap = new Map(patientsFromAppointments.map((p: PatientData) => [p.id, p]))

        const updatedConversations = mappedConversations.map(conv => {
          const patient = patientsMap.get(conv.patientId || '')

          if (
            (!conv.avatar || conv.avatar.trim() === '') &&
            patient?.avatar &&
            patient.avatar.trim() !== ''
          ) {
            console.log(
              `[Provider Messages] Updating avatar for conversation ${conv.id} from patient ${conv.patientId}`
            )

            if (typeof window !== 'undefined') {
              import('firebase/firestore').then(({ updateDoc, doc }) => {
                import('@/lib/firebase/config').then(({ db }) => {
                  if (db) {
                    const conversationRef = doc(db, 'conversations', conv.id)
                    updateDoc(conversationRef, {
                      'participants.patientAvatar': patient.avatar,
                    })
                      .then(() => {
                        console.log(
                          `[Provider Messages] Updated Firestore conversation ${conv.id} with avatar:`,
                          patient.avatar
                        )
                      })
                      .catch(error => {
                        console.error(
                          `[Provider Messages] Error updating Firestore conversation avatar:`,
                          error
                        )
                      })
                  }
                })
              })
            }

            return {
              ...conv,
              avatar: patient.avatar,
            }
          }
          return conv
        })

        const combinedList: Conversation[] = [...updatedConversations]
        patientsFromAppointments.forEach(patient => {
          if (!existingConvMap.has(patient.id)) {
            console.log('[Provider Messages] Adding patient without conversation:', patient)
            combinedList.push({
              id: `${patient.id}_${user.uid}`, // Temporary ID
              name: patient.name,
              avatar: patient.avatar,
              lastMessage: 'Start a conversation',
              time: '',
              unread: 0,
              online: false,
              patientId: patient.id,
              isNew: true, // Flag to create conversation on click
            } as Conversation)
          } else {
            console.log('[Provider Messages] Patient already has conversation:', patient.id)
          }
        })

        combinedList.sort((a, b) => {
          if (a.isNew && !b.isNew) return 1
          if (!a.isNew && b.isNew) return -1
          return 0
        })

        console.log('[Provider Messages] Final combined list:', combinedList)
        setConversationsList(combinedList)

        if (selectedConversation) {
          const updatedSelected = combinedList.find(
            c =>
              c.id === selectedConversation.id ||
              (c.patientId && c.patientId === selectedConversation.patientId)
          )
          if (updatedSelected) {
            if (
              updatedSelected.avatar !== selectedConversation.avatar ||
              ((!selectedConversation.avatar || selectedConversation.avatar.trim() === '') &&
                updatedSelected.avatar &&
                updatedSelected.avatar.trim() !== '')
            ) {
              console.log('[Provider Messages] Updating selected conversation avatar:', {
                old: selectedConversation.avatar,
                new: updatedSelected.avatar,
              })
              setSelectedConversation(updatedSelected)
            }
          }
        }

        if (patientId) {
          const patientConv = combinedList.find(c => c.patientId === patientId)
          if (patientConv) {
            setSelectedConversation(patientConv)
          }
        } else if (combinedList.length > 0 && !selectedConversation) {
          setSelectedConversation(combinedList[0])
        }

        setLoading(false)
      },
      error => {
        console.error('[Provider Messages] Error in Firestore subscription:', error)
        setLoading(false)
      }
    )

    return () => {
      console.log('[Provider Messages] Cleaning up Firestore subscription')
      unsubscribe()
    }
  }, [user?.uid, patientId, patientsFromAppointments])

  useEffect(() => {
    if (!selectedConversation || conversationsList.length === 0) return

    const updatedConv = conversationsList.find(
      c =>
        c.id === selectedConversation.id ||
        (c.patientId && c.patientId === selectedConversation.patientId)
    )

    if (
      updatedConv &&
      updatedConv.avatar &&
      updatedConv.avatar.trim() !== '' &&
      (!selectedConversation.avatar || selectedConversation.avatar.trim() === '')
    ) {
      console.log(
        '[Provider Messages] Updating selected conversation with avatar from list:',
        updatedConv.avatar
      )
      setSelectedConversation(updatedConv)
    }
  }, [conversationsList, selectedConversation])

  useEffect(() => {
    if (!user?.uid) return

    updateUserPresence(user.uid, 'messages', selectedConversation?.id)

    return () => {
      clearUserPresence(user.uid)
    }
  }, [user?.uid, selectedConversation?.id])

  const handleMessagesUpdate = useCallback(
    (firestoreMessages: FirestoreMessage[]) => {
      if (!user?.uid) return

      const mappedMessages: Message[] = firestoreMessages.map((msg, idx) => ({
        id: idx + 1,
        from: msg.senderName || 'Unknown',
        text: msg.text || '',
        time: format(toDate(msg.timestamp), 'h:mm a'),
        timestamp: toDate(msg.timestamp),
        isMe: msg.senderId === user.uid,
        status: msg.status,
      }))

      setMessages(mappedMessages)
    },
    [user?.uid]
  )

  useEffect(() => {
    if (!selectedConversation || !user?.uid) {
      setMessages([])
      return
    }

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

  const handleTypingUpdate = useCallback((isTyping: boolean) => {
    setIsTyping(isTyping)
  }, [])

  useEffect(() => {
    if (!selectedConversation || !user?.uid) {
      setIsTyping(false)
      return
    }

    const patientId = (selectedConversation.id as string).split('_')[0]

    if (!patientId) {
      setIsTyping(false)
      return
    }

    const unsubscribe = subscribeToTyping(
      selectedConversation.id as string,
      patientId,
      handleTypingUpdate
    )

    return () => {
      unsubscribe()
    }
  }, [selectedConversation?.id, user?.uid, handleTypingUpdate])

  const handlePatientStatusUpdate = useCallback((status: UserStatusData | null) => {
    setPatientStatus(status)
  }, [])

  useEffect(() => {
    if (!selectedConversation) {
      setPatientStatus(null)
      return
    }

    const patientId = selectedConversation?.patientId
    if (!patientId) return

    const unsubscribe = subscribeToUserStatus(patientId, handlePatientStatusUpdate)

    return () => {
      unsubscribe()
    }
  }, [selectedConversation?.patientId, handlePatientStatusUpdate])

  const filteredConversations = useMemo(() => {
    if (!searchQuery.trim()) {
      return conversationsList
    }
    const query = searchQuery.toLowerCase()
    return conversationsList.filter(conv => conv.name.toLowerCase().includes(query))
  }, [searchQuery, conversationsList])

  const conversationMessages = useMemo(() => {
    if (!selectedConversation) return []

    let filtered = messages

    if (messageSearchQuery.trim()) {
      const query = messageSearchQuery.toLowerCase()
      filtered = filtered.filter(
        msg => msg.text.toLowerCase().includes(query) || msg.from.toLowerCase().includes(query)
      )
    }

    return filtered.map((msg, index) => {
      const prevMsg = index > 0 ? filtered[index - 1] : null
      const showDateSeparator = !prevMsg || !isSameDay(msg.timestamp, prevMsg.timestamp)
      const showAvatar =
        !msg.isMe && (!prevMsg || prevMsg.isMe || !isSameDay(msg.timestamp, prevMsg.timestamp))

      return {
        ...msg,
        showDateSeparator,
        showAvatar,
      }
    })
  }, [messages, messageSearchQuery])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const handleSelectConversation = async (conversation: Conversation) => {
    console.log('[Provider Messages] Selecting conversation:', conversation)
    console.log('[Provider Messages] Is new conversation?', conversation.isNew)
    console.log('[Provider Messages] Patient ID:', conversation.patientId)

    if (conversation.isNew && conversation.patientId) {
      try {
        const patientId = conversation.patientId
        const patient = patientsFromAppointments.find(p => p.id === patientId)

        console.log('[Provider Messages] Creating new conversation for patient:', patientId)
        console.log('[Provider Messages] Patient data:', patient)
        console.log('[Provider Messages] Provider data:', {
          uid: user?.uid,
          name: user?.displayName,
        })

        if (patient && user?.uid) {
          let patientAvatar =
            patient.avatar && patient.avatar.trim() !== '' ? patient.avatar : undefined

          if (!patientAvatar && patientsFromAppointments.length > 0) {
            const patientFromList = patientsFromAppointments.find(
              (p: PatientData) => p.id === patientId || p.patientId === patientId
            )
            if (patientFromList?.avatar && patientFromList.avatar.trim() !== '') {
              patientAvatar = patientFromList.avatar
            }
          }

          if (!patientAvatar && patientId) {
            try {
              console.log(
                `[Provider Messages] Fetching avatar for patient ${patientId} before creating conversation`
              )
              const patientResponse = await fetch(`/api/users/${patientId}`)
              const patientData = await patientResponse.json()
              const avatar =
                patientData.avatarUrl && patientData.avatarUrl.trim() !== ''
                  ? patientData.avatarUrl.trim()
                  : undefined
              if (avatar) {
                patientAvatar = avatar
                console.log(
                  `[Provider Messages] Fetched avatar for patient ${patientId}:`,
                  patientAvatar
                )
              } else {
                console.warn(`[Provider Messages] No avatar found for patient ${patientId}`)
              }
            } catch (error) {
              console.error('[Provider Messages] Error fetching patient avatar:', error)
            }
          }

          console.log('[Provider Messages] Calling createOrGetConversation...')
          const conversationId = await createOrGetConversation(
            patientId,
            patient.name,
            patientAvatar,
            user.uid,
            user.displayName || 'Provider',
            user.photoURL || undefined
          )

          console.log('[Provider Messages] Conversation created with ID:', conversationId)

          const updatedConv = {
            ...conversation,
            id: conversationId,
            avatar: patientAvatar || conversation.avatar || '',
            isNew: false,
          }
          console.log('[Provider Messages] Updated conversation:', updatedConv)
          setSelectedConversation(updatedConv)
          toast.success('Conversation started!')
          return
        } else {
          console.error('[Provider Messages] Missing patient or user data')
          toast.error('Unable to start conversation - missing information')
        }
      } catch (error) {
        console.error('[Provider Messages] Error creating conversation:', error)
        toast.error('Failed to start conversation. Please try again.')
        return
      }
    }

    console.log('[Provider Messages] Setting selected conversation (existing):', conversation)

    const updatedConv = conversationsList.find(
      c => c.id === conversation.id || (c.patientId && c.patientId === conversation.patientId)
    )

    if (
      updatedConv &&
      updatedConv.avatar &&
      updatedConv.avatar.trim() !== '' &&
      (!conversation.avatar || conversation.avatar.trim() === '')
    ) {
      console.log('[Provider Messages] Using updated conversation with avatar:', updatedConv.avatar)
      setSelectedConversation(updatedConv)
    } else {
      setSelectedConversation(conversation)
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
        user.displayName || 'Provider',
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
    if (!message.trim() || !selectedConversation || !user?.uid) return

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
      user.displayName || 'Provider',
      user.photoURL || undefined,
      messageText
    ).catch(error => {
      console.error('[Provider Messages] Error sending message:', error)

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

    if (!selectedConversation || !user?.uid || selectedConversation.isNew) return

    updateTypingIndicator(selectedConversation.id as string, user.uid, true).catch(console.error)

    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current)
    }

    typingTimeoutRef.current = setTimeout(() => {
      updateTypingIndicator(selectedConversation.id as string, user.uid, false).catch(console.error)
    }, 3000)
  }

  const _formatMessageTime = (date: Date): string => {
    if (isToday(date)) {
      return format(date, 'h:mm a')
    } else if (isYesterday(date)) {
      return 'Yesterday'
    } else {
      return format(date, 'MMM d')
    }
  }

  if (loading) {
    return <LoadingSpinner message="Loading messages..." fullScreen />
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <Button
          variant="ghost"
          size="icon"
          onClick={() => router.push('/dashboard/provider/patients')}
        >
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div>
          <h1 className="text-2xl font-bold text-foreground">Messages</h1>
          <p className="text-muted-foreground">Communicate with your patients</p>
        </div>
        <div className="flex items-center gap-2">
          {connectionStatus === 'connected' && (
            <Badge variant="outline" className="bg-green-50 text-green-700 border-green-200">
              <Wifi className="h-3 w-3 mr-1" />
              Connected
            </Badge>
          )}
          {connectionStatus === 'reconnecting' && (
            <Badge variant="outline" className="bg-yellow-50 text-yellow-700 border-yellow-200">
              <Loader2 className="h-3 w-3 mr-1 animate-spin" />
              Reconnecting...
            </Badge>
          )}
          {connectionStatus === 'disconnected' && (
            <Badge variant="outline" className="bg-red-50 text-red-700 border-red-200">
              <WifiOff className="h-3 w-3 mr-1" />
              Offline
            </Badge>
          )}
        </div>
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
                placeholder="Search patients..."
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
                  No patients found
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
                        {patientStatus?.status === 'online'
                          ? 'Online'
                          : patientStatus?.status === 'away'
                            ? 'Away'
                            : patientStatus?.status === 'do_not_disturb'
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
                      onKeyDown={e => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault()
                          handleSendMessage()
                        }
                      }}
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
