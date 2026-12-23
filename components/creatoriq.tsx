import { useEffect, useRef, useState } from 'react';

const pageUrl = './creatoriq/index.html';

/** CreatorIQ 월간 TOP10 리더보드(뷰티 카테고리 · 전 지표)를 같은 사이트에서 그대로 띄운다. */
export default function CreatorIQ() {
  const frame = useRef<HTMLIFrameElement>(null);
  const cleanup = useRef<(() => void) | undefined>(undefined);
  const [loaded, setLoaded] = useState(false);
  const [height, setHeight] = useState(1400);

  useEffect(() => {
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
        body { padding: 0 !important; }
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

  return <section className="amazon-integration creatoriq" aria-label="CreatorIQ 리더보드">
    <div className="amazon-toolbar">
      <span/>
      <a className="link-button" href={pageUrl} target="_blank" rel="noreferrer">별도 창으로 열기 ↗</a>
    </div>
    {!loaded && <div className="amazon-loading" role="status">CreatorIQ 리더보드를 불러오는 중입니다…</div>}
    <iframe ref={frame} src={pageUrl} title="CreatorIQ TOP10 리더보드 — 브랜드 랭킹, 지표별 추이"
      scrolling="no" className="amazon-frame" style={{ height }} onLoad={connectFrame} />
  </section>;
}
