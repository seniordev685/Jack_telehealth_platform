import type { Pool } from 'pg'
import { dispatchWebhook, type WebhookDispatchOutcome } from '@/lib/webhooks/dispatch'
import { sendAlertEmail } from '@/lib/admin/email-alert'
import {
  ADMIN_API_REQUEST_RESOURCE_TYPE,
  HEALTH_TELEMETRY_RESOURCE_TYPES,
  LIVEKIT_CONNECTION_METRIC_RESOURCE_TYPE,
} from '@/lib/admin/telemetry'

export interface ActiveSession {
  id: number
  appointment_id: string
  provider_first: string
  provider_last: string
  patient_first: string
  patient_last: string
}

export interface ActivityItem {
  log_id: string
  action_type: string
  resource_type: string
  created_at: string
}

export interface AlertItem {
  code: string
  message: string
  severity: 'medium' | 'high'
}

export interface AdminHealthSnapshot {
  systemMetrics: {
    api: { status: string; latency: number; uptime: string; errorsLastHour: number }
    livekit: {
      status: string
      droppedCallsRate: string
      activeRooms: number
      errorsLastHour: number
    }
    stripe: { status: string; failedCaptureRate: string; errorsLastHour: number }
  }
  activeSessions: ActiveSession[]
  recentActivity: ActivityItem[]
  recentActivityPagination: {
    page: number
    pageSize: number
    total: number
    totalPages: number
  }
  alerting: {
    webhookConfigured: boolean
    activeAlerts: AlertItem[]
    alertTriggered: boolean
    alertDispatchError: string | null
  }
  timestamp: string
}

const EXCLUDED_ACTIVITY_RESOURCE_TYPES_SQL = [
  ...HEALTH_TELEMETRY_RESOURCE_TYPES,
  'admin_health_snapshot',
]
  .map(resourceType => `'${resourceType}'`)
  .join(', ')

async function getSystemSetting(db: Pool, key: string): Promise<string | null> {
  const result = await db.query(
    `SELECT setting_value FROM system_settings WHERE setting_key = $1 LIMIT 1`,
    [key]
  )
  return result.rows[0]?.setting_value ?? null
}

async function getAuditTableName(db: Pool): Promise<'audit_logs' | 'audit_log' | null> {
  const auditTableResult = await db.query(`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public'
    AND table_name IN ('audit_logs', 'audit_log')
    ORDER BY CASE WHEN table_name = 'audit_logs' THEN 0 ELSE 1 END
    LIMIT 1
  `)

  return (auditTableResult.rows[0]?.table_name as 'audit_logs' | 'audit_log' | undefined) ?? null
}

async function getRecentActivity(
  db: Pool,
  page = 1,
  pageSize = 10
): Promise<{
  items: ActivityItem[]
  total: number
}> {
  const auditTable = await getAuditTableName(db)
  if (!auditTable) {
    return { items: [], total: 0 }
  }

  const offset = (page - 1) * pageSize

  const recentActivityResult =
    auditTable === 'audit_logs'
      ? await db.query(
          `
            SELECT
              id::text AS log_id,
              action AS action_type,
              resource_type,
              created_at
            FROM audit_logs
            WHERE resource_type NOT IN (${EXCLUDED_ACTIVITY_RESOURCE_TYPES_SQL})
            ORDER BY created_at DESC
            LIMIT $1
            OFFSET $2
          `,
          [pageSize, offset]
        )
      : await db.query(
          `
            SELECT
              log_id,
              action_type,
              resource_type,
              created_at
            FROM audit_log
            ORDER BY created_at DESC
            LIMIT $1
            OFFSET $2
          `,
          [pageSize, offset]
        )

  const countResult =
    auditTable === 'audit_logs'
      ? await db.query(
          `SELECT COUNT(*)::int AS total
           FROM audit_logs
           WHERE resource_type NOT IN (${EXCLUDED_ACTIVITY_RESOURCE_TYPES_SQL})`
        )
      : await db.query(`SELECT COUNT(*)::int AS total FROM audit_log`)

  return {
    items: recentActivityResult.rows,
    total: Number(countResult.rows[0]?.total ?? 0),
  }
}

