import { Mail } from 'lucide-react';
import { LegalPageLayout } from './LegalPageLayout';

export default function PrivacyPolicyPage() {
    return (
        <LegalPageLayout
            title="Privacy Policy"
            description="Learn how SkillNova collects, uses, stores, and protects your information."
            icon="privacy"
        >
            <div className="legal-callout">
                <p>
                    This Privacy Policy explains how SkillNova collects, uses,
                    stores, processes, and protects information when users access
                    our website, applications, and educational services.
                </p>
            </div>

            {/* 1. Introduction */}
            <section id="section-1">
                <h2>
                    <span className="legal-num-badge">01</span>
                    <span>Introduction</span>
                </h2>

                <p>Welcome to SkillNova.</p>

                <p>
                    SkillNova is an online Learning Management System (LMS)
                    designed to provide students with digital learning resources,
                    courses, quizzes, coding exercises, learning progress tracking,
                    and educational discussion facilities.
                </p>

                <p>
                    SkillNova is currently operated as an unregistered project by
                    <strong> Chinta Yaswanth Sai Ram</strong>.
                </p>

                <p>
                    This Privacy Policy explains how SkillNova collects, uses,
                    stores, processes, and protects information when users access
                    our website, applications, and educational services.
                </p>

                <p>
                    By using SkillNova, you acknowledge that you have read this
                    Privacy Policy.
                </p>
            </section>

            {/* 2. Information We Collect */}
            <section id="section-2">
                <h2>
                    <span className="legal-num-badge">02</span>
                    <span>Information We Collect</span>
                </h2>

                <p>
                    Depending on how you use SkillNova, we may collect the
                    following categories of information.
                </p>

                <h3>2.1 Account Information</h3>
                <p>When creating an account, users may provide:</p>

                <ul>
                    <li>Full name</li>
                    <li>Email address</li>
                    <li>Username</li>
                    <li>Password or authentication credentials</li>
                    <li>Account role (Student or Administrator)</li>
                    <li>Profile information</li>
                    <li>Profile photograph, if uploaded</li>
                </ul>

                <p>
                    Authentication information may be processed through our
                    authentication service providers.
                </p>

                <h3>2.2 Learning Information</h3>
                <p>To provide educational services, SkillNova may collect:</p>

                <ul>
                    <li>Course enrollment information</li>
                    <li>Course completion status</li>
                    <li>Quiz attempts and results</li>
                    <li>Assignment submissions</li>
                    <li>Learning progress</li>
                    <li>Learning activity records</li>
                    <li>Streaks and achievement information</li>
                    <li>Student notes and bookmarks</li>
                    <li>Video lesson progress</li>
                </ul>

                <p>
                    This information helps users access learning features and
                    monitor their educational progress.
                </p>

                <h3>2.3 Discussion and Community Information</h3>
                <p>
                    When users participate in the Discussion Room, we may collect:
                </p>

                <ul>
                    <li>Discussion posts</li>
                    <li>Replies and comments</li>
                    <li>Likes and interactions</li>
                    <li>Post creation dates</li>
                    <li>Uploaded discussion attachments</li>
                    <li>Associated account identifiers</li>
                </ul>

                <p>
                    Discussion content may be visible to other authorized platform
                    users.
                </p>

                <h3>2.4 Coding Lab Information</h3>
                <p>
                    When users use the Python Code Lab, the platform may process:
                </p>

                <ul>
                    <li>Code written by users</li>
                    <li>Input provided to programs</li>
                    <li>Program output</li>
                    <li>Coding exercise progress</li>
                    <li>Saved coding work, where supported</li>
                </ul>

                <p>
                    Users should not enter passwords, private credentials, or
                    sensitive personal information into coding exercises.
                </p>

                <h3>2.5 Uploaded Files</h3>
                <p>Users may upload files such as:</p>

                <ul>
                    <li>Profile photographs</li>
                    <li>Notes and documents</li>
                    <li>Educational attachments</li>
                    <li>Other files supported by the platform</li>
                </ul>

                <p>
                    Uploaded files may be stored using our configured cloud
                    storage provider.
                </p>

                <h3>2.6 Technical Information</h3>
                <p>
                    When users access SkillNova, certain technical information
                    may be processed, including:
                </p>

                <ul>
                    <li>IP address, where available</li>
                    <li>Browser type</li>
                    <li>Device information</li>
                    <li>Operating system</li>
                    <li>Login and session information</li>
                    <li>Error logs</li>
                    <li>Security-related activity</li>
                    <li>Basic website usage information</li>
                </ul>

                <p>
                    The exact information collected depends on the technologies
                    and services enabled in the application.
                </p>
            </section>

            {/* 3. How We Use Information */}
            <section id="section-3">
                <h2>
                    <span className="legal-num-badge">03</span>
                    <span>How We Use Information</span>
                </h2>

                <p>
                    We use collected information for legitimate educational and
                    operational purposes, including:
                </p>

                <ol>
                    <li>Creating and managing user accounts.</li>
                    <li>Authenticating users.</li>
                    <li>Providing access to courses and learning materials.</li>
                    <li>Recording quiz attempts and learning progress.</li>
                    <li>Saving notes and educational documents.</li>
                    <li>Operating the Python Code Lab.</li>
                    <li>Supporting discussion posts, replies, and likes.</li>
                    <li>Providing administrator functionality.</li>
                    <li>Maintaining platform security.</li>
                    <li>Detecting technical errors and preventing misuse.</li>
                    <li>Responding to user questions and support requests.</li>
                    <li>Improving platform functionality.</li>
                </ol>

                <p>
                    We do not intend to collect more information than is
                    reasonably necessary for these purposes.
                </p>
            </section>

            {/* 4. Authentication and Cloud Services */}
            <section id="section-4">
                <h2>
                    <span className="legal-num-badge">04</span>
                    <span>Authentication and Cloud Services</span>
                </h2>

                <p>
                    SkillNova uses third-party technology providers to operate
                    certain platform features.
                </p>

                <p>Depending on the deployed configuration, these may include:</p>

                <ul>
                    <li>Firebase Authentication for user authentication.</li>
                    <li>Cloud Firestore for application data.</li>
                    <li>Firebase Storage for uploaded files.</li>
                    <li>
                        Firebase Functions or other backend services for application
                        operations.
                    </li>
                    <li>
                        Vercel or another hosting provider for website hosting.
                    </li>
                </ul>

                <p>
                    These providers may process information on our behalf to
                    provide their services.
                </p>

                <p>
                    Their processing is also subject to their respective privacy
                    policies and terms.
                </p>
            </section>

            {/* 5. Sharing of Information */}
            <section id="section-5">
                <h2>
                    <span className="legal-num-badge">05</span>
                    <span>Sharing of Information</span>
                </h2>

                <p>
                    SkillNova does not intend to make users' personal information
                    publicly available without a legitimate platform-related reason.
                </p>

                <p>Information may be shared in the following circumstances:</p>

                <h3>5.1 Other Platform Users</h3>
                <p>
                    Certain information, including discussion posts, replies,
                    profile names, and course-related interactions, may be visible
                    to other authorized users depending on the platform's features
                    and permissions.
                </p>

                <h3>5.2 Service Providers</h3>
                <p>
                    Information may be processed by hosting, authentication,
                    cloud storage, database, security, and technical service
                    providers.
                </p>

                <h3>5.3 Legal Requirements</h3>
                <p>
                    We may disclose information when required by applicable law,
                    a lawful government request, or a competent legal authority.
                </p>

                <h3>5.4 Security and Protection</h3>
                <p>
                    Information may be processed or disclosed when reasonably
                    necessary to investigate misuse, protect users, maintain
                    platform security, or address technical incidents.
                </p>

                <p>
                    We do not authorize service providers to use personal
                    information for purposes unrelated to providing their
                    contracted services, except where permitted by law.
                </p>
            </section>

            {/* 6. Data Storage and Security */}
            <section id="section-6">
                <h2>
                    <span className="legal-num-badge">06</span>
                    <span>Data Storage and Security</span>
                </h2>

                <p>
                    We use appropriate technical and organizational measures
                    intended to protect user information.
                </p>

                <p>These measures may include:</p>

                <ul>
                    <li>Authentication controls</li>
                    <li>Role-based access permissions</li>
                    <li>Database security rules</li>
                    <li>Secure communication using HTTPS where configured</li>
                    <li>Access restrictions</li>
                    <li>Cloud security features</li>
                    <li>Monitoring and troubleshooting</li>
                </ul>

                <p>
                    However, no internet-based system can guarantee absolute
                    security.
                </p>

                <p>
                    Users should keep their login credentials confidential and
                    immediately report suspected unauthorized account access.
                </p>
            </section>

            {/* 7. Data Retention */}
            <section id="section-7">
                <h2>
                    <span className="legal-num-badge">07</span>
                    <span>Data Retention</span>
                </h2>

                <p>
                    We retain information for as long as reasonably necessary to:
                </p>

                <ul>
                    <li>Provide platform services.</li>
                    <li>Maintain user accounts.</li>
                    <li>Preserve learning records.</li>
                    <li>Resolve disputes and support requests.</li>
                    <li>Meet applicable legal requirements.</li>
                    <li>Maintain platform security.</li>
                </ul>

                <p>
                    When information is no longer required, we will take
                    appropriate steps to delete or anonymize it, subject to
                    applicable legal requirements and legitimate operational needs.
                </p>

                <p>
                    Specific retention periods may vary depending on the
                    information type and applicable obligations.
                </p>
            </section>

            {/* 8. Children's Privacy */}
            <section id="section-8">
                <h2>
                    <span className="legal-num-badge">08</span>
                    <span>Children's Privacy</span>
                </h2>

                <p>
                    SkillNova is an educational platform and may be used by
                    students.
                </p>

                <p>
                    Where users are children under applicable law, we will
                    implement appropriate safeguards and obtain verifiable
                    parental or guardian consent where legally required.
                </p>

                <p>
                    We will not knowingly process children's personal data in a
                    manner prohibited by applicable law.
                </p>

                <p>
                    Parents or legal guardians may contact us to raise concerns
                    about a child's information or request appropriate action.
                </p>
            </section>

            {/* 9. User Rights and Requests */}
            <section id="section-9">
                <h2>
                    <span className="legal-num-badge">09</span>
                    <span>User Rights and Requests</span>
                </h2>

                <p>Subject to applicable law, users may request:</p>

                <ul>
                    <li>Access to their personal information.</li>
                    <li>Correction of inaccurate information.</li>
                    <li>Updating of account details.</li>
                    <li>Deletion of their account or personal information.</li>
                    <li>
                        Withdrawal of consent where processing relies on consent.
                    </li>
                    <li>Assistance with privacy-related concerns.</li>
                </ul>

                <p>
                    Some information may need to be retained where legally
                    required or where a valid operational or security reason applies.
                </p>

                <p>
                    Requests can be submitted using the contact details provided
                    below.
                </p>
            </section>

            {/* 10. Third-Party Services and Links */}
            <section id="section-10">
                <h2>
                    <span className="legal-num-badge">10</span>
                    <span>Third-Party Services and Links</span>
                </h2>

                <p>
                    SkillNova may use or link to third-party websites and services.
                </p>

                <p>
                    Examples may include cloud infrastructure, authentication
                    services, educational resources, and external learning materials.
                </p>

                <p>
                    We are not responsible for the independent privacy practices
                    of third-party websites.
                </p>

                <p>
                    Users should review the privacy policies of those services
                    before using them.
                </p>
            </section>

            {/* 11. Cookies and Similar Technologies */}
            <section id="section-11">
                <h2>
                    <span className="legal-num-badge">11</span>
                    <span>Cookies and Similar Technologies</span>
                </h2>

                <p>
                    SkillNova may use cookies, local storage, session storage,
                    or similar technologies for purposes such as:
                </p>

                <ul>
                    <li>Maintaining login sessions.</li>
                    <li>Remembering user preferences.</li>
                    <li>Supporting application functionality.</li>
                    <li>Improving security.</li>
                    <li>Supporting permitted analytics, if enabled.</li>
                </ul>

                <p>
                    Further details are available in our Cookie Policy.
                </p>
            </section>

            {/* 12. Changes to This Privacy Policy */}
            <section id="section-12">
                <h2>
                    <span className="legal-num-badge">12</span>
                    <span>Changes to This Privacy Policy</span>
                </h2>

                <p>
                    We may update this Privacy Policy when our services,
                    technology, or legal obligations change.
                </p>

                <p>
                    The updated version will be published on this page with a
                    revised Last Updated date.
                </p>

                <p>
                    Where required, users will be notified of material changes
                    and asked to provide consent where applicable.
                </p>
            </section>

            {/* 13. Contact and Privacy Complaints */}
            <section id="section-13">
                <h2>
                    <span className="legal-num-badge">13</span>
                    <span>Contact and Privacy Complaints</span>
                </h2>

                <p>
                    For privacy-related questions, requests, or complaints, contact:
                </p>

                <div className="legal-contact-card">
                    <div>
                        <span className="legal-contact-label">Platform</span>
                        <span className="legal-contact-value">SkillNova</span>
                    </div>

                    <div>
                        <span className="legal-contact-label">Operator</span>
                        <span className="legal-contact-value">
                            Chinta Yaswanth Sai Ram
                        </span>
                    </div>

                    <div>
                        <span className="legal-contact-label">Email</span>
                        <a href="mailto:skillnova09@gmail.com">
                            <Mail size={15} />
                            <span>skillnova09@gmail.com</span>
                        </a>
                    </div>

                    <div>
                        <span className="legal-contact-label">Country</span>
                        <span className="legal-contact-value">India</span>
                    </div>
                </div>

                <p>
                    We aim to review and respond to privacy-related requests
                    within the period required by applicable law.
                </p>
            </section>

            {/* Final Acknowledgement */}
            <div className="legal-ack">
                <p>
                    By using SkillNova, users acknowledge that they have been
                    provided access to this Privacy Policy.
                </p>
            </div>
        </LegalPageLayout>
    );
}
