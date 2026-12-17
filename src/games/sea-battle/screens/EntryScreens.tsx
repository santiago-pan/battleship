import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../platform/components/Button';
import ui from '../../../platform/components/ui.module.css';
import { normalizeRoomCode, ROOM_CODE_LENGTH } from '../../../platform/networking/room-manager';
import { pathFor } from '../../../platform/localization/page-language';
import { useSettings } from '../../../platform/settings/settings-store';

/** The other game for two, linked from the parents' panel. */
const OTHER_GAME = '/who-is-who/';
import { HowToPlay, SeaScene } from '../components/extras';
import { displayNameSchema } from '../engine/validation';
import { useGame } from '../hooks/game-store';
import styles from '../styles/game.module.css';

export function HomeScreen() {
  const { t } = useTranslation();
  const go = useGame((s) => s.go);
  const [howTo, setHowTo] = useState(false);
  const language = useSettings((s) => s.language);

  return (
    <main className={styles.page}>
      <div className={styles.hero}>
        <SeaScene />
        <h1 className={styles.title}>{t('app.title')}</h1>
        <p className={styles.tagline}>{t('app.tagline')}</p>
      </div>
      <div className={styles.stack}>
        <Button variant="primary" size="large" block onClick={() => go('create')}>
          {t('home.create')}
        </Button>
        <Button variant="sun" size="large" block onClick={() => go('join')}>
          {t('home.join')}
        </Button>
        <Button block onClick={() => setHowTo(true)}>
          {t('home.howTo')}
        </Button>
      </div>
      <HowToPlay open={howTo} onClose={() => setHowTo(false)} />
      <details className={styles.about}>
        <summary>{t('about.summary')}</summary>
        <p>{t('about.intro')}</p>
        <h2>{t('about.practiseTitle')}</h2>
        <p>{t('about.practise')}</p>
        <p>{t('about.free')}</p>
        <p>
          {t('about.relatedLead')} <a href={pathFor(OTHER_GAME, language)}>{t('about.relatedName')}</a>
        </p>
      </details>
    </main>
  );
}

function NameField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useTranslation();
  return (
    <label className={ui.field}>
      <span className={ui.label}>{t('create.name')}</span>
      <input
        className={ui.input}
        name="name"
        value={value}
        maxLength={20}
        autoComplete="nickname"
        autoCapitalize="words"
        enterKeyHint="go"
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

export function CreateScreen() {
  const { t } = useTranslation();
  const { go, createRoom, busy, error } = useGame();
  const [name, setName] = useState(useSettings.getState().playerName);
  const [nameError, setNameError] = useState(false);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const parsed = displayNameSchema.safeParse(name);
    setNameError(!parsed.success);
    if (parsed.success) void createRoom(parsed.data);
  };

  return (
    <main className={styles.page}>
      <h1 className={styles.screenTitle}>{t('create.title')}</h1>
      <form className={`${ui.card} ${styles.stack}`} onSubmit={submit} noValidate>
        <NameField value={name} onChange={setName} />
        {nameError && (
          <p className={ui.errorText} role="alert">
            {t('join.nameRequired')}
          </p>
        )}
        {error && (
          <p className={ui.errorText} role="alert">
            {t(error)}
          </p>
        )}
        <Button type="submit" variant="primary" size="large" block disabled={busy}>
          {busy ? t('create.creating') : t('create.submit')}
        </Button>
      </form>
      <Button variant="ghost" onClick={() => go('home')}>
        ← {t('common.back')}
      </Button>
    </main>
  );
}

export function JoinScreen() {
  const { t } = useTranslation();
  const { go, joinRoom, busy, invitedRoom } = useGame();
  const [name, setName] = useState(useSettings.getState().playerName);
  const [code, setCode] = useState(invitedRoom ?? '');
  const [problem, setProblem] = useState<string | null>(null);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const parsedName = displayNameSchema.safeParse(name);
    const roomCode = normalizeRoomCode(code);
    if (!parsedName.success) return setProblem('join.nameRequired');
    if (!roomCode) return setProblem('join.codeInvalid');
    setProblem(null);
    void joinRoom(roomCode, parsedName.data);
  };

  return (
    <main className={styles.page}>
      <h1 className={styles.screenTitle}>{t('join.title')}</h1>
      <form className={`${ui.card} ${styles.stack}`} onSubmit={submit} noValidate>
        {invitedRoom && <p className={styles.banner}>{t('join.invited', { code: invitedRoom })}</p>}
        <NameField value={name} onChange={setName} />
        <label className={ui.field}>
          <span className={ui.label}>{t('join.code')}</span>
          <input
            className={`${ui.input} ${styles.roomCode}`}
            name="code"
            value={code}
            maxLength={ROOM_CODE_LENGTH + 3}
            autoComplete="off"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            aria-describedby="code-hint"
            onChange={(event) => setCode(event.target.value.toUpperCase())}
          />
          <span id="code-hint" className={ui.hint}>
            {t('join.codeHint')}
          </span>
        </label>
        {problem && (
          <p className={ui.errorText} role="alert">
            {t(problem)}
          </p>
        )}
        <Button type="submit" variant="primary" size="large" block disabled={busy}>
          {t('join.submit')}
        </Button>
      </form>
      <Button variant="ghost" onClick={() => go('home')}>
        ← {t('common.back')}
      </Button>
    </main>
  );
}
