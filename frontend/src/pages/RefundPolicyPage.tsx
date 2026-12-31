import { Mail, Phone } from 'lucide-react';
import { LegalPageLayout } from './LegalPageLayout';

const sections = [
    {
        title: '1. Introduction',
        paragraphs: [
            'At Skill Nova, we aim to provide quality educational services through recorded classes, live classes, tests, quizzes, and other learning resources.',
            'This Refund Policy explains how students can request refunds for payments made towards courses offered through our website.',
        ],
    },
    {
        title: '2. Payment Process',
        paragraphs: [
            'Currently, Skill Nova accepts course payments through the UPI ID provided on our website.',
            'After completing payment:',
        ],
        orderedItems: [
            'Students must submit their UPI transaction ID or reference number through the designated form.',
            'The Skill Nova administration manually verifies the payment.',
            "Once payment is successfully verified, the student's course access is approved.",
        ],
        footer:
            'Submitting payment details does not automatically guarantee course approval.',
    },
    {
        title: '3. Refund Eligibility',
        paragraphs: [
            'Refund requests are reviewed on a case-by-case basis.',
            'Each request will be evaluated individually based on relevant circumstances, which may include:',
        ],
        items: [
            'The reason for requesting a refund.',
            'Whether the payment was successfully received.',
            'Whether the student has already received course access.',
            'Whether the student has accessed recorded classes or attended live classes.',
            'Whether there was a duplicate or incorrect payment.',
            'Whether technical or administrative issues affected course access.',
            'Any other relevant circumstances.',
        ],
        footer:
            'A refund may be approved, partially approved, or declined based on the review and applicable consumer protection laws.',
    },
    {
        title: '4. How to Request a Refund',
        paragraphs: [
            'Students who wish to request a refund should contact the Skill Nova administration through the official contact email.',
            'The refund request should include:',
        ],
        items: [
            "Student's full name.",
            'Registered email address.',
            'Course name.',
            'Payment amount.',
            'UPI transaction ID or reference number.',
            'Reason for requesting the refund.',
        ],
        footer:
            'Additional information may be requested when necessary to verify the transaction.',
    },
    {
        title: '5. Refund Review and Approval',
        items: [
            'All refund requests are reviewed by the Skill Nova administration.',
            'Each request is evaluated individually.',
            'Submitting a refund request does not guarantee approval.',
            'Students will be informed of the decision through their registered email address or another available communication channel.',
            'Approved refunds will be processed within a reasonable period, subject to applicable laws and payment processing requirements.',
        ],
    },
    {
        title: '6. Duplicate or Incorrect Payments',
        paragraphs: [
            'If a student accidentally makes a duplicate payment or transfers an incorrect amount, they should contact the administration immediately with the relevant transaction details.',
            'Such cases will be reviewed and appropriate action will be taken after verification.',
        ],
    },
    {
        title: '7. Technical and Course Access Issues',
        paragraphs: [
            'If a student experiences difficulties accessing a registered course due to a technical or administrative issue, they should contact the Skill Nova support team.',
            'We will review the issue and attempt to resolve it.',
            'Where appropriate, a refund request may also be considered based on the circumstances.',
        ],
    },
    {
        title: '8. Refund Method',
        paragraphs: [
            'Approved refunds will generally be returned through the original payment method or another mutually agreed and legally permissible payment method, subject to successful verification.',
        ],
    },
    {
        title: '9. Policy Updates',
        paragraphs: [
            'Skill Nova reserves the right to update this Refund Policy when necessary.',
            'Any changes will be published on this page with an updated effective date.',
        ],
    },
    {
        title: '10. Contact Information',
        paragraphs: [
            'For refund requests or payment-related questions, contact:',
        ],
        contact: true,
    },
];

function splitSectionTitle(title: string): { number: string; label: string } {
    const match = title.match(/^(\d+)\.\s+(.*)$/);
    if (!match) return { number: '', label: title };
    return { number: match[1], label: match[2] };
}

export default function RefundPolicyPage() {
    return (
        <LegalPageLayout
            title="Refund Policy"
            description="Learn how refund requests are submitted, reviewed, and processed for Skill Nova courses."
            icon="refund"
        >
            <div className="legal-callout">
                <p>
                    At Skill Nova, we aim to provide quality educational services.
                    This Refund Policy explains how students can request refunds
                    for payments made towards courses offered through our website.
                </p>
            </div>

            {sections.map((section, index) => {
                const { number, label } = splitSectionTitle(section.title);
                return (
                    <section key={section.title} id={`section-${index + 1}`}>
                        <h2>
                            {number && (
                                <span className="legal-num-badge">
                                    {number.padStart(2, '0')}
                                </span>
                            )}
                            <span>{label}</span>
                        </h2>

                        {section.paragraphs?.map((paragraph, i) => (
                            <p key={i}>{paragraph}</p>
                        ))}

                        {section.orderedItems && (
                            <ol>
                                {section.orderedItems.map((item, i) => (
                                    <li key={i}>{item}</li>
                                ))}
                            </ol>
                        )}

                        {section.items && (
                            <ul>
                                {section.items.map((item, i) => (
                                    <li key={i}>{item}</li>
                                ))}
                            </ul>
                        )}

                        {section.footer && <p>{section.footer}</p>}

                        {section.contact && (
                            <div className="legal-contact-card">
                                <div>
                                    <span className="legal-contact-label">Website</span>
                                    <span className="legal-contact-value">Skill Nova</span>
                                </div>

                                <div>
                                    <span className="legal-contact-label">Support Contact</span>
                                    <a href="tel:+918688882597">
                                        <Phone size={15} />
                                        <span>+91 8688882597</span>
                                    </a>
                                </div>

                                <div className="sm:col-span-2">
                                    <span className="legal-contact-label">Email</span>
                                    <a href="mailto:skillnova09@gmail.com">
                                        <Mail size={15} />
                                        <span>skillnova09@gmail.com</span>
                                    </a>
                                </div>
                            </div>
                        )}
                    </section>
                );
            })}

            <div className="legal-ack">
                <p>
                    By submitting a course payment on Skill Nova, you acknowledge
                    that you have read and understood this Refund Policy.
                </p>
            </div>
        </LegalPageLayout>
    );
}
