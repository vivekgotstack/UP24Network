import { BrandLogo } from '@/components/brand-logo';
import { copy, type SiteLocale } from '@/lib/locale';

function LoadingHeader() {
  return (
    <div className="loading-masthead" aria-hidden="true">
      <BrandLogo />
      <div className="loading-title skeleton" />
    </div>
  );
}

export function LoadingRows({ label }: { label: string }) {
  return (
    <div className="loading-rows" role="status">
      <span className="sr-only">{label}</span>
      {[0, 1, 2].map((index) => <div className="skeleton" key={index} />)}
    </div>
  );
}

export function WorkspaceSkeleton() {
  return (
    <main id="main-content" className="page-loading" lang="en" aria-busy="true">
      <LoadingHeader />
      <LoadingRows label="Opening workspace…" />
    </main>
  );
}

export function ReaderSkeleton({ locale, article = false }: { locale: SiteLocale; article?: boolean }) {
  return (
    <main id="main-content" className="page-loading" aria-busy="true">
      <LoadingHeader />
      <p className="sr-only" role="status">
        {copy(locale, 'पेज लोड हो रहा है…', 'Loading page…')}
      </p>
      <div className={article ? 'loading-article' : 'story-grid'} aria-hidden="true">
        {(article ? [0] : [0, 1, 2]).map((index) => (
          <div key={index}>
            <div className="loading-cover skeleton" />
            <div className="loading-line skeleton" />
            <div className="loading-line short skeleton" />
          </div>
        ))}
      </div>
    </main>
  );
}
