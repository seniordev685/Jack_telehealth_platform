'use client'

import { useEffect, useState } from 'react'
import { Loading } from '@/components/ui/loading'
import { LandingHeader } from '@/components/landing/landing-header'
import { HeroSection } from '@/components/landing/hero-section'
import { FeaturesSection } from '@/components/landing/features-section'
import { HowItWorksSection } from '@/components/landing/how-it-works-section'
import { TestimonialsSection } from '@/components/landing/testimonials-section'
import { CTASection } from '@/components/landing/cta-section'
import { Footer } from '@/components/landing/footer'
import { ScrollToTop } from '@/components/landing/scroll-to-top'

export function LandingPageWrapper() {
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    const timer = setTimeout(() => {
      setIsLoading(false)
    }, 3000)

    document.documentElement.style.scrollBehavior = 'smooth'

    return () => {
      clearTimeout(timer)
      document.documentElement.style.scrollBehavior = 'auto'
    }
  }, [])

  return (
    <>
      <div className="min-h-screen bg-background">
        <LandingHeader />
        <main>
          <HeroSection />
          <FeaturesSection />
          <HowItWorksSection />
          <TestimonialsSection />
          <CTASection />
        </main>
        <Footer />
      </div>
      <ScrollToTop />
      {isLoading && <Loading animationPath="/lottie/loading-white.json" />}
    </>
  )
}
