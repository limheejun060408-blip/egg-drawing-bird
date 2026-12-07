/* 알을 그리는 새 · 시연용 데이터
   여기 적힌 이름과 감상은 모두 지어낸 것이다. 실제 독자 데이터가 생기면 이 파일이 저장소 조회로 바뀐다. */
(function () {
  'use strict';
  var Al = (window.Al = window.Al || {});

  /* 씨앗이 같으면 늘 같은 수열을 내는 난수 */
  Al.rng = function (seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  /* 관계는 항상 보내는 사람 기준이다: "이 사람은 나의 ○○" */
  Al.RELS = {
    family: { label: '가족', look: '붉은 바위 행성' },
    friend: { label: '친구', look: '바다와 구름의 행성' },
    teacher: { label: '스승', look: '금빛 줄무늬 행성' },
    student: { label: '제자', look: '옅은 청록의 얼음 행성' }
  };
  Al.REL_ORDER = ['family', 'friend', 'teacher', 'student'];

  Al.AUTHOR = { id: 'author', name: '임희준', mapName: '알' };
  Al.BOOK = { title: '알을 그리는 새' };

  /* 초대장을 쓸 권한이 열리는 분량: 1부(들숨)의 마지막 쪽(인쇄본 75쪽)까지. (75 + 1) / 219 = 0.3470…
     서버(create_invite)도 같은 값으로 막는다. 소수 반올림에 걸리지 않게 조금 아래로 둔다 */
  Al.INVITE_AT = 0.347;

  /* [id, 이름, 건넨 사람, 관계, 읽은 분량(0~1), 감상] */
  var T = 'text', L = 'link';
  var rows = [
    ['haram', '하람', 'author', 'friend', 1, { kind: T, open: true, text: '선풍기를 끄고 한참 앉아 있었습니다. 조용한 줄 알았던 방이 생각보다 시끄러웠습니다.' }],
    ['doyun', '도윤', 'haram', 'student', 0.64],
    ['sea', '세아', 'doyun', 'friend', 0.2],
    ['yunseul', '윤슬', 'haram', 'teacher', 1, { kind: L, open: true, text: '「알을 그리는 새」를 읽고', url: '#' }],
    ['gaon', '가온', 'yunseul', 'student', 0.8],
    ['hangyeol', '한결', 'yunseul', 'student', 0.35],
    ['haesol', '해솔', 'yunseul', 'family', 0.52],

    ['seoa', '서아', 'author', 'family', 1, { kind: T, open: true, text: '네가 그은 선 바깥에서 읽었다. 3장에서 두 번 갸웃했고, 그 자리를 따로 적어 보낸다.' }],
    ['jiho', '지호', 'seoa', 'family', 0.55],
    ['dain', '다인', 'jiho', 'friend', 0.1],
    ['yuna', '유나', 'seoa', 'friend', 0.9, { kind: T, open: true, text: '빨간 공룡 인형 이야기를 동생에게 그대로 들려줬습니다.' }],
    ['sion', '시온', 'yuna', 'friend', 0.45],
    ['yerin', '예린', 'yuna', 'family', 0.7],
    ['geonu', '건우', 'yerin', 'friend', 0.05],
    ['ruda', '루다', 'yerin', 'friend', 0.33],

    ['eunu', '은우', 'author', 'teacher', 0.75],
    ['soyul', '소율', 'eunu', 'student', 0.3],
    ['eunchae', '은채', 'eunu', 'student', 0.6],

    ['minjae', '민재', 'author', 'friend', 0.5],
    ['chaewon', '채원', 'minjae', 'friend', 0.15],

    ['junseo', '준서', 'author', 'teacher', 1, { kind: T, open: false, text: '' }],
    ['naeun', '나은', 'junseo', 'friend', 0.6],
    ['taeo', '태오', 'naeun', 'student', 0.25],
    ['sua', '수아', 'naeun', 'family', 0],
    ['hyeonu', '현우', 'junseo', 'student', 0.4],
    ['jian', '지안', 'junseo', 'teacher', 0.95, { kind: T, open: true, text: '말이 몸에서 시작된다는 대목을 수업에서 써 보려고 합니다.' }],
    ['jaeha', '재하', 'jian', 'student', 0.48],
    ['danbi', '단비', 'jian', 'student', 0.72],

    ['roun', '로운', 'author', 'student', 0.3],

    ['ideun', '이든', 'author', 'friend', 0.85],
    ['bomi', '보미', 'ideun', 'family', 1, { kind: L, open: true, text: '갸웃한 자리 세 군데', url: '#' }],
    ['jeongu', '정우', 'bomi', 'friend', 0.5],
    ['arin', '아린', 'jeongu', 'friend', 0.1],
    ['seonu', '선우', 'bomi', 'student', 0.2],
    ['mireu', '미르', 'ideun', 'friend', 0.05],
    ['ujin', '우진', 'ideun', 'family', 0.66],
    ['saebom', '새봄', 'ujin', 'family', 0.4],

    ['daon', '다온', 'author', 'family', 0.12],
    ['juwon', '주원', 'author', 'friend', 0.58],
    ['raon', '라온', 'juwon', 'friend', 0.22]
  ];

  Al.people = rows.map(function (r) {
    return { id: r[0], name: r[1], parent: r[2], rel: r[3], progress: r[4], review: r[5] || null };
  });

  /* 시연에서 이 화면을 보는 사람은 '하람'에게서 '친구'로 초대받았다 */
  Al.DEMO = { inviter: 'haram', rel: 'friend', name: '서윤' };
})();
