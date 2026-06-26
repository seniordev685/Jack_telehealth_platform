'use client'

import { useMemo, useState, useEffect } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Star, Calendar, DollarSign, Video, Loader2, Phone, MessageSquare } from 'lucide-react'
import Link from 'next/link'
import { calculateShadowClaim, formatCopay } from '@/lib/insurance/shadow-claim'
import { useProviderFilters } from '@/lib/contexts/provider-context'
import { fetchProviders, type Provider } from '@/lib/providers/data'
import { useAuth } from '@/lib/auth/context'

function getInitials(name: string): string {
  if (!name || name.trim().length === 0) return '?'

  const parts = name.trim().split(/\s+/)

  if (parts.length === 1) {
    return parts[0].substring(0, 2).toUpperCase()
  } else {
    return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase()
  }
}

/**
 * Parse availability string to a sortable timestamp
 * Formats from API: "Today, 3:00 PM", "Tomorrow, 10:00 AM", "Wed, Jan 15", "Jan 15", "Not available"
 */
function parseAvailabilityTime(availabilityStr: string): number {
  if (!availabilityStr) {
    return Date.now() + 365 * 24 * 60 * 60 * 1000 // 1 year in future (end of list)
  }

  const now = new Date()
  const lowerStr = availabilityStr.toLowerCase().trim()

  // Handle "Not available" first (lowest priority)
  if (lowerStr === 'not available' || lowerStr.includes('not available')) {
    return now.getTime() + 365 * 24 * 60 * 60 * 1000 // 1 year in future
  }

  // Handle "Today, HH:MM AM/PM" (highest priority)
  if (lowerStr.startsWith('today')) {
    const timeMatch = availabilityStr.match(/(\d+):(\d+)\s*(am|pm)/i)
    if (timeMatch) {
      const hours = parseInt(timeMatch[1], 10)
      const minutes = parseInt(timeMatch[2], 10)
      const isPM = timeMatch[3].toLowerCase() === 'pm'
      const hour24 = isPM && hours !== 12 ? hours + 12 : !isPM && hours === 12 ? 0 : hours

      const result = new Date(now)
      result.setHours(hour24, minutes, 0, 0)
      return result.getTime()
    }
    return now.getTime() // If no time, use current time
  }

  // Handle "Tomorrow, HH:MM AM/PM"
  if (lowerStr.startsWith('tomorrow')) {
    const timeMatch = availabilityStr.match(/(\d+):(\d+)\s*(am|pm)/i)
    const tomorrow = new Date(now)
    tomorrow.setDate(tomorrow.getDate() + 1)

    if (timeMatch) {
      const hours = parseInt(timeMatch[1], 10)
      const minutes = parseInt(timeMatch[2], 10)
      const isPM = timeMatch[3].toLowerCase() === 'pm'
      const hour24 = isPM && hours !== 12 ? hours + 12 : !isPM && hours === 12 ? 0 : hours

      tomorrow.setHours(hour24, minutes, 0, 0)
      return tomorrow.getTime()
    }

    tomorrow.setHours(9, 0, 0, 0) // Default to 9 AM
    return tomorrow.getTime()
  }

  // Handle "Day, Month Date" (e.g., "Wed, Jan 15" or "Thu, Jan 16")
  const dayMonthDateMatch = availabilityStr.match(
    /(mon|tue|wed|thu|fri|sat|sun),?\s+([a-z]+)\s+(\d+)/i
  )
  if (dayMonthDateMatch) {
    try {
      const month = dayMonthDateMatch[2]
      const day = parseInt(dayMonthDateMatch[3], 10)
      const year = now.getFullYear()
      const dateStr = `${month} ${day}, ${year}`
      const parsed = new Date(dateStr)

      // If the date is valid and in the future
      if (!isNaN(parsed.getTime())) {
        // If the parsed date is in the past, assume next year
        if (parsed.getTime() < now.getTime()) {
          parsed.setFullYear(year + 1)
        }
        parsed.setHours(9, 0, 0, 0) // Default to 9 AM
        return parsed.getTime()
      }
    } catch (_e) {
      // Fall through to heuristic
    }
  }

  // Handle "Month Date" without day of week (e.g., "Jan 15")
  const monthDateMatch = availabilityStr.match(/([a-z]+)\s+(\d+)/i)
  if (monthDateMatch) {
    try {
      const month = monthDateMatch[1]
      const day = parseInt(monthDateMatch[2], 10)
      const year = now.getFullYear()
      const dateStr = `${month} ${day}, ${year}`
      const parsed = new Date(dateStr)

      if (!isNaN(parsed.getTime())) {
        // If the date is in the past, assume next year
        if (parsed.getTime() < now.getTime()) {
          parsed.setFullYear(year + 1)
        }
        parsed.setHours(9, 0, 0, 0) // Default to 9 AM
        return parsed.getTime()
      }
    } catch (_e) {
      // Fall through to default
    }
  }

  // Default: treat as 30 days in future
  return now.getTime() + 30 * 24 * 60 * 60 * 1000
}

