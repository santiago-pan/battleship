import { useTranslation } from 'react-i18next';
import { Dialog } from '../../../platform/components/Dialog';
import styles from '../styles/game.module.css';

/** Home-screen illustration: two little ships on a rolling sea. Original artwork. */
export function SeaScene() {
  return (
    <div className={styles.scene} aria-hidden="true">
      <svg viewBox="0 0 420 200" preserveAspectRatio="xMidYMid slice">
        <circle cx="352" cy="44" r="24" fill="#ffd95a" />
        <g fill="#fff" opacity="0.9">
          <ellipse cx="86" cy="42" rx="34" ry="12" />
          <ellipse cx="112" cy="34" rx="22" ry="10" />
          <ellipse cx="250" cy="58" rx="28" ry="9" />
        </g>
        <g className={styles.boat}>
          <path d="M92 118h150l-20 30H112z" fill="#e2543f" />
          <path d="M92 118h150l-4 7H96z" fill="#fff" />
          <rect x="142" y="94" width="58" height="24" rx="5" fill="#f4f7fb" />
          <g fill="#2274d8">
            <circle cx="156" cy="106" r="5" />
            <circle cx="172" cy="106" r="5" />
            <circle cx="188" cy="106" r="5" />
          </g>
          <rect x="168" y="62" width="5" height="32" fill="#5b6b7f" />
          <path d="M173 62l30 10-30 10z" fill="#ffc531" />
        </g>
        <g className={`${styles.boat} ${styles.boat2}`}>
          <path d="M284 130h82l-12 20h-58z" fill="#1aa68f" />
          <path d="M318 84v44h34z" fill="#fff" />
          <path d="M314 92v36h-22z" fill="#eaf4ff" />
        </g>
        <g className={styles.waves} fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" opacity="0.75">
          <path d="M-20 152q15-12 30 0t30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0" />
          <path d="M-50 176q15-12 30 0t30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0" opacity="0.6" />
        </g>
      </svg>
    </div>
  );
}

export function HowToPlay({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <Dialog open={open} title={t('howTo.title')} onClose={onClose}>
      <ol className={styles.howTo}>
        {[1, 2, 3, 4, 5].map((n) => (
          <li key={n}>{t(`howTo.step${n}`)}</li>
        ))}
      </ol>
    </Dialog>
  );
}
