import styles from '../App.module.scss';

export const metadata = { title: 'Share Curated YouTube' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={styles.body}>
        <main className={styles.card}>
          <strong>▶　Share Curated YouTube</strong>
          {children}
        </main>
      </body>
    </html>
  );
}
