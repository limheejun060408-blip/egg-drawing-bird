# 원고(docx)와 인쇄본(pdf)으로 읽기 화면용 자료를 만든다.
# 쓰는 법: py tools/build_book.py "../마이 북_진짜 최종.docx" "../본문.pdf" "../표지.pdf" book-local
#          (pymupdf와 Pillow가 필요하다: py -m pip install pymupdf pillow)
# 만든 파일은 공개 저장소에 올리지 않는다(.gitignore). 올리는 일은 tools/upload_book.sh가 한다.
# 원고 맨 끝의 연락처(Contact 꼴)와 인쇄본 마지막 연락처 쪽은 빼고 만든다.
#  - out/book.json : 폰에서 다시 흘릴 본문 블록, 각 블록이 인쇄본 몇 쪽(0부터)에서 시작하는지, 차례
#  - out/book.pdf  : 연락처 쪽을 뺀 인쇄본(넓은 화면의 두 쪽 펼침용)
#  - out/img/*.webp: 폰에서 보일 그림
import sys, re, json, zipfile, html, io, os, unicodedata
import pymupdf
from PIL import Image, ImageChops

DOCX, PDF, COVER, OUT = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4]
os.makedirs(os.path.join(OUT, 'img'), exist_ok=True)

z = zipfile.ZipFile(DOCX)
x = z.read('word/document.xml').decode('utf8')
rels = z.read('word/_rels/document.xml.rels').decode('utf8')
rmap = {}
for tag in re.findall(r'<Relationship [^>]*/>', rels):
    i = re.search(r'Id="([^"]+)"', tag).group(1); t = re.search(r'Target="([^"]+)"', tag).group(1)
    rmap[i] = t.split('/')[-1]

def runs_html(p):
    out = []
    for r in re.findall(r'<w:r>.*?</w:r>|<w:r .*?</w:r>', p, flags=re.S):
        rpr = re.search(r'<w:rPr>(.*?)</w:rPr>', r, flags=re.S)
        rpr = rpr.group(1) if rpr else ''
        bold = '<w:b/>' in rpr; ital = '<w:i/>' in rpr
        txt = ''
        for m in re.finditer(r'<w:t[^>]*>([^<]*)</w:t>|<w:br/>|<w:tab/>', r):
            if m.group(0) == '<w:br/>': txt += '\n'
            elif m.group(0) == '<w:tab/>': txt += ' '
            else: txt += html.unescape(m.group(1))
        if not txt: continue
        h = html.escape(txt, quote=False).replace('\n', '<br>')
        if bold: h = '<b>' + h + '</b>'
        if ital: h = '<i>' + h + '</i>'
        out.append(h)
    s = ''.join(out)
    return s.replace('</b><b>', '').replace('</i><i>', '')

def plain(p):
    return html.unescape(''.join(re.findall(r'<w:t[^>]*>([^<]*)</w:t>', p)))

paras = re.findall(r'<w:p[ >].*?</w:p>', x, flags=re.S)
blocks = []
SKIP_IMG = {'bg_navy.png', 'bg_cream.png', 'toc8-L.png', 'toc8-R.png'}
for i, p in enumerate(paras):
    st = re.search(r'<w:pStyle w:val="([^"]+)"', p); st = st.group(1) if st else 'BodyText'
    if st == 'Contact': continue                     # 연락처는 싣지 않는다
    imgs = [rmap.get(r, r) for r in re.findall(r'r:embed="([^"]+)"', p)]
    imgs = [m for m in imgs if m not in SKIP_IMG]
    t = plain(p).strip()
    if st in ('ImagePage', 'Figure') or (imgs and not t):
        for m in imgs: blocks.append({'t': 'img' if st == 'ImagePage' else 'fig', 'src': m})
        continue
    if not t: continue
    kind = {'BodyText': 'p', 'Core': 'core', 'ChapterTitle': 'ch', 'JangLabel': 'jl', 'JangTitle': 'jt',
            'PartLabel': 'pl', 'PartTitle': 'pt', 'SectionTitle': 'sec', 'Epigraph': 'epi', 'Dict': 'dict'}.get(st)
    if not kind: raise SystemExit('모르는 꼴: ' + st)
    blocks.append({'t': kind, 'h': runs_html(p), 'x': t})

