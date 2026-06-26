'use client'

import { ProviderSearch } from '@/components/dashboard/patient/provider-search'
import { ProviderFilters } from '@/components/dashboard/patient/provider-filters'
import { ProviderGrid } from '@/components/dashboard/patient/provider-grid'
import { ProviderProvider } from '@/lib/contexts/provider-context'

export default function ProvidersPage() {
  return (
    <ProviderProvider>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Find a Provider</h1>
          <p className="text-muted-foreground">
            Search for providers who match your needs and identity preferences.
          </p>
        </div>

        <ProviderSearch />
        {/* Mobile: Filters button above grid */}
        <div className="lg:hidden">
          <ProviderFilters />
        </div>

        {/* Desktop: Sidebar layout with filters, Mobile: Grid only */}
        <div className="grid gap-6 lg:grid-cols-4">
          <div className="hidden lg:block lg:col-span-1">
            <ProviderFilters />
          </div>
          <div className="lg:col-span-3">
            <ProviderGrid />
          </div>
        </div>
      </div>
    </ProviderProvider>
  )
}
