/**
 * Appointment State Machine
 * booked → active → needs_note → completed
 */

export type AppointmentStatus = 'booked' | 'active' | 'needs_note' | 'completed' | 'cancelled'

export interface Appointment {
  id: string
  patientId: string
  providerId: string
  scheduledAt: Date
  duration: number // in minutes
  status: AppointmentStatus
  paymentStatus?: string // 'unpaid' | 'paid' | 'refunded'
  createdAt: Date
  updatedAt: Date
  startedAt?: Date
  endedAt?: Date
  noteId?: string
  roomId?: string
  holdExpiresAt?: Date
}

/**
 * Transition appointment to active status
 */
export function activateAppointment(appointment: Appointment): Appointment {
  if (appointment.status !== 'booked') {
    throw new Error(`Cannot activate appointment in ${appointment.status} status`)
  }

  return {
    ...appointment,
    status: 'active',
    startedAt: new Date(),
    updatedAt: new Date(),
  }
}

/**
 * Transition appointment to needs_note status
 */
export function markAppointmentNeedsNote(appointment: Appointment): Appointment {
  if (appointment.status !== 'active') {
    throw new Error(`Cannot mark appointment as needs_note from ${appointment.status} status`)
  }

  return {
    ...appointment,
    status: 'needs_note',
    endedAt: new Date(),
    updatedAt: new Date(),
  }
}

/**
 * Complete appointment (after note is signed)
 */
export function completeAppointment(appointment: Appointment, noteId: string): Appointment {
  if (appointment.status !== 'needs_note') {
    throw new Error(`Cannot complete appointment from ${appointment.status} status`)
  }

  return {
    ...appointment,
    status: 'completed',
    noteId,
    updatedAt: new Date(),
  }
}

/**
 * Check if appointment hold has expired
 */
export function isHoldExpired(appointment: Appointment): boolean {
  if (!appointment.holdExpiresAt) {
    return false
  }
  return new Date() > appointment.holdExpiresAt
}

/**
 * Create appointment hold with 10-minute expiration
 */
export function createAppointmentHold(appointment: Appointment): Appointment {
  const expiresAt = new Date()
  expiresAt.setMinutes(expiresAt.getMinutes() + 10)

  return {
    ...appointment,
    holdExpiresAt: expiresAt,
    updatedAt: new Date(),
  }
}

/**
 * Check if appointment can be joined
 * - Payment must be completed (paymentStatus === 'paid')
 * - Can join only at or after the scheduled start time
 * - Can join until session expires (schedule_at + duration_minutes)
 * - Status must be "booked" or "active"
 */
export function canJoinAppointment(appointment: Appointment): boolean {
  // Payment must be completed before joining
  if (appointment.paymentStatus && appointment.paymentStatus !== 'paid') {
    return false
  }

  // Session already ended — never show join button
  if (appointment.endedAt) {
    return false
  }

  const now = new Date()
  const scheduledTime = new Date(appointment.scheduledAt)
  const sessionExpiry = new Date(scheduledTime.getTime() + appointment.duration * 60 * 1000)

  // Can join if:
  // 1. Current time is at or after the scheduled start time and before session expiry
  // 2. Status is booked or active
  const isWithinJoinWindow = now >= scheduledTime && now <= sessionExpiry
  const hasValidStatus =
    appointment.status === 'booked' ||
    appointment.status === 'active' ||
    appointment.status === ('in-progress' as AppointmentStatus) ||
    appointment.status === ('in_progress' as AppointmentStatus) ||
    appointment.status === ('upcoming' as AppointmentStatus)

  return isWithinJoinWindow && hasValidStatus
}

/**
 * Check if appointment is currently active (between start time and session expiry)
 */
export function isAppointmentActive(appointment: Appointment): boolean {
  const now = new Date()
  const scheduledTime = new Date(appointment.scheduledAt)
  const sessionExpiry = new Date(scheduledTime.getTime() + appointment.duration * 60 * 1000)

  return now >= scheduledTime && now <= sessionExpiry
}

/**
 * Check if appointment has ended (past session expiry time: schedule_at + duration_minutes)
 */
export function hasAppointmentEnded(appointment: Appointment): boolean {
  const now = new Date()
  const scheduledTime = new Date(appointment.scheduledAt)
  const sessionExpiry = new Date(scheduledTime.getTime() + appointment.duration * 60 * 1000)

  return now > sessionExpiry
}
