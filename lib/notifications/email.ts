/**
 * Patient and provider transactional email notifications via Resend API.
 * All functions are non-blocking — failures are logged but never thrown.
 * Requires RESEND_API_KEY and NOTIFICATION_EMAIL_FROM env vars.
 */

const FROM = process.env.NOTIFICATION_EMAIL_FROM || 'no-reply@thefortress.app'

async function sendEmail(to: string, subject: string, html: string): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey) {
    console.warn('[Email] RESEND_API_KEY not configured — skipping email to', to)
    return
  }

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ from: FROM, to, subject, html }),
    })
    if (!res.ok) {
      const body = await res.text().catch(() => '')
      console.error(`[Email] Resend error ${res.status} sending to ${to}:`, body.slice(0, 200))
    }
  } catch (err) {
    console.error('[Email] Failed to send to', to, err)
  }
}

export async function sendPaymentReceiptEmail(
  patientEmail: string,
  amountCents: number,
  appointmentDate: string,
  providerName: string
): Promise<void> {
  const amount = (amountCents / 100).toFixed(2)
  const html = `<!DOCTYPE html>
<html>
<body style="font-family:system-ui,sans-serif;background:#f9fafb;margin:0;padding:24px">
  <div style="max-width:560px;margin:0 auto;background:#fff;border-radius:8px;border:1px solid #e5e7eb;overflow:hidden">
    <div style="background:#4f46e5;padding:20px 24px">
      <h1 style="color:#fff;margin:0;font-size:20px">Payment Confirmed</h1>
    </div>
    <div style="padding:24px;color:#374151">
      <p>Your payment of <strong>$${amount}</strong> for your session with <strong>${providerName}</strong> on ${appointmentDate} has been processed successfully.</p>
      <p style="margin-top:16px">Thank you for using The Fortress Teletherapy.</p>
    </div>
    <div style="padding:16px 24px;background:#f9fafb;border-top:1px solid #e5e7eb;font-size:12px;color:#9ca3af">
      The Fortress Teletherapy · Do not reply to this email.
    </div>
  </div>
</body>
</html>`
  await sendEmail(patientEmail, `Payment receipt — $${amount}`, html)
}

export async function sendRefundConfirmationEmail(
  patientEmail: string,
  amountCents: number,
  appointmentDate: string
): Promise<void> {
  const amount = (amountCents / 100).toFixed(2)
  const html = `<!DOCTYPE html>
<html>
<body style="font-family:system-ui,sans-serif;background:#f9fafb;margin:0;padding:24px">
  <div style="max-width:560px;margin:0 auto;background:#fff;border-radius:8px;border:1px solid #e5e7eb;overflow:hidden">
    <div style="background:#059669;padding:20px 24px">
      <h1 style="color:#fff;margin:0;font-size:20px">Refund Processed</h1>
    </div>
    <div style="padding:24px;color:#374151">
      <p>A refund of <strong>$${amount}</strong> for your session on ${appointmentDate} has been issued.</p>
      <p style="margin-top:8px">Refunds typically appear on your statement within 5–10 business days depending on your bank.</p>
    </div>
    <div style="padding:16px 24px;background:#f9fafb;border-top:1px solid #e5e7eb;font-size:12px;color:#9ca3af">
      The Fortress Teletherapy · Do not reply to this email.
    </div>
  </div>
</body>
</html>`
  await sendEmail(patientEmail, `Refund confirmed — $${amount}`, html)
}

export async function sendPayoutNotificationEmail(
  providerEmail: string,
  providerName: string,
  amountCents: number,
  payoutId: string,
  expectedArrival: string
): Promise<void> {
  const amount = (amountCents / 100).toFixed(2)
  const html = `<!DOCTYPE html>
<html>
<body style="font-family:system-ui,sans-serif;background:#f9fafb;margin:0;padding:24px">
  <div style="max-width:560px;margin:0 auto;background:#fff;border-radius:8px;border:1px solid #e5e7eb;overflow:hidden">
    <div style="background:#0284c7;padding:20px 24px">
      <h1 style="color:#fff;margin:0;font-size:20px">Payout Initiated</h1>
    </div>
    <div style="padding:24px;color:#374151">
      <p>Hi ${providerName},</p>
      <p>Your payout of <strong>$${amount}</strong> has been initiated and is on its way to your bank account.</p>
      <table style="margin-top:16px;font-size:14px;width:100%;border-collapse:collapse">
        <tr><td style="padding:6px 0;color:#6b7280">Payout ID</td><td style="padding:6px 0"><code>${payoutId}</code></td></tr>
        <tr><td style="padding:6px 0;color:#6b7280">Expected Arrival</td><td style="padding:6px 0">${expectedArrival}</td></tr>
      </table>
    </div>
    <div style="padding:16px 24px;background:#f9fafb;border-top:1px solid #e5e7eb;font-size:12px;color:#9ca3af">
      The Fortress Teletherapy · Do not reply to this email.
    </div>
  </div>
</body>
</html>`
  await sendEmail(providerEmail, `Payout of $${amount} initiated`, html)
}
