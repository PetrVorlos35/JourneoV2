import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Navbar from './Navbar';
import useForceLightTheme from '../hooks/useForceLightTheme';
import { openCookieSettings, MARKETING_ENABLED } from '../utils/consent';

// Společná kostra pro /privacy a /terms. Obsah je v překladech pod `ns`:
//   title, effectiveDate, summaryTitle, summary[], tocTitle,
//   sections[]: { id, title, paragraphs[], items[], after[], cookieSettings }
// Odstavce i odrážky jsou čistý text (React je escapuje), žádné HTML.
const asList = (value) => (Array.isArray(value) ? value : value ? [value] : []);

const LegalPage = ({ ns }) => {
  useForceLightTheme();
  const { t } = useTranslation();

  const sections = asList(t(`${ns}.sections`, { returnObjects: true })).filter((s) => s && typeof s === 'object');
  const summary = asList(t(`${ns}.summary`, { returnObjects: true }));

  return (
    <div className="min-h-screen bg-[#fbfbfd] text-gray-900 font-sans selection:bg-blue-500/30 pb-20">
      <Navbar variant="light" />
      <main className="max-w-3xl mx-auto px-4 sm:px-6 pt-28 sm:pt-32">
        <Link to="/" className="inline-flex items-center text-blue-600 hover:text-blue-700 font-medium mb-8 transition-colors">
          <ArrowLeft size={16} className="mr-2" /> {t(`${ns}.back`)}
        </Link>
        <h1 className="text-4xl md:text-5xl font-bold tracking-tight mb-3 text-gray-900">{t(`${ns}.title`)}</h1>
        <p className="text-sm text-gray-500 mb-8">{t(`${ns}.effectiveDate`)}</p>

        {summary.length > 0 && (
          <section aria-labelledby={`${ns}-summary`} className="mb-10 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6">
            <h2 id={`${ns}-summary`} className="text-lg font-bold text-gray-900 mb-3">{t(`${ns}.summaryTitle`)}</h2>
            <ul className="list-disc pl-5 space-y-1.5 text-gray-600 leading-relaxed">
              {summary.map((line, i) => <li key={i}>{line}</li>)}
            </ul>
          </section>
        )}

        {sections.length > 3 && (
          <nav aria-label={t(`${ns}.tocTitle`)} className="mb-10">
            <h2 className="text-sm font-semibold text-gray-900 mb-2">{t(`${ns}.tocTitle`)}</h2>
            <ol className="grid sm:grid-cols-2 gap-x-6 gap-y-1 text-[15px]">
              {sections.map((s) => (
                <li key={s.id}>
                  <a href={`#${s.id}`} className="text-blue-600 hover:text-blue-700 hover:underline">{s.title}</a>
                </li>
              ))}
            </ol>
          </nav>
        )}

        <div className="text-gray-600 leading-relaxed">
          {sections.map((section) => (
            <section key={section.id} id={section.id} className="scroll-mt-28">
              <h2 className="text-2xl font-bold text-gray-900 mt-10 mb-4">{section.title}</h2>
              <div className="space-y-4">
                {asList(section.paragraphs).map((p, i) => <p key={`p${i}`}>{p}</p>)}
                {asList(section.items).length > 0 && (
                  <ul className="list-disc pl-5 space-y-2">
                    {asList(section.items).map((item, i) => <li key={`i${i}`}>{item}</li>)}
                  </ul>
                )}
                {asList(section.after).map((p, i) => <p key={`a${i}`}>{p}</p>)}
                {section.cookieSettings && (
                  <button
                    type="button"
                    onClick={openCookieSettings}
                    className="inline-flex items-center h-10 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors"
                  >
                    {t(MARKETING_ENABLED ? 'cookies.openSettings' : 'cookies.openPrivacySettings')}
                  </button>
                )}
              </div>
            </section>
          ))}
        </div>
      </main>
    </div>
  );
};

export default LegalPage;
