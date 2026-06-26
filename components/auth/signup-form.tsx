'use client'

import type React from 'react'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  createUserWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  updateProfile,
} from 'firebase/auth'
import { auth } from '@/lib/firebase/config'
import { useEffect } from 'react'
import { validatePassword, getPasswordStrengthColor } from '@/lib/auth/password-validation'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Separator } from '@/components/ui/separator'
import { Eye, EyeOff, Mail, ArrowRight, AlertCircle, CheckCircle2, XCircle } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Progress } from '@/components/ui/progress'

const googleProvider = new GoogleAuthProvider()

export function SignUpForm() {
  const router = useRouter()
  const [showPassword, setShowPassword] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [userType, setUserType] = useState<'patient' | 'provider'>('patient')
  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    email: '',
    password: '',
  })
  const [passwordValidation, setPasswordValidation] = useState<ReturnType<
    typeof validatePassword
  > | null>(null)

  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        const params = new URLSearchParams(window.location.search)
        const typeParam = params.get('type')
        if (typeParam === 'provider') {
          setUserType('provider')
        }
      } catch {}

      if (!auth) {
        console.error('Firebase Auth is not initialized. Please check your Firebase configuration.')
        setError(
          'Authentication service is not available. Please check the browser console for details.'
        )
      }
    }
  }, [])

  const handlePasswordChange = (password: string) => {
    setFormData({ ...formData, password })
    if (password.length > 0) {
      setPasswordValidation(validatePassword(password))
    } else {
      setPasswordValidation(null)
    }
  }

  const handleSignUp = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setError(null)

    const validation = validatePassword(formData.password)
    if (!validation.isValid) {
      setError('Please fix the password requirements below.')
      return
    }

    if (!auth) {
      console.error('Firebase Auth is not initialized')
      setError('Authentication service is not available. Please refresh the page.')
      return
    }

    setIsLoading(true)

    try {
      const userCredential = await createUserWithEmailAndPassword(
        auth,
        formData.email,
        formData.password
      )
      const user = userCredential.user

      await updateProfile(user, {
        displayName: `${formData.firstName} ${formData.lastName}`,
      })

      if (typeof window !== 'undefined') {
        localStorage.setItem('userType', userType)
        localStorage.setItem('userUid', user.uid)
      }

      const createUserResponse = await fetch('/api/users/create', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          uid: user.uid,
          email: user.email,
          firstName: formData.firstName,
          lastName: formData.lastName,
          displayName: `${formData.firstName} ${formData.lastName}`,
          userType: userType,
          createdAt: new Date().toISOString(),
        }),
      })

      const createUserResult = await createUserResponse.json()

      if (!createUserResult.postgresql) {
        console.error('Failed to create user in PostgreSQL database:', createUserResult)
      } else {
        console.log('User created successfully in PostgreSQL:', user.uid)
      }

      if (userType === 'patient') {
        router.push('/onboarding/patient')
      } else {
        router.push('/onboarding/provider')
      }
    } catch (err: unknown) {
      const error = err as { code?: string; message?: string }
      console.error('Sign up error:', err)
      console.error('Error code:', error?.code)
      console.error('Error message:', error?.message)
      console.error('Full error:', JSON.stringify(err, null, 2))

      let errorMessage = 'Failed to create account. Please try again.'

      if (error?.code) {
        switch (error.code) {
          case 'auth/email-already-in-use':
            errorMessage = 'An account with this email already exists.'
            break
          case 'auth/invalid-email':
            errorMessage = 'Invalid email address.'
            break
          case 'auth/weak-password':
            errorMessage = 'Password is too weak. Please use a stronger password.'
            break
          case 'auth/operation-not-allowed':
            errorMessage =
              'Email/password accounts are not enabled. Please enable them in Firebase Console.'
            break
          case 'auth/network-request-failed':
            errorMessage = 'Network error. Please check your internet connection.'
            break
          case 'auth/too-many-requests':
            errorMessage = 'Too many requests. Please try again later.'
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

  const handleGoogleSignUp = async () => {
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

      if (typeof window !== 'undefined') {
        localStorage.setItem('userType', userType)
        localStorage.setItem('userUid', user.uid)
      }

      const createUserResponse = await fetch('/api/users/create', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          uid: user.uid,
          email: user.email,
          displayName: user.displayName || user.email?.split('@')[0] || 'User',
          firstName: user.displayName?.split(' ')[0] || null,
          lastName: user.displayName?.split(' ').slice(1).join(' ') || null,
          userType: userType,
          createdAt: new Date().toISOString(),
        }),
      })

      const createUserResult = await createUserResponse.json()

      if (!createUserResult.postgresql) {
        console.error('Failed to create user in PostgreSQL database:', createUserResult)
      } else {
        console.log('User created successfully in PostgreSQL:', user.uid)
      }

      if (userType === 'patient') {
        router.push('/onboarding/patient')
      } else {
        router.push('/onboarding/provider')
      }
    } catch (err: unknown) {
      const error = err as { code?: string; message?: string }
      console.error('Google sign up error:', err)
      if (error.code !== 'auth/popup-closed-by-user') {
        setError('Failed to sign up with Google. Please try again.')
      }
    } finally {
      setIsLoading(false)
    }
  }

  const passwordRequirements = [
    { label: 'At least 6 characters', met: formData.password.length >= 6 },
    { label: 'Uppercase letter', met: /[A-Z]/.test(formData.password) },
    { label: 'Lowercase letter', met: /[a-z]/.test(formData.password) },
    { label: 'Number', met: /[0-9]/.test(formData.password) },
    {
      label: 'Special character',
      met: /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(formData.password),
    },
  ]

  return (
    <Card className="border-0 shadow-none bg-transparent">
      <CardHeader className="space-y-2 px-0">
        <CardTitle className="text-3xl font-bold text-foreground">Create an account</CardTitle>
        <CardDescription className="text-muted-foreground text-base">
          Get started with Jack Teletherapy today
        </CardDescription>
      </CardHeader>
      <CardContent className="px-0">
        <Tabs
          value={userType}
          onValueChange={v => setUserType(v as 'patient' | 'provider')}
          className="mb-6"
        >
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="patient">I need care</TabsTrigger>
            <TabsTrigger value="provider">I provide care</TabsTrigger>
          </TabsList>
        </Tabs>

        {error && (
          <Alert variant="destructive" className="mb-4">
            <AlertCircle className="h-4 w-4" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <form onSubmit={handleSignUp} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="firstName">First name</Label>
              <Input
                id="firstName"
                placeholder="John"
                required
                value={formData.firstName}
                onChange={e => setFormData({ ...formData, firstName: e.target.value })}
                disabled={isLoading}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="lastName">Last name</Label>
              <Input
                id="lastName"
                placeholder="Doe"
                required
                value={formData.lastName}
                onChange={e => setFormData({ ...formData, lastName: e.target.value })}
                disabled={isLoading}
              />
            </div>
          </div>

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
            <Label htmlFor="password">Password</Label>
            <div className="relative">
              <Input
                id="password"
                type={showPassword ? 'text' : 'password'}
                placeholder="••••••••"
                required
                value={formData.password}
                onChange={e => handlePasswordChange(e.target.value)}
                disabled={isLoading}
                className={
                  passwordValidation && !passwordValidation.isValid ? 'border-destructive' : ''
                }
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

            {formData.password.length > 0 && (
              <div className="mt-2 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">Password strength:</span>
                  {passwordValidation && (
                    <span className={getPasswordStrengthColor(passwordValidation.strength)}>
                      {passwordValidation.strength.charAt(0).toUpperCase() +
                        passwordValidation.strength.slice(1)}
                    </span>
                  )}
                </div>
                <Progress
                  value={
                    passwordValidation
                      ? (passwordRequirements.filter(req => req.met).length /
                          passwordRequirements.length) *
                        100
                      : 0
                  }
                  className="h-1"
                />
                <div className="space-y-1.5 pt-1">
                  {passwordRequirements.map((req, index) => (
                    <div key={index} className="flex items-center gap-2 text-xs">
                      {req.met ? (
                        <CheckCircle2 className="h-3 w-3 text-green-600" />
                      ) : (
                        <XCircle className="h-3 w-3 text-muted-foreground" />
                      )}
                      <span className={req.met ? 'text-green-600' : 'text-muted-foreground'}>
                        {req.label}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {passwordValidation && passwordValidation.errors.length > 0 && (
              <div className="mt-2 space-y-1">
                {passwordValidation.errors.map((err, index) => (
                  <p key={index} className="text-xs text-destructive">
                    {err}
                  </p>
                ))}
              </div>
            )}
          </div>

          <Button
            type="submit"
            className="w-full"
            disabled={isLoading || (passwordValidation ? !passwordValidation.isValid : false)}
          >
            {isLoading ? 'Creating account...' : 'Create account'}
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
          onClick={handleGoogleSignUp}
          disabled={isLoading}
          type="button"
        >
          <Mail className="mr-2 h-4 w-4" />
          Continue with Google
        </Button>

        <p className="mt-6 text-center text-sm text-muted-foreground">
          Already have an account?{' '}
          <Link href="/signin" className="text-primary hover:underline font-medium">
            Sign in
          </Link>
        </p>

        <p className="mt-4 text-center text-xs text-muted-foreground">
          By creating an account, you agree to our{' '}
          <Link href="/terms" className="underline">
            Terms of Service
          </Link>{' '}
          and{' '}
          <Link href="/privacy" className="underline">
            Privacy Policy
          </Link>
          .
        </p>
      </CardContent>
    </Card>
  )
}
