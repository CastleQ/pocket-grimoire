// 시나리오 선택 창 검색용 색인을 만든다 → docs/scripts/search-index.json
// { "<manifest 파일 이름 또는 공식 tb·bmr·snv>": "시트 이름 제작자 캐릭터 이름들…" }
// 시트 JSON 에 든 정보(이름·제작자·캐릭터 이름)만 담는다. 손으로 고른 키워드는 manifest 의 keywords.
// bake.sh 가 docs/data/characters.json(캐릭터 한글 이름)과 docs/scripts 복사가 끝난 뒤 실행한다.
const fs = require("fs");

const characters = JSON.parse(fs.readFileSync("docs/data/characters.json", "utf8"));
const nameOf = {};
characters.forEach((role) => { nameOf[key(role.id)] = role.name; });

function key(id) {
    return String(id || "").toLowerCase().replace(/[_-]/g, "");
}

const index = {};

["tb", "bmr", "snv"].forEach((edition) => {
    index[edition] = characters.filter((role) => role.edition === edition).map((role) => role.name).join(" ");
});

const manifest = JSON.parse(fs.readFileSync("docs/scripts/manifest.json", "utf8"));
const files = Object.values(manifest).flat().map((sheet) => sheet.file)
    .concat(["garden-of-sin.json", "graveyard.json", "midnight-manor.json"]); // 미출시 공식 시트(OFFICIAL_SHEETS)

files.forEach((file) => {

    const sheet = JSON.parse(fs.readFileSync("docs/scripts/" + file, "utf8"));
    const words = [];

    sheet.forEach((entry) => {

        const id = typeof entry === "string" ? entry : entry.id;

        if (id === "_meta") {
            words.push(entry.name, entry.author);
            return;
        }

        // 앱처럼 공식 캐릭터는 정발 이름을 먼저 쓴다.
        words.push(nameOf[key(id)] || (typeof entry === "object" && entry.name) || "");

    });

    index[file] = words.filter(Boolean).join(" ");

});

fs.writeFileSync("docs/scripts/search-index.json", JSON.stringify(index));
console.log("   시트 검색 색인 " + Object.keys(index).length + "종");