async function getApiErrorCount(db: Pool): Promise<number> {
  const auditTable = await getAuditTableName(db)
  if (!auditTable) {
    return 0
  }

  if (auditTable === 'audit_logs') {
    const result = await db.query(`
      SELECT COUNT(*)::int AS errors_last_hour
      FROM audit_logs
      WHERE action = 'ERROR'
      AND created_at >= NOW() - INTERVAL '1 hour'
    `)
    return Number(result.rows[0]?.errors_last_hour ?? 0)
  }

  const result = await db.query(`
    SELECT COUNT(*)::int AS errors_last_hour
    FROM audit_log
    WHERE action_type = 'ERROR'
    AND created_at >= NOW() - INTERVAL '1 hour'
  `)
  return Number(result.rows[0]?.errors_last_hour ?? 0)
}

async function getAdminApiTelemetryStats(db: Pool): Promise<{
  p95LatencyMs: number
  requestsLastHour: number
  serverErrorsLastHour: number
  requestsLast24h: number
  successfulRequestsLast24h: number
} | null> {
  const auditTable = await getAuditTableName(db)
  if (auditTable !== 'audit_logs') {
    return null
  }

  const result = await db.query(
    `
      WITH recent_requests AS (
        SELECT
          created_at,
          NULLIF(metadata->>'durationMs', '')::numeric AS duration_ms,
          NULLIF(metadata->>'statusCode', '')::int AS status_code
        FROM audit_logs
        WHERE resource_type = $1
          AND created_at >= NOW() - INTERVAL '24 hours'
      )
      SELECT
        COALESCE(
          ROUND((
            SELECT PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY duration_ms)
            FROM recent_requests
            WHERE created_at >= NOW() - INTERVAL '1 hour'
              AND duration_ms IS NOT NULL
          )),
          0
        )::int AS p95_latency_ms,
        COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '1 hour')::int AS requests_last_hour,
        COUNT(*) FILTER (
          WHERE created_at >= NOW() - INTERVAL '1 hour'
            AND status_code >= 500
        )::int AS server_errors_last_hour,
        COUNT(*)::int AS requests_last_24h,
        COUNT(*) FILTER (WHERE status_code IS NOT NULL AND status_code < 500)::int AS successful_requests_last_24h
      FROM recent_requests
    `,
    [ADMIN_API_REQUEST_RESOURCE_TYPE]
  )

  return {
    p95LatencyMs: Number(result.rows[0]?.p95_latency_ms ?? 0),
    requestsLastHour: Number(result.rows[0]?.requests_last_hour ?? 0),
    serverErrorsLastHour: Number(result.rows[0]?.server_errors_last_hour ?? 0),
    requestsLast24h: Number(result.rows[0]?.requests_last_24h ?? 0),
    successfulRequestsLast24h: Number(result.rows[0]?.successful_requests_last_24h ?? 0),
  }
}

async function getRecordingFailureStats(db: Pool) {
  const recordingStatsTable = await db.query(`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public'
    AND table_name = 'recording_stats'
    LIMIT 1
  `)

  if (recordingStatsTable.rows.length > 0) {
    const result = await db.query(`
      SELECT
        COALESCE(SUM(total_recordings), 0)::numeric AS total_recordings,
        COALESCE(SUM(failed_recordings), 0)::numeric AS failed_recordings
      FROM recording_stats
    `)

    return {
      totalRecordings: Number(result.rows[0]?.total_recordings ?? 0),
      failedRecordings: Number(result.rows[0]?.failed_recordings ?? 0),
    }
  }

  const result = await db.query(`
    SELECT
      COUNT(*)::numeric AS total_recordings,
      COUNT(*) FILTER (WHERE recording_status = 'failed')::numeric AS failed_recordings
    FROM session_recordings
  `)

  return {
    totalRecordings: Number(result.rows[0]?.total_recordings ?? 0),
    failedRecordings: Number(result.rows[0]?.failed_recordings ?? 0),
  }
}

async function getLivekitConnectionTelemetryStats(db: Pool): Promise<{
  connectionAttemptsLastHour: number
  connectFailuresLastHour: number
  unexpectedDisconnectsLastHour: number
} | null> {
  const auditTable = await getAuditTableName(db)
  if (auditTable !== 'audit_logs') {
    return null
  }

  const result = await db.query(
    `
      SELECT
        COUNT(*) FILTER (
          WHERE metadata->>'eventType' IN ('connected', 'connect_failed')
        )::int AS connection_attempts_last_hour,
        COUNT(*) FILTER (
          WHERE metadata->>'eventType' = 'connect_failed'
        )::int AS connect_failures_last_hour,
        COUNT(*) FILTER (
          WHERE metadata->>'eventType' = 'unexpected_disconnect'
        )::int AS unexpected_disconnects_last_hour
      FROM audit_logs
      WHERE resource_type = $1
        AND created_at >= NOW() - INTERVAL '1 hour'
    `,
    [LIVEKIT_CONNECTION_METRIC_RESOURCE_TYPE]
  )

  return {
    connectionAttemptsLastHour: Number(result.rows[0]?.connection_attempts_last_hour ?? 0),
    connectFailuresLastHour: Number(result.rows[0]?.connect_failures_last_hour ?? 0),
    unexpectedDisconnectsLastHour: Number(result.rows[0]?.unexpected_disconnects_last_hour ?? 0),
  }
}

