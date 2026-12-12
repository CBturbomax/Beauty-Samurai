import { useEffect, useRef, useState } from 'react';

const pageUrl = './creatoriq/index.html';

/** CreatorIQ 월간 TOP10 리더보드(뷰티 카테고리 · 전 지표)를 같은 사이트에서 그대로 띄운다. */
export default function CreatorIQ() {
  const frame = useRef<HTMLIFrameElement>(null);
  const cleanup = useRef<(() => void) | undefined>(undefined);
  const [loaded, setLoaded] = useState(false);
  const [height, setHeight] = useState(1400);
  const [latest, setLatest] = useState<string | null>(null);

  useEffect(() => {
    fetch('./creatoriq/meta.json', { cache: 'no-store' }).then(r => r.json()).then(m => setLatest(m.latest)).catch(() => {});
    return () => cleanup.current?.();
  }, []);

  function connectFrame() {
    cleanup.current?.();
    setLoaded(true);
    try {
      const doc = frame.current?.contentDocument;
      const content = doc?.querySelector<HTMLElement>('.wrap');
      if (!doc || !content) return;
      const style = doc.createElement('style');
      style.textContent = `
        html, body { min-height: 0 !important; height: auto !important; overflow-y: hidden !important; color-scheme: dark; }
        body { padding: 0 0 24px !important; }
        .wrap { max-width: none !important; }
      `;
      doc.head.appendChild(style);
      let animation = 0;
      const resize = () => {
        cancelAnimationFrame(animation);
        animation = requestAnimationFrame(() => {
          const measured = Math.ceil(content.getBoundingClientRect().height) + 28;
          if (measured > 0) setHeight(Math.max(600, measured));
        });
      };
      const observer = new ResizeObserver(resize);
      observer.observe(content);
      resize();
      cleanup.current = () => { observer.disconnect(); cancelAnimationFrame(animation); };
    } catch {
      // 다른 주소에서 열리면 페이지 자체 스크롤로 그대로 동작한다.
    }
  }

  const label = latest ? `${latest.slice(2, 4)}년 ${Number(latest.slice(5))}월까지` : '';
  return <section className="amazon-integration" aria-label="CreatorIQ 리더보드">
    <div className="amazon-toolbar">
      <span>CREATORIQ TOP10 <span className="muted">· 스킨케어·색조·뷰티 전체 · 전 지표 · 매달 자동 갱신{label && ` · ${label}`}</span></span>
      <a className="link-button" href={pageUrl} target="_blank" rel="noreferrer">별도 창으로 열기 ↗</a>
    </div>
    {!loaded && <div className="amazon-loading" role="status">CreatorIQ 리더보드를 불러오는 중입니다…</div>}
    <iframe ref={frame} src={pageUrl} title="CreatorIQ TOP10 리더보드 — 브랜드 랭킹, 지표별 추이"
      scrolling="no" className="amazon-frame" style={{ height }} onLoad={connectFrame} />
  </section>;
}
