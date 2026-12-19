#!/usr/bin/env bash
# Pocket Grimoire 정적 빌드 스크립트 (GitHub Pages 배포용 docs/ 생성)
# 사용법: export COREPACK_ENABLE_DOWNLOAD_PROMPT=0 && bash bake.sh
set -e
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BASE="/pocket-grimoire"   # ← GitHub Pages 프로젝트 경로 (저장소 이름과 동일해야 함)

echo "▶ 1/7 서버 기동 (HTML/데이터 렌더용)..."
pkill -f "php -S" 2>/dev/null || true; sleep 1
if [ -f router.php ]; then
  (php -S 127.0.0.1:8000 -t public router.php >/tmp/pg.log 2>&1 &)
else
  (php -S 127.0.0.1:8000 -t public public/index.php >/tmp/pg.log 2>&1 &)
fi
sleep 2
curl -s -o /dev/null -w "   index HTTP %{http_code}\n" "http://localhost:8000/ko_KR/"

echo "▶ 2/7 배포용 프론트엔드 빌드 (publicPath=$BASE/build)..."
if DEPLOY_BASE="$BASE" yarn build >/tmp/bake_build.log 2>&1; then
  echo "   빌드 완료"
else
  echo "   ✗ 빌드 실패 — 아래 로그 확인:"; tail -8 /tmp/bake_build.log; exit 1
fi

echo "▶ 3/7 그리모어 HTML 굽기..."
mkdir -p docs
curl -s "http://localhost:8000/ko_KR/" -o docs/index.html
echo "   docs/index.html = $(wc -c < docs/index.html) bytes"

echo "▶ 4/7 데이터 3종 저장..."
mkdir -p docs/data
curl -s "http://localhost:8000/ko_KR/data/characters" -o docs/data/characters.json
curl -s "http://localhost:8000/ko_KR/data/jinx" -o docs/data/jinx.json
curl -s "http://localhost:8000/ko_KR/data/game" -o docs/data/game.json
echo "   아이콘 $(grep -o script.bloodontheclocktower.com docs/data/characters.json | wc -l)개"

echo "▶ 5/7 URLS를 정적 JSON 경로로 교체..."
node -e '
const fs=require("fs"), base=process.argv[1], p="docs/index.html";
let h=fs.readFileSync(p,"utf8");
h=h.replace(/characters:\s*"[^"]*"/, "characters: \"" + base + "/data/characters.json\"");
h=h.replace(/jinxes:\s*"[^"]*"/,     "jinxes: \"" + base + "/data/jinx.json\"");
h=h.replace(/game:\s*"[^"]*"/,       "game: \"" + base + "/data/game.json\"");
h=h.replace(/src="\/build\//g,       "src=\"" + base + "/build/");
h=h.replace(/scriptsBase:\s*"[^"]*"/, "scriptsBase: \"" + base + "/scripts/\"");
fs.writeFileSync(p,h);
console.log("   URLS characters/jinxes/game + /build 이미지 경로 교체 완료");
' "$BASE"
node tools/rewrite-images.js "$BASE"

curl -s "http://localhost:8000/ko_KR/sheet" -o docs/sheet.html
node -e 'const fs=require("fs"),base=process.argv[1],p="docs/sheet.html";let h=fs.readFileSync(p,"utf8");h=h.replace(/src="\/build\//g,"src=\""+base+"/build/");fs.writeFileSync(p,h);console.log("   docs/sheet.html = "+h.length+" bytes");' "$BASE"
node tools/build-sheet-og.js || { echo "❌ 시트 미리보기 페이지 생성 실패"; exit 1; }
# 참가자용 마도서 링크 미리보기: 봇은 스크립트를 안 돌리고 ?play= 도 구분 못 하므로 제목만 바꾼 앱 사본을 둔다.
# 링크는 play.html?play=…(grimoire/export.js). 예전 /?play= 링크도 그대로 열린다.
node -e 'const fs=require("fs");let h=fs.readFileSync("docs/index.html","utf8");const t="메모용 마도서";const a=h.replace(/<title>[^<]*<\/title>/,"<title>"+t+"</title>").replace(/(property="og:title" content=")[^"]*"/,"$1"+t+"\"");if(a===h||!a.includes("og:title\" content=\""+t)){console.error("og:title 교체 실패");process.exit(1);}fs.writeFileSync("docs/play.html",a);console.log("   docs/play.html(메모용 마도서 미리보기) = "+a.length+" bytes");' || { echo "❌ 메모용 마도서 미리보기 페이지 생성 실패"; exit 1; }

echo "▶ 6/7 빌드 자원 + 참가자 페이지 복사 + Jekyll 비활성화..."
rm -rf docs/build && cp -r public/build docs/build
cp public/claim.html docs/claim.html
cp public/whale.html docs/whale.html
# 캐릭터 가이드(공식 위키 번역): 데이터 생성·점검(roles.json·index.json) 후 페이지 + 데이터 복사
node tools/wiki/build-guide-data.js || { echo "❌ 캐릭터 가이드 데이터 점검 실패 — 위 FAIL 항목 확인"; exit 1; }
cp public/guide.html docs/guide.html
rm -rf docs/guide && cp -r public/guide docs/guide
node tools/build-flavors.js
rm -rf docs/scripts && cp -r public/scripts docs/scripts
node tools/build-sheet-search.js || { echo "❌ 시트 검색 색인 생성 실패"; exit 1; }
rm -rf docs/img && cp -r public/img docs/img
touch docs/.nojekyll
echo "   docs/build + claim.html + whale.html 복사 완료"

echo "▶ 7/7 개발용 빌드 복구 (publicPath=/build)..."
if yarn dev >/tmp/bake_devrestore.log 2>&1; then echo "   개발 빌드 복구됨"; else echo "   (복구 실패 — 나중에 'yarn dev' 수동 실행)"; fi

echo ""
echo "✅ 정적 빌드 완료! docs/ 내용:"
ls docs
echo "   (배포 경로 가정: $BASE — 저장소 이름이 'pocket-grimoire'이면 정확)"
