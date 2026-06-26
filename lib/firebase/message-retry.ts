/**
 * Message Retry Utility
 * Handles retrying failed message sends with exponential backoff
 */

export interface QueuedMessage {
  id: string
  conversationId: string
  senderId: string
  senderName: string
  senderAvatar?: string
  text: string
  attachments?: unknown[]
  timestamp: Date
  retryCount: number
  lastRetryAt?: Date
}

const MAX_RETRIES = 3
const INITIAL_RETRY_DELAY = 1000 // 1 second
const MAX_RETRY_DELAY = 30000 // 30 seconds

/**
 * Calculate exponential backoff delay
 */
export function calculateRetryDelay(retryCount: number): number {
  const delay = Math.min(INITIAL_RETRY_DELAY * Math.pow(2, retryCount), MAX_RETRY_DELAY)
  // Add jitter to prevent thundering herd
  const jitter = Math.random() * 0.3 * delay
  return Math.floor(delay + jitter)
}

/**
 * Check if message should be retried
 */
export function shouldRetry(retryCount: number): boolean {
  return retryCount < MAX_RETRIES
}

/**
 * Get next retry delay for a message
 */
export function getNextRetryDelay(retryCount: number): number {
  if (!shouldRetry(retryCount)) {
    return -1 // Don't retry
  }
  return calculateRetryDelay(retryCount)
}
