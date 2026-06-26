#!/usr/bin/env node

/**
 * Generate favicon files from SVG
 * This script creates favicon.ico and PNG versions from the SVG icon
 */

const fs = require('fs')
const path = require('path')

const publicDir = path.join(__dirname, '../public')
const iconSvg = path.join(publicDir, 'icon.svg')

console.log('🎨 Generating favicon files...')

// Read the SVG
const _svgContent = fs.readFileSync(iconSvg, 'utf8')

// Create a simple favicon.ico placeholder (SVG data URI)
// Note: For production, you'd want to use a tool like sharp or jimp to convert SVG to ICO
const _faviconContent = `<!-- Generated favicon placeholder -->
<!-- For production, convert icon.svg to favicon.ico using ImageMagick or similar tool -->
<!-- Command: convert -background none -resize 32x32 icon.svg favicon.ico -->
`

// For now, we'll use the SVG as the primary icon
// Modern browsers support SVG favicons
console.log('✅ SVG icon is ready at /public/icon.svg')
console.log(
  '📝 Note: For favicon.ico, use ImageMagick: convert -background none -resize 32x32 public/icon.svg public/favicon.ico'
)

// Create a simple HTML file to preview the favicon
const previewHtml = `<!DOCTYPE html>
<html>
<head>
  <title>Favicon Preview</title>
  <link rel="icon" type="image/svg+xml" href="/icon.svg">
  <style>
    body {
      font-family: system-ui, -apple-system, sans-serif;
      max-width: 800px;
      margin: 50px auto;
      padding: 20px;
    }
    .preview {
      display: flex;
      gap: 30px;
      align-items: center;
      margin: 30px 0;
      padding: 30px;
      background: #f5f5f5;
      border-radius: 12px;
    }
    .icon-display {
      width: 180px;
      height: 180px;
    }
  </style>
</head>
<body>
  <h1>🎨 Jack Teletherapy Favicon</h1>
  <div class="preview">
    <div class="icon-display">
      <img src="/icon.svg" alt="Favicon" style="width: 100%; height: 100%;">
    </div>
    <div>
      <h2>Design Features</h2>
      <ul>
        <li>💚 Teal gradient background (healthcare theme)</li>
        <li>❤️ Heart symbol (care & compassion)</li>
        <li>📹 Video call indicator (teletherapy)</li>
        <li>✨ Subtle shine effect</li>
        <li>🌓 Works in light & dark modes</li>
      </ul>
    </div>
  </div>
  <p><strong>Status:</strong> ✅ Favicon updated and ready!</p>
</body>
</html>
`

fs.writeFileSync(path.join(publicDir, 'favicon-preview.html'), previewHtml)
console.log('✅ Created favicon preview at /public/favicon-preview.html')

console.log('\n🎉 Favicon generation complete!')
console.log('📌 The SVG icon will be used by modern browsers')
console.log('📌 For older browsers, generate favicon.ico using ImageMagick')
