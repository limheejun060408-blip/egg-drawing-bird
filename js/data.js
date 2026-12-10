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
  Al.BOOK = { title: '알을 그리는 새', pages: 219 };   /* 쪽 수는 인쇄본에서 연락처 쪽을 뺀 것. 책 화면은 책 자료에 적힌 값을 쓴다 */

  /* 초대장을 쓸 권한이 열리는 자리: 1부(들숨)의 마지막 쪽(인쇄본 쪽 번호 75, 0부터 센다)까지 모두 읽었을 때.
     서버(al.part1_last, create_invite)도 같은 값으로 막는다 */
  Al.PART1_LAST = 75;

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

  /* 책의 프레임: 지은이가 책에서 쓴 프레임. 이름과 쓰임은 지은이가 정리한 그대로 둔다.
     id는 데이터베이스(al.frame_ids)와 같아야 한다. 프레임을 더하거나 빼면 schema.sql도 함께 고친다.
     at: 책에서 이 프레임을 다룬 자리(차례의 제목) */
  Al.FRAMES = [
    { id: 'window', where: '1부 1장 · 보다', name: '창문과 화면',
      use: '내가 본 것이 그것 안에 들어 있는지, 보는 자리에서 생겼는지 가른다. ‘다들 그렇게 본다’를 ‘원래 그렇다’로 넘겨짚지 않고, 그 ‘다들’ 안에 눈이 몇 개 있었는지 센다.',
      at: ['우리는 있는 그대로의 세상을 보지 않는다', '같이 본다고, 원래 그런 것은 아니다', '두 이름을 떼어 놓는다', '‘객관’ 안에 뜻이 하나 더 살고 있다', '우리는 가장 편협한 순간에 ‘객관’을 꺼내 든다'] },
    { id: 'meaning', where: '1부 2장 · 부르다', name: '뜻과 쓰임',
      use: '말의 뜻이 말 안에 들어 있는지, 우리가 써 오면서 생겼는지 가른다. 같은 말을 쓰는 사람도 저마다 다른 자리에서 쓰고 있음을 본다.',
      at: ['이름은 그 안에 들어 있지 않았다', '우리는 언어의 뜻이 아니라, 언어의 쓰임을 배웠다', '뜻풀이로 배우는 것은 쓰임이 촘촘해진 뒤다', '사전은 단어를 단어로 설명하며 맴돈다', '매일 n개의 언어를 번역하는 사람들'] },
    { id: 'distance', where: '1부 3장 · 가르다', name: '벽과 거리',
      use: '나와 나 아닌 것을 안과 밖으로 나누지 않고 가깝고 먼 거리로 본다. ‘나는 이런 사람이다’도 지난 장면들을 보고 내린 짐작으로 읽는다.',
      at: ['‘나의’ 것들 속에 나는 없다', '벽은 없고 거리만 있다', '‘나’는 견줄 때 꺼내는 말이다', '보는 자를 본 적은 없다', '가장 크게 가른 자리'] },
    { id: 'purpose', where: '2부 4장 · 긋다', name: '목적과 한계',
      use: '한계를 모자란 능력으로 읽지 않고 쥐고 있는 목적과 어긋난 자리로 읽는다. 그 선을 그대로 둘지 다시 그을지 알고 정한다.',
      at: ['체는 물을 담지 못한다', '한계는 그어진 선을 비춘다', '다르게 그으면 다른 내가 있다'] },
    { id: 'dimension', where: '2부 4장 · 긋다', name: '차원적 사고 프레임워크',
      use: '지금 내 생각이 몇 차원에 있는지 이름으로 부르고, 한계에 부딪히기 전에 한 차원 위로 일어선다.',
      at: ['생각이 선 자리에도 이름이 필요하다', '방 하나를 일곱 번 고른다', '지나온 길에도 같은 이름이 붙는다', '프레임워크는 들고 다닐 때만 뜻이 생긴다', '프레임워크는 내가 그은 첫 선이다'] },
    { id: 'words', where: '2부 5장 · 짓다', name: '말이 짓는 생각',
      use: '말이 무엇을 어느 칸에 넣었는지, 그 칸에 어떤 선이 미리 그어져 있는지 본다. 이름을 붙여 떼어 놓고, 새 이름으로 선을 다시 긋는다.',
      at: ['부르는 대로 보인다', '떨어져 있어서 건넨다', '떨어뜨려야 쥘 수 있다', '이름에는 물음이 딸려 온다', '말에는 선이 그어져 있다', '한번 쥔 말은 놓을 수 없다', '새 이름은 선을 다시 긋는다'] },
    { id: 'price', where: '2부 5장 · 짓다', name: '무엇과 얼마',
      use: '‘무엇’을 ‘얼마’로 부를 때 내려놓은 차이를 본다. 숫자가 사람을 한 줄에 세우고, 끝없는 눈금을 만들고, 장터의 셈을 사람 사이로 옮겨 오는 것을 읽는다.',
      at: ['숫자는 ‘같다’를 들여왔다', '1차원, ‘무엇’이 ‘얼마’가 된다', '2차원과 3차원, 등수는 사람 안에 있지 않다', '4차원, 끝이 없는 눈금', '5차원, 셈이 사람 사이로 옮겨 간다'] },
    { id: 'waypoint', where: '2부 6장 · 읽다', name: '경유지',
      use: '힘을 많이 쥔 자리보다 모두가 거쳐 가는 자리를 찾고, 거기 놓인 말과 눈금을 누가 지었는지 본다.',
      at: ['6차원, 힘은 경유지에 고인다', '6차원, 말에는 지은 쪽이 있다', '말하는 것이 둘이 되었다', '말하는 기계는 내 선 안쪽에 있다'] },
    { id: 'mass', where: '2부 6장 · 읽다', name: '질량과 궤도',
      use: '많이 쓰여 무거워진 말이 생각의 길을 휘는 것을 본다. 그 무게가 바뀔 때 무엇이 먼저 밀려나는지 읽는다.',
      at: ['무거운 말은 길을 휜다', '말의 질량에는 멈출 자리가 없다', '질량이 바뀌면 길이 바뀐다', '한 칸 속에는 다시 속이 있다', '시험으로는 ‘땄느냐’밖에 물을 수 없다', '칸을 아무리 잘게 나눠도 사이가 남는다', '사이에 남는 것은 만나야 읽힌다'] }
  ];

  /* 시연용 프레임 기록(지어낸 것). [사람, 프레임, 감상과 같은 꼴] */
  Al.DEMO_USES = [
    ['haram', 'window', { kind: T, open: true, text: '회의에서 누가 ‘객관적으로’라고 말할 때마다, 그 말 뒤에 눈이 몇 개 있었는지 세어 봤습니다. 대개 하나였습니다.' }],
    ['haram', 'purpose', { kind: T, open: true, text: '달리기 기록이 늘지 않아 힘들었는데, 기록을 위해 달린 적이 없다는 걸 알고 나서 그 숫자를 내려놓았습니다.' }],
    ['yuna', 'meaning', { kind: T, open: true, text: '동생이 말하는 ‘조금 늦어’와 제가 말하는 ‘조금’이 삼십 분 차이였습니다. 이제는 몇 분인지 묻습니다.' }],
    ['jian', 'dimension', { kind: L, open: true, text: '수업에서 방 고르기를 그대로 해 본 기록', url: '#' }],
    ['seoa', 'distance', { kind: T, open: true, text: '이사하면서 버린 것과 끝까지 챙긴 것을 나눠 보니, 나와 가까운 것이 몸보다 넓었습니다.' }],
    ['bomi', 'price', { kind: T, open: false, text: '' }],
    ['yunseul', 'mass', { kind: T, open: true, text: '시험 범위 밖이라는 말에 펜을 내려놓던 교실을 떠올리며, 제 수업이 어떤 말 둘레를 돌고 있는지 적어 보았습니다.' }]
  ];
})();
