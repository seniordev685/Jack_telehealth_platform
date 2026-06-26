import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

export function middleware(request: NextRequest) {
  // Block test routes in production
  if (request.nextUrl.pathname.startsWith('/test') && process.env.NODE_ENV === 'production') {
    return NextResponse.redirect(new URL('/', request.url))
  }

  // Route protection is handled in the layout files (patient/layout.tsx and provider/layout.tsx)
  // This middleware just passes through - the layouts will check user_type and redirect if needed
  return NextResponse.next()
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - api (API routes)
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     */
    '/((?!api|_next/static|_next/image|favicon.ico).*)',
  ],
}
