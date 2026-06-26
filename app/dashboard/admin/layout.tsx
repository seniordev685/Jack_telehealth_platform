'use client'

import type React from 'react'
import { useEffect, useState } from 'react'
import { useRouter, usePathname } from 'next/navigation'
import { useAuth } from '@/lib/auth/context'
import { adminFetch } from '@/lib/admin/client'
import { DashboardHeader } from '@/components/dashboard/dashboard-header'
import { NotificationsProvider } from '@/lib/contexts/notifications-context'
import Link from 'next/link'
import { LayoutDashboard, Users, Activity, CreditCard, Settings, LogOut } from 'lucide-react'

export default function AdminDashboardLayout({ children }: { children: React.ReactNode }) {
  const { user, loading: authLoading, signOut } = useAuth()
  const router = useRouter()
  const pathname = usePathname()

  const [isAdmin, setIsAdmin] = useState(false)
  const [checkingAdmin, setCheckingAdmin] = useState(true)

  useEffect(() => {
    const checkAdminStatus = async () => {
      if (authLoading) return

      if (!user) {
        router.push('/signin')
        return
      }

      try {
        const response = await adminFetch('/api/admin/auth/check', user)
        if (response.ok) {
          const data = await response.json()
          if (data.isAdmin) {
            setIsAdmin(true)
          } else {
            router.push('/dashboard') // Redirect non-admins to their default dashboard
          }
        } else {
          router.push('/dashboard')
        }
      } catch (error) {
        console.error('Failed to check admin status:', error)
        router.push('/dashboard')
      } finally {
        setCheckingAdmin(false)
      }
    }

    checkAdminStatus()
  }, [user, authLoading, router])

  if (authLoading || checkingAdmin) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-muted-foreground">Verifying access...</p>
        </div>
      </div>
    )
  }

  if (!user || !isAdmin) {
    return null
  }

  const navigation = [
    { name: 'Overview', href: '/dashboard/admin', icon: LayoutDashboard },
    { name: 'Users', href: '/dashboard/admin/users', icon: Users },
    { name: 'System Health', href: '/dashboard/admin/health', icon: Activity },
    { name: 'Financials', href: '/dashboard/admin/financials', icon: CreditCard },
    { name: 'Settings', href: '/dashboard/admin/settings', icon: Settings },
  ]

  return (
    <NotificationsProvider>
      <div className="min-h-screen bg-secondary/30 flex">
        {/* Sidebar */}
        <aside className="w-64 bg-background border-r shrink-0 hidden md:flex flex-col">
          <div className="h-16 flex items-center px-6 border-b">
            <span className="font-bold text-lg text-primary tracking-tight">
              The Fortress Admin
            </span>
          </div>
          <div className="flex-1 py-4 overflow-y-auto">
            <nav className="px-3 space-y-1">
              {navigation.map(item => {
                const isActive =
                  pathname === item.href ||
                  (pathname?.startsWith(`${item.href}/`) && item.href !== '/dashboard/admin')
                return (
                  <Link
                    key={item.name}
                    href={item.href}
                    className={`
                      flex items-center px-3 py-2 text-sm font-medium rounded-md group
                      ${
                        isActive
                          ? 'bg-primary/10 text-primary'
                          : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
                      }
                    `}
                  >
                    <item.icon
                      className={`mr-3 h-5 w-5 ${isActive ? 'text-primary' : 'text-muted-foreground group-hover:text-foreground'}`}
                    />
                    {item.name}
                  </Link>
                )
              })}
            </nav>
          </div>
          <div className="p-4 border-t">
            <button
              onClick={signOut}
              className="flex items-center w-full px-3 py-2 text-sm font-medium rounded-md text-red-600 hover:bg-red-50 hover:text-red-700"
            >
              <LogOut className="mr-3 h-5 w-5" />
              Sign Out
            </button>
          </div>
        </aside>

        {/* Main content */}
        <div className="flex-1 flex flex-col overflow-hidden">
          <DashboardHeader userType="admin" />
          <main className="flex-1 overflow-y-auto p-4 lg:p-6">{children}</main>
        </div>
      </div>
    </NotificationsProvider>
  )
}
