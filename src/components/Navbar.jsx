import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import JourneoLogo from '../assets/Journeo_whitelogo.png';
import JourneoLogoDark from '../assets/Journeo_blacklogo.png';
import LandingLanguageSwitcher from './LandingLanguageSwitcher';
import { useAuth } from '../contexts/AuthContext';

const Navbar = ({ variant = 'dark' }) => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const isLight = variant === 'light';

  return (
    <nav
      className={`fixed top-[max(1.5rem,calc(var(--safe-top)+0.5rem))] left-1/2 -translate-x-1/2 z-50 w-[90%] max-w-3xl rounded-full backdrop-blur-[40px] saturate-[1.8] border px-2 py-2 ${
        isLight
          ? 'bg-white/70 border-gray-200/70 shadow-[0_8px_32px_rgba(0,0,0,0.06)]'
          : 'bg-[#1d1d1f]/70 border-white/10 shadow-sm'
      }`}
    >
      <div className="flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2 pl-4 group">
          <img
            src={isLight ? JourneoLogoDark : JourneoLogo}
            alt="Journeo Logo"
            className="h-8 w-auto object-contain transition-transform group-hover:scale-105"
          />
          <span className={`font-semibold text-lg tracking-tight ${isLight ? 'text-gray-900' : 'text-white'}`}>
            Journeo
          </span>
        </Link>
        <div className="pr-1 flex items-center gap-2 sm:gap-3">
          <LandingLanguageSwitcher isDark={!isLight} />
          {/* Primární akce stránky je „Naplánovat výlet“ v obsahu; navbar je
              jen tlumený sekundární vstup. Na /auth se podle e-mailu rozhodne,
              jestli jde o přihlášení, nebo registraci. Přihlášený uživatel jde
              rovnou na přehled — to je pro něj hlavní akce, proto plné tlačítko. */}
          <Link
            to={user ? '/dashboard' : '/auth'}
            className={
              user
                ? isLight
                  ? 'inline-flex items-center min-h-11 text-[13px] font-semibold bg-accent text-white px-5 rounded-full hover:bg-accent-hover active:scale-[0.97] transition-all duration-300 shadow-md shadow-blue-600/25'
                  : 'inline-flex items-center min-h-11 text-[13px] font-medium bg-white text-black px-5 rounded-full hover:scale-105 transition-transform duration-300 shadow-lg'
                : isLight
                  ? 'inline-flex items-center min-h-11 text-[13px] font-semibold text-gray-700 hover:text-gray-900 hover:bg-gray-900/5 px-4 rounded-full transition-colors duration-200'
                  : 'inline-flex items-center min-h-11 text-[13px] font-medium text-white/85 hover:text-white hover:bg-white/10 px-4 rounded-full transition-colors duration-200'
            }
          >
            {user ? t('nav.dashboard') : t('nav.signIn')}
          </Link>
        </div>
      </div>
    </nav>
  );
};

export default Navbar;
