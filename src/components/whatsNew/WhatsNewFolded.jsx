// What's new folded into one row (CONTRACT 31, Look): the update pop-up shows it once the person's
// slides are seen (Skip, Done, or seen before). A small picture of the first slide, "What's new in
// X" over "N things for you", and See them, which opens the slides again.
import Button from '@/components/Button';
import styles from './WhatsNewFolded.module.css';

/** "4 things for you", "1 thing for you". */
export const thingsText = (count) => `${count} ${count === 1 ? 'thing' : 'things'} for you`;

/**
 * @param {{ version: string, slides: Array<{ picture: { src: string } }>, onOpen: () => void }} props
 */
export default function WhatsNewFolded({ version, slides, onOpen }) {
  const count = slides?.length ?? 0;
  if (count === 0) return null;
  const see = count === 1 ? 'See it' : 'See them';
  return (
    <div className={styles.folded}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a fixed webp file; next/image is not used here (CONTRACT 31) */}
      <img
        className={styles.thumb}
        src={slides[0].picture.src}
        alt=""
        width={72}
        height={41}
        loading="eager"
        decoding="async"
        draggable={false}
      />
      <div className={styles.words}>
        <p className={styles.title}>{`What's new in ${version}`}</p>
        <p className={styles.things}>{thingsText(count)}</p>
      </div>
      {/* aria-label: Chrome reads a space before the hidden span ("See them : …"), so the name
          is given whole (Accessibility). */}
      <Button
        variant="text"
        className={styles.open}
        onClick={onOpen}
        aria-label={`${see}: what's new in ${version}`}
        data-wn-open=""
      >
        {see}
        <span className="visually-hidden">{`: what's new in ${version}`}</span>
      </Button>
    </div>
  );
}
