import { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { Quote } from 'lucide-react'
import Image from 'next/image'

const jenniferImage = '/images/clients/professional_busines_2b4229d2.jpg'
const michaelImage = '/images/clients/doctor.jpg'
const sarahImage = '/images/clients/old-patient.jpg'

function AnimatedMetric({
  number,
  label,
  index,
  isVisible,
  numberClassName = 'text-3xl md:text-4xl font-bold text-primary mb-2',
  labelClassName = 'text-sm text-muted-foreground font-medium',
  testIdPrefix = 'metric',
  numberStyle,
  labelStyle,
}: {
  number: string
  label: string
  index: number
  isVisible: boolean
  numberClassName?: string
  labelClassName?: string
  testIdPrefix?: string
  numberStyle?: React.CSSProperties
  labelStyle?: React.CSSProperties
}) {
  const parseNumber = (str: string) => {
    const hasPlus = str.includes('+')
    const hasDollar = str.includes('$')
    const hasPercent = str.includes('%')
    const hasM = str.includes('M')

    const numStr = str.replace(/[^0-9.]/g, '')
    const value = parseFloat(numStr)

    return { value, hasPlus, hasDollar, hasPercent, hasM }
  }

  const { value, hasPlus, hasDollar, hasPercent, hasM } = parseNumber(number)
  const [displayValue, setDisplayValue] = useState(0)
  const hasAnimated = useRef(false)

  useEffect(() => {
    if (isVisible && !hasAnimated.current) {
      hasAnimated.current = true
      const duration = 2000
      const startTime = Date.now()
      const startValue = 0
      const endValue = value

      const animate = () => {
        const now = Date.now()
        const elapsed = now - startTime
        const progress = Math.min(elapsed / duration, 1)

        const easeOut = 1 - Math.pow(1 - progress, 3)
        const currentValue = startValue + (endValue - startValue) * easeOut

        setDisplayValue(currentValue)

        if (progress < 1) {
          requestAnimationFrame(animate)
        } else {
          setDisplayValue(endValue)
        }
      }

      setTimeout(
        () => {
          requestAnimationFrame(animate)
        },
        300 + index * 100
      )
    }
  }, [isVisible, value, index])

  const formatNumber = (num: number) => {
    let formatted = ''

    if (hasDollar) formatted += '$'

    if (hasM) {
      formatted += Math.round(num).toLocaleString()
      formatted += 'M'
    } else if (hasPercent) {
      formatted += Math.round(num).toLocaleString()
      formatted += '%'
    } else {
      formatted += Math.round(num).toLocaleString()
    }

    if (hasPlus) formatted += '+'

    return formatted
  }

  return (
    <div className="text-center" data-testid={testIdPrefix}>
      <div
        className={numberClassName}
        style={numberStyle}
        data-testid={`text-${testIdPrefix}-number`}
      >
        {formatNumber(displayValue)}
      </div>
      <div className={labelClassName} style={labelStyle} data-testid={`text-${testIdPrefix}-label`}>
        {label}
      </div>
    </div>
  )
}

export function TestimonialsSection() {
  const sectionRefs = useRef<(HTMLDivElement | null)[]>([])
  const [expandedTestimonial, setExpandedTestimonial] = useState<number | null>(0)
  const [visibleSections, _setVisibleSections] = useState<Set<number>>(new Set())
  return (
    <section
      id="testimonials"
      ref={el => {
        sectionRefs.current[5] = el as HTMLDivElement | null
      }}
      className="py-12 sm:py-16 md:py-24 bg-card relative"
    >
      <Image
        src="/images/landing-testimonials.png"
        alt="Testimonials"
        fill
        className="absolute inset-0 object-cover opacity-5"
      />
      <div className="container mx-auto px-4 relative z-10">
        <div className="mx-auto max-w-2xl text-center mb-16">
          <h2 className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl text-balance">
            Loved by Patients and Providers
          </h2>
          <p className="mt-4 text-lg text-muted-foreground text-pretty">
            See what our community has to say about their experience.
          </p>
        </div>
      </div>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="mb-8 sm:mb-12 md:mb-16">
          <div
            className={`flex flex-col md:flex-row gap-4 sm:gap-6 ${
              expandedTestimonial !== null ? 'items-start' : 'items-stretch'
            }`}
          >
            {[
              {
                image: jenniferImage,
                quote:
                  'Finally found a therapist who truly understands my experience as a Black woman. The identity filters made all the difference.',
                author: 'Jennifer Martinez',
                role: 'Patient',
                label: 'Patients',
                description:
                  "I've tried so many different platforms, but this is the only one that truly feels like a therapist-first experience.",
                bgColor: 'bg-pink-500',
                iconBg: 'bg-blue-400',
                iconText: 'B<',
              },
              {
                image: michaelImage,
                quote:
                  'The platform has streamlined my practice. The scheduling, payments, and note-taking all in one place. My patients love it..',
                author: 'Dr. Sarah Chen',
                role: 'Therapist',
                label: 'Providers',
                description:
                  'I love how easy it is to find and connect with patients. The platform has made my practice more efficient and my patients more satisfied.',
                bgColor: 'bg-green-500',
                iconBg: 'bg-blue-600',
                iconText: 'k',
              },
              {
                image: sarahImage,
                quote:
                  'As a non-binary person, finding affirming care was always a challenge. MindfulCare made it easy to find providers who use my pronouns.',
                author: 'Alex Rivera',
                role: 'Patient',
                label: 'Patients',
                description:
                  "I've been a therapist for 10 years, and I've never had a platform that truly feels like a therapist-first experience.",
                bgColor: 'bg-purple-500',
                iconBg: 'bg-blue-400',
                iconText: 'U',
              },
            ].map((testimonial, index) => (
              <div
                key={index}
                className={`relative transition-all duration-500 ease-in-out ${
                  expandedTestimonial === index
                    ? 'md:flex-[2] w-full'
                    : expandedTestimonial !== null
                      ? 'md:flex-1 opacity-70'
                      : 'md:flex-1'
                }`}
                style={{
                  transitionProperty: 'flex, width, opacity',
                }}
              >
                {expandedTestimonial === index && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.98 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.98 }}
                    transition={{ duration: 0.4, ease: 'easeInOut' }}
                    className={`relative overflow-hidden rounded-t-2xl transition-all duration-700 ${
                      visibleSections.has(5)
                        ? 'opacity-100 translate-y-0'
                        : 'opacity-0 translate-y-12'
                    }`}
                    style={{ transitionDelay: `${index * 100}ms` }}
                    data-testid={`card-testimonial-expanded-${index}`}
                  >
                    <div className="flex flex-col md:flex-row bg-emerald-900 rounded-2xl overflow-hidden">
                      <div className="relative md:w-64 flex-shrink-0 transition-all duration-500 ease-in-out">
                        <div
                          className={`relative h-full min-h-[300px] ${testimonial.bgColor} flex items-center justify-center overflow-hidden`}
                        >
                          <img
                            src={testimonial.image}
                            alt={testimonial.author}
                            className="w-full h-full object-cover"
                            style={{
                              imageRendering: 'auto',
                              backfaceVisibility: 'hidden',
                              transform: 'translateZ(0)',
                            }}
                          />
                          {/* Icon overlay
                          <div
                            className={`absolute bottom-4 left-4 ${testimonial.iconBg} w-12 h-12 rounded-lg flex items-center justify-center shadow-lg`}
                          >
                            <span className="text-white font-bold text-lg">
                              {testimonial.iconText}
                            </span>
                          </div> */}
                        </div>
                      </div>

                      <div className="flex-1 p-4 sm:p-5 md:p-6 flex flex-col justify-between">
                        <div className="relative flex-1">
                          <Quote className="absolute -top-1 -left-1 sm:-top-2 sm:-left-2 h-8 w-8 sm:h-10 sm:w-10 md:h-12 md:w-12 text-white/20 rotate-180" />

                          <p
                            className="text-white text-base sm:text-lg md:text-xl leading-relaxed mt-8 sm:mt-10 md:mt-12 relative z-10"
                            data-testid={`text-testimonial-quote-${index}`}
                          >
                            {testimonial.quote}
                          </p>

                          <Quote className="absolute -bottom-2 -right-1 sm:-bottom-4 sm:-right-2 h-8 w-8 sm:h-10 sm:w-10 md:h-12 md:w-12 text-white/20" />
                        </div>

                        <div className="mt-6 sm:mt-8 md:mt-10">
                          <p
                            className="text-white font-bold text-lg sm:text-xl mb-1"
                            data-testid={`text-testimonial-author-${index}`}
                          >
                            {testimonial.author}
                          </p>
                          <p
                            className="text-white/80 text-sm sm:text-base"
                            data-testid={`text-testimonial-role-${index}`}
                          >
                            {testimonial.role}
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 sm:mt-4">
                      <p className="font-bold text-lg sm:text-xl mb-1 sm:mb-2">
                        {testimonial.label}
                      </p>
                      <p className="text-muted-foreground text-sm sm:text-base">
                        {testimonial.description}
                      </p>
                    </div>
                  </motion.div>
                )}

                {expandedTestimonial !== index && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.98 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.98 }}
                    transition={{ duration: 0.4, ease: 'easeInOut' }}
                    className={`relative cursor-pointer transition-all duration-500 ease-in-out hover:scale-105 ${
                      visibleSections.has(5)
                        ? 'opacity-100 translate-y-0'
                        : 'opacity-0 translate-y-12'
                    }`}
                    style={{ transitionDelay: `${index * 100}ms` }}
                    onClick={() => {
                      setExpandedTestimonial(expandedTestimonial === index ? null : index)
                    }}
                    data-testid={`card-testimonial-compact-${index}`}
                  >
                    <div className="relative rounded-2xl overflow-hidden">
                      <div
                        className={`relative aspect-[3/4] ${testimonial.bgColor} flex overflow-hidden`}
                      >
                        <img
                          src={testimonial.image}
                          alt={testimonial.author}
                          className="w-full h-full object-cover"
                          style={{
                            imageRendering: 'auto',
                            backfaceVisibility: 'hidden',
                            transform: 'translateZ(0)',
                          }}
                        />
                        {/* Icon overlay at bottom
                        <div
                          className={`absolute bottom-4 left-4 ${testimonial.iconBg} w-12 h-12 rounded-lg flex items-center justify-center shadow-lg`}
                        >
                          <span className="text-white font-bold text-lg">
                            {testimonial.iconText}
                          </span>
                        </div> */}
                      </div>
                    </div>

                    <div className="mt-3 sm:mt-4 ml-2 sm:ml-4">
                      <p className="font-semibold text-lg sm:text-xl">{testimonial.label}</p>
                    </div>
                  </motion.div>
                )}
              </div>
            ))}
          </div>
        </div>

        <div
          className={`grid grid-cols-2 md:grid-cols-4 items-center justify-center gap-0 transition-all duration-700 ${
            visibleSections.has(5) ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8'
          }`}
          style={{ transitionDelay: '300ms' }}
        >
          {[
            { number: '200+', label: 'Product Teams' },
            { number: '127', label: 'Death Spirals Prevented' },
            { number: '$254M', label: 'Disasters Avoided' },
            { number: '80%', label: 'Avg Success Rate' },
          ].map((metric, index) => (
            <div
              key={index}
              className={`flex items-center justify-center ${
                index < 3 && index % 2 === 0 ? 'border-r' : index === 1 ? 'md:border-r' : ''
              } ${index < 2 ? 'border-b md:border-b-0' : ''}`}
            >
              <div className="flex flex-col items-center py-4 sm:py-6 px-2">
                <AnimatedMetric
                  number={metric.number}
                  label={metric.label}
                  index={index}
                  isVisible={visibleSections.has(5)}
                  numberClassName="text-xl sm:text-2xl md:text-3xl lg:text-4xl font-bold mb-1 sm:mb-2"
                  labelClassName="text-[10px] sm:text-xs md:text-sm font-medium text-center"
                  numberStyle={{
                    color: '#209268',
                  }}
                  labelStyle={{
                    color: '#374151',
                  }}
                  testIdPrefix="metric"
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
