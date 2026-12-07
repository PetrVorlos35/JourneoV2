import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import EmptyState from '../ui/EmptyState';
import { ArrowRight } from 'lucide-react';
// eslint-disable-next-line no-unused-vars
import { motion, useReducedMotion } from 'framer-motion';

const EASE = [0.22, 1, 0.36, 1];

/**
 * Prázdný celostránkový stav (Moje výlety, Statistiky…): stejný styl jako
 * stránka Přátelé, svisle uprostřed volného místa, s jednou hlavní akcí.
 */
const EmptyShowcase = ({ icon, tone, title, lead, actions }) => {
  const reduceMotion = useReducedMotion();
  return (
    <motion.div
      initial={reduceMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, ease: EASE }}
      className="flex-1 flex flex-col justify-center py-10 sm:py-16"
    >
      <EmptyState icon={icon} tone={tone} title={title} description={lead}>
        {actions && <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-3">{actions}</div>}
      </EmptyState>
    </motion.div>
  );
};

/** Hlavní akce prázdných stavů bez výletu: vede na onboarding na přehledu. */
export const PlanFirstTripButton = () => {
  const { t } = useTranslation();
  return (
    <Link
      to="/dashboard"
      className="group inline-flex items-center gap-2 px-5 min-h-[44px] bg-accent text-white rounded-2xl text-[14px] font-semibold hover:bg-accent-hover shadow-[0_6px_16px_-8px_rgba(37,99,235,0.7)] active:scale-95 transition-all"
    >
      {t('emptyStates.planFirst')}
      <ArrowRight size={16} strokeWidth={2.5} className="transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
    </Link>
  );
};

export default EmptyShowcase;