function formatUptime(successfulRequests: number, totalRequests: number, fallback: string): string {
  if (totalRequests <= 0) {
    return fallback
  }

  const uptimePct = (successfulRequests / totalRequests) * 100
  return `${uptimePct.toFixed(1)}%`
}

export async function getAdminHealthSnapshot(
  db: Pool,
  options?: { dispatchAlerts?: boolean; activityPage?: number; activityPageSize?: number }
): Promise<AdminHealthSnapshot> {
  const shouldDispatchAlerts = options?.dispatchAlerts ?? false
  const activityPage = Math.max(options?.activityPage ?? 1, 1)
  const activityPageSize = Math.min(Math.max(options?.activityPageSize ?? 10, 1), 50)

  const dbStartTime = performance.now()
  await db.query('SELECT 1')
  const apiProbeLatency = Math.round(performance.now() - dbStartTime)

  const activeSessionsResult = await db.query(`
    SELECT
      a.id,
      a.appointment_id,
      p.first_name as patient_first,
      p.last_name as patient_last,
      pr.first_name as provider_first,
      pr.last_name as provider_last
    FROM appointments a
    JOIN users p ON a.patient_id = p.uid
    JOIN users pr ON a.provider_id = pr.uid
    WHERE a.status = 'active'
  `)
  const activeSessions = activeSessionsResult.rows as ActiveSession[]

  const billingFailuresResult = await db.query(`
    SELECT
      COUNT(*)::int AS total_24h,
      COUNT(*) FILTER (WHERE status = 'failed')::int AS failed_24h,
      COUNT(*) FILTER (WHERE status = 'failed' AND created_at >= NOW() - INTERVAL '1 hour')::int AS failed_1h
    FROM patient_billing
    WHERE created_at >= NOW() - INTERVAL '24 hours'
  `)
  const totalBilling24h = Number(billingFailuresResult.rows[0]?.total_24h ?? 0)
  const failedBilling24h = Number(billingFailuresResult.rows[0]?.failed_24h ?? 0)
  const failedBilling1h = Number(billingFailuresResult.rows[0]?.failed_1h ?? 0)
  const failedCaptureRatePct =
    totalBilling24h > 0 ? Number(((failedBilling24h / totalBilling24h) * 100).toFixed(2)) : 0

  const [adminApiTelemetry, livekitTelemetry] = await Promise.all([
    getAdminApiTelemetryStats(db),
    getLivekitConnectionTelemetryStats(db),
  ])

  const fallbackApiErrorsLastHour = await getApiErrorCount(db)
  const apiLatencyMs =
    adminApiTelemetry && adminApiTelemetry.requestsLastHour > 0
      ? adminApiTelemetry.p95LatencyMs
      : apiProbeLatency
  const apiErrorsLastHour =
    adminApiTelemetry && adminApiTelemetry.requestsLastHour > 0
      ? adminApiTelemetry.serverErrorsLastHour
      : fallbackApiErrorsLastHour
  const apiUptime = formatUptime(
    adminApiTelemetry?.successfulRequestsLast24h ?? 0,
    adminApiTelemetry?.requestsLast24h ?? 0,
    apiProbeLatency < 1500 ? '99.9%' : 'degraded'
  )

  const { totalRecordings, failedRecordings } = await getRecordingFailureStats(db)
  const fallbackDroppedCallsRatePct =
    totalRecordings > 0 ? Number(((failedRecordings / totalRecordings) * 100).toFixed(2)) : 0
  const livekitFailuresLastHour =
    (livekitTelemetry?.connectFailuresLastHour ?? 0) +
    (livekitTelemetry?.unexpectedDisconnectsLastHour ?? 0)
  const droppedCallsRatePct =
    livekitTelemetry && livekitTelemetry.connectionAttemptsLastHour > 0
      ? Number(
          ((livekitFailuresLastHour / livekitTelemetry.connectionAttemptsLastHour) * 100).toFixed(2)
        )
      : fallbackDroppedCallsRatePct

  const livekitDropThreshold = Number(
    (await getSystemSetting(db, 'alert_livekit_drop_rate_threshold_pct')) ?? 5
  )
  const apiLatencyThresholdMs = Number(
    (await getSystemSetting(db, 'alert_api_latency_threshold_ms')) ?? 1500
  )
  const apiErrorsThreshold = Number(
    (await getSystemSetting(db, 'alert_api_errors_per_hour_threshold')) ?? 20
  )
  const stripeFailureThreshold = Number(
    (await getSystemSetting(db, 'alert_stripe_failure_rate_threshold_pct')) ?? 5
  )
  const systemMetrics = {
    api: {
      status: apiLatencyMs < 300 ? 'healthy' : apiLatencyMs < 1500 ? 'degraded' : 'down',
      latency: apiLatencyMs,
      uptime: apiUptime,
      errorsLastHour: apiErrorsLastHour,
    },
    livekit: {
      status:
        droppedCallsRatePct > livekitDropThreshold * 2
          ? 'down'
          : droppedCallsRatePct > livekitDropThreshold
            ? 'degraded'
            : 'healthy',
      droppedCallsRate: `${droppedCallsRatePct}%`,
      activeRooms: activeSessions.length,
      errorsLastHour:
        livekitTelemetry && livekitTelemetry.connectionAttemptsLastHour > 0
          ? livekitFailuresLastHour
          : failedRecordings,
    },
    stripe: {
      status: failedCaptureRatePct > 5 ? 'degraded' : 'healthy',
      failedCaptureRate: `${failedCaptureRatePct}%`,
      errorsLastHour: failedBilling1h,
    },
  }

  const recentActivityResult = await getRecentActivity(db, activityPage, activityPageSize)
  const recentActivity = recentActivityResult.items

  const alertCooldownMinutes = Number((await getSystemSetting(db, 'alert_cooldown_minutes')) ?? 15)
  const webhookUrl =
    process.env.ADMIN_ALERT_WEBHOOK_URL || (await getSystemSetting(db, 'admin_alert_webhook_url'))
  const webhookSecret =
    process.env.ADMIN_ALERT_WEBHOOK_SECRET ||
    (await getSystemSetting(db, 'admin_alert_webhook_secret'))
  const adminAlertEmailToRaw =
    process.env.ADMIN_ALERT_EMAIL_TO || (await getSystemSetting(db, 'admin_alert_email_to'))
  const emailToAddresses = adminAlertEmailToRaw
    ? adminAlertEmailToRaw
        .split(',')
        .map(s => s.trim())
        .filter(Boolean)
    : []

  const activeAlerts: AlertItem[] = []
  if (droppedCallsRatePct > livekitDropThreshold) {
    activeAlerts.push({
      code: 'LIVEKIT_DROPPED_CALL_RATE_HIGH',
      message: `LiveKit dropped call rate ${droppedCallsRatePct}% exceeded threshold ${livekitDropThreshold}%`,
      severity: 'high',
    })
  }
  if (apiLatencyMs > apiLatencyThresholdMs) {
    activeAlerts.push({
      code: 'API_LATENCY_HIGH',
      message: `API latency ${apiLatencyMs}ms exceeded threshold ${apiLatencyThresholdMs}ms`,
      severity: apiLatencyMs > apiLatencyThresholdMs * 2 ? 'high' : 'medium',
    })
  }
  if (apiErrorsLastHour > apiErrorsThreshold) {
    activeAlerts.push({
      code: 'API_ERROR_RATE_HIGH',
      message: `API errors/hour ${apiErrorsLastHour} exceeded threshold ${apiErrorsThreshold}`,
      severity: 'high',
    })
  }
  if (failedCaptureRatePct > stripeFailureThreshold) {
    activeAlerts.push({
      code: 'STRIPE_CAPTURE_FAILURE_RATE_HIGH',
      message: `Stripe capture failure rate ${failedCaptureRatePct}% exceeded threshold ${stripeFailureThreshold}%`,
      severity: failedCaptureRatePct > stripeFailureThreshold * 2 ? 'high' : 'medium',
    })
  }

  let alertTriggered = false
  let alertDispatchError: string | null = null

  if (
    shouldDispatchAlerts &&
    activeAlerts.length > 0 &&
    (webhookUrl || emailToAddresses.length > 0)
  ) {
    const alertSignature = activeAlerts
      .map(alert => alert.code)
      .sort()
      .join('|')
    const lastSentAt = await getSystemSetting(db, 'admin_last_alert_sent_at')
    const lastSignature = await getSystemSetting(db, 'admin_last_alert_signature')
    const now = Date.now()
    const cooldownMs = Math.max(alertCooldownMinutes, 1) * 60 * 1000
    const isOutsideCooldown = !lastSentAt || now - new Date(lastSentAt).getTime() > cooldownMs
    const isNewSignature = lastSignature !== alertSignature

    if (isOutsideCooldown || isNewSignature) {
      const metrics = { apiLatencyMs, apiErrorsLastHour, droppedCallsRatePct, failedCaptureRatePct }
      let webhookDetails: unknown = null

      // Webhook dispatch
      if (webhookUrl) {
        let discordPayload: any = undefined
        if (webhookUrl.includes('discord') && webhookUrl.includes('/api/webhooks')) {
          const embedDescription = activeAlerts.map(a => `- **${a.code}**: ${a.message}`).join('\n')
          const color = activeAlerts.some(a => a.severity === 'high') ? 16711680 : 16753920

          discordPayload = {
            content: '🚨 **Admin Health Alerts Triggered**',
            embeds: [
              {
                title: 'System Alerts',
                description: embedDescription || 'System alerts detected.',
                color,
                fields: [
                  { name: 'API Latency', value: `${apiLatencyMs}ms`, inline: true },
                  { name: 'API Errors (1h)', value: `${apiErrorsLastHour}`, inline: true },
                  { name: 'Dropped Calls', value: `${droppedCallsRatePct}%`, inline: true },
                  { name: 'Failed Captures', value: `${failedCaptureRatePct}%`, inline: true },
                ],
                timestamp: new Date().toISOString(),
              },
            ],
          }
        }

        const isDiscord = webhookUrl.includes('discord') && webhookUrl.includes('/api/webhooks')
        const dispatchOpts = isDiscord ? undefined : { secret: webhookSecret ?? undefined }
        const payload = discordPayload || {
          source: 'the-fortress-admin-health',
          timestamp: new Date().toISOString(),
          alerts: activeAlerts,
          metrics,
        }
        const requestUrl = isDiscord ? `${webhookUrl}?wait=true` : webhookUrl

        const webhookResponse: WebhookDispatchOutcome = await dispatchWebhook(
          requestUrl,
          payload,
          dispatchOpts
        )

        if (webhookResponse.ok) {
          alertTriggered = true
          webhookDetails = webhookResponse.details ?? null
        } else {
          alertDispatchError = webhookResponse.message
        }
      }

      // Email dispatch
      if (emailToAddresses.length > 0) {
        const emailOutcome = await sendAlertEmail(emailToAddresses, activeAlerts, metrics)
        if (emailOutcome.ok) {
          alertTriggered = true
        } else if (!alertDispatchError) {
          alertDispatchError = emailOutcome.message
        }
      }

      if (alertTriggered) {
        await db.query(
          `
          INSERT INTO system_settings (setting_key, setting_value, setting_type, updated_at)
          VALUES ('admin_last_alert_sent_at', $1, 'string', NOW())
          ON CONFLICT (setting_key)
          DO UPDATE SET setting_value = EXCLUDED.setting_value, updated_at = NOW()
        `,
          [new Date().toISOString()]
        )
        await db.query(
          `
          INSERT INTO system_settings (setting_key, setting_value, setting_type, updated_at)
          VALUES ('admin_last_alert_signature', $1, 'string', NOW())
          ON CONFLICT (setting_key)
          DO UPDATE SET setting_value = EXCLUDED.setting_value, updated_at = NOW()
        `,
          [alertSignature]
        )

        const auditTable = await getAuditTableName(db)
        if (auditTable === 'audit_logs') {
          await db.query(
            `
            INSERT INTO audit_logs (user_id, action, resource_type, resource_id, metadata, created_at)
            VALUES ('system-admin-alert', 'WRITE', 'admin_alert', 'health_threshold', $1::jsonb, NOW())
          `,
            [
              JSON.stringify({
                alerts: activeAlerts,
                ...metrics,
                webhook: webhookDetails,
                emailRecipients: emailToAddresses.length > 0 ? emailToAddresses : null,
              }),
            ]
          )
        }
      }
    }
  }

  return {
    systemMetrics,
    activeSessions,
    recentActivity,
    recentActivityPagination: {
      page: activityPage,
      pageSize: activityPageSize,
      total: recentActivityResult.total,
      totalPages: Math.max(Math.ceil(recentActivityResult.total / activityPageSize), 1),
    },
    alerting: {
      webhookConfigured: Boolean(webhookUrl),
      activeAlerts,
      alertTriggered,
      alertDispatchError,
    },
    timestamp: new Date().toISOString(),
  }
}
