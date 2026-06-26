import { NextResponse } from 'next/server'
import { Pool } from 'pg'

interface Provider {
  id: number | string
  name: string
  credentials: string
  specialty: string
  specialties: string[]
  avatar: string
  rating: number
  reviews: number
  nextAvailable: string
  baseRate: number
  identities: string[]
  identityBadges: string[]
  insurances: string[]
  bio?: string
  calComUsername?: string
  sessionPreferences?: {
    videoSessions: boolean
    voiceSessions: boolean
    textSessions: boolean
    sessionRecording: boolean
  }
}

interface ProviderRow {
  provider_id: string
  display_name?: string | null
  credentials?: string | null
  specialties?: string | null
  identity_badges?: string | null
  insurance_providers?: string | null
  avatar_url?: string | null
  base_rate?: string | number | null
  bio?: string | null
  cal_com_username?: string | null
  video_sessions_enabled?: boolean | null
  voice_sessions_enabled?: boolean | null
  text_sessions_enabled?: boolean | null
  session_recording_enabled?: boolean | null
}

interface NextAvailableRow {
  provider_id: string
  scheduled_at: Date | string
}

let pool: Pool | null = null

function getPool() {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL
    if (!connectionString) {
      throw new Error('DATABASE_URL is not configured')
    }
    pool = new Pool({ connectionString })
  }
  return pool
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      const err = new Error(`TIMEOUT_${label}`)
      console.warn(`Providers DB query timeout after ${ms}ms: ${label}`)
      reject(err)
    }, ms)

    promise
      .then(value => {
        clearTimeout(timer)
        resolve(value)
      })
      .catch(err => {
        clearTimeout(timer)
        reject(err)
      })
  })
}

function formatNextAvailable(scheduledAt: Date | null): string {
  if (!scheduledAt) return 'Not available'

  const now = new Date()
  const diff = scheduledAt.getTime() - now.getTime()
  const diffHours = Math.floor(diff / (1000 * 60 * 60))
  const diffDays = Math.floor(diffHours / 24)

  if (diffDays === 0) {
    const hours = scheduledAt.getHours()
    const minutes = scheduledAt.getMinutes()
    const ampm = hours >= 12 ? 'PM' : 'AM'
    const displayHours = hours % 12 || 12
    const displayMinutes = minutes.toString().padStart(2, '0')
    return `Today, ${displayHours}:${displayMinutes} ${ampm}`
  } else if (diffDays === 1) {
    const hours = scheduledAt.getHours()
    const minutes = scheduledAt.getMinutes()
    const ampm = hours >= 12 ? 'PM' : 'AM'
    const displayHours = hours % 12 || 12
    const displayMinutes = minutes.toString().padStart(2, '0')
    return `Tomorrow, ${displayHours}:${displayMinutes} ${ampm}`
  } else if (diffDays < 7) {
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
    return `${days[scheduledAt.getDay()]}, ${scheduledAt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`
  } else {
    return scheduledAt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  }
}

