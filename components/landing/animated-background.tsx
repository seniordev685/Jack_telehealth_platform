'use client'

import { useEffect, useRef } from 'react'

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  radius: number
  opacity: number
  color: string
  baseRadius: number
  pulseSpeed: number
}

interface Rectangle {
  x: number
  y: number
  width: number
  height: number
  rotation: number
  rotationSpeed: number
  vx: number
  vy: number
  opacity: number
  baseOpacity: number
  color: string
}

interface HeartPulse {
  x: number
  y: number
  radius: number
  maxRadius: number
  opacity: number
  speed: number
  life: number
  maxLife: number
  intensity: number
}

interface HeartRateMonitor {
  baseBPM: number
  currentBPM: number
  timeSinceLastBeat: number
  nextBeatInterval: number
  variation: number
  pulseHistory: number[]
}

interface ECGWave {
  x: number
  y: number
  points: number[]
  offset: number
  speed: number
  amplitude: number
}

export function AnimatedBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const animationFrameRef = useRef<number | undefined>(undefined)
  const particlesRef = useRef<Particle[]>([])
  const rectanglesRef = useRef<Rectangle[]>([])
  const heartPulsesRef = useRef<HeartPulse[]>([])
  const ecgWavesRef = useRef<ECGWave[]>([])
  const mouseRef = useRef({ x: 0, y: 0 })
  const heartRateRef = useRef<HeartRateMonitor>({
    baseBPM: 72,
    currentBPM: 72,
    timeSinceLastBeat: 0,
    nextBeatInterval: 0,
    variation: 0,
    pulseHistory: [],
  })

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const ctx = canvas.getContext('2d', { alpha: true })
    if (!ctx) return

    let animationId: number

    const resizeCanvas = () => {
      const dpr = window.devicePixelRatio || 1
      const rect = canvas.getBoundingClientRect()
      canvas.width = rect.width * dpr
      canvas.height = rect.height * dpr
      ctx.scale(dpr, dpr)
      canvas.style.width = `${rect.width}px`
      canvas.style.height = `${rect.height}px`
    }

    resizeCanvas()
    window.addEventListener('resize', resizeCanvas)

    const particleCount = Math.min(70, Math.floor((window.innerWidth * window.innerHeight) / 12000))
    const particleColors = [
      'rgba(255, 255, 255, 0.15)',
      'rgba(255, 255, 255, 0.2)',
      'rgba(255, 255, 255, 0.25)',
      'rgba(255, 255, 255, 0.1)',
    ]

    particlesRef.current = Array.from({ length: particleCount }, () => {
      const baseRadius = Math.random() * 2.5 + 1
      return {
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height,
        vx: (Math.random() - 0.5) * 0.3,
        vy: (Math.random() - 0.5) * 0.3,
        radius: baseRadius,
        baseRadius,
        opacity: Math.random() * 0.4 + 0.3,
        color: particleColors[Math.floor(Math.random() * particleColors.length)],
        pulseSpeed: Math.random() * 0.02 + 0.01,
      }
    })

    const rectangleCount = 15
    const rectangleColors = [
      'rgba(255, 255, 255, 0.08)',
      'rgba(255, 255, 255, 0.12)',
      'rgba(255, 255, 255, 0.15)',
      'rgba(255, 255, 255, 0.06)',
    ]

    rectanglesRef.current = Array.from({ length: rectangleCount }, () => {
      const size = Math.random() * 60 + 20
      return {
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height,
        width: size,
        height: size * (0.6 + Math.random() * 0.8),
        rotation: Math.random() * Math.PI * 2,
        rotationSpeed: (Math.random() - 0.5) * 0.02,
        vx: (Math.random() - 0.5) * 0.2,
        vy: (Math.random() - 0.5) * 0.2,
        opacity: Math.random() * 0.3 + 0.1,
        baseOpacity: Math.random() * 0.3 + 0.1,
        color: rectangleColors[Math.floor(Math.random() * rectangleColors.length)],
      }
    })

    const ecgCount = 3
    ecgWavesRef.current = Array.from({ length: ecgCount }, (_, i) => ({
      x: 0,
      y: (canvas.height / (ecgCount + 1)) * (i + 1),
      points: Array(200).fill(0),
      offset: i * 50,
      speed: 0.5 + i * 0.2,
      amplitude: 15 + i * 5,
    }))

    const hr = heartRateRef.current
    hr.baseBPM = 68 + Math.random() * 12
    hr.currentBPM = hr.baseBPM
    hr.nextBeatInterval = (60 / hr.currentBPM) * 1000
    hr.variation = 0

    const handleMouseMove = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect()
      mouseRef.current = {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      }
    }

    const handleMouseLeave = () => {
      mouseRef.current = { x: -1000, y: -1000 }
    }

    const parentElement = canvas.parentElement
    if (parentElement) {
      parentElement.addEventListener('mousemove', handleMouseMove)
      parentElement.addEventListener('mouseleave', handleMouseLeave)
    }

    let time = 0
    let lastFrameTime = performance.now()

    const animate = () => {
      const currentTime = performance.now()
      const deltaTime = Math.min(currentTime - lastFrameTime, 100)
      lastFrameTime = currentTime
      time += deltaTime / 1000

      ctx.clearRect(0, 0, canvas.width, canvas.height)

      const mouse = mouseRef.current
      const mouseInfluenceRadius = 120

      const hr = heartRateRef.current
      hr.timeSinceLastBeat += deltaTime

      hr.variation += (Math.random() - 0.5) * 0.1
      hr.variation = Math.max(-8, Math.min(8, hr.variation))
      hr.currentBPM = hr.baseBPM + hr.variation

      hr.nextBeatInterval = (60 / hr.currentBPM) * 1000

      if (hr.timeSinceLastBeat >= hr.nextBeatInterval) {
        hr.timeSinceLastBeat = 0

        const pulsePositions = [
          { x: canvas.width * 0.15, y: canvas.height * 0.25 },
          { x: canvas.width * 0.85, y: canvas.height * 0.75 },
          { x: canvas.width * 0.5, y: canvas.height * 0.5 },
          { x: canvas.width * 0.3, y: canvas.height * 0.7 },
          { x: canvas.width * 0.7, y: canvas.height * 0.3 },
        ]

        pulsePositions.forEach((pos, posIndex) => {
          heartPulsesRef.current.push({
            x: pos.x,
            y: pos.y,
            radius: 0,
            maxRadius: 180 + Math.random() * 80,
            opacity: 0.6,
            speed: 3.5 + Math.random() * 1.5,
            life: 0,
            maxLife: 120,
            intensity: 1.0,
          })

          setTimeout(
            () => {
              heartPulsesRef.current.push({
                x: pos.x,
                y: pos.y,
                radius: 0,
                maxRadius: 120 + Math.random() * 60,
                opacity: 0.4,
                speed: 2.5 + Math.random() * 1,
                life: 0,
                maxLife: 100,
                intensity: 0.7,
              })
            },
            150 + posIndex * 20
          )
        })

        hr.pulseHistory.push(1.0)
        if (hr.pulseHistory.length > 100) {
          hr.pulseHistory.shift()
        }
      }

      hr.pulseHistory = hr.pulseHistory.map(value => Math.max(0, value - 0.02))

      const drawHeartPulsePath = (
        centerX: number,
        centerY: number,
        scale: number = 1,
        opacity: number = 0.9,
        timeOffset: number = 0
      ) => {
        ctx.save()
        ctx.translate(centerX, centerY)
        ctx.scale(scale, scale)

        ctx.strokeStyle = `rgba(16, 185, 129, ${opacity})`
        ctx.lineWidth = 2
        ctx.lineCap = 'round'
        ctx.lineJoin = 'round'
        ctx.shadowBlur = 20
        ctx.shadowColor = `rgba(16, 185, 129, ${opacity * 0.8})`

        ctx.beginPath()
        const pathWidth = 1680
        const _pathHeight = 210
        const offsetX = -pathWidth / 2
        const _offsetY = 0
        const baseline = 0
        const heartbeatLength = 280

        ctx.moveTo(offsetX, baseline)

        const drawHeartbeat = (startX: number) => {
          ctx.lineTo(startX + 50, baseline)

          ctx.quadraticCurveTo(startX + 55, baseline - 28, startX + 62, baseline - 3)
          ctx.quadraticCurveTo(startX + 64.5, baseline + 22, startX + 67, baseline + 5)

          ctx.quadraticCurveTo(startX + 68.5, baseline - 1, startX + 70, baseline - 2)
          ctx.quadraticCurveTo(startX + 71.5, baseline + 0.5, startX + 73, baseline + 2)

          ctx.quadraticCurveTo(startX + 75, baseline + 18, startX + 79, baseline + 37)
          ctx.quadraticCurveTo(startX + 82, baseline - 22, startX + 86, baseline - 23)
          ctx.quadraticCurveTo(startX + 88.5, baseline + 6, startX + 90, baseline + 37)

          ctx.quadraticCurveTo(startX + 93.5, baseline + 25, startX + 97, baseline + 17)

          ctx.bezierCurveTo(
            startX + 99,
            baseline + 6,
            startX + 103,
            baseline + 6.5,
            startX + 107,
            baseline + 7
          )
          ctx.bezierCurveTo(
            startX + 111,
            baseline + 7.5,
            startX + 113,
            baseline - 1.5,
            startX + 115,
            baseline - 3
          )
          ctx.quadraticCurveTo(startX + 117, baseline - 12, startX + 119, baseline + 5)

          ctx.bezierCurveTo(
            startX + 122,
            baseline + 7,
            startX + 125.5,
            baseline + 4,
            startX + 129,
            baseline - 12
          )
          ctx.bezierCurveTo(
            startX + 130,
            baseline - 7,
            startX + 133.5,
            baseline - 1.5,
            startX + 138,
            baseline - 1
          )

          ctx.quadraticCurveTo(startX + 139, baseline - 0.5, startX + heartbeatLength, baseline)
        }

        const numHeartbeats = 6
        for (let i = 0; i < numHeartbeats; i++) {
          const heartbeatStart = offsetX + i * heartbeatLength
          drawHeartbeat(heartbeatStart)
        }

        ctx.lineTo(offsetX + pathWidth, baseline)

        const pathLength = pathWidth
        const dashArray = 550
        const gapLength = pathLength
        const animationSpeed = 110

        const continuousOffset = (time + timeOffset) * animationSpeed

        const cycleLength = dashArray + gapLength
        const dashOffset = -(continuousOffset % cycleLength)

        ctx.setLineDash([dashArray, gapLength])
        ctx.lineDashOffset = dashOffset

        ctx.globalAlpha = opacity
        ctx.imageSmoothingEnabled = true
        ctx.imageSmoothingQuality = 'high'
        ctx.stroke()

        ctx.globalAlpha = opacity * 0.5
        ctx.lineWidth = 5
        ctx.shadowBlur = 25
        ctx.shadowColor = `rgba(16, 185, 129, ${opacity * 0.6})`
        ctx.stroke()

        ctx.globalAlpha = opacity * 0.3
        ctx.lineWidth = 7
        ctx.shadowBlur = 35
        ctx.stroke()

        ctx.restore()
      }

      rectanglesRef.current.forEach(rect => {
        const dx = mouse.x - rect.x
        const dy = mouse.y - rect.y
        const distance = Math.sqrt(dx * dx + dy * dy)

        if (distance < mouseInfluenceRadius && mouse.x > 0) {
          const force = (mouseInfluenceRadius - distance) / mouseInfluenceRadius
          const angle = Math.atan2(dy, dx)
          rect.vx += Math.cos(angle) * force * 0.1
          rect.vy += Math.sin(angle) * force * 0.1
        }

        rect.x += rect.vx
        rect.y += rect.vy

        rect.rotation += rect.rotationSpeed

        if (rect.x < -rect.width || rect.x > canvas.width + rect.width) {
          rect.vx *= -0.8
          rect.x = Math.max(-rect.width, Math.min(canvas.width + rect.width, rect.x))
        }
        if (rect.y < -rect.height || rect.y > canvas.height + rect.height) {
          rect.vy *= -0.8
          rect.y = Math.max(-rect.height, Math.min(canvas.height + rect.height, rect.y))
        }

        rect.vx *= 0.99
        rect.vy *= 0.99

        rect.opacity = rect.baseOpacity + Math.sin(time * 2 + rect.x * 0.01) * 0.1

        ctx.save()
        ctx.globalAlpha = rect.opacity
        ctx.translate(rect.x + rect.width / 2, rect.y + rect.height / 2)
        ctx.rotate(rect.rotation)
        ctx.fillStyle = rect.color
        ctx.fillRect(-rect.width / 2, -rect.height / 2, rect.width, rect.height)
        ctx.strokeStyle = `rgba(255, 255, 255, ${rect.opacity * 0.5})`
        ctx.lineWidth = 1
        ctx.strokeRect(-rect.width / 2, -rect.height / 2, rect.width, rect.height)
        ctx.restore()
      })

      particlesRef.current.forEach(particle => {
        const dx = mouse.x - particle.x
        const dy = mouse.y - particle.y
        const distance = Math.sqrt(dx * dx + dy * dy)

        if (distance < mouseInfluenceRadius && mouse.x > 0) {
          const force = (mouseInfluenceRadius - distance) / mouseInfluenceRadius
          const angle = Math.atan2(dy, dx)
          particle.vx -= Math.cos(angle) * force * 0.15
          particle.vy -= Math.sin(angle) * force * 0.15
        }

        particle.radius = particle.baseRadius + Math.sin(time * particle.pulseSpeed * 10) * 0.5

        particle.x += particle.vx
        particle.y += particle.vy

        if (particle.x < 0 || particle.x > canvas.width) {
          particle.vx *= -0.8
          particle.x = Math.max(0, Math.min(canvas.width, particle.x))
        }
        if (particle.y < 0 || particle.y > canvas.height) {
          particle.vy *= -0.8
          particle.y = Math.max(0, Math.min(canvas.height, particle.y))
        }

        particle.vx *= 0.98
        particle.vy *= 0.98

        const gradient = ctx.createRadialGradient(
          particle.x,
          particle.y,
          0,
          particle.x,
          particle.y,
          particle.radius * 2
        )
        gradient.addColorStop(0, particle.color)
        gradient.addColorStop(1, 'rgba(255, 255, 255, 0)')

        ctx.beginPath()
        ctx.arc(particle.x, particle.y, particle.radius, 0, Math.PI * 2)
        ctx.fillStyle = gradient
        ctx.fill()
      })

      ctx.save()
      particlesRef.current.forEach((particle, i) => {
        particlesRef.current.slice(i + 1).forEach(otherParticle => {
          const dx = particle.x - otherParticle.x
          const dy = particle.y - otherParticle.y
          const distance = Math.sqrt(dx * dx + dy * dy)

          if (distance < 140) {
            const opacity = (1 - distance / 140) * 0.12
            ctx.strokeStyle = `rgba(255, 255, 255, ${opacity})`
            ctx.lineWidth = 0.6
            ctx.beginPath()
            ctx.moveTo(particle.x, particle.y)
            ctx.lineTo(otherParticle.x, otherParticle.y)
            ctx.stroke()
          }
        })
      })
      ctx.restore()

      const pulsePositions = [
        {
          x: canvas.width * 0.3,
          y: canvas.height * 0.3,
          scale: 1.0,
          opacity: 0.9,
          timeOffset: 0,
        },
        {
          x: canvas.width * 0.7,
          y: canvas.height * 0.5,
          scale: 0.9,
          opacity: 0.85,
          timeOffset: 1.2,
        },
        {
          x: canvas.width * 0.5,
          y: canvas.height * 0.65,
          scale: 0.95,
          opacity: 0.88,
          timeOffset: 2.4,
        },
        {
          x: canvas.width * 0.5,
          y: canvas.height * 0.2,
          scale: 0.85,
          opacity: 0.8,
          timeOffset: 0.6,
        },
      ]

      pulsePositions.forEach(pos => {
        drawHeartPulsePath(pos.x, pos.y, pos.scale, pos.opacity, pos.timeOffset)
      })

      animationId = requestAnimationFrame(animate)
      animationFrameRef.current = animationId
    }

    animate()

    return () => {
      window.removeEventListener('resize', resizeCanvas)
      const parentElement = canvas.parentElement
      if (parentElement) {
        parentElement.removeEventListener('mousemove', handleMouseMove)
        parentElement.removeEventListener('mouseleave', handleMouseLeave)
      }
      if (animationId) {
        cancelAnimationFrame(animationId)
      }
    }
  }, [])

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 w-full h-full pointer-events-none"
      style={{ zIndex: 0 }}
      aria-hidden="true"
    />
  )
}
