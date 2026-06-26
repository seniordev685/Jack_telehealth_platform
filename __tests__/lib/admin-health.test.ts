/** @jest-environment node */

import type { Pool } from 'pg'
import { getAdminHealthSnapshot } from '@/lib/admin/health'

jest.mock('@/lib/webhooks/dispatch', () => ({
  dispatchWebhook: jest.fn(),
}))

function createMockDb(options: {
  apiTelemetry?: {
    p95_latency_ms: number
    requests_last_hour: number
    server_errors_last_hour: number
    requests_last_24h: number
    successful_requests_last_24h: number
  }
  livekitTelemetry?: {
    connection_attempts_last_hour: number
    connect_failures_last_hour: number
    unexpected_disconnects_last_hour: number
  }
  fallbackApiErrorsLastHour?: number
  recordingFallback?: { total_recordings: number; failed_recordings: number }
  billingFailures?: { total_24h: number; failed_24h: number; failed_1h: number }
  recentActivity?: Array<{
    log_id: string
    action_type: string
    resource_type: string
    created_at: string
  }>
}) {
  const db = {
    query: jest.fn(async (queryText: unknown, params?: unknown[]) => {
      const sql = String(queryText)

      if (sql.trim() === 'SELECT 1') {
        return { rows: [{ ok: 1 }] }
      }

      if (sql.includes("table_name IN ('audit_logs', 'audit_log')")) {
        return { rows: [{ table_name: 'audit_logs' }] }
      }

      if (sql.includes('FROM appointments a') && sql.includes("WHERE a.status = 'active'")) {
        return {
          rows: [
            {
              id: 1,
              appointment_id: 'appt-1',
              patient_first: 'Pat',
              patient_last: 'Patient',
              provider_first: 'Doc',
              provider_last: 'Provider',
            },
          ],
        }
      }

      if (sql.includes('WITH recent_requests AS')) {
        return {
          rows: [
            options.apiTelemetry ?? {
              p95_latency_ms: 0,
              requests_last_hour: 0,
              server_errors_last_hour: 0,
              requests_last_24h: 0,
              successful_requests_last_24h: 0,
            },
          ],
        }
      }

      if (sql.includes("WHERE action = 'ERROR'")) {
        return {
          rows: [{ errors_last_hour: options.fallbackApiErrorsLastHour ?? 0 }],
        }
      }

      if (sql.includes("table_name = 'recording_stats'")) {
        return { rows: [] }
      }

      if (
        sql.includes('FROM session_recordings') &&
        sql.includes('failed_recordings') &&
        !sql.includes('FROM audit_logs')
      ) {
        return {
          rows: [
            options.recordingFallback ?? {
              total_recordings: 20,
              failed_recordings: 1,
            },
          ],
        }
      }

      if (sql.includes('FROM patient_billing')) {
        return {
          rows: [
            options.billingFailures ?? {
              total_24h: 20,
              failed_24h: 1,
              failed_1h: 1,
            },
          ],
        }
      }

      if (
        sql.includes('FROM audit_logs') &&
        Array.isArray(params) &&
        params[0] === 'livekit_connection_metric'
      ) {
        return {
          rows: [
            options.livekitTelemetry ?? {
              connection_attempts_last_hour: 0,
              connect_failures_last_hour: 0,
              unexpected_disconnects_last_hour: 0,
            },
          ],
        }
      }

      if (sql.includes('ORDER BY created_at DESC') && sql.includes('FROM audit_logs')) {
        return {
          rows: options.recentActivity ?? [
            {
              log_id: '1',
              action_type: 'READ',
              resource_type: 'admin_user_detail',
              created_at: '2026-03-09T10:00:00.000Z',
            },
          ],
        }
      }

      if (sql.includes('COUNT(*)::int AS total') && sql.includes('FROM audit_logs')) {
        return {
          rows: [{ total: (options.recentActivity ?? [{ log_id: '1' }]).length }],
        }
      }

      if (sql.includes('SELECT setting_value FROM system_settings')) {
        const key = params?.[0]
        const values: Record<string, string | null> = {
          alert_livekit_drop_rate_threshold_pct: '5',
          alert_api_latency_threshold_ms: '1500',
          alert_api_errors_per_hour_threshold: '20',
          alert_cooldown_minutes: '15',
          admin_alert_webhook_url: null,
          admin_alert_webhook_secret: null,
        }

        return {
          rows: values[key as string] == null ? [] : [{ setting_value: values[key as string] }],
        }
      }

      throw new Error(`Unhandled query in test: ${sql}`)
    }),
  }

  return db
}

describe('admin health snapshot telemetry', () => {
  it('prefers telemetry-backed admin API latency and error metrics', async () => {
    const db = createMockDb({
      apiTelemetry: {
        p95_latency_ms: 480,
        requests_last_hour: 12,
        server_errors_last_hour: 3,
        requests_last_24h: 100,
        successful_requests_last_24h: 97,
      },
      fallbackApiErrorsLastHour: 9,
    })

    const snapshot = await getAdminHealthSnapshot(db as unknown as Pool, {
      dispatchAlerts: false,
      activityPage: 1,
      activityPageSize: 10,
    })

    expect(snapshot.systemMetrics.api.latency).toBe(480)
    expect(snapshot.systemMetrics.api.errorsLastHour).toBe(3)
    expect(snapshot.systemMetrics.api.uptime).toBe('97.0%')
    expect(snapshot.systemMetrics.api.status).toBe('degraded')

    const executedQueries = db.query.mock.calls.map(([queryText]) => String(queryText))
    expect(
      executedQueries.some(
        query =>
          query.includes('FROM audit_logs') &&
          query.includes('resource_type NOT IN') &&
          query.includes('ORDER BY created_at DESC')
      )
    ).toBe(true)
  })

  it('uses livekit connection telemetry for dropped-call alerts', async () => {
    const db = createMockDb({
      livekitTelemetry: {
        connection_attempts_last_hour: 10,
        connect_failures_last_hour: 1,
        unexpected_disconnects_last_hour: 1,
      },
    })

    const snapshot = await getAdminHealthSnapshot(db as unknown as Pool, {
      dispatchAlerts: false,
      activityPage: 1,
      activityPageSize: 10,
    })

    expect(snapshot.systemMetrics.livekit.droppedCallsRate).toBe('20%')
    expect(snapshot.systemMetrics.livekit.errorsLastHour).toBe(2)
    expect(snapshot.systemMetrics.livekit.status).toBe('down')
    expect(snapshot.alerting.activeAlerts).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'LIVEKIT_DROPPED_CALL_RATE_HIGH' })])
    )
  })
})
