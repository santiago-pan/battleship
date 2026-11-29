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