# 장·부 머리는 번호와 이름을 한 블록으로
merged = []
for b in blocks:
    if b['t'] in ('jt', 'pt') and merged and merged[-1]['t'] == ('jl' if b['t'] == 'jt' else 'pl'):
        lab = merged.pop()
        merged.append({'t': 'jang' if b['t'] == 'jt' else 'part', 'label': lab['x'], 'h': b['h'], 'x': b['x']})
    else:
        merged.append(b)
blocks = merged
# 제사의 여러 줄은 한 블록으로
merged = []
for b in blocks:
    if b['t'] == 'epi' and merged and merged[-1]['t'] == 'epi':
        merged[-1]['h'] += '<br>' + b['h']; merged[-1]['x'] += '\n' + b['x']
    else: merged.append(b)
blocks = merged

# ── 인쇄본 쪽과 맞추기 ──
doc = pymupdf.open(PDF)
NP = doc.page_count
last_text = doc[NP - 1].get_text()
assert '@' in last_text and len(last_text.strip()) < 80, '마지막 쪽이 연락처 쪽이 아닙니다'
N = NP - 1                                          # 연락처 쪽을 뺀 쪽 수

def norm(s): return re.sub(r'\s+', '', unicodedata.normalize('NFC', s)).replace('­', '')
ptext = [norm(doc[i].get_text()) for i in range(N)]
pimgs = []
for i in range(N):
    info = doc[i].get_image_info()
    pimgs.append([(m['width'], m['height']) for m in info if m['width'] > 32])   # 16px 바탕색 판은 뺀다

ptr = 0
for b in blocks:
    if b['t'] in ('img', 'fig'):
        start = ptr + 1 if b['t'] == 'img' else ptr
        for j in range(start, N):
            if pimgs[j] and (b['t'] == 'fig' or not ptext[j]):
                b['pg'] = j; ptr = j; break
        else: raise SystemExit('그림 쪽을 못 찾음 ' + b['src'])
        continue
    key = norm(b['x'])[:14]
    for j in range(ptr, min(N, ptr + 6)):
        if key in ptext[j]:
            b['pg'] = j; ptr = j; break
    else:
        # 쪽을 넘겨 갈라진 첫머리: 앞 조각으로 찾는다
        key = norm(b['x'])[:6]
        for j in range(ptr, min(N, ptr + 6)):
            if key in ptext[j]: b['pg'] = j; ptr = j; break
        else: raise SystemExit('쪽을 못 찾음: ' + b['x'][:30])

# 차례
toc = []
for k, b in enumerate(blocks):
    if b['t'] in ('sec', 'part', 'jang', 'ch'):
        lvl = {'part': 0, 'sec': 0, 'jang': 1, 'ch': 2}[b['t']]
        label = (b['label'] + ' ' if b['t'] in ('part', 'jang') else '') + b['x']
        toc.append({'b': k, 'pg': b['pg'], 'lv': lvl, 'x': label})

