/**
 * Provider Data Management
 *
 * This file contains provider data and functions to fetch providers from the API.
 * Falls back to mock data if the API is not available.
 */

export interface Provider {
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

// Mock provider data - matches the design
export const mockProviders: Provider[] = [
  {
    id: 1,
    name: 'Dr. Sarah Chen',
    credentials: 'PhD, LMFT',
    specialty: 'Anxiety, Depression, Life Transitions',
    specialties: ['anxiety', 'depression'],
    avatar: '/asian-therapist-professional.png',
    rating: 4.9,
    reviews: 124,
    nextAvailable: 'Today, 3:00 PM',
    baseRate: 180,
    identities: ['LGBTQ+', 'Asian'],
    identityBadges: ['lgbtq', 'bipoc'],
    insurances: ['Aetna', 'Cigna'],
    bio: 'Dr. Sarah Chen is a licensed clinical psychologist with over 10 years of experience specializing in anxiety, depression, and trauma-informed care. She takes a collaborative, evidence-based approach to therapy, integrating CBT, DBT, and mindfulness techniques. Dr. Chen is passionate about providing culturally-competent care and creating a safe, affirming space for all clients.',
    calComUsername: 'drsarahchen',
  },
  {
    id: 2,
    name: 'Dr. Marcus Williams',
    credentials: 'PsyD',
    specialty: "Trauma, PTSD, Men's Issues",
    specialties: ['trauma', 'depression'],
    avatar: '/black-man-therapist-professional.jpg',
    rating: 4.8,
    reviews: 89,
    nextAvailable: 'Tomorrow, 10:00 AM',
    baseRate: 175,
    identities: ['BIPOC', 'Veteran-Friendly'],
    identityBadges: ['bipoc', 'veteran'],
    insurances: ['BCBS', 'United'],
    bio: "Dr. Marcus Williams is a licensed psychologist specializing in trauma recovery, PTSD treatment, and men's mental health. With over 15 years of experience, he uses evidence-based approaches including EMDR, Cognitive Processing Therapy, and trauma-informed care. Dr. Williams is a veteran himself and understands the unique challenges facing military personnel and veterans.",
    calComUsername: 'drmarcuswilliams',
  },
  {
    id: 3,
    name: 'Dr. Elena Rodriguez',
    credentials: 'PhD, LPC',
    specialty: 'Relationships, Couples, Family',
    specialties: ['relationships'],
    avatar: '/latina-woman-therapist-professional.jpg',
    rating: 4.9,
    reviews: 156,
    nextAvailable: 'Wed, Jan 15',
    baseRate: 170,
    identities: ['Latina', 'Christian'],
    identityBadges: ['bipoc', 'christian'],
    insurances: ['Kaiser', 'Aetna'],
    bio: 'Dr. Elena Rodriguez is a licensed professional counselor specializing in relationship therapy, couples counseling, and family systems. She brings over 12 years of experience helping couples and families navigate communication challenges, conflict resolution, and building stronger connections. Her approach integrates Gottman Method, Emotionally Focused Therapy, and family systems theory.',
    calComUsername: 'drelenarodriguez',
  },
  {
    id: 4,
    name: 'Dr. David Kim',
    credentials: 'MD, Psychiatrist',
    specialty: 'Medication Management, Anxiety',
    specialties: ['anxiety'],
    avatar: '/asian-man-doctor-professional.jpg',
    rating: 4.7,
    reviews: 203,
    nextAvailable: 'Thu, Jan 16',
    baseRate: 185,
    identities: ['LGBTQ+ Affirming'],
    identityBadges: ['lgbtq'],
    insurances: ['Cigna', 'BCBS'],
    bio: 'Dr. David Kim is a board-certified psychiatrist specializing in medication management for anxiety disorders, depression, and mood disorders. He combines psychiatric medication with supportive therapy, taking a holistic approach to mental health. Dr. Kim is LGBTQ+ affirming and committed to providing inclusive, culturally-sensitive care.',
    calComUsername: 'drdavidkim',
  },
  {
    id: 5,
    name: 'Dr. Aisha Johnson',
    credentials: 'PhD, LCSW',
    specialty: 'Grief, Loss, Spiritual Wellness',
    specialties: ['grief'],
    avatar: '/black-woman-therapist-professional.jpg',
    rating: 5.0,
    reviews: 67,
    nextAvailable: 'Today, 5:00 PM',
    baseRate: 165,
    identities: ['BIPOC', 'Muslim'],
    identityBadges: ['bipoc', 'muslim'],
    insurances: ['Aetna', 'United'],
    bio: "Dr. Aisha Johnson is a licensed clinical social worker specializing in grief counseling, loss, and spiritual wellness. With over 10 years of experience, she helps clients navigate life transitions, loss, and find meaning in difficult times. Dr. Johnson integrates faith-based approaches with evidence-based therapies, respecting each client's spiritual journey.",
    calComUsername: 'draishajohnson',
  },
  {
    id: 6,
    name: 'Dr. Michael Foster',
    credentials: 'PsyD',
    specialty: 'Addiction, Recovery, Mindfulness',
    specialties: ['addiction'],
    avatar: '/white-man-therapist-professional.jpg',
    rating: 4.8,
    reviews: 112,
    nextAvailable: 'Fri, Jan 17',
    baseRate: 190,
    identities: ['Veteran', 'Christian'],
    identityBadges: ['veteran', 'christian'],
    insurances: ['BCBS', 'Kaiser'],
    bio: 'Dr. Michael Foster is a licensed psychologist specializing in addiction treatment, recovery support, and mindfulness-based interventions. As a veteran, he brings unique insight into trauma and addiction. Dr. Foster uses evidence-based approaches including Motivational Interviewing, CBT, and mindfulness practices to support clients in their recovery journey.',
    calComUsername: 'drmichaelfoster',
  },
]

/**
 * Fetch providers from the API
 * Returns empty array if API fails or no providers found (no mock data)
 */
export async function fetchProviders(filters?: {
  searchQuery?: string
  identity?: string[]
  specialty?: string[]
  insurance?: string[]
  sessionType?: string[]
}): Promise<Provider[]> {
  // Build query parameters
  const params = new URLSearchParams()
  if (filters?.searchQuery) {
    params.append('searchQuery', filters.searchQuery)
  }
  if (filters?.identity && filters.identity.length > 0) {
    params.append('identity', filters.identity.join(','))
  }
  if (filters?.specialty && filters.specialty.length > 0) {
    params.append('specialty', filters.specialty.join(','))
  }
  if (filters?.insurance && filters.insurance.length > 0) {
    params.append('insurance', filters.insurance.join(','))
  }
  if (filters?.sessionType && filters.sessionType.length > 0) {
    params.append('sessionType', filters.sessionType.join(','))
  }

  try {
    const response = await fetch(`/api/providers?${params.toString()}`, {
      credentials: 'include',
    })

    if (!response.ok) {
      console.error(`Provider API returned ${response.status}`)
      return []
    }

    const data = await response.json()
    const providers = data.providers || []

    // Return providers from database (even if empty)
    return providers
  } catch (error) {
    // On error, return empty array (no mock data)
    console.error('Provider API fetch failed:', error)
    return []
  }
}

/**
 * Filter providers based on search and filter criteria
 */
function _filterProviders(
  providers: Provider[],
  filters?: {
    searchQuery?: string
    identity?: string[]
    specialty?: string[]
    insurance?: string[]
  }
): Provider[] {
  if (!filters) return providers

  let filtered = [...providers]

  // Search filter
  if (filters.searchQuery?.trim()) {
    const query = filters.searchQuery.toLowerCase()
    filtered = filtered.filter(
      provider =>
        provider.name.toLowerCase().includes(query) ||
        provider.specialty.toLowerCase().includes(query) ||
        provider.credentials.toLowerCase().includes(query) ||
        provider.specialties.some(s => s.toLowerCase().includes(query))
    )
  }

  // Identity filter
  if (filters.identity && filters.identity.length > 0) {
    filtered = filtered.filter(provider =>
      filters.identity!.some(filterId => provider.identityBadges.includes(filterId))
    )
  }

  // Specialty filter
  if (filters.specialty && filters.specialty.length > 0) {
    filtered = filtered.filter(provider =>
      filters.specialty!.some(filterId => provider.specialties.includes(filterId))
    )
  }

  // Insurance filter
  if (filters.insurance && filters.insurance.length > 0) {
    filtered = filtered.filter(provider =>
      filters.insurance!.some(filterId =>
        provider.insurances.some(ins => ins.toLowerCase().includes(filterId.toLowerCase()))
      )
    )
  }

  return filtered
}

/**
 * Get a single provider by ID
 */
export async function getProviderById(id: string | number): Promise<Provider | null> {
  // First check mock data
  const mockProvider = mockProviders.find(p => p.id.toString() === id.toString())
  if (mockProvider) {
    return mockProvider
  }

  // Try API
  try {
    const response = await fetch(`/api/providers/${encodeURIComponent(id.toString())}`, {
      credentials: 'include',
    })

    if (!response.ok) {
      return null
    }

    const data = await response.json()
    const provider = data.provider

    if (provider) {
      return provider
    }

    // If API returns null, fall back to mock data
    return mockProvider || null
  } catch (error) {
    console.error('Error fetching provider:', error)
    // Fall back to mock data
    return mockProvider || null
  }
}
