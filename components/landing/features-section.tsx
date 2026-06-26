'use client'

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { IdentifySearchSvg } from '../svg/IdentifySearchSvg'
import { BookingSvg } from '../svg/BookingSvg'
import { VideoSessionSvg } from '../svg/VideoSessionSvg'
import { InsecureSvg } from '../svg/InsecureSvg'
import { PaymentsSvg } from '../svg/PaymentsSvg'
import { LaptopChatSvg } from '../svg/LaptopChatSvg'
import { motion } from 'framer-motion'
import { useInView } from 'framer-motion'
import { useRef } from 'react'

const features = [
  {
    icon: <IdentifySearchSvg color="#016a58" />,
    title: 'Identity-Affirming Search',
    description:
      'Filter by identity (BIPOC, LGBTQ+, Christian, etc.), insurance, specialty, and more to find providers who understand you.',
  },
  {
    icon: <BookingSvg color="#016a58" />,
    title: 'Real-Time Booking',
    description:
      "See providers' next available slots and your estimated costs. Book instantly with our integrated calendar system.",
  },
  {
    icon: <VideoSessionSvg color="#016a58" />,
    title: 'Secure Video Sessions',
    description:
      'HIPAA-compliant video, voice, or text sessions with screen sharing and session recording options.',
  },
  {
    icon: <InsecureSvg color="#016a58" />,
    title: 'Insurance Integration',
    description:
      'Shadow claim calculations show your real costs upfront. We work with 5 major insurance payers.',
  },
  {
    icon: <PaymentsSvg color="#016a58" />,
    title: 'Seamless Payments',
    description:
      'Secure payment processing with automatic receipts and billing history for easy expense tracking.',
  },
  {
    icon: <LaptopChatSvg color="#016a58" />,
    title: 'Async Care Coordination',
    description:
      'Message your provider between sessions for questions, updates, or care coordination.',
  },
]

export function FeaturesSection() {
  const sectionRef = useRef(null)
  const isInView = useInView(sectionRef, { once: true, margin: '-100px' })

  const containerVariants = {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: {
        staggerChildren: 0.1,
        delayChildren: 0.2,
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

  const headerVariants = {
    hidden: { opacity: 0, y: 20 },
    visible: {
      opacity: 1,
      y: 0,
      transition: {
        duration: 0.6,
      },
    },
  }

  return (
    <section
      ref={sectionRef}
      id="features"
      className="relative py-20 md:py-32 bg-background overflow-hidden"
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
              id="dot-pattern"
              x="0"
              y="0"
              width="60"
              height="60"
              patternUnits="userSpaceOnUse"
            >
              <circle cx="0" cy="0" r="1.5" fill="currentColor" className="text-primary" />
              <circle cx="60" cy="0" r="1.5" fill="currentColor" className="text-primary" />
              <circle cx="0" cy="60" r="1.5" fill="currentColor" className="text-primary" />
              <circle cx="60" cy="60" r="1.5" fill="currentColor" className="text-primary" />
              <circle cx="30" cy="30" r="1.5" fill="currentColor" className="text-primary" />
            </pattern>

            <pattern
              id="line-pattern"
              x="0"
              y="0"
              width="60"
              height="60"
              patternUnits="userSpaceOnUse"
            >
              <line
                x1="0"
                y1="0"
                x2="60"
                y2="0"
                stroke="currentColor"
                strokeWidth="0.5"
                className="text-primary"
              />
              <line
                x1="0"
                y1="60"
                x2="60"
                y2="60"
                stroke="currentColor"
                strokeWidth="0.5"
                className="text-primary"
              />
              <line
                x1="0"
                y1="0"
                x2="0"
                y2="60"
                stroke="currentColor"
                strokeWidth="0.5"
                className="text-primary"
              />
              <line
                x1="60"
                y1="0"
                x2="60"
                y2="60"
                stroke="currentColor"
                strokeWidth="0.5"
                className="text-primary"
              />
              <line
                x1="0"
                y1="0"
                x2="60"
                y2="60"
                stroke="currentColor"
                strokeWidth="0.3"
                className="text-primary"
                opacity="0.5"
              />
              <line
                x1="60"
                y1="0"
                x2="0"
                y2="60"
                stroke="currentColor"
                strokeWidth="0.3"
                className="text-primary"
                opacity="0.5"
              />
            </pattern>

            <radialGradient id="dot-gradient" cx="50%" cy="50%">
              <stop offset="0%" stopColor="currentColor" stopOpacity="0.08" />
              <stop offset="50%" stopColor="currentColor" stopOpacity="0.04" />
              <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
            </radialGradient>
          </defs>

          <rect width="100%" height="100%" fill="url(#dot-pattern)" />
          <rect width="100%" height="100%" fill="url(#line-pattern)" opacity="0.6" />
          <rect width="100%" height="100%" fill="url(#dot-gradient)" />
        </svg>

        <div className="absolute top-0 left-0 w-full h-full">
          <div className="absolute top-1/4 left-0 w-full h-px bg-gradient-to-r from-transparent via-primary/8 to-transparent" />
          <div className="absolute top-1/2 left-0 w-full h-px bg-gradient-to-r from-transparent via-primary/8 to-transparent" />
          <div className="absolute top-3/4 left-0 w-full h-px bg-gradient-to-r from-transparent via-primary/8 to-transparent" />

          <div className="absolute top-0 left-1/4 w-px h-full bg-gradient-to-b from-transparent via-primary/5 to-transparent" />
          <div className="absolute top-0 right-1/4 w-px h-full bg-gradient-to-b from-transparent via-primary/5 to-transparent" />
        </div>
      </div>

      <div className="container mx-auto px-4 relative z-10">
        <motion.div
          className="mx-auto max-w-2xl text-center mb-16"
          variants={headerVariants}
          initial="hidden"
          animate={isInView ? 'visible' : 'hidden'}
        >
          <h2 className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl text-balance">
            Everything You Need for Better Care
          </h2>
          <p className="mt-4 text-lg text-muted-foreground text-pretty">
            Our platform is designed to make finding and receiving care as seamless as possible.
          </p>
        </motion.div>

        <motion.div
          className="grid gap-6 md:grid-cols-2 lg:grid-cols-3"
          variants={containerVariants}
          initial="hidden"
          animate={isInView ? 'visible' : 'hidden'}
        >
          {features.map(feature => (
            <motion.div key={feature.title} variants={itemVariants}>
              <Card className="border-none hover:border-primary/50 bg-transparent shadow-none hover:shadow-2xl transition-all duration-400 hover:scale-105">
                <CardHeader className="flex flex-col items-center gap-4">
                  <motion.div
                    className="flex h-24 w-24 items-center justify-center rounded-lg mb-4"
                    whileHover={{ scale: 1.1, rotate: 5 }}
                    transition={{ type: 'spring', stiffness: 300 }}
                  >
                    {feature.icon}
                  </motion.div>
                  <CardTitle className="text-foreground text-emerald-700 text-2xl font-bold">
                    {feature.title}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <CardDescription className="text-muted-foreground text-base text-center">
                    {feature.description}
                  </CardDescription>
                </CardContent>
              </Card>
            </motion.div>
          ))}
        </motion.div>
      </div>
    </section>
  )
}
