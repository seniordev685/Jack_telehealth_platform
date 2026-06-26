'use client'

import { useEffect } from 'react'

export function FontLoader() {
  useEffect(() => {
    // Check if links already exist
    const existingRubik = document.querySelector(
      'link[href*="fonts.googleapis.com/css2?family=Rubik"]'
    )
    const existingGeistMono = document.querySelector(
      'link[href*="fonts.googleapis.com/css2?family=Geist+Mono"]'
    )

    if (!existingRubik) {
      const rubikLink = document.createElement('link')
      rubikLink.rel = 'stylesheet'
      rubikLink.href =
        'https://fonts.googleapis.com/css2?family=Rubik:wght@300;400;500;600;700;800;900&display=swap'
      document.head.appendChild(rubikLink)
    }

    if (!existingGeistMono) {
      const geistMonoLink = document.createElement('link')
      geistMonoLink.rel = 'stylesheet'
      geistMonoLink.href =
        'https://fonts.googleapis.com/css2?family=Geist+Mono:wght@100..900&display=swap'
      document.head.appendChild(geistMonoLink)
    }
  }, [])

  return null
}
