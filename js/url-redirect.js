/* The old game stays available as a recovery path; the new host never redirects. */
if (location.origin === 'https://kankidoi2-byte.github.io') {
  if (new URLSearchParams(location.search).get('legacy') !== '1') {
    location.replace('/monster-rpg-ver8/url-transfer.html?v=3');
  } else if (typeof document !== 'undefined') {
    // Only the old recovery page. Never read, write or forward a save here.
    document.addEventListener('DOMContentLoaded', () => {
      const panel = document.createElement('dialog');
      if (typeof panel.showModal !== 'function') return;
      panel.setAttribute('aria-label', '旧URLの終了について');
      panel.style.cssText = 'max-width:min(90vw,420px);max-height:85dvh;overflow:auto;box-sizing:border-box;padding:20px;background:#141e31;color:#fff1d3;border:1px solid #d5b775;border-radius:12px;font:16px/1.7 system-ui';
      const message = document.createElement('p');
      message.textContent = 'この古いURLでのプレイと引き継ぎは終了予定です。案内開始から少なくとも30日間は利用できます。終了日は決まり次第お知らせします。セーブ管理で使用中の各枠を書き出し、通常の旧URLから引き継いでください。移行先で続きが遊べるまで、サイトデータを消さないでください。';
      const close = document.createElement('button');
      close.type = 'button';
      close.textContent = '旧画面で続ける';
      close.style.cssText = 'display:block;width:100%;min-height:48px;background:#ecc67b;color:#172132;border:0;border-radius:8px;font:inherit';
      close.addEventListener('click', () => panel.close());
      panel.addEventListener('close', () => panel.remove(), {once:true});
      panel.append(message, close);
      document.body.append(panel);
      panel.showModal();
    }, {once:true});
  }
}
