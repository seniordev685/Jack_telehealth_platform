'use client'

import { SignUpForm } from '@/components/auth/signup-form'
import Link from 'next/link'
import Image from 'next/image'
import { AnimatedBackground } from '@/components/landing/animated-background'
import { useEffect, useRef } from 'react'

export default function SignUpPage() {
  const contentRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (contentRef.current) {
      contentRef.current.style.opacity = '0'
      contentRef.current.style.transform = 'translateY(30px)'
      contentRef.current.style.transition = 'none'
      requestAnimationFrame(() => {
        if (contentRef.current) {
          contentRef.current.style.transition =
            'opacity 1s cubic-bezier(0.4, 0, 0.2, 1), transform 1s cubic-bezier(0.4, 0, 0.2, 1)'
          contentRef.current.style.opacity = '1'
          contentRef.current.style.transform = 'translateY(0)'
        }
      })
    }
  }, [])

  return (
    <div className="min-h-screen flex relative overflow-hidden">
      {/* Animated Background */}
      <div className="absolute inset-0 bg-gradient-to-br from-primary via-primary/95 to-accent">
        <AnimatedBackground />
      </div>

      {/* Gradient Overlays */}
      <div className="absolute inset-0 bg-gradient-to-br from-primary/85 via-primary/65 to-accent/85 z-[1]" />
      <div className="absolute inset-0 bg-gradient-to-t from-primary/40 via-transparent to-transparent z-[1]" />

      {/* Decorative Elements */}
      <div className="absolute left-8 md:left-10 top-16 md:top-20 flex flex-col gap-2 opacity-25 z-[2]">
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
      <div className="absolute right-16 md:right-20 bottom-16 md:bottom-20 flex flex-col gap-2 opacity-25 z-[2]">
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

      <div className="absolute left-24 md:left-32 top-32 md:top-40 opacity-20 z-[2] animate-pulse">
        <div className="h-4 w-4 border-2 border-white/80 rotate-45 shadow-[0_0_8px_rgba(255,255,255,0.3)]" />
      </div>
      <div
        className="absolute right-24 md:right-32 bottom-32 md:bottom-40 opacity-20 z-[2] animate-pulse"
        style={{ animationDelay: '0.6s', animationDuration: '3s' }}
      >
        <div className="h-4 w-4 border-2 border-white/80 rotate-45 shadow-[0_0_8px_rgba(255,255,255,0.3)]" />
      </div>
      <div
        className="absolute left-1/2 top-1/3 opacity-20 z-[2] animate-pulse"
        style={{ animationDelay: '1.2s', animationDuration: '2.5s' }}
      >
        <div className="h-3 w-3 border-2 border-white/80 rotate-45 shadow-[0_0_6px_rgba(255,255,255,0.3)]" />
      </div>

      {/* Left Side - Branding */}
      <div className="hidden lg:flex lg:w-1/2 relative z-[3]">
        <div className="relative w-full flex flex-col justify-between p-12 md:p-16">
          <Link href="/" className="flex items-center gap-3 group">
            <div className="relative">
              <Image
                src="/white-logo.png"
                alt="Jack Teletherapy"
                width={140}
                height={150}
                className="transition-transform duration-300 group-hover:scale-105"
              />
            </div>
          </Link>

          <div ref={contentRef} className="space-y-6">
            <div className="space-y-4">
              <h1 className="text-5xl md:text-6xl lg:text-7xl font-bold text-white uppercase tracking-tight leading-[1.05] drop-shadow-lg">
                <span className="block transform transition-transform duration-300 hover:translate-x-1">
                  START YOUR
                </span>
                <span className="block bg-gradient-to-r from-white via-white/95 to-white/80 bg-clip-text text-transparent transform transition-transform duration-300 hover:translate-x-1">
                  JOURNEY
                </span>
              </h1>

              <div className="h-1.5 w-64 md:w-96 bg-gradient-to-r from-white/40 via-white/30 to-transparent rounded-full" />

              <h2 className="text-2xl md:text-3xl lg:text-4xl text-white/98 font-medium leading-relaxed drop-shadow-md max-w-2xl">
                Find the care you deserve
              </h2>
            </div>

            <p className="text-lg md:text-xl text-white/90 max-w-xl leading-relaxed drop-shadow-sm">
              Join thousands who have found providers who truly understand their unique needs and
              experiences. Your path to wellness starts here.
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-4">
              <div className="flex items-center gap-2">
                <div className="h-2 w-2 rounded-full bg-white/80 animate-pulse" />
                <span className="text-white/80 text-sm font-medium">Verified Providers</span>
              </div>
              <div className="h-4 w-px bg-white/40" />
              <div className="flex items-center gap-2">
                <div
                  className="h-2 w-2 rounded-full bg-white/80 animate-pulse"
                  style={{ animationDelay: '0.5s' }}
                />
                <span className="text-white/80 text-sm font-medium">Secure Sessions</span>
              </div>
              <div className="h-4 w-px bg-white/40" />
              <div className="flex items-center gap-2">
                <div
                  className="h-2 w-2 rounded-full bg-white/80 animate-pulse"
                  style={{ animationDelay: '1s' }}
                />
                <span className="text-white/80 text-sm font-medium">HIPAA Compliant</span>
              </div>
            </div>
          </div>

          <p className="text-white/60 text-sm">
            Trusted by thousands nationwide · Secure · Private
          </p>
        </div>
      </div>

      {/* Right Side - Form */}
      <div className="flex-1 flex items-center justify-center p-8 relative z-[3]">
        <div className="w-full max-w-md">
          <div className="lg:hidden flex items-center gap-3 mb-8">
            <div className="relative">
              <Image src="/white-logo.png" alt="Jack Teletherapy" width={120} height={130} />
            </div>
          </div>

          <div className="backdrop-blur-md bg-white/95 rounded-2xl shadow-2xl border border-white/20 p-6 md:p-8">
            <SignUpForm />
          </div>
        </div>
      </div>
    </div>
  )
}
