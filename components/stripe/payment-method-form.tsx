'use client'

import { useState, useEffect } from 'react'
import { loadStripe, StripeElementsOptions } from '@stripe/stripe-js'
import { Elements, PaymentElement, useStripe, useElements } from '@stripe/react-stripe-js'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/lib/auth/context'
import { toast } from 'sonner'
import { getStripePublishableKey } from '@/lib/stripe/config'

const stripePromise = loadStripe(getStripePublishableKey())

interface PaymentMethodFormProps {
  onSuccess: () => void
  onCancel: () => void
  setAsDefault?: boolean
}

function PaymentMethodFormContent({
  onSuccess,
  onCancel,
  setAsDefault = false,
}: PaymentMethodFormProps & { clientSecret: string }) {
  const { user } = useAuth()
  const stripe = useStripe()
  const elements = useElements()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!stripe || !elements) {
      setError('Stripe is not loaded. Please refresh the page.')
      return
    }

    setLoading(true)
    setError(null)

    try {
      if (!user) {
        throw new Error('Please sign in to add a payment method')
      }

      // Confirm the SetupIntent using Stripe Elements
      const { error: submitError, setupIntent } = await stripe.confirmSetup({
        elements,
        confirmParams: {
          return_url: window.location.origin + '/dashboard/patient/billing?setup_success=true',
        },
        redirect: 'if_required', // Avoid full page redirect if possible
      })

      if (submitError) {
        let errorMessage = submitError.message || 'Failed to set up payment method'

        if (
          submitError.message?.includes('real card while testing') ||
          submitError.message?.includes('test mode')
        ) {
          errorMessage =
            'This is a test environment. Please use a Stripe test card. Test cards: 4242 4242 4242 4242 (Visa), 5555 5555 5555 4444 (Mastercard). Use any future expiry date and any 3-digit CVC.'
        }

        setError(errorMessage)
        setLoading(false)
        return
      }

      if (setupIntent && setupIntent.status === 'succeeded') {
        // Save the successfully attached payment method to our backend
        const token = await user.getIdToken()
        const response = await fetch('/api/stripe/payment-methods/create', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            paymentMethodId: setupIntent.payment_method,
            setAsDefault,
          }),
        })

        if (!response.ok) {
          const errorData = await response.json()
          throw new Error(errorData.error || 'Failed to save payment method to database')
        }

        await response.json()
        onSuccess()
      } else {
        setError('Something went wrong. Please try again.')
        setLoading(false)
      }
    } catch (err: unknown) {
      const error = err instanceof Error ? err : { message: 'An error occurred' }
      const errorMsg = error.message || 'An error occurred'
      setError(errorMsg)
      toast.error(errorMsg)
      setLoading(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-2">
        <PaymentElement />
        <p className="text-xs text-muted-foreground mt-2">
          💡 <strong>Test Mode:</strong> Use test cards like{' '}
          <code className="text-xs bg-muted px-1 py-0.5 rounded">4242 4242 4242 4242</code> (Visa)
          or <code className="text-xs bg-muted px-1 py-0.5 rounded">5555 5555 5555 4444</code>{' '}
          (Mastercard). Use any future expiry date and any 3-digit CVC.
        </p>
      </div>

      {error && <div className="text-sm text-red-600 bg-red-50 p-2 rounded">{error}</div>}

      <div className="flex gap-2 justify-end">
        <Button type="button" variant="outline" onClick={onCancel} disabled={loading}>
          Cancel
        </Button>
        <Button type="submit" disabled={loading || !stripe || !elements}>
          {loading ? 'Adding...' : 'Add Card'}
        </Button>
      </div>
    </form>
  )
}

export function PaymentMethodForm({ onSuccess, onCancel, setAsDefault }: PaymentMethodFormProps) {
  const { user } = useAuth()
  const [clientSecret, setClientSecret] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const fetchSetupIntent = async () => {
      if (!user) return

      try {
        const token = await user.getIdToken()
        const response = await fetch('/api/stripe/payment-methods/setup-intent', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
          },
        })

        const data = await response.json()

        if (!response.ok) {
          throw new Error(data.error || 'Failed to initialize setup')
        }

        setClientSecret(data.clientSecret)
      } catch (err) {
        console.error('Error fetching SetupIntent:', err)
        setError('Failed to load secure payment form. Please try again.')
      } finally {
        setLoading(false)
      }
    }

    fetchSetupIntent()
  }, [user])

  if (loading) {
    return (
      <div className="flex justify-center items-center py-8">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    )
  }

  if (error || !clientSecret) {
    return (
      <div className="text-center py-6">
        <p className="text-red-600 mb-4">{error || 'Something went wrong.'}</p>
        <Button variant="outline" onClick={onCancel}>
          Close
        </Button>
      </div>
    )
  }

  const options: StripeElementsOptions = {
    clientSecret,
    appearance: {
      theme: 'stripe' as const,
    },
  }

  return (
    <Elements stripe={stripePromise} options={options}>
      <PaymentMethodFormContent
        onSuccess={onSuccess}
        onCancel={onCancel}
        setAsDefault={setAsDefault}
        clientSecret={clientSecret}
      />
    </Elements>
  )
}
