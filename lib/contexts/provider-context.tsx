'use client'

import { createContext, useContext, useState, ReactNode, useMemo } from 'react'

interface ProviderFilters {
  searchQuery: string
  identity: string[]
  specialty: string[]
  insurance: string[]
  sessionType?: string[]
}

interface ProviderContextType {
  filters: ProviderFilters
  setSearchQuery: (query: string) => void
  setIdentityFilters: (filters: string[]) => void
  setSpecialtyFilters: (filters: string[]) => void
  setInsuranceFilters: (filters: string[]) => void
  setSessionTypeFilters: (filters: string[]) => void
  clearAllFilters: () => void
}

const ProviderContext = createContext<ProviderContextType | undefined>(undefined)

export function ProviderProvider({ children }: { children: ReactNode }) {
  const [filters, setFilters] = useState<ProviderFilters>({
    searchQuery: '',
    identity: [],
    specialty: [],
    insurance: [],
    sessionType: [],
  })

  const setSearchQuery = (query: string) => {
    setFilters(prev => ({ ...prev, searchQuery: query }))
  }

  const setIdentityFilters = (identityFilters: string[]) => {
    setFilters(prev => ({ ...prev, identity: identityFilters }))
  }

  const setSpecialtyFilters = (specialtyFilters: string[]) => {
    setFilters(prev => ({ ...prev, specialty: specialtyFilters }))
  }

  const setInsuranceFilters = (insuranceFilters: string[]) => {
    setFilters(prev => ({ ...prev, insurance: insuranceFilters }))
  }

  const setSessionTypeFilters = (sessionTypeFilters: string[]) => {
    setFilters(prev => ({ ...prev, sessionType: sessionTypeFilters }))
  }

  const clearAllFilters = () => {
    setFilters({
      searchQuery: '',
      identity: [],
      specialty: [],
      insurance: [],
      sessionType: [],
    })
  }

  const value = useMemo(
    () => ({
      filters,
      setSearchQuery,
      setIdentityFilters,
      setSpecialtyFilters,
      setInsuranceFilters,
      setSessionTypeFilters,
      clearAllFilters,
    }),
    [filters]
  )

  return <ProviderContext.Provider value={value}>{children}</ProviderContext.Provider>
}

export function useProviderFilters() {
  const context = useContext(ProviderContext)
  if (!context) {
    throw new Error('useProviderFilters must be used within ProviderProvider')
  }
  return context
}
