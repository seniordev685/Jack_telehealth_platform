#!/usr/bin/env node

/**
 * Script to help identify and fix common 'any' type patterns
 * This is a helper script - actual fixes should be done manually with proper types
 */

const fs = require('fs')
const path = require('path')

// Get all TypeScript files
function getAllTsFiles(dir, fileList = []) {
  const files = fs.readdirSync(dir)

  files.forEach(file => {
    const filePath = path.join(dir, file)
    const stat = fs.statSync(filePath)

    if (stat.isDirectory()) {
      // Skip node_modules, .next, etc.
      if (!['node_modules', '.next', 'dist', 'build', 'coverage'].includes(file)) {
        getAllTsFiles(filePath, fileList)
      }
    } else if (file.endsWith('.ts') || file.endsWith('.tsx')) {
      fileList.push(filePath)
    }
  })

  return fileList
}

// Find files with 'any' types
const files = getAllTsFiles('.')
const filesWithAny = []

files.forEach(file => {
  try {
    const content = fs.readFileSync(file, 'utf8')
    const anyMatches = content.match(/:\s*any\b/g)
    if (anyMatches && anyMatches.length > 0) {
      filesWithAny.push({
        file,
        count: anyMatches.length,
      })
    }
  } catch (_err) {
    // Skip files that can't be read
  }
})

// Sort by count (most first)
filesWithAny.sort((a, b) => b.count - a.count)

console.log(`Found ${filesWithAny.length} files with 'any' types`)
console.log('\nTop 20 files:')
filesWithAny.slice(0, 20).forEach(({ file, count }) => {
  console.log(`  ${file}: ${count} instances`)
})

console.log(`\nTotal instances: ${filesWithAny.reduce((sum, f) => sum + f.count, 0)}`)
