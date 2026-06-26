'use client'

import Link from 'next/link'
import { useState, useEffect, useMemo } from 'react'
import { useAuth } from '@/lib/auth/context'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { LayoutDashboard, LogOut, Menu, Settings, X } from 'lucide-react'
import Image from 'next/image'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'

export function LandingHeader() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [isScrolled, setIsScrolled] = useState(false)
  const { user, loading: authLoading, signOut } = useAuth()
  const router = useRouter()
  const [userType, setUserType] = useState<'patient' | 'provider' | null>(null)
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null)

  const userInitials = useMemo(() => {
    if (!user) return 'U'
    if (user.displayName) {
      const parts = user.displayName.split(' ')
      if (parts.length >= 2) {
        return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
      }
      return user.displayName.slice(0, 2).toUpperCase()
    }
    if (user.email) {
      return user.email.slice(0, 2).toUpperCase()
    }
    return 'U'
  }, [user])

  // Fetch avatar from database
  const fetchAvatar = async (type: 'patient' | 'provider') => {
    if (!user?.uid) {
      setAvatarUrl(null)
      return
    }

    try {
      const apiEndpoint =
        type === 'provider'
          ? `/api/provider/settings?providerId=${user.uid}`
          : `/api/patient/settings?patientId=${user.uid}`

      const response = await fetch(apiEndpoint)
      if (response.ok) {
        const data = await response.json()
        if (data.profile?.avatarUrl) {
          setAvatarUrl(data.profile.avatarUrl)
        } else {
          setAvatarUrl(user.photoURL || null)
        }
      } else {
        setAvatarUrl(user.photoURL || null)
      }
    } catch (error) {
      console.error('Error fetching avatar:', error)
      setAvatarUrl(user.photoURL || null)
    }
  }

  useEffect(() => {
    if (user) {
      if (typeof window !== 'undefined') {
        const storedType = localStorage.getItem('userType')
        const storedUid = localStorage.getItem('userUid')
        if (storedType && storedUid === user.uid) {
          setUserType(storedType as 'patient' | 'provider')
          // Fetch avatar after userType is set
          fetchAvatar(storedType as 'patient' | 'provider')
          return
        }
      }

      fetch(`/api/users/${user.uid}`)
        .then(res => res.json())
        .then(data => {
          if (data?.userType) {
            setUserType(data.userType)
            if (typeof window !== 'undefined') {
              localStorage.setItem('userType', data.userType)
              localStorage.setItem('userUid', user.uid)
            }
            // Fetch avatar after userType is determined
            fetchAvatar(data.userType)
          }
        })
        .catch(() => {})
    } else {
      setUserType(null)
      setAvatarUrl(null)
    }
  }, [user])

  const handleSignOut = async () => {
    await signOut()
    if (typeof window !== 'undefined') {
      localStorage.removeItem('userType')
      localStorage.removeItem('userUid')
      localStorage.removeItem('onboardingCompleted')
    }
    router.push('/')
  }

  const dashboardUrl = userType === 'provider' ? '/dashboard/provider' : '/dashboard/patient'

  useEffect(() => {
    const handleScroll = () => {
      const scrollTop = window.scrollY || document.documentElement.scrollTop
      setIsScrolled(scrollTop > 0)
    }

    window.addEventListener('scroll', handleScroll, { passive: true })

    handleScroll()

    return () => {
      window.removeEventListener('scroll', handleScroll)
    }
  }, [])

  return (
    <header
      className={`sticky top-0 z-50 w-full transition-all duration-300 ${
        isScrolled
          ? 'bg-primary/90 backdrop-blur supports-[backdrop-filter]:bg-primary/80'
          : 'bg-[#016A58]'
      }`}
    >
      <div className="container mx-auto flex h-20 items-center justify-between px-4">
        <Link href="/" className="flex items-center gap-2">
          <div className="relative">
            <Image src="/white-logo.png" alt="Jack Teletherapy" width={140} height={150} />
          </div>
        </Link>

        <nav className="hidden md:flex items-center gap-8">
          <Link
            href="/"
            className="text-sm font-medium text-white hover:text-white/80 transition-colors uppercase"
          >
            HOME
          </Link>
          <Link
            href="#how-it-works"
            className="text-sm font-medium text-white hover:text-white/80 transition-colors uppercase"
          >
            How It Works
          </Link>
          <Link
            href="#testimonials"
            className="text-sm font-medium text-white hover:text-white/80 transition-colors uppercase"
          >
            Testimonials
          </Link>
          {/* <Link
            href="#providers"
            className="text-sm font-medium text-white hover:text-white/80 transition-colors uppercase"
          >
            For Providers
          </Link> */}
        </nav>

        <div className="hidden md:flex items-center gap-3">
          {authLoading ? (
            <div className="h-9 w-20 bg-muted animate-pulse rounded-md" />
          ) : user ? (
            <>
              <Button
                asChild
                variant="default"
                className="bg-white text-primary border-2 border-transparent hover:bg-transparent hover:text-white hover:border-white transition-all duration-300 uppercase"
              >
                <Link href={dashboardUrl}>
                  <LayoutDashboard className="mr-2 h-4 w-4" />
                  Dashboard
                </Link>
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="default"
                    className="group bg-transparent text-white hover:bg-white/15 hover:border-white/60 active:scale-95 transition-all duration-300 rounded-lg backdrop-blur-md shadow-lg px-2 pr-3 flex items-center gap-2"
                  >
                    <Avatar className="h-9 w-9 border border-white/60 bg-white/10">
                      <AvatarImage
                        src={avatarUrl || user.photoURL || ''}
                        alt={user.displayName || 'User'}
                      />
                      <AvatarFallback className="bg-white text-primary font-semibold">
                        {userInitials}
                      </AvatarFallback>
                    </Avatar>
                    <span className="hidden sm:inline text-sm font-medium">
                      {user.displayName?.split(' ')[0] || user.email?.split('@')[0] || 'You'}
                    </span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuLabel>
                    <div className="flex flex-col space-y-1">
                      <p className="text-sm font-medium">{user.displayName || 'User'}</p>
                      <p className="text-xs text-muted-foreground">{user.email}</p>
                    </div>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild>
                    <Link href={dashboardUrl}>
                      <LayoutDashboard className="mr-2 h-4 w-4" />
                      Dashboard
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link
                      href={
                        userType === 'provider'
                          ? '/dashboard/provider/settings'
                          : '/dashboard/patient/settings'
                      }
                    >
                      <Settings className="mr-2 h-4 w-4" />
                      Settings
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={handleSignOut} className="text-destructive">
                    <LogOut className="mr-2 h-4 w-4" />
                    Sign out
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          ) : (
            <>
              <Button
                asChild
                variant="default"
                className="bg-white text-primary border-2 border-transparent hover:bg-transparent hover:text-white hover:border-white transition-all duration-300 uppercase"
              >
                <Link href="/signin">Log in</Link>
              </Button>
              <Button
                asChild
                variant="default"
                className="group border-2 border-white/40 bg-transparent text-white hover:bg-white/15 hover:border-white/60 active:scale-95 transition-all duration-300 text-base uppercase rounded-lg backdrop-blur-md shadow-lg"
              >
                <Link href="/signup">Get Started</Link>
              </Button>
            </>
          )}
        </div>

        <button className="md:hidden p-2" onClick={() => setMobileMenuOpen(!mobileMenuOpen)}>
          {mobileMenuOpen ? (
            <X className="h-6 w-6 text-white" />
          ) : (
            <Menu className="h-6 w-6 text-white" />
          )}
        </button>
      </div>

      {mobileMenuOpen && (
        <div
          className={`md:hidden border-t border-white/20 transition-all duration-300 ${
            isScrolled ? 'bg-primary/95' : 'bg-primary/80'
          }`}
        >
          <nav className="container mx-auto flex flex-col gap-4 p-4">
            <Link href="/" className="text-sm font-medium text-white hover:text-white/80 uppercase">
              HOME
            </Link>
            <Link
              href="#features"
              className="text-sm font-medium text-white hover:text-white/80 uppercase"
            >
              Features
            </Link>
            <Link
              href="#how-it-works"
              className="text-sm font-medium text-white hover:text-white/80 uppercase"
            >
              How It Works
            </Link>
            <Link
              href="#testimonials"
              className="text-sm font-medium text-white hover:text-white/80 uppercase"
            >
              Testimonials
            </Link>
            {/* <Link
              href="#providers"
              className="text-sm font-medium text-white hover:text-white/80 uppercase"
            >
              For Providers
            </Link> */}
            <div className="flex flex-col gap-2 pt-4 border-t border-border">
              {authLoading ? (
                <div className="h-10 w-full bg-muted animate-pulse rounded-md" />
              ) : user ? (
                <>
                  <Button variant="ghost" asChild className="w-full">
                    <Link href={dashboardUrl}>
                      <LayoutDashboard className="mr-2 h-4 w-4" />
                      Dashboard
                    </Link>
                  </Button>
                  <Button
                    variant="outline"
                    onClick={handleSignOut}
                    className="w-full text-destructive"
                  >
                    <LogOut className="mr-2 h-4 w-4" />
                    Sign out
                  </Button>
                </>
              ) : (
                <>
                  <Button variant="ghost" asChild className="w-full">
                    <Link href="/signin">Log in</Link>
                  </Button>
                  <Button asChild className="w-full">
                    <Link href="/signup">Get Started</Link>
                  </Button>
                </>
              )}
            </div>
          </nav>
        </div>
      )}
    </header>
  )
}