# ── 그림 ──
for b in blocks:
    if b['t'] not in ('img', 'fig'): continue
    src = b['src']; name = os.path.splitext(src)[0] + '.webp'
    im = Image.open(io.BytesIO(z.read('word/media/' + src))).convert('RGB')
    w = 1000 if b['t'] == 'img' else 760
    im = im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
    # 흰 바탕만 화면의 종이색으로 바꾼다(하늘색·빨강은 그대로)
    cr, cg, cb = im.split(); low = ImageChops.darker(ImageChops.darker(cr, cg), cb)
    mask = low.point(lambda v: 0 if v < 222 else min(255, (v - 222) * 255 // 30))
    im = Image.composite(Image.new('RGB', im.size, (250, 245, 225)), im, mask)
    im.save(os.path.join(OUT, 'img', name), 'WEBP', quality=82, method=6)
    b['src'] = name; b['w'] = im.width; b['ht'] = im.height

# ── 표지: 인쇄용 표지는 뒷표지·책등·앞표지가 한 장이다. 앞표지 그림의 테두리(재단선)를 찾아
#    본문 쪽과 같은 여백을 두고 앞표지와 뒷표지를 잘라 낸다 ──
cv = pymupdf.open(COVER)[0]
art = max(cv.get_image_info(), key=lambda m: (m['bbox'][2] - m['bbox'][0]) * (m['bbox'][3] - m['bbox'][1]))['bbox']
fl, ft, fr, fb = art
bleed = max(0, (doc[0].rect.width - (fr - fl)) / 2)
mid = cv.rect.width / 2                                  # 책등 가운데
clips = {'front': pymupdf.Rect(fl - bleed, ft - bleed, fr + bleed, fb + bleed),
         'back': pymupdf.Rect(2 * mid - fr - bleed, ft - bleed, 2 * mid - fl + bleed, fb + bleed)}
cover = {}
for side, clip in clips.items():
    dpi = round(1400 / (clip.width / 72))
    pix = cv.get_pixmap(clip=clip, dpi=dpi)
    im = Image.frombytes('RGB', (pix.width, pix.height), pix.samples)
    name = 'cover-' + side + '.webp'
    im.save(os.path.join(OUT, 'img', name), 'WEBP', quality=88, method=6)
    cover[side] = {'src': name, 'w': im.width, 'ht': im.height}
blocks.insert(0, {'t': 'cover', 'pg': 0, **cover['front']})
blocks.append({'t': 'back', 'pg': N - 1, **cover['back']})
for t in toc: t['b'] += 1

for b in blocks: b.pop('x', None)

chars = sum(len(re.sub(r'<[^>]+>', '', b.get('h', ''))) for b in blocks)
# 쪽마다 글자 수(머무는 시간을 가늠하는 데 쓴다)
pc = [len(ptext[i]) for i in range(N)]
book = {'v': 1, 'title': '알을 그리는 새', 'pages': N, 'pc': pc, 'cover': cover, 'blocks': blocks, 'toc': toc}
json.dump(book, open(os.path.join(OUT, 'book.json'), 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))

# ── 인쇄본: 연락처 쪽을 빼고, 그림을 화면에 알맞게 줄인다 ──
doc.select(list(range(N)))
done = set()
for i in range(N):                                   # 그림은 모든 쪽이 함께 쓰므로 한 번씩만 줄인다
    for im in doc.get_page_images(i):
        xref, w = im[0], im[2]
        if xref in done: continue
        done.add(xref)
        if w <= 1200: continue
        pil = Image.open(io.BytesIO(doc.extract_image(xref)['image'])).convert('RGB')
        nw = 1150                                        # 쪽 너비 기준 약 200dpi
        pil = pil.resize((nw, round(pil.height * nw / pil.width)), Image.LANCZOS)
        buf = io.BytesIO(); pil.save(buf, 'JPEG', quality=80, optimize=True, progressive=True)
        doc.update_stream(xref, buf.getvalue(), compress=False)
        for k, v in (('Filter', '/DCTDecode'), ('DecodeParms', 'null'), ('Width', str(pil.width)), ('Height', str(pil.height)),
                     ('BitsPerComponent', '8'), ('ColorSpace', '/DeviceRGB')):
            doc.xref_set_key(xref, k, v)
doc.save(os.path.join(OUT, 'book.pdf'), garbage=4, deflate=True, clean=True)
chk = pymupdf.open(os.path.join(OUT, 'book.pdf'))
assert chk.page_count == N and '@' not in chk[N - 1].get_text()

print('blocks', len(blocks), 'chars', chars, 'pages', N, 'toc', len(toc))
print('pdf', os.path.getsize(os.path.join(OUT, 'book.pdf')) // 1024, 'KB', 'json', os.path.getsize(os.path.join(OUT, 'book.json')) // 1024, 'KB')
print('img', sum(os.path.getsize(os.path.join(OUT, 'img', f)) for f in os.listdir(os.path.join(OUT, 'img'))) // 1024, 'KB')
