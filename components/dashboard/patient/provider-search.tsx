'use client'

import { useState } from 'react'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Search } from 'lucide-react'
import { useProviderFilters } from '@/lib/contexts/provider-context'

export function ProviderSearch() {
  const { filters, setSearchQuery } = useProviderFilters()
  const [localSearch, setLocalSearch] = useState(filters.searchQuery)

  const handleSearch = () => {
    setSearchQuery(localSearch)
  }

  const handleKeyPress = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      handleSearch()
    }
  }

  return (
    <div className="flex flex-col sm:flex-row gap-3">
      <div className="relative flex-1">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder="Search by name, specialty, or condition..."
          className="pl-9"
          value={localSearch}
          onChange={e => setLocalSearch(e.target.value)}
          onKeyPress={handleKeyPress}
        />
      </div>
      <Button onClick={handleSearch}>
        <Search className="mr-2 h-4 w-4" />
        Search
      </Button>
    </div>
  )
}
