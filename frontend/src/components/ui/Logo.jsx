import { useTheme } from '../../context/ThemeContext';
import logoDark from '../../assets/logo-dark.png';
import logoLight from '../../assets/logo-light.png';

export function Logo({ className = '' }) {
  const { theme } = useTheme();

  return (
    <span className={`inline-flex items-center gap-2 text-text ${className}`}>
      <img
        src={theme === 'dark' ? logoDark : logoLight}
        alt=""
        aria-hidden="true"
        className="h-5 w-auto shrink-0 object-contain"
      />
      <span className="text-base font-medium uppercase tracking-[0.04em]">ZainSaham</span>
    </span>
  );
}
