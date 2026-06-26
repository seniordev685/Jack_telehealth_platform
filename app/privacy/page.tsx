import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'

export const metadata: Metadata = {
  title: 'Privacy Policy | Jack Teletherapy',
  description: 'Privacy Policy for Jack Teletherapy platform',
}

export default function PrivacyPolicyPage() {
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
          <h1 className="text-4xl font-bold text-foreground mb-2">Privacy Policy</h1>
          <p className="text-muted-foreground mb-8">
            Last updated:{' '}
            {new Date().toLocaleDateString('en-US', {
              year: 'numeric',
              month: 'long',
              day: 'numeric',
            })}
          </p>

          <section className="mb-8">
            <h2 className="text-2xl font-semibold text-foreground mb-4">1. Introduction</h2>
            <p className="text-foreground mb-4">
              Jack Teletherapy ("we," "our," or "us") is committed to protecting your privacy and
              the confidentiality of your health information. This Privacy Policy explains how we
              collect, use, disclose, and safeguard your information when you use our telemedicine
              platform.
            </p>
            <p className="text-foreground mb-4">
              We are committed to compliance with the Health Insurance Portability and
              Accountability Act (HIPAA) and other applicable privacy laws. This policy applies to
              all users of our Service, including patients and healthcare providers.
            </p>
          </section>

          <section className="mb-8">
            <h2 className="text-2xl font-semibold text-foreground mb-4">
              2. Information We Collect
            </h2>

            <h3 className="text-xl font-semibold text-foreground mb-3">2.1 Personal Information</h3>
            <p className="text-foreground mb-4">
              We collect information that you provide directly to us, including:
            </p>
            <ul className="list-disc pl-6 mb-4 text-foreground space-y-2">
              <li>
                <strong>Account Information:</strong> Name, email address, phone number, date of
                birth
              </li>
              <li>
                <strong>Health Information:</strong> Medical history, symptoms, treatment notes,
                prescriptions (Protected Health Information or PHI)
              </li>
              <li>
                <strong>Payment Information:</strong> Credit card details, billing address,
                insurance information
              </li>
              <li>
                <strong>Provider Information:</strong> License numbers, credentials, specialties,
                practice information
              </li>
              <li>
                <strong>Communication Data:</strong> Messages exchanged with providers, appointment
                notes
              </li>
            </ul>

            <h3 className="text-xl font-semibold text-foreground mb-3">
              2.2 Automatically Collected Information
            </h3>
            <p className="text-foreground mb-4">
              When you use our Service, we automatically collect:
            </p>
            <ul className="list-disc pl-6 mb-4 text-foreground space-y-2">
              <li>Device information (IP address, browser type, operating system)</li>
              <li>Usage data (pages visited, features used, session duration)</li>
              <li>Technical data (cookies, log files, analytics data)</li>
              <li>Location data (general location based on IP address)</li>
            </ul>

            <h3 className="text-xl font-semibold text-foreground mb-3">
              2.3 Information from Third Parties
            </h3>
            <p className="text-foreground mb-4">
              We may receive information from third-party services you connect to our platform, such
              as:
            </p>
            <ul className="list-disc pl-6 mb-4 text-foreground space-y-2">
              <li>Calendar services (Cal.com) for appointment scheduling</li>
              <li>Payment processors (Stripe) for payment processing</li>
              <li>Authentication providers (Google) for account creation</li>
            </ul>
          </section>

          <section className="mb-8">
            <h2 className="text-2xl font-semibold text-foreground mb-4">
              3. How We Use Your Information
            </h2>
            <p className="text-foreground mb-4">We use the information we collect to:</p>
            <ul className="list-disc pl-6 mb-4 text-foreground space-y-2">
              <li>Provide, maintain, and improve our telemedicine services</li>
              <li>Facilitate communication between patients and healthcare providers</li>
              <li>Process payments and manage billing</li>
              <li>Schedule and manage appointments</li>
              <li>Maintain clinical records and documentation</li>
              <li>Send appointment reminders and notifications</li>
              <li>Comply with legal obligations and regulatory requirements</li>
              <li>Detect and prevent fraud, abuse, and security threats</li>
              <li>Analyze usage patterns to improve our Service</li>
              <li>Respond to your inquiries and provide customer support</li>
            </ul>
          </section>

          <section className="mb-8">
            <h2 className="text-2xl font-semibold text-foreground mb-4">4. HIPAA Compliance</h2>
            <h3 className="text-xl font-semibold text-foreground mb-3">
              4.1 Protected Health Information (PHI)
            </h3>
            <p className="text-foreground mb-4">
              As a healthcare platform, we handle Protected Health Information (PHI) and are
              committed to HIPAA compliance. We:
            </p>
            <ul className="list-disc pl-6 mb-4 text-foreground space-y-2">
              <li>Implement administrative, physical, and technical safeguards to protect PHI</li>
              <li>Use encryption for data in transit and at rest</li>
              <li>Conduct regular security audits and risk assessments</li>
              <li>Maintain Business Associate Agreements (BAAs) with service providers</li>
              <li>Limit access to PHI to authorized personnel only</li>
              <li>Maintain audit logs of PHI access and modifications</li>
            </ul>

            <h3 className="text-xl font-semibold text-foreground mb-3">
              4.2 Minimum Necessary Standard
            </h3>
            <p className="text-foreground mb-4">
              We follow the "minimum necessary" standard, accessing and using only the minimum
              amount of PHI necessary to accomplish the intended purpose.
            </p>
          </section>

          <section className="mb-8">
            <h2 className="text-2xl font-semibold text-foreground mb-4">
              5. Information Sharing and Disclosure
            </h2>
            <p className="text-foreground mb-4">
              We do not sell your personal information or PHI. We may share your information in the
              following circumstances:
            </p>

            <h3 className="text-xl font-semibold text-foreground mb-3">
              5.1 With Healthcare Providers
            </h3>
            <p className="text-foreground mb-4">
              We share your health information with the healthcare providers you choose to see
              through our platform, as necessary for treatment purposes.
            </p>

            <h3 className="text-xl font-semibold text-foreground mb-3">
              5.2 With Service Providers
            </h3>
            <p className="text-foreground mb-4">
              We may share information with third-party service providers who perform services on
              our behalf, such as:
            </p>
            <ul className="list-disc pl-6 mb-4 text-foreground space-y-2">
              <li>Cloud hosting providers (with BAAs in place)</li>
              <li>Payment processors</li>
              <li>Video conferencing services</li>
              <li>Analytics providers (de-identified data only)</li>
            </ul>

            <h3 className="text-xl font-semibold text-foreground mb-3">5.3 Legal Requirements</h3>
            <p className="text-foreground mb-4">
              We may disclose information if required by law, court order, or government regulation,
              including:
            </p>
            <ul className="list-disc pl-6 mb-4 text-foreground space-y-2">
              <li>Responding to subpoenas or legal process</li>
              <li>Complying with healthcare reporting requirements</li>
              <li>Protecting the rights, property, or safety of users or others</li>
              <li>Preventing fraud or abuse</li>
            </ul>

            <h3 className="text-xl font-semibold text-foreground mb-3">5.4 Business Transfers</h3>
            <p className="text-foreground mb-4">
              In the event of a merger, acquisition, or sale of assets, your information may be
              transferred to the acquiring entity, subject to the same privacy protections.
            </p>

            <h3 className="text-xl font-semibold text-foreground mb-3">5.5 With Your Consent</h3>
            <p className="text-foreground mb-4">
              We may share your information with third parties when you explicitly consent to such
              sharing.
            </p>
          </section>

          <section className="mb-8">
            <h2 className="text-2xl font-semibold text-foreground mb-4">6. Data Security</h2>
            <p className="text-foreground mb-4">
              We implement industry-standard security measures to protect your information:
            </p>
            <ul className="list-disc pl-6 mb-4 text-foreground space-y-2">
              <li>
                <strong>Encryption:</strong> All data is encrypted in transit (TLS/SSL) and at rest
                (AES-256)
              </li>
              <li>
                <strong>Access Controls:</strong> Role-based access controls limit who can view your
                information
              </li>
              <li>
                <strong>Authentication:</strong> Multi-factor authentication for sensitive
                operations
              </li>
              <li>
                <strong>Regular Audits:</strong> Security audits and penetration testing
              </li>
              <li>
                <strong>Employee Training:</strong> Regular HIPAA and security training for staff
              </li>
              <li>
                <strong>Incident Response:</strong> Procedures for detecting and responding to
                security incidents
              </li>
            </ul>
            <p className="text-foreground mb-4">
              However, no method of transmission over the Internet or electronic storage is 100%
              secure. While we strive to use commercially acceptable means to protect your
              information, we cannot guarantee absolute security.
            </p>
          </section>

          <section className="mb-8">
            <h2 className="text-2xl font-semibold text-foreground mb-4">
              7. Your Rights and Choices
            </h2>

            <h3 className="text-xl font-semibold text-foreground mb-3">
              7.1 Access and Portability
            </h3>
            <p className="text-foreground mb-4">
              You have the right to access your personal information and health records. You can
              request a copy of your data in a portable format.
            </p>

            <h3 className="text-xl font-semibold text-foreground mb-3">7.2 Correction</h3>
            <p className="text-foreground mb-4">
              You can request corrections to inaccurate or incomplete information. Note that certain
              health records may require provider approval to modify.
            </p>

            <h3 className="text-xl font-semibold text-foreground mb-3">7.3 Deletion</h3>
            <p className="text-foreground mb-4">
              You can request deletion of your account and personal information, subject to our
              legal obligations to retain certain records (e.g., medical records as required by
              law).
            </p>

            <h3 className="text-xl font-semibold text-foreground mb-3">7.4 Opt-Out</h3>
            <p className="text-foreground mb-4">
              You can opt out of non-essential communications, such as marketing emails. However,
              you cannot opt out of essential service communications, such as appointment reminders.
            </p>

            <h3 className="text-xl font-semibold text-foreground mb-3">7.5 Restriction of Use</h3>
            <p className="text-foreground mb-4">
              You can request restrictions on how we use or disclose your health information, though
              we may not be able to accommodate all requests if they conflict with legal
              requirements.
            </p>

            <h3 className="text-xl font-semibold text-foreground mb-3">7.6 Complaints</h3>
            <p className="text-foreground mb-4">
              You have the right to file a complaint with us or with the U.S. Department of Health
              and Human Services if you believe your privacy rights have been violated.
            </p>
          </section>

          <section className="mb-8">
            <h2 className="text-2xl font-semibold text-foreground mb-4">
              8. Cookies and Tracking Technologies
            </h2>
            <p className="text-foreground mb-4">
              We use cookies and similar tracking technologies to:
            </p>
            <ul className="list-disc pl-6 mb-4 text-foreground space-y-2">
              <li>Maintain your session and authentication state</li>
              <li>Remember your preferences</li>
              <li>Analyze Service usage and performance</li>
              <li>Improve user experience</li>
            </ul>
            <p className="text-foreground mb-4">
              You can control cookies through your browser settings. However, disabling certain
              cookies may limit your ability to use some features of the Service.
            </p>
          </section>

          <section className="mb-8">
            <h2 className="text-2xl font-semibold text-foreground mb-4">9. Data Retention</h2>
            <p className="text-foreground mb-4">
              We retain your information for as long as necessary to:
            </p>
            <ul className="list-disc pl-6 mb-4 text-foreground space-y-2">
              <li>Provide our services to you</li>
              <li>Comply with legal obligations (e.g., medical record retention requirements)</li>
              <li>Resolve disputes and enforce agreements</li>
              <li>Maintain security and prevent fraud</li>
            </ul>
            <p className="text-foreground mb-4">
              Health records are typically retained for a minimum of 6 years as required by law, or
              longer as specified by state regulations.
            </p>
          </section>

          <section className="mb-8">
            <h2 className="text-2xl font-semibold text-foreground mb-4">10. Children's Privacy</h2>
            <p className="text-foreground mb-4">
              Our Service is not intended for children under the age of 13. We do not knowingly
              collect personal information from children under 13. If you are a parent or guardian
              and believe your child has provided us with personal information, please contact us
              immediately.
            </p>
            <p className="text-foreground mb-4">
              For minors between 13 and 18, we may require parental consent for certain services in
              accordance with applicable laws.
            </p>
          </section>

          <section className="mb-8">
            <h2 className="text-2xl font-semibold text-foreground mb-4">11. International Users</h2>
            <p className="text-foreground mb-4">
              If you are accessing our Service from outside the United States, please note that your
              information may be transferred to, stored, and processed in the United States. By
              using our Service, you consent to such transfer and processing.
            </p>
          </section>

          <section className="mb-8">
            <h2 className="text-2xl font-semibold text-foreground mb-4">
              12. Changes to This Privacy Policy
            </h2>
            <p className="text-foreground mb-4">
              We may update this Privacy Policy from time to time. We will notify you of material
              changes by:
            </p>
            <ul className="list-disc pl-6 mb-4 text-foreground space-y-2">
              <li>Posting the updated policy on our website</li>
              <li>Sending an email notification to registered users</li>
              <li>Displaying a notice in the Service</li>
            </ul>
            <p className="text-foreground mb-4">
              Your continued use of the Service after such changes constitutes acceptance of the
              updated Privacy Policy.
            </p>
          </section>

          <section className="mb-8">
            <h2 className="text-2xl font-semibold text-foreground mb-4">13. Contact Us</h2>
            <p className="text-foreground mb-4">
              If you have questions, concerns, or requests regarding this Privacy Policy or our
              privacy practices, please contact us:
            </p>
            <div className="bg-muted p-4 rounded-lg mb-4">
              <p className="text-foreground font-semibold mb-2">Jack Teletherapy Privacy Officer</p>
              <p className="text-foreground">Email: privacy@jackteletherapy.com</p>
              <p className="text-foreground">Phone: (555) 123-4567</p>
              <p className="text-foreground">Address: [Your Business Address]</p>
            </div>
            <p className="text-foreground mb-4">
              For HIPAA-related requests or complaints, you may also contact:
            </p>
            <div className="bg-muted p-4 rounded-lg mb-4">
              <p className="text-foreground font-semibold mb-2">
                U.S. Department of Health and Human Services
              </p>
              <p className="text-foreground">Office for Civil Rights</p>
              <p className="text-foreground">
                Website:{' '}
                <a
                  href="https://www.hhs.gov/hipaa"
                  className="text-primary hover:underline"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  www.hhs.gov/hipaa
                </a>
              </p>
            </div>
          </section>

          <section className="mb-8">
            <h2 className="text-2xl font-semibold text-foreground mb-4">
              14. Additional State-Specific Rights
            </h2>
            <p className="text-foreground mb-4">
              Depending on your state of residence, you may have additional privacy rights under
              state law, such as:
            </p>
            <ul className="list-disc pl-6 mb-4 text-foreground space-y-2">
              <li>California Consumer Privacy Act (CCPA) rights</li>
              <li>State-specific medical privacy laws</li>
              <li>Additional data breach notification requirements</li>
            </ul>
            <p className="text-foreground mb-4">
              Please contact us if you would like to exercise any state-specific privacy rights.
            </p>
          </section>

          <div className="mt-12 pt-8 border-t border-border">
            <p className="text-sm text-muted-foreground">
              By using Jack Teletherapy, you acknowledge that you have read and understood this
              Privacy Policy and consent to the collection, use, and disclosure of your information
              as described herein.
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
