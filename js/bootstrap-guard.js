(function(){
  // タイトル画面から先へ進めなくなるのを防ぐ保険。index.html では、ゲームの
  // スクリプトより前（diagnostics.js の直後）に読み込む。
  let titleForceClosed = false;
  function titleShown(){
    return !!document.body && document.body.classList.contains('title-mode');
  }
  function forceCloseTitle(){
    if (titleForceClosed) return;
    titleForceClosed = true;
    // init.js が読めていれば、通常のタイトル明けと同じ処理（保存停止の案内・序章）を通す。
    try{
      if (typeof window.enterGameFromTitle === 'function'){ window.enterGameFromTitle(); return; }
    }catch(error){ console.error('enterGameFromTitle failed in bootstrap guard:', error); }
    try{
      document.body.classList.remove('title-mode');
      const screen = document.getElementById('titleScreen');
      if (screen) screen.remove();
      if (typeof show === 'function') show('home');
    }catch(_e){ /* ここで失敗しても他に打てる手はないので握りつぶす */ }
  }
  // タイトルが操作できる状態（init.js の initTitleScreen 済み）なら介入しない。
  function closeIfTitleBroken(){
    if (titleShown() && window.__mbTitleReady !== true) forceCloseTitle();
  }
  // 拡張機能など、このサイト以外のスクリプトのエラーでは介入しない。
  function fromThisSite(event){
    if (!event || !event.filename) return false;
    try{ return new URL(event.filename, location.href).origin === location.origin; }
    catch(_e){ return false; }
  }
  window.addEventListener('error', function(event){
    if (window.__mbTitleReady === true || !fromThisSite(event)) return;
    // 読み込み途中のエラーは、すべてのスクリプトの実行後（DOMContentLoaded）に判定する。
    if (document.readyState !== 'loading') closeIfTitleBroken();
  });
  window.addEventListener('DOMContentLoaded', function(){
    setTimeout(closeIfTitleBroken, 0);
  });
})();
