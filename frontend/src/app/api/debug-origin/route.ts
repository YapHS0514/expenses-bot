// TEMPORARY debug route — delete after diagnosing APP_ORIGIN mismatch.
// Leaks env var values; do not leave in production.
import { NextResponse, type NextRequest } from 'next/server'

export async function GET(req: NextRequest) {
  return NextResponse.json({
    received_origin_header: req.headers.get('origin'),
    received_referer: req.headers.get('referer'),
    APP_ORIGIN_raw: process.env.APP_ORIGIN,
    APP_ORIGIN_length: process.env.APP_ORIGIN?.length ?? 0,
    APP_ORIGIN_charCodes: [...(process.env.APP_ORIGIN ?? '')].map((c) => c.charCodeAt(0)),
    NODE_ENV: process.env.NODE_ENV,
    all_env_keys: Object.keys(process.env).filter((k) => k.includes('ORIGIN') || k.includes('APP')),
  })
}
