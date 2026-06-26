import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'

export const metadata: Metadata = {
  title: 'Terms of Service | Jack Teletherapy',
  description: 'Terms of Service for Jack Teletherapy platform',
}

export default function TermsOfServicePage() {
  return (
    <div className="min-h-screen bg-background">
      <div className="container mx-auto px-4 py-8 max-w-4xl">
        <Link href="/signup">
          <Button variant="ghost" className="mb-6">
            <ArrowLeft className="mr-2 h-4 w-4" />
            Back to Sign Up
          </Button>
        </Link>

        <div className="prose prose-slate dark:prose-invert max-w-none">
          <h1 className="text-4xl font-bold text-foreground mb-2">Terms of Service</h1>
          <p className="text-muted-foreground mb-8">
            Last updated:{' '}
            {new Date().toLocaleDateString('en-US', {
              year: 'numeric',
              month: 'long',
              day: 'numeric',
            })}
          </p>

          <section className="mb-8">
            <h2 className="text-2xl font-semibold text-foreground mb-4">1. Acceptance of Terms</h2>
            <p className="text-foreground mb-4">
              By accessing and using Jack Teletherapy ("the Service"), you accept and agree to be
              bound by the terms and provision of this agreement. If you do not agree to abide by
              the above, please do not use this service.
            </p>
          </section>

          <section className="mb-8">
            <h2 className="text-2xl font-semibold text-foreground mb-4">
              2. Description of Service
            </h2>
            <p className="text-foreground mb-4">
              Jack Teletherapy is a telemedicine platform that connects patients with licensed
              healthcare providers for virtual therapy and counseling sessions. The Service
              facilitates:
            </p>
            <ul className="list-disc pl-6 mb-4 text-foreground space-y-2">
              <li>Appointment scheduling between patients and providers</li>
              <li>Secure video and audio communication for therapy sessions</li>
              <li>Payment processing for services rendered</li>
              <li>Clinical note management and documentation</li>
              <li>Secure messaging between patients and providers</li>
            </ul>
          </section>

          <section className="mb-8">
            <h2 className="text-2xl font-semibold text-foreground mb-4">3. User Accounts</h2>
            <h3 className="text-xl font-semibold text-foreground mb-3">3.1 Account Creation</h3>
            <p className="text-foreground mb-4">
              To use the Service, you must create an account by providing accurate, current, and
              complete information. You are responsible for maintaining the confidentiality of your
              account credentials and for all activities that occur under your account.
            </p>

            <h3 className="text-xl font-semibold text-foreground mb-3">3.2 Account Types</h3>
            <p className="text-foreground mb-4">The Service supports two types of accounts:</p>
            <ul className="list-disc pl-6 mb-4 text-foreground space-y-2">
              <li>
                <strong>Patient Accounts:</strong> For individuals seeking healthcare services
              </li>
              <li>
                <strong>Provider Accounts:</strong> For licensed healthcare professionals offering
                services
              </li>
            </ul>

            <h3 className="text-xl font-semibold text-foreground mb-3">3.3 Account Security</h3>
            <p className="text-foreground mb-4">
              You are responsible for maintaining the security of your account. You must immediately
              notify us of any unauthorized use of your account or any other breach of security.
            </p>
          </section>

          <section className="mb-8">
            <h2 className="text-2xl font-semibold text-foreground mb-4">4. Healthcare Services</h2>
            <h3 className="text-xl font-semibold text-foreground mb-3">
              4.1 Provider Qualifications
            </h3>
            <p className="text-foreground mb-4">
              All healthcare providers using the Service are licensed professionals in their
              respective jurisdictions. However, Jack Teletherapy does not guarantee the
              qualifications, expertise, or credentials of any provider. You are responsible for
              verifying provider credentials before engaging their services.
            </p>

            <h3 className="text-xl font-semibold text-foreground mb-3">4.2 No Medical Advice</h3>
            <p className="text-foreground mb-4">
              Jack Teletherapy is a technology platform that facilitates connections between
              patients and providers. We do not provide medical advice, diagnosis, or treatment. All
              medical decisions are made between you and your healthcare provider.
            </p>

            <h3 className="text-xl font-semibold text-foreground mb-3">4.3 Emergency Situations</h3>
            <p className="text-foreground mb-4">
              The Service is not intended for emergency medical situations. If you are experiencing
              a medical emergency, please call 911 or go to your nearest emergency room immediately.
            </p>
          </section>

          <section className="mb-8">
            <h2 className="text-2xl font-semibold text-foreground mb-4">
              5. Appointments and Cancellations
            </h2>
            <h3 className="text-xl font-semibold text-foreground mb-3">5.1 Scheduling</h3>
            <p className="text-foreground mb-4">
              Appointments are scheduled through the Service's integrated scheduling system. You are
              responsible for attending scheduled appointments on time.
            </p>

            <h3 className="text-xl font-semibold text-foreground mb-3">5.2 Cancellation Policy</h3>
            <p className="text-foreground mb-4">
              Cancellation policies are set by individual providers. You agree to comply with your
              provider's cancellation policy. Late cancellations or no-shows may result in charges
              as determined by your provider.
            </p>

            <h3 className="text-xl font-semibold text-foreground mb-3">5.3 Rescheduling</h3>
            <p className="text-foreground mb-4">
              You may reschedule appointments through the Service, subject to provider availability
              and cancellation policies.
            </p>
          </section>

          <section className="mb-8">
            <h2 className="text-2xl font-semibold text-foreground mb-4">6. Payments and Billing</h2>
            <h3 className="text-xl font-semibold text-foreground mb-3">6.1 Payment Processing</h3>
            <p className="text-foreground mb-4">
              Payments for services are processed through our secure payment system. You agree to
              provide accurate payment information and authorize us to charge your payment method
              for services rendered.
            </p>

            <h3 className="text-xl font-semibold text-foreground mb-3">6.2 Fees</h3>
            <p className="text-foreground mb-4">
              Service fees are determined by individual providers. All fees are displayed before you
              confirm an appointment. You are responsible for all charges associated with your use
              of the Service.
            </p>

            <h3 className="text-xl font-semibold text-foreground mb-3">6.3 Refunds</h3>
            <p className="text-foreground mb-4">
              Refund policies are determined by individual providers. Refund requests must be made
              in accordance with your provider's policy and applicable law.
            </p>

            <h3 className="text-xl font-semibold text-foreground mb-3">6.4 Insurance</h3>
            <p className="text-foreground mb-4">
              Some providers may accept insurance. It is your responsibility to verify insurance
              coverage and eligibility with your provider. Jack Teletherapy does not guarantee
              insurance coverage or reimbursement.
            </p>
          </section>

          <section className="mb-8">
            <h2 className="text-2xl font-semibold text-foreground mb-4">
              7. Privacy and Data Protection
            </h2>
            <p className="text-foreground mb-4">
              Your privacy is important to us. Our collection and use of personal information is
              governed by our Privacy Policy, which is incorporated into these Terms by reference.
              We are committed to HIPAA compliance and protecting your health information.
            </p>
            <p className="text-foreground mb-4">
              Please review our{' '}
              <Link href="/privacy" className="text-primary hover:underline">
                Privacy Policy
              </Link>{' '}
              to understand how we collect, use, and protect your information.
            </p>
          </section>

          <section className="mb-8">
            <h2 className="text-2xl font-semibold text-foreground mb-4">8. User Conduct</h2>
            <p className="text-foreground mb-4">
              You agree to use the Service only for lawful purposes and in accordance with these
              Terms. You agree not to:
            </p>
            <ul className="list-disc pl-6 mb-4 text-foreground space-y-2">
              <li>Use the Service for any illegal or unauthorized purpose</li>
              <li>Violate any laws in your jurisdiction</li>
              <li>Infringe upon the rights of others</li>
              <li>Transmit any harmful code, viruses, or malicious software</li>
              <li>Attempt to gain unauthorized access to the Service or related systems</li>
              <li>Interfere with or disrupt the Service or servers</li>
              <li>Impersonate any person or entity</li>
              <li>Harass, abuse, or harm other users or providers</li>
            </ul>
          </section>

          <section className="mb-8">
            <h2 className="text-2xl font-semibold text-foreground mb-4">
              9. Intellectual Property
            </h2>
            <p className="text-foreground mb-4">
              The Service and its original content, features, and functionality are owned by Jack
              Teletherapy and are protected by international copyright, trademark, patent, trade
              secret, and other intellectual property laws.
            </p>
            <p className="text-foreground mb-4">
              You may not reproduce, distribute, modify, create derivative works of, publicly
              display, or otherwise exploit any part of the Service without our express written
              permission.
            </p>
          </section>

          <section className="mb-8">
            <h2 className="text-2xl font-semibold text-foreground mb-4">
              10. Disclaimers and Limitations of Liability
            </h2>
            <h3 className="text-xl font-semibold text-foreground mb-3">
              10.1 Service Availability
            </h3>
            <p className="text-foreground mb-4">
              We strive to provide a reliable Service but do not guarantee uninterrupted, secure, or
              error-free operation. The Service is provided "as is" and "as available" without
              warranties of any kind.
            </p>

            <h3 className="text-xl font-semibold text-foreground mb-3">
              10.2 Limitation of Liability
            </h3>
            <p className="text-foreground mb-4">
              To the maximum extent permitted by law, Jack Teletherapy shall not be liable for any
              indirect, incidental, special, consequential, or punitive damages, or any loss of
              profits or revenues, whether incurred directly or indirectly, or any loss of data,
              use, goodwill, or other intangible losses.
            </p>

            <h3 className="text-xl font-semibold text-foreground mb-3">10.3 Medical Disclaimer</h3>
            <p className="text-foreground mb-4">
              Jack Teletherapy is not a healthcare provider and does not provide medical services.
              We are not responsible for the quality, accuracy, or outcomes of healthcare services
              provided through the platform.
            </p>
          </section>

          <section className="mb-8">
            <h2 className="text-2xl font-semibold text-foreground mb-4">11. Indemnification</h2>
            <p className="text-foreground mb-4">
              You agree to indemnify, defend, and hold harmless Jack Teletherapy, its officers,
              directors, employees, and agents from any claims, damages, losses, liabilities, and
              expenses (including legal fees) arising out of or relating to your use of the Service,
              violation of these Terms, or infringement of any rights of another.
            </p>
          </section>

          <section className="mb-8">
            <h2 className="text-2xl font-semibold text-foreground mb-4">12. Termination</h2>
            <h3 className="text-xl font-semibold text-foreground mb-3">12.1 Termination by You</h3>
            <p className="text-foreground mb-4">
              You may terminate your account at any time by contacting us or using the account
              deletion feature in your settings.
            </p>

            <h3 className="text-xl font-semibold text-foreground mb-3">12.2 Termination by Us</h3>
            <p className="text-foreground mb-4">
              We may terminate or suspend your account immediately, without prior notice, if you
              breach these Terms or engage in any fraudulent, abusive, or illegal activity.
            </p>

            <h3 className="text-xl font-semibold text-foreground mb-3">
              12.3 Effect of Termination
            </h3>
            <p className="text-foreground mb-4">
              Upon termination, your right to use the Service will immediately cease. We may delete
              your account and data, subject to our legal obligations to retain certain information.
            </p>
          </section>

          <section className="mb-8">
            <h2 className="text-2xl font-semibold text-foreground mb-4">13. Changes to Terms</h2>
            <p className="text-foreground mb-4">
              We reserve the right to modify these Terms at any time. We will notify users of
              material changes via email or through the Service. Your continued use of the Service
              after such modifications constitutes acceptance of the updated Terms.
            </p>
          </section>

          <section className="mb-8">
            <h2 className="text-2xl font-semibold text-foreground mb-4">14. Governing Law</h2>
            <p className="text-foreground mb-4">
              These Terms shall be governed by and construed in accordance with the laws of the
              United States, without regard to its conflict of law provisions. Any disputes arising
              from these Terms or the Service shall be resolved in the appropriate courts of the
              United States.
            </p>
          </section>

          <section className="mb-8">
            <h2 className="text-2xl font-semibold text-foreground mb-4">15. Contact Information</h2>
            <p className="text-foreground mb-4">
              If you have any questions about these Terms of Service, please contact us at:
            </p>
            <div className="bg-muted p-4 rounded-lg mb-4">
              <p className="text-foreground font-semibold mb-2">Jack Teletherapy</p>
              <p className="text-foreground">Email: support@jackteletherapy.com</p>
              <p className="text-foreground">Phone: (555) 123-4567</p>
            </div>
          </section>

          <section className="mb-8">
            <h2 className="text-2xl font-semibold text-foreground mb-4">16. Severability</h2>
            <p className="text-foreground mb-4">
              If any provision of these Terms is found to be unenforceable or invalid, that
              provision shall be limited or eliminated to the minimum extent necessary, and the
              remaining provisions shall remain in full force and effect.
            </p>
          </section>

          <section className="mb-8">
            <h2 className="text-2xl font-semibold text-foreground mb-4">17. Entire Agreement</h2>
            <p className="text-foreground mb-4">
              These Terms, together with our Privacy Policy, constitute the entire agreement between
              you and Jack Teletherapy regarding the use of the Service and supersede all prior
              agreements and understandings.
            </p>
          </section>

          <div className="mt-12 pt-8 border-t border-border">
            <p className="text-sm text-muted-foreground">
              By using Jack Teletherapy, you acknowledge that you have read, understood, and agree
              to be bound by these Terms of Service.
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
