import { LegalPageLayout } from './LegalPageLayout';

const sections = [
    {
        title: '1. Introduction',
        paragraphs: [
            'Welcome to Skill Nova. These Terms and Conditions govern your access to and use of the Skill Nova website and its educational services.',
            'Skill Nova is an online learning platform that provides educational courses, recorded classes, live classes, tests, quizzes, and other learning resources to students.',
            'By accessing or using our website, you agree to comply with these Terms and Conditions. If you do not agree, please do not use our services.',
        ],
    },
    {
        title: '2. Eligibility',
        paragraphs: [
            'Skill Nova provides educational services to school students, college students, and other learners.',
            'Students below 18 years of age may use our platform with the involvement and consent of their parent or lawful guardian, as required by applicable law.',
        ],
    },
    {
        title: '3. Account Creation and Login',
        items: [
            'Students must submit an account or course access request through the available process on our website.',
            'User accounts are created manually by the Skill Nova administrator.',
            'The administrator creates a username and password and sends the login credentials to the registered email address.',
            'Students must provide accurate and valid information when requesting an account.',
            'Students are responsible for keeping their login credentials confidential.',
            'Students must not share their accounts or login credentials with unauthorized individuals.',
            'Any suspected unauthorized access must be reported to the Skill Nova administration.',
        ],
    },
    {
        title: '4. Courses and Educational Services',
        paragraphs: ['Skill Nova may provide the following services:'],
        items: [
            'Recorded educational classes.',
            'Live online classes.',
            'Programming courses, including Python and other subjects.',
            'Online tests and quizzes.',
            'Learning materials and educational resources.',
            'Other educational programs introduced by Skill Nova.',
        ],
        footer:
            'Course availability, content, duration, schedules, and features may vary depending on the selected course.',
    },
    {
        title: '5. Certifications, Career Guidance and Events',
        paragraphs: [
            'Skill Nova does not provide or issue course completion, participation or achievement certificates. We may organize career guidance sessions, hackathons, coding competitions, workshops, webinars, seminars and other skill-development events. These activities are intended to improve students’ technical knowledge, practical skills and career awareness. Participation may be subject to registration, eligibility and availability. Event schedules and participation conditions may change when necessary. Career guidance and related activities do not guarantee internships, job placements, employment or specific career outcomes. Participation in any course or event does not guarantee certificates, prizes or rewards.',
        ],
    },
    {
        title: '6. Course Registration and Payments',
        items: [
            'Students can select and register for available courses through our website.',
            'Payments are currently accepted through the UPI ID provided by Skill Nova.',
            'After completing payment, students must submit the transaction ID or reference details through the designated website form.',
            'All submitted payment details are manually verified by the Skill Nova administration.',
            'Course access will be approved only after successful payment verification.',
            'Submitting a transaction ID does not automatically guarantee course access.',
            'Students must provide genuine and accurate transaction information.',
            'If payment verification fails or additional information is required, students may be contacted by the administration.',
        ],
    },
    {
        title: '7. User Responsibilities',
        paragraphs: ['Users agree to:'],
        items: [
            'Use the website only for legitimate educational purposes.',
            'Provide correct registration and payment information.',
            'Avoid sharing login credentials with others.',
            'Avoid copying, downloading, recording, distributing, or selling course materials without written permission.',
            'Avoid attempting unauthorized access to the website or its systems.',
            'Avoid activities that disrupt the platform or affect other students.',
        ],
    },
    {
        title: '8. Intellectual Property Rights',
        paragraphs: [
            'All original educational content available on Skill Nova, including recorded classes, videos, course materials, quizzes, designs, logos, text, and other resources, belongs to Skill Nova or its respective content owners.',
            'Users are granted limited access for personal educational purposes only.',
            'Reproduction, redistribution, commercial use, or unauthorized sharing of our educational content is prohibited without prior written permission.',
        ],
    },
    {
        title: '9. Course Access and Availability',
        paragraphs: [
            'Skill Nova will make reasonable efforts to provide access to registered courses and learning resources.',
            'However, temporary interruptions may occur due to maintenance, technical issues, internet connectivity problems, or circumstances beyond our control.',
            'Course access may be suspended or restricted in cases of account misuse, unauthorized sharing, fraudulent activity, or violations of these Terms.',
        ],
    },
    {
        title: '10. Refunds and Cancellations',
        paragraphs: [
            'Refund requests are evaluated on a case-by-case basis.',
            'Refund decisions may depend on the payment status, reason for the request, course access status, and other relevant circumstances.',
            'For complete information, please refer to our separate Refund Policy.',
        ],
    },
    {
        title: '11. Limitation of Liability',
        paragraphs: [
            'Skill Nova provides educational services to support students’ learning and skill development.',
            'We do not guarantee specific examination results, academic grades, employment opportunities, or career outcomes.',
            'We are not responsible for losses arising from inaccurate information submitted by users, unauthorized sharing of login credentials, or circumstances beyond our reasonable control, subject to applicable law.',
        ],
    },
    {
        title: '12. Third-Party Services',
        paragraphs: [
            'Our website may use third-party services or platforms to support website functionality, communication, video delivery, or other educational activities.',
            'The use of such services may be subject to their respective terms and privacy policies.',
        ],
    },
    {
        title: '13. Changes to Terms and Conditions',
        paragraphs: [
            'Skill Nova reserves the right to update or modify these Terms and Conditions when necessary.',
            'Updated versions will be published on this page with a revised effective date.',
        ],
    },
    {
        title: '14. Governing Law',
        paragraphs: [
            'These Terms and Conditions are governed by the applicable laws of India.',
            'Any disputes will be handled by the competent courts having jurisdiction, subject to applicable law.',
        ],
    },
    {
        title: '15. Contact Information',
        paragraphs: [
            'For questions or concerns regarding these Terms and Conditions, contact us:',
        ],
        items: [
            'Website: Skill Nova',
            'Email: skillnova09@gmail.com',
        ],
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
            description="Please read these Terms and Conditions carefully before registering or using our educational platform."
            icon="terms"
        >
            <div className="legal-callout">
                <p>
                    Welcome to Skill Nova. Please read these Terms and Conditions
                    carefully before registering or using our educational platform.
                    By using Skill Nova, you agree to the terms described below.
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

                        {section.footer && <p>{section.footer}</p>}
                    </section>
                );
            })}

            <div className="legal-ack">
                <p>
                    By accessing or using Skill Nova, you acknowledge that you
                    have read and agreed to these Terms and Conditions.
                </p>
            </div>
        </LegalPageLayout>
    );
}
