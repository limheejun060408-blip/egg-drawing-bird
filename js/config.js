/* 알을 그리는 새 · 연결 설정
   Supabase 주소와 공개 키(publishable key)를 적으면 실제 기록을 쓴다.
   공개 키는 브라우저에 드러나도 되는 키다. 데이터는 초대 열쇠가 있어야만 열리는 함수로만 다룬다.
   비워 두거나 주소 끝에 ?demo를 붙이면 시연용 우주가 열린다. */
window.Al = window.Al || {};
window.Al.CONFIG = {
  supabaseUrl: 'https://jaywiesakfhgxlqmahoi.supabase.co',
  supabaseKey: 'sb_publishable_rdARplQpWYTRhLfQpe35pA_jqtMhNgi'
};
