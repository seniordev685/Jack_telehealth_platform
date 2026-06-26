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
  introductionVideoUrl?: string
  sessionPreferences?: {
    videoSessions: boolean
    voiceSessions: boolean
    textSessions: boolean
    sessionRecording: boolean
  }
}

interface ProviderRow {
  provider_id: string | number
  display_name?: string | null
  credentials?: string | null
  specialties?: string | null
  identity_badges?: string | null
  insurance_providers?: string | null
  avatar_url?: string | null
  base_rate?: string | number | null
  bio?: string | null
  cal_com_username?: string | null
  introduction_video_url?: string | null
  video_sessions_enabled?: boolean | null
  voice_sessions_enabled?: boolean | null
  text_sessions_enabled?: boolean | null
  session_recording_enabled?: boolean | null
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
      console.debug(`DB query timeout after ${ms}ms: ${label}`) // Changed from warn to debug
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

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await Promise.resolve(params)

  if (!id) {
    return NextResponse.json({ error: 'Provider ID is required' }, { status: 400 })
  }

  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL not configured - cannot fetch provider')
    return NextResponse.json(
      { provider: null, _error: 'DATABASE_URL not configured' },
      { status: 200 }
    )
  }

  try {
    const db = getPool()

    await db.query('SELECT 1')

    const columnCheck = await db.query(`
      SELECT column_name 
      FROM information_schema.columns 
      WHERE table_name = 'provider_profiles' 
      AND column_name = 'introduction_video_url'
    `)
    const hasIntroductionVideo = columnCheck.rows.length > 0

    const introductionVideoSelect = hasIntroductionVideo
      ? "COALESCE(pp.introduction_video_url, '') AS introduction_video_url,"
      : "'' AS introduction_video_url,"

    const providerQuery = `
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
        ${introductionVideoSelect}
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
      WHERE pp.provider_id = $1
        AND u.is_active = TRUE
        AND u.user_type = 'provider'
        AND COALESCE(u.onboarding_completed, FALSE) = TRUE
        AND u.display_name IS NOT NULL
        AND LENGTH(TRIM(u.display_name)) > 0
    `

    const providerResult = await withTimeout(
      db.query(providerQuery, [id]),
      10000,
      'PROVIDER_BY_ID_QUERY'
    )

    if (providerResult.rows.length === 0) {
      return NextResponse.json({ provider: null }, { status: 200 })
    }

    const row = providerResult.rows[0] as ProviderRow

    let nextAvailable: Date | null = null
    try {
      const nextAvailableQuery = `
        SELECT scheduled_at
        FROM appointments
        WHERE provider_id = $1
          AND status IN ('booked', 'active')
          AND scheduled_at >= NOW()
        ORDER BY scheduled_at ASC
        LIMIT 1
      `
      const nextAvailableResult = await withTimeout(
        db.query(nextAvailableQuery, [id]),
        3000, // Increased from 300ms to 3000ms (3 seconds)
        'NEXT_AVAILABLE_QUERY'
      )
      if (nextAvailableResult.rows.length > 0) {
        nextAvailable = new Date(nextAvailableResult.rows[0].scheduled_at)
      }
    } catch (_error) {
      // Silently fail - next available is not critical
      // Just leave nextAvailable as null
    }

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

    const provider: Provider = {
      id: row.provider_id,
      name: row.display_name || 'Provider',
      credentials: row.credentials || '',
      specialty: specialties.length > 0 ? specialties.join(', ') : 'General',
      specialties: specialties,
      avatar: row.avatar_url || '',
      rating,
      reviews,
      nextAvailable: formatNextAvailable(nextAvailable),
      baseRate: Number(row.base_rate || 0),
      identities,
      identityBadges,
      insurances,
      bio: row.bio || undefined,
      calComUsername: row.cal_com_username || undefined,
      introductionVideoUrl: row.introduction_video_url || undefined,
      sessionPreferences: {
        videoSessions: row.video_sessions_enabled !== false,
        voiceSessions: row.voice_sessions_enabled !== false,
        textSessions: row.text_sessions_enabled || false,
        sessionRecording: row.session_recording_enabled || false,
      },
    }

    return NextResponse.json({ provider }, { status: 200 })
  } catch (error: unknown) {
    const err = error instanceof Error ? error : { message: 'Unknown error' }
    if (error instanceof Error && error.message.startsWith('TIMEOUT_')) {
      console.error('Provider by ID DB query timed out after 10s:', error.message)
    } else {
      const pgError = error as { code?: string; detail?: string; hint?: string }
      console.error('Error loading provider by ID from PostgreSQL:', {
        message: err.message,
        code: pgError?.code,
        detail: pgError?.detail,
        hint: pgError?.hint,
        stack: err instanceof Error ? err.stack : undefined,
      })
    }

    return NextResponse.json(
      {
        provider: null,
        _error: err?.message || 'Database connection failed',
      },
      { status: 200 }
    )
  }
}
