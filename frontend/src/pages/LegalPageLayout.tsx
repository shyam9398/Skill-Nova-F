import React, { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
    ArrowLeft,
    ShieldCheck,
    FileText,
    RotateCcw,
    Sparkles,
    Mail,
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

interface LegalPageLayoutProps {
    title: string;
    description: string;
    icon: 'privacy' | 'terms' | 'refund';
    children: React.ReactNode;
}

export const LegalPageLayout: React.FC<LegalPageLayoutProps> = ({
    title,
    description,
    icon,
    children,
}) => {
    const { theme } = useTheme();
    const location = useLocation();
    const isDark = theme === 'dark';

    useEffect(() => {
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    }, [location.pathname]);

    const pageBg = isDark ? 'bg-[#080E1C]' : 'bg-[#F4F7FB]';
    const headerBg = isDark ? 'bg-[#0B1325]' : 'bg-white';
    const cardBg = isDark ? 'bg-[#111C30]' : 'bg-white';
    const borderColor = isDark ? 'border-white/10' : 'border-[#E4EAF2]';

    return (
        <div
            className={`legal-page-root min-h-screen flex flex-col ${pageBg} transition-colors duration-300`}
            style={{
                fontFamily: "'Inter', 'Segoe UI', Arial, sans-serif",
            }}
        >
            {/* Centered Brand Header */}
            <header className={`legal-header border-b ${borderColor} ${headerBg}`}>
                <div className="max-w-6xl mx-auto px-5 h-[76px] flex items-center justify-center">
                    <Link to="/" className="flex items-center gap-3 group">
                        <div className="legal-brand-icon w-10 h-10 rounded-xl bg-gradient-to-tr from-[#176BFF] to-[#00A3FF] flex items-center justify-center text-white shadow-md shadow-[#176BFF]/20 group-hover:scale-105 transition-transform">
                            <Sparkles className="w-5 h-5 text-white" />
                        </div>
                        <div className="text-left">
                            <span className="text-2xl font-black tracking-tight block leading-tight">
                                <span className="legal-brand-skill">Skill</span>
                                <span className="legal-brand-nova">Nova</span>
                            </span>
                            <p className="legal-brand-tagline text-[10px] font-semibold tracking-wider uppercase -mt-0.5">
                                Learn • Build • Explore • Grow
                            </p>
                        </div>
                    </Link>
                </div>
            </header>

            {/* Page Heading */}
            <section className="max-w-5xl mx-auto w-full px-5 pt-12 pb-9 text-center">
                <div className="legal-eyebrow inline-flex items-center gap-2 mb-4">
                    {icon === 'privacy' ? (
                        <ShieldCheck size={20} />
                    ) : icon === 'refund' ? (
                        <RotateCcw size={20} />
                    ) : (
                        <FileText size={20} />
                    )}

                    <span className="text-xs font-semibold uppercase tracking-widest">
                        Legal Information
                    </span>
                </div>

                <h1 className="legal-title text-3xl sm:text-4xl font-semibold tracking-tight">
                    {title}
                </h1>

                <p className="legal-subtitle max-w-2xl mx-auto mt-4 text-base leading-7">
                    {description}
                </p>

                <div className="legal-meta mt-5 flex flex-wrap justify-center gap-x-8 gap-y-2 text-sm">
                    <span>
                        <strong>Effective Date:</strong> December 2026
                    </span>

                    <span>
                        <strong>Last Updated:</strong> December 2026
                    </span>
                </div>
            </section>

            {/* Main Content Box */}
            <main className="flex-1 max-w-4xl mx-auto w-full px-5 pb-14">
                <article
                    className={`legal-card rounded-xl border shadow-sm ${borderColor} ${cardBg}`}
                >
                    {/* Back Button Inside Content Box */}
                    <div className={`px-6 sm:px-10 py-5 border-b ${borderColor}`}>
                        <Link
                            to="/"
                            className="legal-back-btn inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium transition"
                        >
                            <ArrowLeft size={16} />
                            <span>Back to Home</span>
                        </Link>
                    </div>

                    {/* Policy Content */}
                    <div className="px-6 py-8 sm:px-10 sm:py-11 lg:px-14">
                        <div className="legal-content">
                            {children}
                        </div>
                    </div>
                </article>
            </main>

            {/* Footer */}
            <footer className={`${headerBg} border-t ${borderColor}`}>
                <div className="max-w-5xl mx-auto px-5 py-6 flex flex-col sm:flex-row items-center justify-between gap-3">
                    <span className="legal-footer-brand font-semibold">
                        SkillNova
                    </span>

                    <span className="legal-footer-copy text-sm">
                        © {new Date().getFullYear()} SkillNova. All rights reserved.
                    </span>

                    <a
                        href="mailto:skillnova09@gmail.com"
                        className="legal-footer-link inline-flex items-center gap-2 text-sm hover:underline"
                    >
                        <Mail size={15} />
                        <span>Contact Support</span>
                    </a>
                </div>
            </footer>

            {/* Shared Legal Page Colour Formats & Typography */}
            <style>{`
                /* Brand & Header */
                html:not(.dark) .legal-page-root .legal-brand-skill,
                .dark .legal-page-root .legal-brand-skill {
                    color: ${isDark ? '#FFFFFF' : '#0B1220'} !important;
                }
                html:not(.dark) .legal-page-root .legal-brand-nova,
                .dark .legal-page-root .legal-brand-nova {
                    color: ${isDark ? '#00A8FF' : '#176BFF'} !important;
                }
                html:not(.dark) .legal-page-root p.legal-brand-tagline,
                .dark .legal-page-root p.legal-brand-tagline {
                    color: ${isDark ? '#9BAAC5' : '#64748B'} !important;
                    font-weight: 600 !important;
                    margin-bottom: 0;
                    line-height: 1.2;
                }
                .legal-page-root .legal-brand-icon svg,
                html:not(.dark) .legal-page-root .legal-brand-icon svg,
                .dark .legal-page-root .legal-brand-icon svg {
                    color: #FFFFFF !important;
                    stroke: #FFFFFF !important;
                }

                /* Hero */
                .legal-page-root .legal-eyebrow,
                html:not(.dark) .legal-page-root .legal-eyebrow,
                .dark .legal-page-root .legal-eyebrow {
                    color: ${isDark ? '#60A5FA' : '#1D4ED8'} !important;
                }
                .legal-page-root .legal-eyebrow svg,
                html:not(.dark) .legal-page-root .legal-eyebrow svg,
                .dark .legal-page-root .legal-eyebrow svg {
                    color: ${isDark ? '#60A5FA' : '#1D4ED8'} !important;
                    stroke: ${isDark ? '#60A5FA' : '#1D4ED8'} !important;
                }
                html:not(.dark) .legal-page-root h1.legal-title,
                .dark .legal-page-root h1.legal-title {
                    color: ${isDark ? '#FFFFFF' : '#172B4D'} !important;
                    font-weight: 700 !important;
                    line-height: 1.25;
                }
                html:not(.dark) .legal-page-root p.legal-subtitle,
                .dark .legal-page-root p.legal-subtitle {
                    color: ${isDark ? '#C5D0DF' : '#475467'} !important;
                    font-weight: 400 !important;
                }
                html:not(.dark) .legal-page-root .legal-meta,
                .dark .legal-page-root .legal-meta {
                    color: ${isDark ? '#9CAAC0' : '#667085'} !important;
                }
                html:not(.dark) .legal-page-root .legal-meta strong,
                .dark .legal-page-root .legal-meta strong {
                    color: ${isDark ? '#E5EAF2' : '#172B4D'} !important;
                    font-weight: 600;
                }

                /* Back Button */
                html:not(.dark) .legal-page-root .legal-back-btn,
                .dark .legal-page-root .legal-back-btn {
                    border-color: ${isDark ? 'rgba(255, 255, 255, 0.15)' : '#DCE4EF'};
                    color: ${isDark ? '#E2E8F0' : '#475467'} !important;
                    font-weight: 500 !important;
                }
                html:not(.dark) .legal-page-root .legal-back-btn svg,
                .dark .legal-page-root .legal-back-btn svg {
                    color: ${isDark ? '#E2E8F0' : '#475467'} !important;
                    stroke: ${isDark ? '#E2E8F0' : '#475467'} !important;
                }
                html:not(.dark) .legal-page-root .legal-back-btn:hover,
                .dark .legal-page-root .legal-back-btn:hover {
                    background-color: ${isDark ? 'rgba(59, 130, 246, 0.12)' : '#EFF6FF'};
                    border-color: ${isDark ? 'rgba(96, 165, 250, 0.35)' : '#BFDBFE'};
                    color: ${isDark ? '#60A5FA' : '#1D4ED8'} !important;
                }
                html:not(.dark) .legal-page-root .legal-back-btn:hover svg,
                .dark .legal-page-root .legal-back-btn:hover svg {
                    color: ${isDark ? '#60A5FA' : '#1D4ED8'} !important;
                    stroke: ${isDark ? '#60A5FA' : '#1D4ED8'} !important;
                }

                /* Footer */
                html:not(.dark) .legal-page-root .legal-footer-brand,
                .dark .legal-page-root .legal-footer-brand {
                    color: ${isDark ? '#FFFFFF' : '#172B4D'} !important;
                }
                html:not(.dark) .legal-page-root .legal-footer-copy,
                .dark .legal-page-root .legal-footer-copy {
                    color: ${isDark ? '#9CAAC0' : '#667085'} !important;
                }
                html:not(.dark) .legal-page-root .legal-footer-link,
                .dark .legal-page-root .legal-footer-link {
                    color: ${isDark ? '#60A5FA' : '#1D4ED8'} !important;
                }
                html:not(.dark) .legal-page-root .legal-footer-link svg,
                .dark .legal-page-root .legal-footer-link svg {
                    color: ${isDark ? '#60A5FA' : '#1D4ED8'} !important;
                    stroke: ${isDark ? '#60A5FA' : '#1D4ED8'} !important;
                }

                /* Callout Box */
                .legal-page-root .legal-callout {
                    background-color: ${isDark ? 'rgba(59, 130, 246, 0.08)' : '#F4F8FF'};
                    border: 1px solid ${isDark ? 'rgba(96, 165, 250, 0.22)' : '#DBEAFE'};
                    border-left: 4px solid ${isDark ? '#3B82F6' : '#1D4ED8'};
                    border-radius: 0.75rem;
                    padding: 1.1rem 1.3rem;
                    margin-bottom: 2rem;
                }
                html:not(.dark) .legal-page-root .legal-callout p,
                .dark .legal-page-root .legal-callout p {
                    color: ${isDark ? '#E2E8F0' : '#334155'} !important;
                    font-size: 0.95rem;
                    font-weight: 400 !important;
                    line-height: 1.75;
                    margin-bottom: 0;
                }

                /* Sections */
                .legal-page-root .legal-content section {
                    padding-top: 1.9rem;
                    padding-bottom: 1.9rem;
                    margin-bottom: 0;
                }
                .legal-page-root .legal-content section:first-of-type {
                    padding-top: 0.25rem;
                }
                .legal-page-root .legal-content section:last-of-type {
                    padding-bottom: 0.25rem;
                }
                .legal-page-root .legal-content section + section {
                    border-top: 1px solid ${isDark ? 'rgba(255, 255, 255, 0.08)' : '#EDF1F7'};
                }

                /* Headings */
                html:not(.dark) .legal-page-root .legal-content h2,
                .dark .legal-page-root .legal-content h2 {
                    font-size: 1.25rem;
                    font-weight: 600 !important;
                    line-height: 1.45;
                    margin-top: 0;
                    margin-bottom: 0.9rem;
                    color: ${isDark ? '#60A5FA' : '#1D4ED8'} !important;
                    display: flex;
                    align-items: center;
                    gap: 0.75rem;
                }
                html:not(.dark) .legal-page-root .legal-content h3,
                .dark .legal-page-root .legal-content h3 {
                    font-size: 1.02rem;
                    font-weight: 600 !important;
                    line-height: 1.5;
                    margin-top: 1.5rem;
                    margin-bottom: 0.6rem;
                    color: ${isDark ? '#E5EAF2' : '#243B53'} !important;
                }

                /* Number Badge */
                .legal-page-root .legal-num-badge {
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    min-width: 1.9rem;
                    height: 1.8rem;
                    padding: 0 0.4rem;
                    border-radius: 0.45rem;
                    background-color: ${isDark ? 'rgba(59, 130, 246, 0.14)' : '#EFF6FF'};
                    border: 1px solid ${isDark ? 'rgba(96, 165, 250, 0.25)' : '#DBEAFE'};
                    color: ${isDark ? '#60A5FA' : '#1D4ED8'} !important;
                    font-size: 0.76rem;
                    font-weight: 700;
                    font-variant-numeric: tabular-nums;
                    flex-shrink: 0;
                }

                /* Body Text */
                html:not(.dark) .legal-page-root .legal-content p,
                .dark .legal-page-root .legal-content p {
                    font-size: 0.95rem;
                    font-weight: 400 !important;
                    line-height: 1.8;
                    margin-bottom: 0.9rem;
                    color: ${isDark ? '#C5D0DF' : '#475467'} !important;
                }
                .legal-page-root .legal-content p:last-child {
                    margin-bottom: 0;
                }

                /* Lists */
                html:not(.dark) .legal-page-root .legal-content ul,
                html:not(.dark) .legal-page-root .legal-content ol,
                .dark .legal-page-root .legal-content ul,
                .dark .legal-page-root .legal-content ol {
                    padding-left: 1.5rem;
                    margin: 0.7rem 0 1rem;
                    color: ${isDark ? '#C5D0DF' : '#475467'} !important;
                }
                .legal-page-root .legal-content ul {
                    list-style: disc;
                }
                .legal-page-root .legal-content ol {
                    list-style: decimal;
                }
                html:not(.dark) .legal-page-root .legal-content li,
                .dark .legal-page-root .legal-content li {
                    font-size: 0.94rem;
                    font-weight: 400 !important;
                    line-height: 1.75;
                    margin-bottom: 0.45rem;
                    padding-left: 0.25rem;
                    color: ${isDark ? '#C5D0DF' : '#475467'} !important;
                }
                .legal-page-root .legal-content li::marker {
                    color: ${isDark ? '#60A5FA' : '#1D4ED8'};
                }

                /* Bold & Links */
                html:not(.dark) .legal-page-root .legal-content strong,
                .dark .legal-page-root .legal-content strong {
                    color: ${isDark ? '#F1F5F9' : '#243B53'} !important;
                    font-weight: 600;
                }
                html:not(.dark) .legal-page-root .legal-content a,
                .dark .legal-page-root .legal-content a {
                    color: ${isDark ? '#60A5FA' : '#1D4ED8'} !important;
                    text-decoration: underline;
                    text-underline-offset: 3px;
                    font-weight: 500;
                }
                .legal-page-root .legal-inline-link {
                    display: inline-flex;
                    align-items: center;
                    gap: 0.35rem;
                    margin-top: 0.5rem;
                    text-decoration: none !important;
                    font-weight: 600 !important;
                }
                .legal-page-root .legal-inline-link:hover {
                    text-decoration: underline !important;
                }
                html:not(.dark) .legal-page-root .legal-inline-link svg,
                .dark .legal-page-root .legal-inline-link svg {
                    color: ${isDark ? '#60A5FA' : '#1D4ED8'} !important;
                    stroke: ${isDark ? '#60A5FA' : '#1D4ED8'} !important;
                }

                /* Highlight Note (e.g., Important notice) */
                html:not(.dark) .legal-page-root .legal-content p.legal-note,
                .dark .legal-page-root .legal-content p.legal-note {
                    background-color: ${isDark ? 'rgba(245, 158, 11, 0.09)' : '#FFFBEB'};
                    border: 1px solid ${isDark ? 'rgba(251, 191, 36, 0.25)' : '#FDE68A'};
                    border-left: 4px solid #F59E0B;
                    border-radius: 0.625rem;
                    padding: 0.9rem 1.15rem;
                    color: ${isDark ? '#FDE68A' : '#78350F'} !important;
                    font-size: 0.91rem;
                    font-weight: ${isDark ? '400' : '500'} !important;
                    line-height: 1.65;
                    margin-top: 1rem;
                    margin-bottom: 0;
                }

                /* Contact Card */
                .legal-page-root .legal-contact-card {
                    background-color: ${isDark ? 'rgba(59, 130, 246, 0.08)' : '#F4F8FF'};
                    border: 1px solid ${isDark ? 'rgba(96, 165, 250, 0.22)' : '#DBEAFE'};
                    border-radius: 0.75rem;
                    padding: 1.25rem 1.5rem;
                    margin-top: 1rem;
                    margin-bottom: 1rem;
                    display: grid;
                    grid-template-columns: repeat(1, minmax(0, 1fr));
                    gap: 1rem;
                }
                @media (min-width: 640px) {
                    .legal-page-root .legal-contact-card {
                        grid-template-columns: repeat(2, minmax(0, 1fr));
                    }
                }
                .legal-page-root .legal-contact-label {
                    display: block;
                    font-size: 0.7rem;
                    font-weight: 700;
                    text-transform: uppercase;
                    letter-spacing: 0.06em;
                    color: ${isDark ? '#9CAAC0' : '#667085'} !important;
                    margin-bottom: 0.25rem;
                }
                .legal-page-root .legal-contact-value {
                    font-size: 0.92rem;
                    font-weight: 600;
                    color: ${isDark ? '#F1F5F9' : '#172B4D'} !important;
                }
                .legal-page-root .legal-contact-card a {
                    display: inline-flex;
                    align-items: center;
                    gap: 0.4rem;
                    font-size: 0.92rem;
                    font-weight: 600;
                    text-decoration: none;
                }
                .legal-page-root .legal-contact-card a:hover {
                    text-decoration: underline;
                }
                html:not(.dark) .legal-page-root .legal-contact-card svg,
                .dark .legal-page-root .legal-contact-card svg {
                    color: ${isDark ? '#60A5FA' : '#1D4ED8'} !important;
                    stroke: ${isDark ? '#60A5FA' : '#1D4ED8'} !important;
                }

                /* Final Acknowledgement / Agreement Box */
                .legal-page-root .legal-ack {
                    background-color: ${isDark ? 'rgba(255, 255, 255, 0.04)' : '#F8FAFC'};
                    border: 1px solid ${isDark ? 'rgba(255, 255, 255, 0.1)' : '#E4EAF2'};
                    border-radius: 0.75rem;
                    padding: 1.2rem 1.4rem;
                    margin-top: 2rem;
                }
                html:not(.dark) .legal-page-root .legal-ack p,
                .dark .legal-page-root .legal-ack p {
                    color: ${isDark ? '#F1F5F9' : '#172B4D'} !important;
                    font-weight: ${isDark ? '500' : '600'} !important;
                    font-size: 0.95rem;
                    line-height: 1.65;
                    margin-bottom: 0;
                }

                @media (max-width: 640px) {
                    html:not(.dark) .legal-page-root .legal-content h2,
                    .dark .legal-page-root .legal-content h2 {
                        font-size: 1.12rem;
                    }
                    html:not(.dark) .legal-page-root .legal-content p,
                    html:not(.dark) .legal-page-root .legal-content li,
                    .dark .legal-page-root .legal-content p,
                    .dark .legal-page-root .legal-content li {
                        font-size: 0.91rem;
                    }
                }
            `}</style>
        </div>
    );
};
