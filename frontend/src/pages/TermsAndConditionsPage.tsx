import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { LegalPageLayout } from './LegalPageLayout';

const sections = [
    {
        title: '1. Introduction',
        paragraphs: [
            'Welcome to SkillNova.',
            'These Terms and Conditions govern access to and use of the SkillNova Learning Management System, including its website, educational content, courses, quizzes, coding facilities, discussion features, and related services.',
            'SkillNova is currently operated as an unregistered project by Chinta Yaswanth Sai Ram.',
            'By registering an account or using the platform, you agree to these Terms and Conditions. If you do not agree, you should discontinue using the platform.',
        ],
    },
    {
        title: '2. Definitions',
        items: [
            'Platform: Refers to the SkillNova website and associated services.',
            'Operator: Refers to the person responsible for operating SkillNova.',
            'User: Refers to anyone accessing the platform.',
            'Student: Refers to a user accessing educational services.',
            'Administrator: Refers to an authorized user managing platform operations.',
            'Content: Includes courses, videos, documents, notes, quizzes, code, posts, and other educational materials.',
        ],
    },
    {
        title: '3. Eligibility and Registration',
        paragraphs: [
            'Users must provide accurate information when creating an account.',
            'Users are responsible for providing correct registration details, maintaining the confidentiality of their login credentials, keeping account information updated, using only their authorized account, and reporting suspected unauthorized access.',
            'Where parental or guardian consent is required by applicable law, the required consent must be obtained before the relevant account or service is used.',
        ],
    },
    {
        title: '4. Account Responsibilities',
        paragraphs: [
            'Each user is responsible for activity conducted through their account.',
        ],
        items: [
            'Share account credentials without authorization.',
            'Impersonate another individual.',
            'Create accounts using false information.',
            'Attempt to access another user’s account.',
            'Circumvent platform permissions.',
            'Interfere with the platform’s operation or security.',
        ],
        footer:
            'SkillNova may restrict accounts where there is reasonable evidence of misuse or a violation of these Terms.',
    },
    {
        title: '5. Educational Services',
        paragraphs: ['SkillNova may provide:'],
        items: [
            'Online courses',
            'Video lessons',
            'Study materials',
            'Quizzes and assessments',
            'Learning progress tracking',
            'Student notes',
            'Coding exercises',
            'Python Code Lab',
            'Discussion Room',
            'Educational opportunities and announcements',
        ],
        footer:
            'The availability of particular features may change over time. We may add, modify, improve, or discontinue features when reasonably necessary.',
    },
    {
        title: '6. Courses and Learning Materials',
        paragraphs: [
            'Educational content is provided for learning and educational purposes.',
            'Users must not:',
        ],
        items: [
            'Copy or redistribute paid or restricted materials without permission.',
            'Sell or commercially distribute platform content without authorization.',
            'Claim ownership of materials created by others.',
            'Use educational content in violation of applicable copyright laws.',
        ],
        footer:
            'Course availability may depend on enrollment status, administrator permissions, and platform configuration.',
    },
    {
        title: '7. Quizzes and Assessments',
        paragraphs: [
            'Users must complete quizzes and assessments honestly. Users must not:',
        ],
        items: [
            'Manipulate quiz results.',
            'Exploit technical errors to obtain unfair advantages.',
            'Access restricted answers without authorization.',
            'Interfere with other users’ assessments.',
            'Attempt to alter assessment records without permission.',
        ],
        footer:
            'SkillNova may correct inaccurate assessment records where technically or operationally necessary.',
    },
    {
        title: '8. Python Code Lab',
        paragraphs: [
            'The Python Code Lab is provided for educational programming practice.',
            'Users are responsible for the code they enter and execute.',
            'Users must not use coding features to:',
        ],
        items: [
            'Interfere with platform services.',
            'Attempt unauthorized access.',
            'Disrupt other users.',
            'Violate applicable laws.',
            'Upload malicious or harmful content.',
        ],
        footer:
            'The Code Lab may have execution limits, supported-language restrictions, and technical limitations. SkillNova does not guarantee that every program will execute successfully in every environment.',
    },
    {
        title: '9. Discussion Room and User-Generated Content',
        paragraphs: [
            'SkillNova may allow users to create discussion posts, replies, comments, and other educational contributions.',
            'Users must ensure that submitted content:',
        ],
        items: [
            'Is relevant to the educational purpose of the platform.',
            'Does not unlawfully violate another person’s rights.',
            'Does not contain harassment, threats, or abusive content.',
            'Does not disclose another person’s private information without authorization.',
            'Does not contain unauthorized copyrighted material.',
            'Does not contain malicious links or files.',
        ],
        footer:
            'Users retain ownership of content they create, subject to rights in any third-party material included in that content. By submitting content, users grant SkillNova a limited, non-exclusive permission to host, store, display, and process that content as necessary to operate the platform. Users should not upload confidential or sensitive personal information into public discussion areas. SkillNova may remove or restrict content that violates these Terms or applicable law.',
    },
    {
        title: '10. Intellectual Property',
        paragraphs: [
            'Unless otherwise stated, SkillNova’s platform design, branding, logos, original interface elements, and original educational materials are protected by applicable intellectual property laws.',
            'Users may access content for personal educational purposes.',
            'Users must not reproduce, distribute, modify, sell, or commercially exploit protected SkillNova materials without prior authorization.',
            'Third-party content remains the property of its respective owners.',
        ],
    },
    {
        title: '11. Payments, Subscriptions, and Refunds',
        paragraphs: [
            'If SkillNova introduces paid courses, subscriptions, or other paid services, the applicable price and payment conditions will be displayed before purchase.',
            'Additional payment, cancellation, and refund terms may apply.',
            'Where required by law, users will receive applicable refund and cancellation rights.',
            'No paid service should be considered active until the relevant payment process confirms successful completion.',
        ],
        footer:
            'Important: If SkillNova introduces paid services, a separate Refund and Cancellation Policy should be published and reviewed for compliance with applicable Indian consumer protection requirements.',
    },
    {
        title: '12. Administrator Responsibilities',
        paragraphs: [
            'Administrators must use their permissions responsibly. Administrators must not:',
        ],
        items: [
            'Access information without a legitimate administrative purpose.',
            'Misuse student information.',
            'Modify records for unauthorized reasons.',
            'Share restricted account information.',
            'Use administrator permissions to harass or disadvantage users.',
        ],
        footer:
            'Administrator access may be monitored and restricted where necessary to protect the platform.',
    },
    {
        title: '13. Platform Availability',
        paragraphs: [
            'SkillNova aims to maintain accessible and reliable educational services.',
            'However, we do not guarantee uninterrupted availability.',
            'Services may occasionally be unavailable because of:',
        ],
        items: [
            'Scheduled maintenance.',
            'Technical failures.',
            'Cloud provider outages.',
            'Network problems.',
            'Security incidents.',
            'Updates or infrastructure changes.',
        ],
        footer:
            'We will make reasonable efforts to restore services when disruptions occur.',
    },
    {
        title: '14. Third-Party Services',
        paragraphs: [
            'SkillNova may rely on third-party services for authentication, hosting, storage, databases, payments, or other functionality.',
            'Such services may have their own terms and privacy policies.',
            'SkillNova is not responsible for independent third-party services beyond its reasonable control.',
        ],
    },
    {
        title: '15. Suspension and Termination',
        paragraphs: [
            'SkillNova may suspend, restrict, or terminate access when reasonably necessary because of:',
        ],
        items: [
            'Violations of these Terms.',
            'Unauthorized account activity.',
            'Security threats.',
            'Fraudulent or abusive conduct.',
            'Legal requirements.',
            'Misuse of platform functionality.',
        ],
        footer:
            'Where appropriate, users may be given an opportunity to address the issue before access is restricted. Users may request account deletion through the published privacy contact.',
    },
    {
        title: '16. Disclaimer',
        paragraphs: [
            'SkillNova provides educational resources and tools for learning purposes.',
            'We make reasonable efforts to maintain accurate and useful educational content.',
            'However, we do not guarantee:',
        ],
        items: [
            'That all educational content will always be error-free.',
            'That every course will meet every user’s expectations.',
            'That uninterrupted platform availability will be maintained.',
            'That using the platform will guarantee employment, certification, examination success, or a particular academic result.',
        ],
        footer:
            'Users are responsible for evaluating educational content and their own learning outcomes.',
    },
    {
        title: '17. Limitation of Liability',
        paragraphs: [
            'To the extent permitted by applicable law, SkillNova will not be responsible for indirect or consequential losses arising from ordinary use of the platform.',
            'Nothing in these Terms excludes liability that cannot legally be excluded or limits any statutory consumer rights.',
            'Nothing in these Terms removes protections available to users under applicable Indian law.',
        ],
    },
    {
        title: '18. Privacy',
        paragraphs: [
            'Use of SkillNova is also governed by our Privacy Policy.',
            'The Privacy Policy explains how personal information is collected, used, stored, and processed.',
            'Users should review the Privacy Policy before creating an account.',
        ],
        link: {
            text: 'Read our Privacy Policy',
            url: '/privacy-policy',
        },
    },
    {
        title: '19. Changes to These Terms',
        paragraphs: [
            'We may update these Terms when our services, technology, or legal obligations change.',
            'Updated Terms will be published on this page with a revised Last Updated date.',
            'Where required, users will be notified and asked to accept revised Terms before continuing to use affected services.',
        ],
    },
    {
        title: '20. Governing Law and Jurisdiction',
        paragraphs: [
            'These Terms are governed by the laws of India.',
            'Subject to applicable law, courts with appropriate jurisdiction in AP, INDIA shall have jurisdiction over disputes arising from these Terms.',
            'Nothing in this clause restricts consumer rights or access to legal remedies available under applicable law.',
        ],
    },
    {
        title: '21. Contact Information and Complaints',
        paragraphs: ['For questions, complaints, or support requests:'],
        items: [
            'Platform: SkillNova',
            'Operator: Chinta Yaswanth Sai Ram',
            'Email: skillnova09@gmail.com',
            'Country: India',
        ],
        footer:
            'We will make reasonable efforts to review and respond to complaints within the period required by applicable law.',
    },
];

