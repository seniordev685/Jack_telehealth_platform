'use client'

import Link from 'next/link'
import { useAuth } from '@/lib/auth/context'
import { Button } from '@/components/ui/button'
import Image from 'next/image'
import { HeartMuscleSvg } from '../svg/HeartMuscleSvg'
import { SyringeSvg } from '../svg/SyringeSvg'
import { HeartPulseHandSvg } from '../svg/HeartPulseHandSvg'
import { StethoscopeSvg } from '../svg/StethoscopeSvg'
import { AnimatedBackground } from './animated-background'
import { useEffect, useRef, useState } from 'react'

export function HeroSection() {
  const heroContentRef = useRef<HTMLDivElement>(null)
  const imageContainerRef = useRef<HTMLDivElement>(null)
  const [isVisible, setIsVisible] = useState(false)
  const sectionRef = useRef<HTMLElement>(null)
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

  useEffect(() => {
    const observer = new IntersectionObserver(
      entries => {
        entries.forEach(entry => {
          if (entry.isIntersecting) {
            setIsVisible(true)
          }
        })
      },
      { threshold: 0.1 }
    )

    if (sectionRef.current) {
      observer.observe(sectionRef.current)
    }

    if (imageContainerRef.current) {
      const elements = imageContainerRef.current.querySelectorAll('[data-animate]')
      elements.forEach(el => {
        const htmlEl = el as HTMLElement
        htmlEl.style.opacity = '0'
        htmlEl.style.transform = 'scale(0.7) rotate(45deg)'
        htmlEl.style.transition = 'none'
      })
    }

    const timer1 = setTimeout(() => {
      if (heroContentRef.current) {
        heroContentRef.current.style.opacity = '0'
        heroContentRef.current.style.transform = 'translateY(30px)'
        heroContentRef.current.style.transition = 'none'
        requestAnimationFrame(() => {
          if (heroContentRef.current) {
            heroContentRef.current.style.transition =
              'opacity 1s cubic-bezier(0.4, 0, 0.2, 1), transform 1s cubic-bezier(0.4, 0, 0.2, 1)'
            heroContentRef.current.style.opacity = '1'
            heroContentRef.current.style.transform = 'translateY(0)'
          }
        })
      }
    }, 150)

    const timer2 = setTimeout(() => {
      if (imageContainerRef.current) {
        const elements = imageContainerRef.current.querySelectorAll('[data-animate]')
        elements.forEach((el, index) => {
          const htmlEl = el as HTMLElement
          htmlEl.offsetHeight
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              htmlEl.style.transition = `opacity 0.8s cubic-bezier(0.34, 1.56, 0.64, 1) ${
                index * 0.08
              }s, transform 0.8s cubic-bezier(0.34, 1.56, 0.64, 1) ${index * 0.08}s`
              htmlEl.style.opacity = '1'
              htmlEl.style.transform = 'scale(1) rotate(45deg)'
            })
          })
        })
      }
    }, 200)

    const handleScroll = () => {
      if (imageContainerRef.current && isVisible) {
        const scrolled = window.scrollY
        const parallaxSpeed = 0.3
        imageContainerRef.current.style.transform = `translateY(${scrolled * parallaxSpeed}px)`
      }
    }

    window.addEventListener('scroll', handleScroll, { passive: true })

    return () => {
      observer.disconnect()
      clearTimeout(timer1)
      clearTimeout(timer2)
      window.removeEventListener('scroll', handleScroll)
    }
  }, [isVisible])

  return (
    <section
      ref={sectionRef}
      className="relative overflow-hidden bg-gradient-to-br from-primary via-primary/95 to-accent min-h-screen flex items-center"
    >
      <AnimatedBackground />

      <div className="absolute inset-0 bg-gradient-to-br from-primary/85 via-primary/65 to-accent/85 z-[1]" />
      <div className="absolute inset-0 bg-gradient-to-t from-primary/40 via-transparent to-transparent z-[1]" />

      {/* Decorative dots - hidden on mobile */}
      <div className="hidden md:flex absolute left-8 md:left-10 top-16 md:top-20 flex-col gap-2 opacity-25 z-[2]">
        {[...Array(8)].map((_, i) => (
          <div
            key={i}
            className="h-1.5 w-1.5 rounded-full bg-white/80 animate-pulse"
            style={{
              animationDelay: `${i * 0.12}s`,
              animationDuration: '2s',
            }}
          />
        ))}
      </div>
      <div className="hidden md:flex absolute right-16 md:right-20 bottom-16 md:bottom-20 flex-col gap-2 opacity-25 z-[2]">
        {[...Array(8)].map((_, i) => (
          <div
            key={i}
            className="h-1.5 w-1.5 rounded-full bg-white/80 animate-pulse"
            style={{
              animationDelay: `${i * 0.18}s`,
              animationDuration: '2.5s',
            }}
          />
        ))}
      </div>

      <div className="hidden md:block absolute left-24 md:left-32 top-32 md:top-40 opacity-20 z-[2] animate-pulse">
        <div className="h-4 w-4 border-2 border-white/80 rotate-45 shadow-[0_0_8px_rgba(255,255,255,0.3)]" />
      </div>
      <div
        className="hidden md:block absolute right-24 md:right-32 bottom-32 md:bottom-40 opacity-20 z-[2] animate-pulse"
        style={{ animationDelay: '0.6s', animationDuration: '3s' }}
      >
        <div className="h-4 w-4 border-2 border-white/80 rotate-45 shadow-[0_0_8px_rgba(255,255,255,0.3)]" />
      </div>
      <div
        className="hidden md:block absolute left-1/2 top-1/3 opacity-20 z-[2] animate-pulse"
        style={{ animationDelay: '1.2s', animationDuration: '2.5s' }}
      >
        <div className="h-3 w-3 border-2 border-white/80 rotate-45 shadow-[0_0_6px_rgba(255,255,255,0.3)]" />
      </div>

      <div className="container mx-auto px-4 sm:px-6 lg:px-8 relative z-[3] w-full py-16 md:py-16 lg:py-20">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 lg:gap-12 xl:gap-16 items-center">
          <div
            ref={heroContentRef}
            className="lg:col-span-2 space-y-6 md:space-y-8 lg:space-y-10 text-center lg:text-left"
          >
            <div className="space-y-4 md:space-y-6">
              <h1 className="text-3xl sm:text-4xl md:text-6xl lg:text-7xl xl:text-8xl font-bold text-white uppercase tracking-tight leading-[1.05] drop-shadow-lg">
                <span className="block transform transition-transform duration-300 hover:translate-x-1">
                  FIND YOUR
                </span>
                <span className="block bg-gradient-to-r from-white via-white/95 to-white/80 bg-clip-text text-transparent transform transition-transform duration-300 hover:translate-x-1">
                  THERAPIST
                </span>
              </h1>

              <div className="h-1.5 w-48 sm:w-64 md:w-128 bg-gradient-to-r from-white/40 via-white/30 to-transparent rounded-full mx-auto lg:mx-0" />

              <h2 className="text-lg sm:text-xl md:text-3xl lg:text-4xl text-white/98 font-medium leading-relaxed drop-shadow-md max-w-4xl">
                Connect with licensed therapists who understand you
              </h2>
            </div>

            <p className="text-sm sm:text-base md:text-lg lg:text-xl text-white/90 max-w-2xl leading-relaxed drop-shadow-sm mx-auto lg:mx-0">
              Search our directory of verified therapists, book appointments that fit your schedule,
              and access secure video sessions—all in one trusted platform designed for your mental
              health journey.
            </p>

            <div className="flex flex-col sm:flex-row gap-4 md:gap-6 pt-2 justify-center lg:justify-start">
              <Button
                size="lg"
                variant="outline"
                asChild
                className="group border-2 border-white/40 bg-transparent text-white hover:bg-white/15 hover:border-white/60 active:scale-95 transition-all duration-300 px-6 sm:px-8 md:px-10 py-5 sm:py-6 md:py-7 text-sm sm:text-base md:text-lg font-semibold uppercase rounded-lg backdrop-blur-md shadow-lg"
              >
                <Link href={getStartedUrl} className="flex items-center gap-2">
                  {user ? 'Go to Dashboard' : 'Get Started Free'}
                  <span className="transform group-hover:translate-x-1 transition-transform duration-300">
                    →
                  </span>
                </Link>
              </Button>
            </div>

            {/* Mobile hero images - only shown on mobile */}
            <div className="lg:hidden relative w-full mt-8 flex justify-center">
              <div className="relative w-full max-w-sm">
                {/* Main image */}
                <div className="relative w-full aspect-square max-w-[280px] mx-auto p-3 bg-gradient-to-br from-emerald-500 to-emerald-700 rounded-[2rem] shadow-xl shadow-emerald-500/40 rotate-6">
                  <div className="relative w-full h-full overflow-hidden rounded-[1.5rem]">
                    <Image
                      src="/images/landing-hero.png"
                      alt="Medical Professionals"
                      width={400}
                      height={400}
                      className="w-full h-full object-cover"
                      priority
                    />
                  </div>
                </div>

                {/* Decorative icon cards */}
                <div className="absolute -top-4 -left-2 w-16 h-16 p-3 bg-white/95 rounded-xl shadow-lg rotate-12">
                  <div className="w-full h-full flex items-center justify-center -rotate-12">
                    <SyringeSvg color="#00BC7D" />
                  </div>
                </div>

                <div className="absolute -bottom-4 -right-2 w-16 h-16 p-3 bg-white/95 rounded-xl shadow-lg -rotate-12">
                  <div className="w-full h-full flex items-center justify-center rotate-12">
                    <HeartMuscleSvg color="#00BC7D" />
                  </div>
                </div>

                <div className="absolute top-1/2 -right-6 w-14 h-14 p-2.5 bg-white/95 rounded-xl shadow-lg rotate-6">
                  <div className="w-full h-full flex items-center justify-center -rotate-6">
                    <StethoscopeSvg color="#00BC7D" />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Image container - hidden on mobile, shown on lg+ */}
          <div
            ref={imageContainerRef}
            className="hidden lg:flex lg:col-span-1 relative min-h-[700px] xl:min-h-[800px] w-full items-center justify-center transition-transform duration-300 ease-out"
          >
            <div
              data-animate
              className="absolute top-0 left-0 w-[200px] h-[200px] md:w-[220px] md:h-[220px] p-5 bg-emerald-500/25 rounded-[2rem] blur-md hover:blur-lg transition-all duration-500"
            />

            <div
              data-animate
              className="absolute -top-5 -left-12 md:-left-16 lg:-left-20 xl:-left-24 w-[200px] h-[200px] md:w-[220px] md:h-[220px] p-3 bg-gradient-to-br from-emerald-500 to-emerald-700 rounded-[2rem] shadow-xl shadow-emerald-500/40 transition-all duration-500 group"
            >
              <div className="relative w-full h-full overflow-hidden rounded-[1.5rem]">
                <div className="absolute inset-0 overflow-hidden -top-10 -left-10 w-[260px] h-[260px] md:w-[280px] md:h-[280px] -rotate-45">
                  <Image
                    src="/images/landing-hero-1.jpg"
                    alt="Medical Professionals"
                    width={280}
                    height={280}
                    className="w-full h-full object-cover transition-transform duration-700"
                  />
                </div>
              </div>
            </div>

            <div
              data-animate
              className="absolute -top-10 -right-10 md:-right-12 lg:-right-14 w-[180px] h-[180px] md:w-[200px] md:h-[200px] p-6 md:p-8 bg-white/98 rounded-[2rem] shadow-xl shadow-white/30 transition-all duration-500 group"
            >
              <div className="w-full h-full flex items-center justify-center -rotate-45 transition-transform duration-500">
                <SyringeSvg color="#00BC7D" />
              </div>
            </div>

            <div
              data-animate
              className="absolute top-14 -right-10 md:-right-12 lg:-right-93 w-60 h-60 md:w-80 md:h-80 bg-transparent rounded-[2rem] transition-all duration-500 group"
              style={{
                backgroundImage: `
                  repeating-linear-gradient(45deg, transparent, transparent 10px, rgba(255, 255, 255, 0.3) 10px, rgba(255, 255, 255, 0.3) 12px)
                `,
              }}
            />

            <div
              data-animate
              className="absolute -bottom-5 -right-20 md:-right-24 lg:-right-28 xl:-right-32 w-[200px] h-[200px] md:w-[220px] md:h-[220px] p-8 bg-white/98 rounded-[2rem] shadow-xl shadow-white/30 transition-all duration-500 group"
            >
              <div className="w-full h-full flex items-center justify-center -rotate-45 transition-transform duration-500">
                <HeartMuscleSvg color="#00BC7D" />
              </div>
            </div>

            <div
              data-animate
              className="absolute -bottom-12 md:-bottom-16 lg:-bottom-13 left-5 md:left-8 lg:-left-8 w-[144px] h-[144px] md:w-[160px] md:h-[160px] lg:w-[180px] lg:h-[180px] p-6 md:p-8 bg-white/98 rounded-[2rem] shadow-xl shadow-white/30 transition-all duration-500 group"
            >
              <div className="w-full h-full flex items-center justify-center transition-transform duration-500 -rotate-45">
                <HeartPulseHandSvg color="#00BC7D" />
              </div>
            </div>

            <div
              data-animate
              className="absolute bottom-20 md:bottom-24 lg:bottom-28 -left-14 md:-left-18 lg:-left-20 xl:-left-36 w-[112px] h-[112px] md:w-[128px] md:h-[128px] lg:w-[144px] lg:h-[144px] p-5 md:p-6 bg-white/98 rounded-[2rem] shadow-xl shadow-white/30 transition-all duration-500 group"
            >
              <div className="w-full h-full flex items-center justify-center -rotate-45 transition-transform duration-500">
                <StethoscopeSvg color="#00BC7D" />
              </div>
            </div>

            <div
              data-animate
              className="absolute bottom-52 md:bottom-56 lg:bottom-60 -right-16 md:-right-20 lg:-right-24 w-5 h-5 md:w-6 md:h-6 bg-white/90 rounded-md shadow-lg transition-all duration-300"
            />
            <div
              data-animate
              className="absolute bottom-40 md:bottom-44 lg:bottom-48 -right-20 md:-right-24 lg:-right-28 w-5 h-5 md:w-6 md:h-6 bg-transparent border-2 border-white/70 rounded-sm transition-all duration-300"
            />

            <div
              data-animate
              className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[350px] h-[350px] md:w-[400px] md:h-[400px] lg:w-[450px] lg:h-[450px] xl:w-[500px] xl:h-[500px] p-5 md:p-6 bg-gradient-to-br from-emerald-500 via-emerald-600 to-emerald-700 rounded-[2rem] shadow-2xl shadow-emerald-500/50 transition-all duration-700"
            >
              <div className="relative w-full h-full overflow-hidden rounded-[1.5rem]">
                <div className="absolute inset-0 overflow-hidden -top-22 -left-22 w-[550px] h-[550px] md:w-[600px] md:h-[600px] lg:w-[650px] lg:h-[650px] -rotate-45">
                  <Image
                    src="/images/landing-hero.png"
                    alt="Medical Professionals"
                    width={650}
                    height={650}
                    className="w-full h-full object-cover transition-transform duration-1000"
                    priority
                  />
                </div>
                <div className="absolute inset-0 bg-gradient-to-br from-transparent via-transparent to-emerald-900/20 rounded-[1.5rem] pointer-events-none" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