export async function GET(request: Request) {
  const url = new URL(request.url)
  const searchQuery = url.searchParams.get('searchQuery') || undefined
  const identity = url.searchParams.get('identity')?.split(',').filter(Boolean) || undefined
  const specialty = url.searchParams.get('specialty')?.split(',').filter(Boolean) || undefined
  const insurance = url.searchParams.get('insurance')?.split(',').filter(Boolean) || undefined
  const sessionType = url.searchParams.get('sessionType')?.split(',').filter(Boolean) || undefined

  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL not configured - cannot fetch providers')
    return NextResponse.json(
      { providers: [], _error: 'DATABASE_URL not configured' },
      { status: 200 }
    )
  }

  try {
    const db = getPool()

    const queryParams: (string | number)[] = []
    let paramIndex = 1
    const filterConditions: string[] = []

    filterConditions.push(`u.is_active = TRUE`)
    filterConditions.push(`u.user_type = 'provider'`)
    filterConditions.push(`COALESCE(u.onboarding_completed, FALSE) = TRUE`)
    filterConditions.push(`u.display_name IS NOT NULL`)
    filterConditions.push(`LENGTH(TRIM(u.display_name)) > 0`)

    if (searchQuery?.trim()) {
      filterConditions.push(`(
        LOWER(u.display_name) LIKE $${paramIndex} OR
        LOWER(pp.credentials) LIKE $${paramIndex} OR
        EXISTS (
          SELECT 1 FROM provider_specialties ps2 
          WHERE ps2.provider_id = pp.provider_id 
          AND LOWER(ps2.specialty) LIKE $${paramIndex}
        )
      )`)
      queryParams.push(`%${searchQuery.toLowerCase()}%`)
      paramIndex++
    }

    if (identity && identity.length > 0) {
      const normalizedIdentity = identity.map(id => {
        const normalized = id.toLowerCase().trim()
        return normalized.replace(/\+$/, '')
      })
      const identityPlaceholders = normalizedIdentity.map((_, i) => `$${paramIndex + i}`).join(', ')
      filterConditions.push(`EXISTS (
        SELECT 1 FROM provider_identity_badges pib2 
        WHERE pib2.provider_id = pp.provider_id 
        AND LOWER(TRIM(REPLACE(pib2.badge_type, '+', ''))) IN (${identityPlaceholders})
      )`)
      queryParams.push(...normalizedIdentity)
      paramIndex += normalizedIdentity.length
    }

    if (specialty && specialty.length > 0) {
      const specialtyPlaceholders = specialty.map((_, i) => `$${paramIndex + i}`).join(', ')
      filterConditions.push(`EXISTS (
        SELECT 1 FROM provider_specialties ps3 
        WHERE ps3.provider_id = pp.provider_id 
        AND ps3.specialty IN (${specialtyPlaceholders})
      )`)
      queryParams.push(...specialty)
      paramIndex += specialty.length
    }

    if (insurance && insurance.length > 0) {
      const insurancePlaceholders = insurance.map((_, i) => `$${paramIndex + i}`).join(', ')
      filterConditions.push(`EXISTS (
        SELECT 1 FROM provider_insurance_panels pip2 
        WHERE pip2.provider_id = pp.provider_id 
        AND pip2.insurance_provider IN (${insurancePlaceholders})
        AND pip2.is_enabled = TRUE
      )`)
      queryParams.push(...insurance)
      paramIndex += insurance.length
    }

    if (sessionType && sessionType.length > 0) {
      const sessionTypeConditions: string[] = []
      sessionType.forEach(type => {
        if (type === 'video') {
          sessionTypeConditions.push(`pp.video_sessions_enabled = TRUE`)
        } else if (type === 'voice') {
          sessionTypeConditions.push(`pp.voice_sessions_enabled = TRUE`)
        } else if (type === 'text') {
          sessionTypeConditions.push(`pp.text_sessions_enabled = TRUE`)
        }
      })
      if (sessionTypeConditions.length > 0) {
        filterConditions.push(`(${sessionTypeConditions.join(' OR ')})`)
      }
    }

    const queryText = `
      SELECT
        pp.provider_id,
        u.display_name,
        u.avatar_url,
        pp.credentials,
        pp.bio,
        pp.base_rate,
        pp.cal_com_username,
        pp.video_sessions_enabled,
        pp.voice_sessions_enabled,
        pp.text_sessions_enabled,
        pp.session_recording_enabled,
        (
          SELECT string_agg(DISTINCT ps.specialty, ', ' ORDER BY ps.specialty)
          FROM provider_specialties ps 
          WHERE ps.provider_id = pp.provider_id
          LIMIT 10
        ) AS specialties,
        (
          SELECT string_agg(DISTINCT pib.badge_type, ', ' ORDER BY pib.badge_type)
          FROM provider_identity_badges pib 
          WHERE pib.provider_id = pp.provider_id
          LIMIT 10
        ) AS identity_badges,
        (
          SELECT string_agg(DISTINCT pip.insurance_provider, ', ' ORDER BY pip.insurance_provider)
          FROM provider_insurance_panels pip 
          WHERE pip.provider_id = pp.provider_id 
          AND pip.is_enabled = TRUE
          LIMIT 10
        ) AS insurance_providers
      FROM provider_profiles pp
      INNER JOIN users u ON pp.provider_id = u.uid
      WHERE ${filterConditions.join(' AND ')}
      ORDER BY u.display_name ASC
    `

    await db.query('SELECT 1')

    const providersResult = await withTimeout(
      db.query(queryText, queryParams),
      10000,
      'PROVIDERS_QUERY'
    )

    const providersRows = providersResult.rows as ProviderRow[]

    if (providersRows.length === 0) {
      return NextResponse.json({ providers: [] }, { status: 200 })
    }

    const providerIds = providersRows.map((row: ProviderRow) => row.provider_id)

    const nextAvailableQuery = `
      SELECT DISTINCT ON (provider_id)
        provider_id,
        scheduled_at
      FROM appointments
      WHERE provider_id = ANY($1)
        AND status IN ('booked', 'active')
        AND scheduled_at >= NOW()
      ORDER BY provider_id, scheduled_at ASC
    `

    let nextAvailableRows: NextAvailableRow[] = []
    try {
      const nextAvailableResult = await withTimeout(
        db.query(nextAvailableQuery, [providerIds]),
        3000,
        'NEXT_AVAILABLE_QUERY'
      )
      nextAvailableRows = nextAvailableResult.rows as NextAvailableRow[]
    } catch (error) {
      console.warn('Next available query failed, continuing without it:', error)
    }

    const nextAvailableMap = new Map<string, Date>()
    nextAvailableRows.forEach((row: NextAvailableRow) => {
      if (row.scheduled_at) {
        nextAvailableMap.set(row.provider_id, new Date(row.scheduled_at))
      }
    })

    const providers: Provider[] = providersRows.map((row: ProviderRow) => {
      const specialties = row.specialties
        ? row.specialties.split(', ').filter((s: string) => s.trim())
        : []

      const identityBadges = row.identity_badges
        ? row.identity_badges.split(', ').filter((b: string) => b.trim())
        : []

      const insuranceProviders = row.insurance_providers
        ? row.insurance_providers.split(', ').filter((i: string) => i.trim())
        : []

      const identityLabels: Record<string, string> = {
        bipoc: 'BIPOC',
        lgbtq: 'LGBTQ+',
        christian: 'Christian',
        muslim: 'Muslim',
        jewish: 'Jewish',
        veteran: 'Veteran-Friendly',
      }

      const insuranceLabels: Record<string, string> = {
        aetna: 'Aetna',
        bcbs: 'Blue Cross Blue Shield',
        cigna: 'Cigna',
        united: 'United Healthcare',
        humana: 'Humana',
        kaiser: 'Kaiser Permanente',
      }

      const identities = identityBadges.map((badge: string) => identityLabels[badge] || badge)
      const insurances = insuranceProviders.map((ins: string) => insuranceLabels[ins] || ins)

      const rating = 4.8
      const reviews = 100

      return {
        id: row.provider_id,
        name: row.display_name || 'Provider',
        credentials: row.credentials || '',
        specialty: specialties.length > 0 ? specialties.join(', ') : 'General',
        specialties: specialties,
        avatar: row.avatar_url || '',
        rating,
        reviews,
        nextAvailable: formatNextAvailable(nextAvailableMap.get(row.provider_id) || null),
        baseRate: Number(row.base_rate || 0),
        identities,
        identityBadges,
        insurances,
        bio: row.bio || undefined,
        calComUsername: row.cal_com_username || undefined,
        sessionPreferences: {
          videoSessions: row.video_sessions_enabled !== false,
          voiceSessions: row.voice_sessions_enabled !== false,
          textSessions: row.text_sessions_enabled || false,
          sessionRecording: row.session_recording_enabled || false,
        },
      }
    })

    return NextResponse.json({ providers }, { status: 200 })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    if (error instanceof Error && error.message.startsWith('TIMEOUT_')) {
      console.error('Providers DB query timed out after 5s:', error.message)
    } else {
      const pgError = error as { code?: string; detail?: string; hint?: string; stack?: string }
      console.error('Error loading providers from PostgreSQL:', {
        message: err.message,
        code: pgError?.code,
        detail: pgError?.detail,
        hint: pgError?.hint,
        stack: pgError?.stack,
      })
    }

    console.error('Database error - returning empty providers array')
    return NextResponse.json(
      {
        providers: [],
        _error: err.message || 'Database connection failed',
      },
      { status: 200 }
    )
  }
}
