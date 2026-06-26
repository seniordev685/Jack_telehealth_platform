import { NextRequest, NextResponse } from 'next/server'

/**
 * NPPES API Integration for NPI Lookup
 * This endpoint proxies requests to the NPPES API to look up provider information
 */
export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams
  const npi = searchParams.get('npi')

  if (!npi || npi.length !== 10) {
    return NextResponse.json({ error: 'Invalid NPI. Must be 10 digits.' }, { status: 400 })
  }

  try {
    // NPPES API endpoint
    const nppesUrl = `https://npiregistry.cms.hhs.gov/api/?version=2.1&number=${npi}`

    // Retry logic with exponential backoff
    const maxRetries = 2
    const timeout = 15000 // 15 second timeout per attempt
    let lastError: Error | null = null

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        console.log(`NPPES lookup attempt ${attempt + 1}/${maxRetries + 1} for NPI ${npi}`)

        // Create an AbortController for timeout
        const controller = new AbortController()
        const timeoutId = setTimeout(() => controller.abort(), timeout)

        const response = await fetch(nppesUrl, {
          signal: controller.signal,
          headers: {
            'User-Agent': 'JackTeletherapy/1.0',
            Accept: 'application/json',
          },
        })

        clearTimeout(timeoutId)

        if (!response.ok) {
          console.error(`NPPES API returned status ${response.status}`)
          if (attempt < maxRetries) {
            // Wait before retry (exponential backoff)
            await new Promise(resolve => setTimeout(resolve, 1000 * Math.pow(2, attempt)))
            continue
          }
          return NextResponse.json(
            { error: `NPPES registry returned an error. Please try again later.` },
            { status: response.status }
          )
        }

        const data = await response.json()

        if (data.result_count === 0) {
          return NextResponse.json({ error: 'NPI not found in NPPES registry' }, { status: 404 })
        }

        const provider = data.results[0]
        const addresses = Array.isArray(provider.addresses) ? provider.addresses : []
        interface NPPESAddress {
          address_purpose?: string
          telephone_number?: string
        }
        const locationAddress = addresses.find(
          (address: NPPESAddress) => address?.address_purpose === 'LOCATION'
        )
        const addressWithPhone = addresses.find(
          (address: NPPESAddress) => address?.telephone_number
        )
        const primaryAddress = locationAddress || addressWithPhone || addresses[0] || null
        const phoneValue =
          locationAddress?.telephone_number ||
          addressWithPhone?.telephone_number ||
          provider.basic?.authorized_official_telephone_number ||
          ''
        const phone = phoneValue ? String(phoneValue) : ''

        // Extract relevant information
        const providerInfo = {
          npi: provider.number,
          firstName: provider.basic?.first_name || '',
          lastName: provider.basic?.last_name || '',
          middleName: provider.basic?.middle_name || '',
          credential: provider.basic?.credential || '',
          organizationName: provider.basic?.organization_name || '',
          providerType: provider.basic?.provider_type || '',
          address: primaryAddress,
          phone,
          state: primaryAddress?.state || '',
          taxonomy: provider.taxonomies?.[0] || null,
        }

        console.log('NPPES lookup successful:', providerInfo.npi)

        return NextResponse.json(providerInfo)
      } catch (fetchError: unknown) {
        const err = fetchError instanceof Error ? fetchError : new Error('Unknown error')
        lastError = err
        console.error(`NPPES API attempt ${attempt + 1} failed:`, err.message)

        if (err.name === 'AbortError') {
          console.error(`NPPES API timeout after ${timeout / 1000} seconds`)
          if (attempt < maxRetries) {
            // Wait before retry
            await new Promise(resolve => setTimeout(resolve, 2000))
            continue
          }
          return NextResponse.json(
            {
              error:
                'NPI lookup timed out after multiple attempts. The NPPES registry is currently slow. Please try again later or enter your information manually.',
              timeout: true,
            },
            { status: 408 }
          )
        }

        if (attempt < maxRetries) {
          // Wait before retry (exponential backoff)
          await new Promise(resolve => setTimeout(resolve, 1000 * Math.pow(2, attempt)))
          continue
        }

        // Final attempt failed
        return NextResponse.json(
          {
            error:
              'Unable to connect to NPPES registry after multiple attempts. The service may be temporarily unavailable. Please try again later or enter your information manually.',
            networkError: true,
          },
          { status: 503 }
        )
      }
    }

    // This should never be reached, but just in case
    throw lastError || new Error('NPPES lookup failed after all retries')
  } catch (error) {
    console.error('NPPES API Error:', error)
    return NextResponse.json(
      { error: 'Failed to lookup NPI. Please enter your information manually.' },
      { status: 500 }
    )
  }
}
