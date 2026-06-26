/**
 * Admin email alerting via Resend API.
 * Sends HTML email to configured admin recipients when health thresholds are breached.
 * Requires RESEND_API_KEY env var and admin_alert_email_to system setting.
 */

import type { AlertItem } from '@/lib/admin/health'

export interface EmailAlertOutcome {
  ok: boolean
  message: string
}

function buildAlertEmailHtml(
  alerts: AlertItem[],
  metrics: {
    apiLatencyMs: number
    apiErrorsLastHour: number
    droppedCallsRatePct: number
    failedCaptureRatePct: number
  }
): string {
  const alertRows = alerts
    .map(
      a => `
      <tr>
        <td style="padding:8px 12px;border-bottom:1px solid #fee2e2;">
          <strong style="color:${a.severity === 'high' ? '#dc2626' : '#d97706'}">${a.code}</strong>
        </td>
        <td style="padding:8px 12px;border-bottom:1px solid #fee2e2;color:#374151">${a.message}</td>
        <td style="padding:8px 12px;border-bottom:1px solid #fee2e2;text-align:center">
          <span style="background:${a.severity === 'high' ? '#fee2e2' : '#fef3c7'};color:${a.severity === 'high' ? '#dc2626' : '#d97706'};padding:2px 8px;border-radius:9999px;font-size:12px;font-weight:600">
            ${a.severity.toUpperCase()}
          </span>
        </td>
      </tr>`
    )
    .join('')

  return `<!DOCTYPE html>
<html>
<body style="font-family:system-ui,sans-serif;background:#f9fafb;margin:0;padding:24px">
  <div style="max-width:600px;margin:0 auto;background:#fff;border-radius:8px;border:1px solid #e5e7eb;overflow:hidden">
    <div style="background:#dc2626;padding:20px 24px">
      <h1 style="color:#fff;margin:0;font-size:20px">🚨 The Fortress — System Alert</h1>
      <p style="color:#fecaca;margin:4px 0 0;font-size:14px">${new Date().toUTCString()}</p>
    </div>
    <div style="padding:24px">
      <p style="color:#374151;margin:0 0 16px">
        The following health thresholds have been breached and require your attention:
      </p>
      <table style="width:100%;border-collapse:collapse;border:1px solid #fee2e2;border-radius:6px;overflow:hidden">
        <thead>
          <tr style="background:#fef2f2">
            <th style="padding:8px 12px;text-align:left;font-size:12px;color:#6b7280;text-transform:uppercase">Alert</th>
            <th style="padding:8px 12px;text-align:left;font-size:12px;color:#6b7280;text-transform:uppercase">Details</th>
            <th style="padding:8px 12px;text-align:center;font-size:12px;color:#6b7280;text-transform:uppercase">Severity</th>
          </tr>
        </thead>
        <tbody>${alertRows}</tbody>
      </table>
      <div style="margin-top:20px;padding:16px;background:#f3f4f6;border-radius:6px">
        <h3 style="margin:0 0 10px;font-size:14px;color:#374151">Current Metrics</h3>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:13px;color:#6b7280">
          <div>API Latency: <strong style="color:#111827">${metrics.apiLatencyMs}ms</strong></div>
          <div>API Errors (1h): <strong style="color:#111827">${metrics.apiErrorsLastHour}</strong></div>
          <div>Dropped Calls: <strong style="color:#111827">${metrics.droppedCallsRatePct}%</strong></div>
          <div>Failed Captures: <strong style="color:#111827">${metrics.failedCaptureRatePct}%</strong></div>
        </div>
      </div>
    </div>
    <div style="padding:16px 24px;background:#f9fafb;border-top:1px solid #e5e7eb;font-size:12px;color:#9ca3af">
      Sent by The Fortress Admin Health Monitor · Do not reply to this email.
    </div>
  </div>
</body>
</html>`
}

export async function sendAlertEmail(
  toAddresses: string[],
  alerts: AlertItem[],
  metrics: {
    apiLatencyMs: number
    apiErrorsLastHour: number
    droppedCallsRatePct: number
    failedCaptureRatePct: number
  }
): Promise<EmailAlertOutcome> {
  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey) {
    return { ok: false, message: 'RESEND_API_KEY is not configured' }
  }

  const fromAddress = process.env.ADMIN_ALERT_EMAIL_FROM || 'alerts@thefortress.app'

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromAddress,
        to: toAddresses,
        subject: `[${alerts.some(a => a.severity === 'high') ? 'HIGH' : 'MEDIUM'}] The Fortress — ${alerts.length} System Alert${alerts.length > 1 ? 's' : ''}`,
        html: buildAlertEmailHtml(alerts, metrics),
      }),
    })

    if (!response.ok) {
      const errorText = await response.text().catch(() => '')
      return {
        ok: false,
        message: `Resend API returned ${response.status}${errorText ? `: ${errorText.slice(0, 200)}` : ''}`,
      }
    }

    return { ok: true, message: `Alert email sent to ${toAddresses.join(', ')}` }
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown email dispatch error'
    return { ok: false, message }
  }
}
