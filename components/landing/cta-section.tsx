'use client'

import Link from 'next/link'

import { useEffect, useState } from 'react'
import { useAuth } from '@/lib/auth/context'
import { Button } from '@/components/ui/button'
import { ArrowRight } from 'lucide-react'
import { motion } from 'framer-motion'
import { useInView } from 'framer-motion'
import { useRef } from 'react'

export function CTASection() {
  const sectionRef = useRef(null)
  const isInView = useInView(sectionRef, { once: true, margin: '-100px' })

  const containerVariants = {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: {
        staggerChildren: 0.2,
        delayChildren: 0.1,
      },
    },
  }

  const itemVariants = {
    hidden: { opacity: 0, y: 30 },
    visible: {
      opacity: 1,
      y: 0,
      transition: {
        duration: 0.6,
      },
    },
  }

  const { user, loading: _authLoading } = useAuth()
  const [userType, setUserType] = useState<'patient' | 'provider' | null>(null)

  useEffect(() => {
    if (user && typeof window !== 'undefined') {
      const storedType = localStorage.getItem('userType')
      const storedUid = localStorage.getItem('userUid')
      if (storedType && storedUid === user.uid) {
        setUserType(storedType as 'patient' | 'provider')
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
          }
        })
        .catch(() => {})
    } else {
      setUserType(null)
    }
  }, [user])

  const getStartedUrl = (() => {
    if (!user) return '/signup'

    if (userType) {
      return userType === 'provider' ? '/dashboard/provider' : '/dashboard/patient'
    }

    if (typeof window !== 'undefined') {
      const storedType = localStorage.getItem('userType')
      const storedUid = localStorage.getItem('userUid')
      if (storedType && storedUid === user.uid) {
        return storedType === 'provider' ? '/dashboard/provider' : '/dashboard/patient'
      }
    }

    return '/dashboard/patient'
  })()

  return (
    <section
      ref={sectionRef}
      className="relative py-20 md:py-32 bg-gradient-to-br from-primary via-primary/95 to-accent overflow-hidden"
    >
      <div className="absolute inset-0 pointer-events-none z-0">
        <svg
          className="absolute inset-0 w-full h-full opacity-[0.08]"
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 1200 1200"
          preserveAspectRatio="xMidYMid slice"
        >
          <defs>
            <pattern
              id="cta-dot-pattern"
              x="0"
              y="0"
              width="60"
              height="60"
              patternUnits="userSpaceOnUse"
            >
              <circle
                cx="0"
                cy="0"
                r="1.5"
                fill="currentColor"
                className="text-primary-foreground"
              />
              <circle
                cx="60"
                cy="0"
                r="1.5"
                fill="currentColor"
                className="text-primary-foreground"
              />
              <circle
                cx="0"
                cy="60"
                r="1.5"
                fill="currentColor"
                className="text-primary-foreground"
              />
              <circle
                cx="60"
                cy="60"
                r="1.5"
                fill="currentColor"
                className="text-primary-foreground"
              />
              <circle
                cx="30"
                cy="30"
                r="1.5"
                fill="currentColor"
                className="text-primary-foreground"
              />
            </pattern>
            <radialGradient id="cta-gradient" cx="50%" cy="50%">
              <stop offset="0%" stopColor="currentColor" stopOpacity="0.1" />
              <stop offset="50%" stopColor="currentColor" stopOpacity="0.05" />
              <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
            </radialGradient>
          </defs>
          <rect width="100%" height="100%" fill="url(#cta-dot-pattern)" />
          <rect width="100%" height="100%" fill="url(#cta-gradient)" />
        </svg>

        <div className="absolute inset-0 bg-gradient-to-br from-primary/85 via-primary/65 to-accent/85 z-[1]" />
        <div className="absolute inset-0 bg-gradient-to-t from-primary/40 via-transparent to-transparent z-[1]" />
      </div>

      <div className="absolute left-8 md:left-16 top-16 md:top-20 flex flex-col gap-2 opacity-20 z-[2]">
        {[...Array(6)].map((_, i) => (
          <div
            key={i}
            className="h-1.5 w-1.5 rounded-full bg-white/80 animate-pulse"
            style={{
              animationDelay: `${i * 0.15}s`,
              animationDuration: '2s',
            }}
          />
        ))}
      </div>
      <div className="absolute right-16 md:right-24 bottom-16 md:bottom-20 flex flex-col gap-2 opacity-20 z-[2]">
        {[...Array(6)].map((_, i) => (
          <div
            key={i}
            className="h-1.5 w-1.5 rounded-full bg-white/80 animate-pulse"
            style={{
              animationDelay: `${i * 0.2}s`,
              animationDuration: '2.5s',
            }}
          />
        ))}
      </div>

      <div className="absolute left-24 md:left-32 top-32 md:top-40 opacity-15 z-[2] animate-pulse">
        <div className="h-4 w-4 border-2 border-white/80 rotate-45 shadow-[0_0_8px_rgba(255,255,255,0.3)]" />
      </div>
      <div
        className="absolute right-24 md:right-32 bottom-32 md:bottom-40 opacity-15 z-[2] animate-pulse"
        style={{ animationDelay: '0.6s', animationDuration: '3s' }}
      >
        <div className="h-4 w-4 border-2 border-white/80 rotate-45 shadow-[0_0_8px_rgba(255,255,255,0.3)]" />
      </div>

      {/* Content */}
      <div className="container mx-auto px-4 relative z-[3]">
        <motion.div
          className="mx-auto max-w-4xl text-center"
          variants={containerVariants}
          initial="hidden"
          animate={isInView ? 'visible' : 'hidden'}
        >
          <motion.h2
            variants={itemVariants}
            className="text-4xl md:text-5xl lg:text-6xl font-bold tracking-tight text-white sm:text-4xl text-balance leading-tight drop-shadow-lg"
          >
            <span className="block">Ready to Find Care</span>
            <span className="block bg-gradient-to-r from-white via-white/95 to-white/80 bg-clip-text text-transparent">
              That Understands You?
            </span>
          </motion.h2>

          <motion.p
            variants={itemVariants}
            className="mt-6 md:mt-8 text-lg md:text-xl text-white/90 text-pretty max-w-2xl mx-auto leading-relaxed drop-shadow-sm"
          >
            Join thousands of patients and providers on Jack Teletherapy. Your journey to better
            mental health starts here.
          </motion.p>

          <motion.div
            variants={itemVariants}
            className="mt-10 md:mt-12 flex flex-col sm:flex-row items-center justify-center gap-4 md:gap-6"
          >
            <motion.div whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.95 }}>
              <Button
                size="lg"
                variant="secondary"
                asChild
                className="w-full sm:w-auto px-8 md:px-10 py-6 md:py-7 text-base md:text-lg font-semibold uppercase rounded-lg shadow-xl hover:shadow-2xl transition-all duration-300 group"
              >
                <Link href={getStartedUrl}>
                  {user ? 'Go to Dashboard' : 'Get Started Free'}
                  <ArrowRight className="ml-2 h-4 w-4 group-hover:translate-x-1 transition-transform duration-300" />
                </Link>
              </Button>
            </motion.div>
            <motion.div whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.95 }}>
              <Button
                size="lg"
                variant="outline"
                asChild
                className="w-full sm:w-auto px-8 md:px-10 py-6 md:py-7 text-base md:text-lg font-semibold uppercase rounded-lg bg-transparent border-2 border-white/40 text-white hover:bg-white/15 hover:border-white/60 active:scale-95 transition-all duration-300 backdrop-blur-md shadow-lg"
              >
                <Link href="/signup?type=provider">Join as Provider</Link>
              </Button>
            </motion.div>
          </motion.div>
        </motion.div>
      </div>
    </section>
  )
}
