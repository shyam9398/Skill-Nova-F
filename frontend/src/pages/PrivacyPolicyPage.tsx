import { Mail } from 'lucide-react';
import { LegalPageLayout } from './LegalPageLayout';

const sections = [
    {
        title: '1. Introduction',
        paragraphs: [
            'At Skill Nova, we respect the privacy of our students and website visitors.',
            'This Privacy Policy explains how we collect, use, store, and protect personal information when users access our website, register for courses, attend classes, participate in tests, or use our educational services.',
            'By using our website, you acknowledge that you have read this Privacy Policy.',
        ],
    },
    {
        title: '2. Information We Collect',
        paragraphs: [
            'We may collect the following categories of information:',
        ],
        subsections: [
            {
                title: 'A. Personal Information',
                items: [
                    'Student name.',
                    'Email address.',
                    'Phone number, if provided.',
                    'School or college details, if provided.',
                    'Other information submitted during account or course registration.',
                ],
            },
            {
                title: 'B. Account Information',
                items: [
                    'Username.',
                    'Login credentials.',
                    'Account access and course registration details.',
                ],
            },
            {
                title: 'C. Educational Information',
                items: [
                    'Course enrollment details.',
                    'Test and quiz scores.',
                    'Learning progress.',
                    'Participation and activity records.',
                ],
            },
            {
                title: 'D. Payment Information',
                items: [
                    'UPI transaction ID or reference number.',
                    'Payment amount and related transaction details.',
                    'Course payment and verification status.',
                ],
            },
        ],
        footer:
            'Skill Nova does not require students to submit their UPI PIN, banking password, or OTP through our website.',
    },
    {
        title: '3. How We Use Your Information',
        paragraphs: [
            'We use collected information for the following purposes:',
        ],
        items: [
            'Creating and managing student accounts.',
            'Sending usernames and passwords to registered email addresses.',
            'Providing access to purchased courses.',
            'Verifying UPI payments manually.',
            'Managing course registrations.',
            'Providing recorded classes and live learning sessions.',
            'Conducting online tests and quizzes.',
            'Monitoring educational progress.',
            'Communicating important course updates.',
            'Providing technical and administrative support.',
            'Maintaining website security and preventing unauthorized access.',
        ],
    },
    {
        title: '4. Account and Login Information',
        paragraphs: [
            'Student accounts are created manually by the Skill Nova administrator.',
            'The administrator creates the username and password and sends the login credentials to the student’s registered email address.',
            'Students are responsible for keeping their login credentials confidential and should not share them with others.',
            'Students should contact the administration if they suspect unauthorized access to their accounts.',
        ],
    },
    {
        title: '5. Payment Information',
        paragraphs: [
            'Skill Nova currently uses a manual UPI payment verification process.',
            'Students make payments using the UPI ID provided by Skill Nova and submit their transaction reference details through the website.',
            'The administration checks the submitted transaction information to confirm payment before approving course access.',
            'We use payment-related information only for verification, registration management, and relevant administrative purposes.',
        ],
    },
    {
        title: '6. Children’s Privacy',
        paragraphs: [
            'Skill Nova provides educational services to school and college students, including individuals below 18 years of age.',
            'Where required by applicable law, we will obtain verifiable consent from a parent or lawful guardian before processing a child’s personal data.',
            'Parents or lawful guardians may contact us regarding the personal information of their children.',
            'We do not intend to use children’s personal information for unauthorized purposes.',
        ],
    },
    {
        title: '7. Sharing of Information',
        paragraphs: [
            'Skill Nova does not sell students’ personal information.',
            'We may share relevant information only when necessary:',
        ],
        items: [
            'With authorized administrators for account and course management.',
            'With service providers who help operate our website, email, hosting, or educational services.',
            'When required by applicable laws, regulations, or lawful government requests.',
            'When necessary to protect the rights, security, or legitimate interests of Skill Nova and its users.',
        ],
        footer:
            'Where third-party service providers process personal information on our behalf, their access should be limited to the services they provide.',
    },
    {
        title: '8. Data Security',
        paragraphs: [
            'We take reasonable measures to protect student information against unauthorized access, disclosure, alteration, or misuse.',
            'However, no internet-based system can guarantee absolute security.',
            'Students are encouraged to keep their login credentials confidential and inform us about any suspected security issues.',
        ],
    },
    {
        title: '9. Data Retention',
        paragraphs: [
            'We retain personal information only for as long as reasonably necessary to provide educational services, manage accounts, maintain payment records, resolve disputes, and meet applicable legal requirements.',
            'Information that is no longer required may be deleted or anonymized, subject to applicable legal obligations.',
        ],
    },
    {
        title: '10. User Privacy Rights',
        paragraphs: [
            'Subject to applicable law, students or their parents or lawful guardians may request:',
        ],
        items: [
            'Access to their personal information.',
            'Correction of inaccurate information.',
            'Deletion of personal information where applicable.',
            'Withdrawal of consent where consent is the basis for processing.',
            'Information about how their personal data is being used.',
        ],
        footer:
            'Requests can be submitted using the contact information provided below.',
    },
    {
        title: '11. Third-Party Links',
        paragraphs: [
            'Our website may contain links to third-party websites or services.',
            'Skill Nova is not responsible for the privacy practices, content, or security of external websites.',
            'Users should review the privacy policies of those websites before sharing personal information.',
        ],
    },
    {
        title: '12. Changes to This Privacy Policy',
        paragraphs: [
            'We may update this Privacy Policy from time to time to reflect changes in our educational services, website features, or applicable legal requirements.',
            'Any updates will be published on this page along with a revised effective date.',
        ],
    },
    {
        title: '13. Contact Us',
        paragraphs: [
            'For questions, privacy-related requests, or concerns regarding personal information, contact:',
        ],
        contact: true,
    },
];

function splitSectionTitle(title: string): { number: string; label: string } {
    const match = title.match(/^(\d+)\.\s+(.*)$/);
    if (!match) return { number: '', label: title };
    return { number: match[1], label: match[2] };
}

export default function PrivacyPolicyPage() {
    return (
        <LegalPageLayout
            title="Privacy Policy"
            description="Learn how Skill Nova collects, uses, stores, and protects your personal information."
            icon="privacy"
        >
            <div className="legal-callout">
                <p>
                    At Skill Nova, we respect the privacy of our students and
                    website visitors. This Privacy Policy explains how we handle
                    personal information across our educational services.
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

                        {section.subsections?.map((subsection) => (
                            <div key={subsection.title}>
                                <h3>{subsection.title}</h3>
                                <ul>
                                    {subsection.items.map((item, i) => (
                                        <li key={i}>{item}</li>
                                    ))}
                                </ul>
                            </div>
                        ))}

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
                                    <span className="legal-contact-label">Privacy Contact</span>
                                    <span className="legal-contact-value">
                                        Chinta Yaswanth Sai Ram
                                    </span>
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
                    By using Skill Nova, users acknowledge that they have been
                    provided access to this Privacy Policy.
                </p>
            </div>
        </LegalPageLayout>
    );
}
