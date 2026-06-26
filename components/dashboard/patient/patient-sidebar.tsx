'use client'

import type React from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useAuth } from '@/lib/auth/context'
import { cn } from '@/lib/utils'
import {
  Heart,
  LayoutDashboard,
  Search,
  Calendar,
  MessageSquare,
  // FileText,
  CreditCard,
  Settings,
  LogOut,
  Video,
  Clock,
} from 'lucide-react'

const navigation = [
  { name: 'Dashboard', href: '/dashboard/patient', icon: LayoutDashboard },
  { name: 'Find Providers', href: '/dashboard/patient/providers', icon: Search },
  { name: 'Appointments', href: '/dashboard/patient/appointments', icon: Calendar },
  { name: 'Sessions', href: '/dashboard/patient/sessions', icon: Clock },
  { name: 'Care Room', href: '/dashboard/patient/care-room', icon: Video },
  { name: 'Messages', href: '/dashboard/patient/messages', icon: MessageSquare },
  // { name: "Documents", href: "/dashboard/patient/documents", icon: FileText },
  { name: 'Billing', href: '/dashboard/patient/billing', icon: CreditCard },
]

const bottomNav = [{ name: 'Settings', href: '/dashboard/patient/settings', icon: Settings }]

export function PatientSidebar() {
  const pathname = usePathname()
  const _router = useRouter()
  const { signOut } = useAuth()

  const handleSignOut = async (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()

    // Clear localStorage first
    if (typeof window !== 'undefined') {
      localStorage.removeItem('userType')
      localStorage.removeItem('userUid')
      localStorage.removeItem('onboardingCompleted')
    }

    // Sign out from Firebase
    try {
      await signOut()
    } catch (error) {
      console.error('Sign out error:', error)
    }

    // Force a hard redirect to home page
    if (typeof window !== 'undefined') {
      window.location.href = '/'
    }
  }

  return (
    <>
      <aside className="hidden lg:fixed lg:inset-y-0 lg:flex lg:w-64 lg:flex-col">
        <div className="flex flex-1 flex-col bg-sidebar border-r border-sidebar-border">
          <Link
            href="/"
            className="flex h-16 items-center gap-2 px-6 border-b border-sidebar-border hover:bg-sidebar-accent transition-colors"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sidebar-primary">
              <Heart className="h-5 w-5 text-sidebar-primary-foreground" />
            </div>
            <span className="text-xl font-semibold text-sidebar-foreground">Jack Teletherapy</span>
          </Link>

          <nav className="flex-1 px-4 py-4 space-y-1">
            {navigation.map(item => {
              // Check if pathname matches exactly or starts with the href (for sub-routes)
              // Special handling for dashboard to avoid matching all routes
              const isActive =
                item.href === '/dashboard/patient'
                  ? pathname === item.href
                  : pathname === item.href || pathname.startsWith(item.href + '/')
              return (
                <Link
                  key={item.name}
                  href={item.href}
                  className={cn(
                    'flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors',
                    isActive
                      ? 'bg-sidebar-primary text-sidebar-primary-foreground'
                      : 'text-sidebar-foreground hover:bg-sidebar-accent'
                  )}
                >
                  <item.icon className="h-5 w-5" />
                  {item.name}
                </Link>
              )
            })}
          </nav>

          <div className="px-4 py-4 border-t border-sidebar-border space-y-1">
            {bottomNav.map(item => {
              const isActive = pathname === item.href
              return (
                <Link
                  key={item.name}
                  href={item.href}
                  className={cn(
                    'flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors',
                    isActive
                      ? 'bg-sidebar-primary text-sidebar-primary-foreground'
                      : 'text-sidebar-foreground hover:bg-sidebar-accent'
                  )}
                >
                  <item.icon className="h-5 w-5" />
                  {item.name}
                </Link>
              )
            })}
            <button
              onClick={handleSignOut}
              className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-destructive hover:bg-destructive/10 transition-colors w-full text-left"
            >
              <LogOut className="h-5 w-5" />
              Sign Out
            </button>
          </div>
        </div>
      </aside>
    </>
  )
}
