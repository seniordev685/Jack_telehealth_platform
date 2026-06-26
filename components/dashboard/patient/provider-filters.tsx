'use client'

import { useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { Video, Phone, MessageSquare, Filter } from 'lucide-react'
import { useProviderFilters } from '@/lib/contexts/provider-context'

const identityFilters = [
  { id: 'lgbtq+ affirming', label: 'LGBTQ+ Affirming' },
  { id: 'bipoc provider', label: 'BIPOC Provider' },
  { id: 'christian therapist', label: 'Christian Therapist' },
  { id: 'spanish speaking', label: 'Spanish Speaking' },
  { id: 'veterans specialist', label: 'Veterans Specialist' },
  { id: "women's issues", label: "Women's Issues" },
  { id: "men's issues", label: "Men's Issues" },
  { id: 'culturally sensitive', label: 'Culturally Sensitive' },
]

const specialtyFilters = [
  { id: 'anxiety', label: 'Anxiety' },
  { id: 'depression', label: 'Depression' },
  { id: 'trauma & ptsd', label: 'Trauma & PTSD' },
  { id: 'relationship issues', label: 'Relationship Issues' },
  { id: 'grief & loss', label: 'Grief & Loss' },
  { id: 'lgbtq+ issues', label: 'LGBTQ+ Issues' },
  { id: 'work stress', label: 'Work Stress' },
  { id: 'family therapy', label: 'Family Therapy' },
  { id: 'addiction', label: 'Addiction' },
  { id: 'eating disorders', label: 'Eating Disorders' },
  { id: 'ocd', label: 'OCD' },
  { id: 'bipolar disorder', label: 'Bipolar Disorder' },
  { id: 'personality disorders', label: 'Personality Disorders' },
  { id: 'self-esteem', label: 'Self-Esteem' },
]

const insuranceFilters = [
  { id: 'aetna', label: 'Aetna' },
  { id: 'bcbs', label: 'Blue Cross Blue Shield' },
  { id: 'cigna', label: 'Cigna' },
  { id: 'united', label: 'United Healthcare' },
  { id: 'kaiser', label: 'Kaiser Permanente' },
]

const sessionTypeFilters = [
  { id: 'video', label: 'Video Sessions' },
  { id: 'voice', label: 'Voice-Only Sessions' },
  { id: 'text', label: 'Text-Based Sessions' },
]

export function ProviderFilters() {
  const {
    filters,
    setIdentityFilters,
    setSpecialtyFilters,
    setInsuranceFilters,
    setSessionTypeFilters,
    clearAllFilters,
  } = useProviderFilters()

  const toggleFilter = (id: string, selected: string[], setSelected: (value: string[]) => void) => {
    if (selected.includes(id)) {
      setSelected(selected.filter(item => item !== id))
    } else {
      setSelected([...selected, id])
    }
  }

  const hasActiveFilters =
    filters.identity.length > 0 ||
    filters.specialty.length > 0 ||
    filters.insurance.length > 0 ||
    (filters.sessionType && filters.sessionType.length > 0)

  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false)

  const FiltersContent = () => (
    <div className="space-y-6 px-1">
      <div>
        <Label className="text-sm font-medium text-foreground">Identity</Label>
        <div className="mt-3 space-y-3">
          {identityFilters.map(filter => (
            <div key={filter.id} className="flex items-center space-x-3">
              <Checkbox
                id={filter.id}
                checked={filters.identity.includes(filter.id)}
                onCheckedChange={() =>
                  toggleFilter(filter.id, filters.identity, setIdentityFilters)
                }
              />
              <label htmlFor={filter.id} className="text-sm text-muted-foreground cursor-pointer">
                {filter.label}
              </label>
            </div>
          ))}
        </div>
      </div>

      <Separator />

      <div>
        <Label className="text-sm font-medium text-foreground">Specialty</Label>
        <div className="mt-3 space-y-3">
          {specialtyFilters.map(filter => (
            <div key={filter.id} className="flex items-center space-x-3">
              <Checkbox
                id={filter.id}
                checked={filters.specialty.includes(filter.id)}
                onCheckedChange={() =>
                  toggleFilter(filter.id, filters.specialty, setSpecialtyFilters)
                }
              />
              <label htmlFor={filter.id} className="text-sm text-muted-foreground cursor-pointer">
                {filter.label}
              </label>
            </div>
          ))}
        </div>
      </div>

      <Separator />

      <div>
        <Label className="text-sm font-medium text-foreground">Insurance</Label>
        <div className="mt-3 space-y-3">
          {insuranceFilters.map(filter => (
            <div key={filter.id} className="flex items-center space-x-3">
              <Checkbox
                id={filter.id}
                checked={filters.insurance.includes(filter.id)}
                onCheckedChange={() =>
                  toggleFilter(filter.id, filters.insurance, setInsuranceFilters)
                }
              />
              <label htmlFor={filter.id} className="text-sm text-muted-foreground cursor-pointer">
                {filter.label}
              </label>
            </div>
          ))}
        </div>
      </div>

      <Separator />

      <div>
        <Label className="text-sm font-medium text-foreground">Session Type</Label>
        <div className="mt-3 space-y-3">
          {sessionTypeFilters.map(filter => (
            <div key={filter.id} className="flex items-center space-x-3">
              <Checkbox
                id={filter.id}
                checked={filters.sessionType?.includes(filter.id) || false}
                onCheckedChange={() =>
                  toggleFilter(filter.id, filters.sessionType || [], setSessionTypeFilters)
                }
              />
              <label
                htmlFor={filter.id}
                className="text-sm text-muted-foreground cursor-pointer flex items-center gap-1.5"
              >
                {filter.id === 'video' && <Video className="h-3 w-3" />}
                {filter.id === 'voice' && <Phone className="h-3 w-3" />}
                {filter.id === 'text' && <MessageSquare className="h-3 w-3" />}
                {filter.label}
              </label>
            </div>
          ))}
        </div>
      </div>
    </div>
  )

  return (
    <>
      {/* Mobile: Sheet/Drawer */}
      <Sheet open={mobileFiltersOpen} onOpenChange={setMobileFiltersOpen}>
        <SheetTrigger asChild className="lg:hidden">
          <Button variant="outline" className="w-full justify-between">
            <div className="flex items-center gap-2">
              <Filter className="h-4 w-4" />
              <span>Filters</span>
              {hasActiveFilters && (
                <span className="ml-2 rounded-full bg-primary text-primary-foreground text-xs px-2 py-0.5">
                  {filters.identity.length +
                    filters.specialty.length +
                    filters.insurance.length +
                    (filters.sessionType?.length || 0)}
                </span>
              )}
            </div>
            <Filter className="h-4 w-4" />
          </Button>
        </SheetTrigger>
        <SheetContent side="left" className="w-[300px] sm:w-[400px] overflow-y-auto p-0">
          <SheetHeader className="px-6 pt-6 pb-4 border-b">
            <div className="flex items-center justify-between pr-8">
              <SheetTitle className="text-lg">Filters</SheetTitle>
              {hasActiveFilters && (
                <Button variant="ghost" size="sm" onClick={clearAllFilters} className="h-8">
                  Clear all
                </Button>
              )}
            </div>
          </SheetHeader>
          <div className="px-6 py-6 overflow-y-auto">
            <FiltersContent />
          </div>
        </SheetContent>
      </Sheet>

      {/* Desktop: Always visible sidebar */}
      <Card className="sticky top-24 hidden lg:block">
        <CardHeader className="flex flex-row items-center justify-between py-4">
          <CardTitle className="text-lg text-foreground">Filters</CardTitle>
          {hasActiveFilters && (
            <Button variant="ghost" size="sm" onClick={clearAllFilters}>
              Clear all
            </Button>
          )}
        </CardHeader>
        <CardContent>
          <FiltersContent />
        </CardContent>
      </Card>
    </>
  )
}