function splitSectionTitle(title: string): { number: string; label: string } {
    const match = title.match(/^(\d+)\.\s+(.*)$/);
    if (!match) return { number: '', label: title };
    return { number: match[1], label: match[2] };
}

export default function TermsAndConditionsPage() {
    return (
        <LegalPageLayout
            title="Terms and Conditions"
            description="Please read these Terms and Conditions carefully before registering or using the SkillNova Learning Management System."
            icon="terms"
        >
            <div className="legal-callout">
                <p>
                    Welcome to SkillNova. Please read these Terms and Conditions
                    carefully before registering or using our educational platform.
                    By using SkillNova, you agree to the terms described below.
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

                        {section.items && (
                            <ul>
                                {section.items.map((item, i) => (
                                    <li key={i}>{item}</li>
                                ))}
                            </ul>
                        )}

                        {section.footer && (
                            <p
                                className={
                                    section.footer.startsWith('Important:')
                                        ? 'legal-note'
                                        : undefined
                                }
                            >
                                {section.footer}
                            </p>
                        )}

                        {section.link && (
                            <Link to={section.link.url} className="legal-inline-link">
                                <span>{section.link.text}</span>
                                <ArrowRight size={15} />
                            </Link>
                        )}
                    </section>
                );
            })}

            <div className="legal-ack">
                <p>
                    By registering or using SkillNova, you acknowledge that you
                    have read and agreed to these Terms and Conditions.
                </p>
            </div>
        </LegalPageLayout>
    );
}
