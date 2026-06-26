'use client'

// import { Badge } from '@/components/ui/badge'
import { Lightbulb, Mail, TrendingUp } from 'lucide-react'
import Image from 'next/image'
import { motion, useInView, type Variants } from 'framer-motion'
import { useRef } from 'react'

const steps = [
  {
    step: '1',
    title: 'Find Your Provider',
    description:
      'Search by identity, specialty, insurance, and availability. View detailed profiles with clinical bios and identity badges.',
    icon: Lightbulb,
    color: 'bg-sky-600',
    connectionColor: 'bg-sky-600',
    connectionGradient: 'from-transparent via-sky-600 to-transparent',
    stepBorderColor: '#0084D1',
  },
  {
    step: '2',
    title: 'Book Your Session',
    description:
      "See your estimated cost upfront and book directly on the provider's calendar. Appointments hold for 10 minutes during checkout.",
    icon: Mail,
    color: 'bg-red-500',
    connectionColor: 'bg-red-500',
    connectionGradient: 'from-sky-600 to-red-500',
    stepBorderColor: '#FB2C36',
  },
  {
    step: '3',
    title: 'Start Your Care Journey',
    description:
      'Join your secure video session from any device. Access your care history, notes, and communicate with your provider anytime.',
    icon: TrendingUp,
    color: 'bg-teal-500',
    connectionColor: 'bg-teal-500',
    connectionGradient: 'from-red-500 to-teal-500',
    stepBorderColor: '#00BBA7',
  },
]

export function HowItWorksSection() {
  const sectionRef = useRef(null)
  const isInView = useInView(sectionRef, { once: true, margin: '-100px' })

  const containerVariants: Variants = {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: {
        staggerChildren: 0.3,
        delayChildren: 0.2,
      },
    },
  }

  const stepVariants: Variants = {
    hidden: { opacity: 0, scale: 0.8, y: 50 },
    visible: {
      opacity: 1,
      scale: 1,
      y: 0,
      transition: {
        duration: 0.6,
        type: 'spring',
        stiffness: 100,
      },
    },
  }

  const headerVariants: Variants = {
    hidden: { opacity: 0, y: 20 },
    visible: {
      opacity: 1,
      y: 0,
      transition: {
        duration: 0.6,
      },
    },
  }

  const lineVariants: Variants = {
    hidden: { scaleX: 0, opacity: 0 },
    visible: {
      scaleX: 1,
      opacity: 1,
      transition: {
        duration: 0.8,
      },
    },
  }

  return (
    <section
      ref={sectionRef}
      id="how-it-works"
      className="py-20 md:py-32 bg-primary relative overflow-hidden"
    >
      <Image
        src="/images/landing-world.png"
        alt="World Map"
        width={1920}
        height={1080}
        className="absolute inset-0 top-0 object-cover opacity-50"
      />
      <div className="container mx-auto px-4 relative z-10">
        <motion.div
          className="mx-auto max-w-2xl text-center mb-16"
          variants={headerVariants}
          initial="hidden"
          animate={isInView ? 'visible' : 'hidden'}
        >
          <h2 className="text-3xl font-bold tracking-tight text-white sm:text-4xl text-balance">
            Getting Started is Simple
          </h2>
          <p className="mt-4 text-lg text-white text-pretty">
            Find the right provider and start your care journey in minutes.
          </p>
        </motion.div>

        <motion.div
          className="flex flex-col lg:flex-row items-center justify-center gap-8 lg:gap-0 relative"
          variants={containerVariants}
          initial="hidden"
          animate={isInView ? 'visible' : 'hidden'}
        >
          {steps.map((step, index) => {
            const isLast = index === steps.length - 1
            const nextStep = !isLast ? steps[index + 1] : null

            return (
              <div key={step.step} className="flex flex-col lg:flex-row items-center">
                <motion.div
                  className="relative flex flex-col items-center text-center"
                  variants={stepVariants}
                  whileHover={{ scale: 1.05 }}
                  transition={{ type: 'spring', stiffness: 300 }}
                >
                  <motion.div
                    className="relative -mb-10 sm:-mb-14 lg:-mb-18 z-20"
                    initial={{ opacity: 0, y: -20 }}
                    animate={isInView ? { opacity: 1, y: 0 } : { opacity: 0, y: -20 }}
                    transition={{ delay: 0.3 + index * 0.3, duration: 0.5 }}
                  >
                    <span
                      className="text-6xl sm:text-7xl lg:text-9xl font-bold text-white"
                      style={{
                        WebkitTextStroke: `4px ${step.stepBorderColor}`,
                        WebkitTextFillColor: 'white',
                      }}
                    >
                      {step.step}
                    </span>
                  </motion.div>

                  <div
                    className={`relative h-52 w-52 sm:h-64 sm:w-64 lg:h-80 lg:w-80 rounded-full ${step.color} border-8 lg:border-12 border-white text-white shadow-xl flex flex-col items-center justify-center pt-8 sm:pt-10 lg:pt-12 pb-6 sm:pb-8 px-4 sm:px-6`}
                  >
                    <h3 className="text-base sm:text-lg lg:text-xl font-semibold uppercase mb-2 lg:mb-3 text-center">
                      {step.title}
                    </h3>

                    <p className="text-xs sm:text-sm text-center leading-relaxed">
                      {step.description}
                    </p>
                  </div>
                </motion.div>

                {!isLast && nextStep && (
                  <>
                    {/* Mobile/Tablet: Vertical connector */}
                    <motion.div
                      className="lg:hidden flex flex-col items-center py-4"
                      variants={lineVariants}
                      initial="hidden"
                      animate={isInView ? 'visible' : 'hidden'}
                      transition={{ delay: 0.5 + index * 0.3 }}
                    >
                      <div className={`w-3 h-3 rounded-full ${step.connectionColor}`} />
                      <div className={`w-1 h-12 bg-gradient-to-b ${nextStep.connectionGradient}`} />
                      <div className={`w-3 h-3 rounded-full ${nextStep.connectionColor}`} />
                    </motion.div>

                    {/* Desktop: Horizontal connector */}
                    <motion.div
                      className="hidden lg:block relative"
                      style={{ width: '120px', height: '256px' }}
                      variants={lineVariants}
                      initial="hidden"
                      animate={isInView ? 'visible' : 'hidden'}
                      transition={{ delay: 0.5 + index * 0.3 }}
                    >
                      <div className="absolute top-1/2 left-0 right-0 flex items-center -translate-y-1/2">
                        <div
                          className={`w-3 h-3 rounded-full ${step.connectionColor} z-10 flex-shrink-0`}
                        />
                        <div
                          className={`flex-1 h-1 bg-gradient-to-r ${nextStep.connectionGradient}`}
                        />
                        <div
                          className={`w-3 h-3 rounded-full ${nextStep.connectionColor} z-10 flex-shrink-0`}
                        />
                      </div>
                    </motion.div>
                  </>
                )}
              </div>
            )
          })}
        </motion.div>
      </div>
    </section>
  )
}
