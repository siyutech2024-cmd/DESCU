import React from 'react';
import { useLanguage } from '@/i18n';
import { ArrowLeft } from 'lucide-react';
import { useBackNavigation } from '@/lib/useBackNavigation';
import { useSEO } from '@/hooks/useSEO';
import { IconButton } from '@/components/ui/primitives';
import { PRIVACY } from '@/content/privacyPolicy';
import { RichText } from '@/content/RichText';

const PrivacyPolicyPage: React.FC = () => {
    const goBack = useBackNavigation('/');
    const { language } = useLanguage();

    const content = PRIVACY[language];
    useSEO({ title: `${content.title} | DESCU` });

    return (
        <main className="mx-auto w-full min-w-0 max-w-3xl px-4 pb-16 pt-1 md:px-6 md:pt-8">
            <IconButton onClick={goBack} aria-label={content.back} className="-ml-2.5"><ArrowLeft size={22} /></IconButton>
            <h1 className="mt-1 text-[31px] font-semibold leading-[40px] tracking-[-0.02em]">{content.title}</h1>
            <p className="mt-1 text-sm text-gray-500">{content.lastUpdated}</p>
            <div className="mt-6 space-y-7">
                {content.sections.map(section => (
                    <section key={section.title}>
                        <h2 className="text-base font-bold">{section.title}</h2>
                        <p className="mt-1.5 whitespace-pre-line text-[15px] leading-[24px] text-gray-600"><RichText>{section.content}</RichText></p>
                    </section>
                ))}
            </div>
            <p className="mt-10 border-t border-gray-200 pt-4 text-sm text-gray-500">© {new Date().getFullYear()} DESCU</p>
        </main>
    );
};

export default PrivacyPolicyPage;
