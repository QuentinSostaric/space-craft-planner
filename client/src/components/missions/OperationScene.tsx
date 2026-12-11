import { useState } from 'react';
import { loc, useI18n } from '../../i18n/I18nContext';
import type { OperationImage } from './operationImages';
import { OperationDecor, hasOperationDecor } from './OperationDecor';

export function operationIcon(id: string) {
  return ({ 'qv-breaker': 'pi-bolt', 'siege-of-orison': 'pi-building', 'tactical-strike-groups': 'pi-shield', 'asd-onyx': 'pi-sitemap', 'storm-breaker': 'pi-sun', hathor: 'pi-key', jumptown: 'pi-box' } as Record<string, string>)[id] ?? 'pi-compass';
}

/**
 * An in-game picture with its place, caption and credit. The caller remounts the
 * objective picture for each step, so a new objective fades its picture in.
 */
export function OperationShot({ reference, variant, operationId }: { reference: OperationImage; variant: 'hero' | 'objective'; operationId?: string }) {
  const { t, lang } = useI18n();
  const [failed, setFailed] = useState(false);
  const caption = loc(reference.description, lang);
  return <figure className={`op-shot op-shot--${variant}`}>
    {!failed
      ? <img src={reference.url} alt={caption} loading={variant === 'hero' ? 'eager' : 'lazy'} decoding="async" referrerPolicy="no-referrer" style={{ objectPosition: reference.position ?? 'center' }} onError={() => setFailed(true)} />
      : <div className="op-shot-fallback" aria-hidden="true">
        {/* The operation's own drawing stands in for the picture; the place stays named. */}
        {hasOperationDecor(operationId ?? '') ? <OperationDecor operationId={operationId ?? ''} className="op-shot-drawing" /> : <i className={`pi ${operationIcon(operationId ?? '')}`} />}
        <span>{reference.place}</span>
      </div>}
    <figcaption>
      <span className="op-shot-place">{t('In game', 'En jeu', 'Im Spiel')} · {reference.place}</span>
      {variant === 'objective' && <span className="op-shot-caption" aria-hidden="true">{caption}</span>}
      <a href={reference.source} target="_blank" rel="noopener noreferrer" className="op-shot-credit">{t(`Image: ${reference.credit}`, `Visuel : ${reference.credit}`, `Bild: ${reference.credit}`)}</a>
    </figcaption>
  </figure>;
}