export function ProviderGrid() {
  const { filters } = useProviderFilters()
  const { user } = useAuth()
  const [allProviders, setAllProviders] = useState<Provider[]>([]) // Store ALL providers
  const [loading, setLoading] = useState(true)
  const [navigatingTo, setNavigatingTo] = useState<string | null>(null)
  const [patientInsurance, setPatientInsurance] = useState('aetna')
  const [patientTier, setPatientTier] = useState<'basic' | 'standard' | 'premium'>('basic')

  // Fetch patient insurance settings once on mount
  useEffect(() => {
    if (!user?.uid) return
    fetch(`/api/patient/settings?patientId=${encodeURIComponent(user.uid)}`)
      .then(res => (res.ok ? res.json() : null))
      .then(data => {
        if (data?.profile) {
          if (data.profile.primaryInsurance) setPatientInsurance(data.profile.primaryInsurance)
          if (data.profile.insuranceTier) setPatientTier(data.profile.insuranceTier)
        }
      })
      .catch(() => {})
  }, [user?.uid])

  // Fetch ALL providers ONCE on mount
  useEffect(() => {
    const fetchData = async () => {
      try {
        // Fetch without filters to get ALL providers
        const fetchedProviders = await fetchProviders({
          searchQuery: '',
          identity: [],
          specialty: [],
          insurance: [],
          sessionType: [],
        })
        setAllProviders(fetchedProviders)
      } catch (error) {
        console.error('Provider fetch failed:', error)
        setAllProviders([])
      } finally {
        setLoading(false)
      }
    }

    fetchData()
  }, []) // Only run once on mount

  // Filter locally - MUCH faster than fetching from DB every time!
  const filteredProviders = useMemo(() => {
    let filtered = [...allProviders]

    // Apply search query filter
    if (filters.searchQuery.trim()) {
      const query = filters.searchQuery.toLowerCase()
      filtered = filtered.filter(
        provider =>
          provider.name.toLowerCase().includes(query) ||
          provider.specialty.toLowerCase().includes(query) ||
          provider.credentials.toLowerCase().includes(query) ||
          provider.specialties.some(s => s.toLowerCase().includes(query))
      )
    }

    // Apply identity filters (AND logic - provider must match ALL selected identities)
    if (filters.identity.length > 0) {
      filtered = filtered.filter(provider => {
        const matches = filters.identity.every(identity => {
          const hasMatch = provider.identityBadges.some(
            badge =>
              badge.toLowerCase().replace(/\+$/, '') === identity.toLowerCase().replace(/\+$/, '')
          )
          return hasMatch
        })
        return matches
      })
    }

    // Apply specialty filters (AND logic - provider must match ALL selected specialties)
    if (filters.specialty.length > 0) {
      filtered = filtered.filter(provider => {
        const matches = filters.specialty.every(specialty => {
          const hasMatch = provider.specialties.some(
            ps => ps.toLowerCase() === specialty.toLowerCase()
          )
          return hasMatch
        })
        return matches
      })
    }

    // Apply insurance filters (AND logic - provider must accept ALL selected insurances)
    if (filters.insurance.length > 0) {
      filtered = filtered.filter(provider =>
        filters.insurance.every(insurance =>
          provider.insurances.some(pi => pi.toLowerCase() === insurance.toLowerCase())
        )
      )
    }

    // Apply session type filters (AND logic - provider must support ALL selected session types)
    if (filters.sessionType && filters.sessionType.length > 0) {
      filtered = filtered.filter(provider => {
        const prefs = provider.sessionPreferences
        return filters.sessionType!.every(type => {
          if (type === 'video') return prefs?.videoSessions
          if (type === 'voice') return prefs?.voiceSessions
          if (type === 'text') return prefs?.textSessions
          return false
        })
      })
    }

    // Sort by next available time (soonest first)
    const sorted = filtered.sort((a, b) => {
      const aTime = parseAvailabilityTime(a.nextAvailable)
      const bTime = parseAvailabilityTime(b.nextAvailable)
      const result = aTime - bTime

      return result
    })

    return sorted
  }, [allProviders, filters])

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
          <span className="ml-2 text-muted-foreground">Loading providers...</span>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          Showing <span className="font-medium text-foreground">{filteredProviders.length}</span>{' '}
          {filteredProviders.length === 1 ? 'provider' : 'providers'}
        </p>
      </div>

      {filteredProviders.length === 0 ? (
        <Card>
          <CardContent className="p-12 text-center">
            <p className="text-muted-foreground mb-2">No providers found</p>
            <p className="text-sm text-muted-foreground">Try adjusting your search or filters</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filteredProviders.map(provider => {
            const matchingInsurance =
              provider.insurances.find(
                ins =>
                  ins.toLowerCase() === patientInsurance.toLowerCase() ||
                  ins.toLowerCase().includes(patientInsurance.toLowerCase())
              ) ||
              provider.insurances[0] ||
              ''

            const copay = calculateShadowClaim(
              matchingInsurance.toLowerCase(),
              provider.baseRate,
              patientTier
            )
            const cost = formatCopay(copay)

            return (
              <Card
                key={provider.id}
                className="overflow-hidden hover:border-primary/50 transition-colors"
              >
                <CardContent className="p-6">
                  <div className="flex gap-4">
                    <Avatar className="h-16 w-16">
                      <AvatarImage src={provider.avatar || ''} alt={provider.name} />
                      <AvatarFallback>{getInitials(provider.name)}</AvatarFallback>
                    </Avatar>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between">
                        <div>
                          <h3 className="font-semibold text-foreground">{provider.name}</h3>
                          <p className="text-sm text-muted-foreground">{provider.credentials}</p>
                        </div>
                        <div className="flex items-center gap-1">
                          <Star className="h-4 w-4 fill-chart-4 text-chart-4" />
                          <span className="text-sm font-medium text-foreground">
                            {provider.rating}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            ({provider.reviews})
                          </span>
                        </div>
                      </div>
                      <p className="text-sm text-muted-foreground mt-1">{provider.specialty}</p>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5 mt-4">
                    {provider.identities.map(identity => (
                      <Badge key={identity} variant="secondary" className="text-xs">
                        {identity}
                      </Badge>
                    ))}
                  </div>

                  {provider.sessionPreferences && (
                    <div className="flex flex-wrap gap-1.5 mt-3">
                      {provider.sessionPreferences.videoSessions && (
                        <Badge variant="outline" className="text-xs gap-1">
                          <Video className="h-3 w-3" />
                          Video
                        </Badge>
                      )}
                      {provider.sessionPreferences.voiceSessions && (
                        <Badge variant="outline" className="text-xs gap-1">
                          <Phone className="h-3 w-3" />
                          Voice
                        </Badge>
                      )}
                      {provider.sessionPreferences.textSessions && (
                        <Badge variant="outline" className="text-xs gap-1">
                          <MessageSquare className="h-3 w-3" />
                          Text
                        </Badge>
                      )}
                    </div>
                  )}

                  <div className="flex items-center justify-between mt-4 pt-4 border-t border-border">
                    <div className="flex items-center gap-4">
                      <div className="flex items-center gap-1 text-sm">
                        <Calendar className="h-4 w-4 text-accent" />
                        <span className="text-muted-foreground">{provider.nextAvailable}</span>
                      </div>
                      <div className="flex items-center gap-1 text-sm">
                        <DollarSign className="h-4 w-4 text-primary" />
                        <span className="font-medium text-foreground">{cost}</span>
                        <span className="text-muted-foreground">co-pay</span>
                      </div>
                    </div>
                    <Button
                      size="sm"
                      asChild
                      disabled={navigatingTo === `book-${provider.id}`}
                      onClick={() => setNavigatingTo(`book-${provider.id}`)}
                    >
                      <Link href={`/dashboard/patient/providers/${provider.id}`}>
                        {navigatingTo === `book-${provider.id}` ? (
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        ) : (
                          <Video className="mr-2 h-4 w-4" />
                        )}
                        Book
                      </Link>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
