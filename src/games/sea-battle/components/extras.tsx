import { useTranslation } from 'react-i18next';
import { Dialog } from '../../../platform/components/Dialog';
import styles from '../styles/game.module.css';
import { artUrl } from './Board';

/** Home-screen cover illustration. */
export function SeaScene() {
  return (
    <div className={styles.scene} aria-hidden="true">
      <img src={artUrl('cover.webp')} alt="" width={1050} height={503} draggable={false} />
    </div>
  );
}

/** The steps, in order; scripts/lang-pages.mjs writes the same ones into the page for search engines. */
export const HOW_TO_STEPS = ['howTo.step1', 'intro.join', 'howTo.step2', 'howTo.step3', 'howTo.step4', 'howTo.step5'];

export function HowToPlay({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <Dialog open={open} title={t('howTo.title')} onClose={onClose}>
      <p>{t('intro.devices')}</p>
      <ol className={styles.howTo}>
        {HOW_TO_STEPS.map((key) => (
          <li key={key}>{t(key)}</li>
        ))}
      </ol>
    </Dialog>
  );
}
