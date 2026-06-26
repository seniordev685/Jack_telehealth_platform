#!/usr/bin/env node

/**
 * S3 Connection Test Script
 * Tests connectivity to S3 or MinIO and checks if bucket exists
 */

const { S3Client, ListBucketsCommand, CreateBucketCommand } = require('@aws-sdk/client-s3')
require('dotenv').config({ path: '.env.local' })

const config = {
  region: process.env.AWS_REGION || process.env.S3_REGION || 'us-east-1',
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID || process.env.S3_ACCESS_KEY || 'minioadmin',
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || process.env.S3_SECRET_KEY || 'minioadmin',
  },
  endpoint: process.env.S3_ENDPOINT,
  forcePathStyle: !!process.env.S3_ENDPOINT,
}

const bucketName = process.env.S3_BUCKET || 'livekit-recordings'

async function testS3Connection() {
  console.log('\n🔍 Testing S3/MinIO Connection...\n')
  console.log('Configuration:')
  console.log(`  Region: ${config.region}`)
  console.log(`  Endpoint: ${config.endpoint || 'AWS S3 (default)'}`)
  console.log(`  Bucket: ${bucketName}`)
  console.log(`  Access Key: ${config.credentials.accessKeyId.substring(0, 4)}***\n`)

  const client = new S3Client(config)

  try {
    // Test 1: List buckets
    console.log('📋 Test 1: Listing buckets...')
    const listCommand = new ListBucketsCommand({})
    const listResponse = await client.send(listCommand)

    console.log(`✅ Success! Found ${listResponse.Buckets.length} bucket(s):`)
    listResponse.Buckets.forEach(bucket => {
      console.log(`   - ${bucket.Name}`)
    })

    // Test 2: Check if target bucket exists
    console.log(`\n🔍 Test 2: Checking if '${bucketName}' exists...`)
    const bucketExists = listResponse.Buckets.some(b => b.Name === bucketName)

    if (bucketExists) {
      console.log(`✅ Bucket '${bucketName}' exists!`)
      console.log('\n🎉 All tests passed! Your S3/MinIO setup is working correctly.\n')
    } else {
      console.log(`❌ Bucket '${bucketName}' does NOT exist.`)
      console.log('\n💡 To fix this:')

      if (config.endpoint) {
        console.log(`   1. Open ${config.endpoint.replace(':9000', ':9001')} in your browser`)
        console.log(
          `   2. Login with: ${config.credentials.accessKeyId} / ${config.credentials.secretAccessKey}`
        )
        console.log(`   3. Click "Buckets" → "Create Bucket"`)
        console.log(`   4. Name: ${bucketName}`)
        console.log(`   5. Click "Create Bucket"\n`)
      } else {
        console.log('   1. Go to AWS Console → S3')
        console.log('   2. Click "Create bucket"')
        console.log(`   3. Name: ${bucketName}`)
        console.log('   4. Region: ' + config.region)
        console.log('   5. Block all public access: ON')
        console.log('   6. Click "Create bucket"\n')
      }

      console.log('Would you like to create the bucket now? (y/n)')
      const readline = require('readline').createInterface({
        input: process.stdin,
        output: process.stdout,
      })

      readline.question('', async answer => {
        if (answer.toLowerCase() === 'y') {
          try {
            console.log(`\n📦 Creating bucket '${bucketName}'...`)
            const createCommand = new CreateBucketCommand({ Bucket: bucketName })
            await client.send(createCommand)
            console.log(`✅ Bucket '${bucketName}' created successfully!\n`)
          } catch (error) {
            console.error(`❌ Failed to create bucket: ${error.message}\n`)
          }
        }
        readline.close()
      })
    }
  } catch (error) {
    console.error('❌ Connection failed!')
    console.error(`Error: ${error.message}\n`)

    if (error.message.includes('ECONNREFUSED')) {
      console.log('💡 Troubleshooting:')
      console.log('   - Is MinIO running? Start it with:')
      console.log('     docker run -p 9000:9000 -p 9001:9001 \\')
      console.log('       -e "MINIO_ROOT_USER=minioadmin" \\')
      console.log('       -e "MINIO_ROOT_PASSWORD=minioadmin" \\')
      console.log('       quay.io/minio/minio server /data --console-address ":9001"\n')
    } else if (error.message.includes('credentials')) {
      console.log('💡 Troubleshooting:')
      console.log('   - Check your credentials in .env.local')
      console.log('   - For MinIO: minioadmin / minioadmin')
      console.log('   - For AWS: Use IAM access keys\n')
    }

    process.exit(1)
  }
}

testS3Connection()
