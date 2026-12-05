import { AlertCircle } from 'lucide-react';

// Chyba u konkrétního pole: ikona + text přímo pod inputem. Input na ni
// ukazuje přes aria-describedby a má aria-invalid, takže ji čtečka přečte
// spolu s popiskem pole.
const FieldError = ({ id, message, className = '' }) => {
  if (!message) return null;
  return (
    <p id={id} role="alert" className={`mt-1.5 flex items-start gap-1.5 text-[13px] font-semibold text-danger ${className}`}>
      <AlertCircle size={15} strokeWidth={2.5} className="mt-px shrink-0" aria-hidden="true" />
      <span>{message}</span>
    </p>
  );
};

export default FieldError;
