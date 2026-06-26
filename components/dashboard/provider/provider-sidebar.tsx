'use client'

import type React from 'react'
import { useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useAuth } from '@/lib/auth/context'
import { cn } from '@/lib/utils'
import {
  Heart,
  LayoutDashboard,
  Calendar,
  Users,
  Video,
  FileText,
  DollarSign,
  Settings,
  LogOut,
  Bell,
  MessageSquare,
  ClipboardList,
} from 'lucide-react'

const navigation = [
  { name: 'Dashboard', href: '/dashboard/provider', icon: LayoutDashboard },
  { name: 'Schedule', href: '/dashboard/provider/schedule', icon: Calendar },
  { name: 'Patients', href: '/dashboard/provider/patients', icon: Users },
  { name: 'Messages', href: '/dashboard/provider/messages', icon: MessageSquare },
  { name: 'Sessions', href: '/dashboard/provider/sessions', icon: Video },
  { name: 'Notes', href: '/dashboard/provider/notes', icon: FileText },
  {
    name: 'Treatment Planning',
    href: '/dashboard/provider/treatment-planning',
    icon: ClipboardList,
  },
  { name: 'Earnings', href: '/dashboard/provider/earnings', icon: DollarSign },
  { name: 'Notifications', href: '/dashboard/provider/notifications', icon: Bell },
]

const bottomNav = [{ name: 'Settings', href: '/dashboard/provider/settings', icon: Settings }]

export function ProviderSidebar() {
  const pathname = usePathname()
  const _router = useRouter()
  const { signOut } = useAuth()
  const [_open, _setOpen] = useState(false)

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

  // Sidebar content component (reused for desktop and mobile)
  const SidebarContent = ({ onLinkClick }: { onLinkClick?: () => void }) => (
    <div className="flex flex-1 flex-col bg-sidebar border-r border-sidebar-border">
      <Link
        href="/"
        className="flex h-16 items-center gap-2 px-6 border-b border-sidebar-border hover:bg-sidebar-accent transition-colors"
        onClick={onLinkClick}
      >
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sidebar-primary">
          <Heart className="h-5 w-5 text-sidebar-primary-foreground" />
        </div>
        <span className="text-xl font-semibold text-sidebar-foreground">Jack Teletherapy</span>
      </Link>

      <nav className="flex-1 px-4 py-4 space-y-1">
        {navigation.map(item => {
          const isActive =
            item.href === '/dashboard/provider'
              ? pathname === item.href
              : pathname === item.href || pathname.startsWith(item.href + '/')
          return (
            <Link
              key={item.name}
              href={item.href}
              onClick={onLinkClick}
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
              onClick={onLinkClick}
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
          onClick={e => {
            handleSignOut(e)
            onLinkClick?.()
          }}
          className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-destructive hover:bg-destructive/10 transition-colors w-full text-left"
        >
          <LogOut className="h-5 w-5" />
          Sign Out
        </button>
      </div>
    </div>
  )

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:flex lg:w-64 lg:flex-col">
        <SidebarContent />
      </aside>
    </>
  )
}
