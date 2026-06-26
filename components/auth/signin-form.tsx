'use client'

import type React from 'react'
import { useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import {
  signInWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  signOut,
} from 'firebase/auth'
import { auth } from '@/lib/firebase/config'
import { useEffect } from 'react'
import { useAuth } from '@/lib/auth/context'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
// import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Separator } from '@/components/ui/separator'
import { Eye, EyeOff, Mail, ArrowRight, AlertCircle } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'

const googleProvider = new GoogleAuthProvider()

export function SignInForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { user, loading: authLoading } = useAuth()
  const [showPassword, setShowPassword] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [userType, _setUserType] = useState<'patient' | 'provider'>('patient')
  const [formData, setFormData] = useState({
    email: '',
    password: '',
  })

  const checkAdminAccess = async (authUser: { uid: string; getIdToken: () => Promise<string> }) => {
    try {
      const token = await authUser.getIdToken()
      const response = await fetch('/api/admin/auth/check', {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      })

      if (!response.ok) {
        return false
      }

      if (typeof window !== 'undefined') {
        localStorage.setItem('userType', 'admin')
        localStorage.setItem('userUid', authUser.uid)
        localStorage.setItem('onboardingCompleted', 'true')
      }

      return true
    } catch (error) {
      console.warn('Admin auth check failed:', error)
      return false
    }
  }

  // Redirect if user is already authenticated
  useEffect(() => {
    if (!authLoading && user) {
      // User is already signed in, redirect to appropriate dashboard
      const checkUserTypeAndRedirect = async () => {
        try {
          const isAdmin = await checkAdminAccess(user)
          if (isAdmin) {
            router.push('/dashboard/admin')
            return
          }

          const response = await fetch(`/api/users/${user.uid}`)
          if (response.ok) {
            const userData = await response.json()

            if (userData.isActive === false || userData.is_active === false) {
              if (auth) {
                await signOut(auth)
              }
              setError('This account has been deactivated. Please contact support.')
              return
            }

            const type = userData.userType || userData.user_type
            const onboardingCompleted =
              userData.onboardingCompleted || userData.onboarding_completed

            if (type === 'admin') {
              router.push('/dashboard/admin')
            } else if (type === 'patient') {
              if (!onboardingCompleted) {
                router.push('/onboarding/patient')
              } else {
                router.push('/dashboard/patient')
              }
            } else if (type === 'provider') {
              if (!onboardingCompleted) {
                router.push('/onboarding/provider')
              } else {
                router.push('/dashboard/provider')
              }
            } else {
              // Fallback to localStorage
              const storedType = localStorage.getItem('userType')
              if (storedType === 'admin') {
                router.push('/dashboard/admin')
              } else if (storedType === 'patient') {
                router.push('/dashboard/patient')
              } else if (storedType === 'provider') {
                router.push('/dashboard/provider')
              }
            }
          } else {
            // Fallback to localStorage
            const storedType = localStorage.getItem('userType')
            if (storedType === 'admin') {
              router.push('/dashboard/admin')
            } else if (storedType === 'patient') {
              router.push('/dashboard/patient')
            } else if (storedType === 'provider') {
              router.push('/dashboard/provider')
            }
          }
        } catch (error) {
          console.error('Error checking user type:', error)
          // Fallback to localStorage
          const storedType = localStorage.getItem('userType')
          if (storedType === 'admin') {
            router.push('/dashboard/admin')
          } else if (storedType === 'patient') {
            router.push('/dashboard/patient')
          } else if (storedType === 'provider') {
            router.push('/dashboard/provider')
          }
        }
      }
      checkUserTypeAndRedirect()
    }
  }, [user, authLoading, router])

  useEffect(() => {
    if (typeof window !== 'undefined' && !auth) {
      console.error('Firebase Auth is not initialized. Please check your Firebase configuration.')
      setError(
        'Authentication service is not available. Please check the browser console for details.'
      )
    }
  }, [])

  useEffect(() => {
    const reason = searchParams.get('reason')
    if (reason === 'deactivated') {
      setError('Your account is inactive. Please contact support for help.')
    }
  }, [searchParams])

  const handleSignIn = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setError(null)

    if (!auth) {
      console.error('Firebase Auth is not initialized')
      setError('Authentication service is not available. Please refresh the page.')
      return
    }

    setIsLoading(true)

    try {
      const userCredential = await signInWithEmailAndPassword(
        auth,
        formData.email,
        formData.password
      )
      const user = userCredential.user

      const isAdmin = await checkAdminAccess(user)
      if (isAdmin) {
        router.push('/dashboard/admin')
        return
      }

      let actualUserType: 'patient' | 'provider' | 'admin' | null = null

      try {
        const userDoc = await fetch(`/api/users/${user.uid}`)
        if (userDoc.ok) {
          const userData = await userDoc.json()

          if (userData.isActive === false || userData.is_active === false) {
            await signOut(auth)
            setError('This account has been deactivated. Please contact support.')
            setIsLoading(false)
            return
          }

          if (userData?.userType || userData?.user_type) {
            actualUserType = userData.userType || userData.user_type
            if (typeof window !== 'undefined' && actualUserType) {
              localStorage.setItem('userType', actualUserType)
              localStorage.setItem('userUid', user.uid)
            }

            const onboardingCompleted =
              userData.onboardingCompleted || userData.onboarding_completed

            // Store onboarding status in localStorage for quick access
            if (typeof window !== 'undefined') {
              if (onboardingCompleted) {
                localStorage.setItem('onboardingCompleted', 'true')
              } else {
                localStorage.removeItem('onboardingCompleted')
              }
            }

            if (!onboardingCompleted) {
              if (actualUserType === 'patient') {
                router.push('/onboarding/patient')
                return
              } else if (actualUserType === 'provider') {
                router.push('/onboarding/provider')
                return
              }
            }
          }
        }
      } catch (err) {
        console.warn('Could not fetch user type from database:', err)
      }

      if (!actualUserType && typeof window !== 'undefined') {
        const storedType = localStorage.getItem('userType')
        const storedUid = localStorage.getItem('userUid')
        if (storedType && storedUid === user.uid) {
          actualUserType = storedType as 'patient' | 'provider' | 'admin'
        }
      }

      if (actualUserType === 'admin') {
        router.push('/dashboard/admin')
      } else if (actualUserType === 'patient') {
        router.push('/dashboard/patient')
      } else if (actualUserType === 'provider') {
        router.push('/dashboard/provider')
      } else {
        console.warn('User type not found for user:', user.uid)
        router.push('/dashboard/patient')
      }
    } catch (err: unknown) {
      const error = err as { code?: string; message?: string }
      console.error('Sign in error:', err)
      console.error('Error code:', error?.code)
      console.error('Error message:', error?.message)
      console.error('Full error:', JSON.stringify(err, null, 2))

      let errorMessage = 'Failed to sign in. Please try again.'

      if (error?.code) {
        switch (error.code) {
          case 'auth/user-not-found':
            errorMessage = 'No account found with this email address.'
            break
          case 'auth/wrong-password':
            errorMessage = 'Incorrect password. Please try again.'
            break
          case 'auth/invalid-email':
            errorMessage = 'Invalid email address.'
            break
          case 'auth/user-disabled':
            errorMessage = 'This account has been disabled.'
            break
          case 'auth/too-many-requests':
            errorMessage = 'Too many failed attempts. Please try again later.'
            break
          case 'auth/invalid-credential':
            errorMessage = 'Invalid email or password.'
            break
          case 'auth/network-request-failed':
            errorMessage = 'Network error. Please check your internet connection.'
            break
          case 'auth/operation-not-allowed':
            errorMessage =
              'Email/password sign-in is not enabled. Please enable it in Firebase Console.'
            break
          default:
            errorMessage = `Error: ${error.code || 'Unknown error'}. ${error.message || ''}`
        }
      } else if (error?.message) {
        errorMessage = error.message
      }

      setError(errorMessage)
    } finally {
      setIsLoading(false)
    }
  }

  const handleGoogleSignIn = async () => {
    setError(null)
    setIsLoading(true)

    try {
      if (!auth) {
        setError('Authentication service is not available. Please refresh the page.')
        setIsLoading(false)
        return
      }
      const result = await signInWithPopup(auth, googleProvider)
      const user = result.user

      const isAdmin = await checkAdminAccess(user)
      if (isAdmin) {
        router.push('/dashboard/admin')
        return
      }

      let actualUserType: 'patient' | 'provider' | 'admin' | null = null

      try {
        const userDoc = await fetch(`/api/users/${user.uid}`)
        if (userDoc.ok) {
          const userData = await userDoc.json()

          if (userData.isActive === false || userData.is_active === false) {
            await signOut(auth)
            setError('This account has been deactivated. Please contact support.')
            setIsLoading(false)
            return
          }

          if (userData?.userType || userData?.user_type) {
            actualUserType = userData.userType || userData.user_type
            if (typeof window !== 'undefined' && actualUserType) {
              localStorage.setItem('userType', actualUserType)
              localStorage.setItem('userUid', user.uid)
            }
          }
        }
      } catch (err) {
        console.warn('Could not fetch user type from Firestore:', err)
      }

      if (!actualUserType && typeof window !== 'undefined') {
        const storedType = localStorage.getItem('userType')
        const storedUid = localStorage.getItem('userUid')
        if (storedType && storedUid === user.uid) {
          actualUserType = storedType as 'patient' | 'provider' | 'admin'
        }
      }

      if (actualUserType) {
        if (actualUserType === 'admin') {
          router.push('/dashboard/admin')
        } else if (actualUserType === 'patient') {
          router.push('/dashboard/patient')
        } else {
          router.push('/dashboard/provider')
        }
      } else {
        router.push(`/onboarding?type=${userType}`)
      }
    } catch (err: unknown) {
      const error = err as { code?: string; message?: string }
      console.error('Google sign in error:', err)
      if (error.code !== 'auth/popup-closed-by-user') {
        setError('Failed to sign in with Google. Please try again.')
      }
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <Card className="border-0 shadow-none bg-transparent">
      <CardHeader className="space-y-2 px-0">
        <CardTitle className="text-3xl font-bold text-foreground">Sign in</CardTitle>
        <CardDescription className="text-muted-foreground text-base">
          Enter your credentials to access your account
        </CardDescription>
      </CardHeader>
      <CardContent className="px-0">
        {error && (
          <Alert variant="destructive" className="mb-4">
            <AlertCircle className="h-4 w-4" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <form onSubmit={handleSignIn} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              placeholder="you@example.com"
              required
              value={formData.email}
              onChange={e => setFormData({ ...formData, email: e.target.value })}
              disabled={isLoading}
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="password">Password</Label>
              <Link href="/forgot-password" className="text-sm text-primary hover:underline">
                Forgot password?
              </Link>
            </div>
            <div className="relative">
              <Input
                id="password"
                type={showPassword ? 'text' : 'password'}
                placeholder="••••••••"
                required
                value={formData.password}
                onChange={e => setFormData({ ...formData, password: e.target.value })}
                disabled={isLoading}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                disabled={isLoading}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <Button type="submit" className="w-full" disabled={isLoading}>
            {isLoading ? 'Signing in...' : 'Sign in'}
            <ArrowRight className="ml-2 h-4 w-4" />
          </Button>
        </form>

        <div className="relative my-6">
          <Separator />
          <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 bg-background px-2 text-xs text-muted-foreground">
            or continue with
          </span>
        </div>

        <Button
          variant="outline"
          className="w-full bg-transparent"
          onClick={handleGoogleSignIn}
          disabled={isLoading}
          type="button"
        >
          <Mail className="mr-2 h-4 w-4" />
          Continue with Google
        </Button>

        <p className="mt-6 text-center text-sm text-muted-foreground">
          {`Don't have an account? `}
          <Link href="/signup" className="text-primary hover:underline font-medium">
            Sign up
          </Link>
        </p>
      </CardContent>
    </Card>
  )
}
