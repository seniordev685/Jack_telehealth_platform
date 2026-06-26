/**
 * Generate PWA Icons Script
 *
 * This script generates all required PWA icon sizes from a source icon
 *
 * Usage: node scripts/generate-pwa-icons.js
 *
 * Prerequisites: npm install sharp (image processing library)
 */

const sharp = require('sharp')
const fs = require('fs')
const path = require('path')

const SOURCE_ICON = path.join(__dirname, '../public/icon.png')
const PUBLIC_DIR = path.join(__dirname, '../public')

const ICON_SIZES = [
  { size: 72, name: 'icon-72x72.png' },
  { size: 96, name: 'icon-96x96.png' },
  { size: 128, name: 'icon-128x128.png' },
  { size: 144, name: 'icon-144x144.png' },
  { size: 152, name: 'icon-152x152.png' },
  { size: 192, name: 'icon-192x192.png' },
  { size: 384, name: 'icon-384x384.png' },
  { size: 512, name: 'icon-512x512.png' },
]

async function generateIcons() {
  console.log('🎨 Generating PWA icons...\n')

  // Check if source icon exists
  if (!fs.existsSync(SOURCE_ICON)) {
    console.error(`❌ Source icon not found: ${SOURCE_ICON}`)
    process.exit(1)
  }

  // Generate each icon size
  for (const { size, name } of ICON_SIZES) {
    const outputPath = path.join(PUBLIC_DIR, name)

    try {
      await sharp(SOURCE_ICON)
        .resize(size, size, {
          fit: 'contain',
          background: { r: 255, g: 255, b: 255, alpha: 0 },
        })
        .png()
        .toFile(outputPath)

      console.log(`✅ Generated ${name} (${size}x${size})`)
    } catch (error) {
      console.error(`❌ Failed to generate ${name}:`, error.message)
    }
  }

  console.log('\n✨ PWA icons generated successfully!')
  console.log('📁 Icons saved to: public/')
}

// Run the script
generateIcons().catch(error => {
  console.error('❌ Error generating icons:', error)
  process.exit(1)
})
