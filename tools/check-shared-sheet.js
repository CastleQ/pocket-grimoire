// assets/js/utils/shared-sheet.js 점검. 실행: node tools/check-shared-sheet.js
const assert = require("assert");
const fs = require("fs");
const path = require("path");

global.__webpack_public_path__ = "/build/";

const source = fs.readFileSync(path.join(__dirname, "../assets/js/utils/shared-sheet.js"), "utf8");

import("data:text/javascript," + encodeURIComponent(source)).then(({ getSharedSheetFile, applyFreshSheet }) => {

    assert.strictEqual(getSharedSheetFile({ sheet: "a-1.json" }, "b"), "a-1.json");
    assert.strictEqual(getSharedSheetFile({ sheet: "" }, "b"), "", "직접 올린 시트");
    assert.strictEqual(getSharedSheetFile({}, "b"), "b.json", "옛 링크");
    assert.strictEqual(getSharedSheetFile({}, ""), "", "시트를 못 찾은 옛 링크");
    assert.strictEqual(getSharedSheetFile({ sheet: "../data/x.json" }, ""), "", "폴더 밖 주소");

    const official = [{ id: "imp", name: "새 임프", ability: "새" }];
    const payload = {
        name: "옛 이름",
        meta: { firstNight: ["a1"] },
        includeFabled: true,
        characters: [{ id: "a1", ability: "옛", image: "기본.webp" }, { id: "imp", name: "옛 임프", ability: "옛" }]
    };
    const meta = { id: "_meta", name: "새 이름", firstNight: ["b1"] };
    const json = [meta, "imp", { id: "a_1", ability: "새 능력", team: "minion" }];

    const fresh = applyFreshSheet(payload, official, json);
    assert.strictEqual(fresh.name, "새 이름");
    assert.deepStrictEqual(fresh.meta.firstNight, ["b1"]);
    assert.strictEqual(fresh.includeFabled, true, "링크 만든 사람의 설정은 그대로");
    assert.deepStrictEqual(fresh.characters, [official[0], { id: "a_1", ability: "새 능력", team: "minion", image: "/build/img/icons/minion.webp" }]);

    const added = json.concat({ id: "c", ability: "추가" });
    const ids = (sheet) => sheet.characters.map(({ id }) => id);
    const marked = { ...payload, sheet: "x.json" };
    assert.deepStrictEqual(ids(applyFreshSheet(marked, official, added)), ["imp", "a_1", "c"], "캐릭터 추가");
    assert.deepStrictEqual(ids(applyFreshSheet(marked, official, [meta, "imp"])), ["imp"], "캐릭터 삭제");
    assert.deepStrictEqual(ids(applyFreshSheet(marked, official, [meta, "imp", { id: "z9", ability: "새" }])), ["imp", "z9"], "id 변경");
    assert.deepStrictEqual(ids(applyFreshSheet(marked, null, json.concat("monk"))), ["a1", "imp"], "새 공식 캐릭터 자료를 못 받음");

    const other = applyFreshSheet(payload, official, added);
    assert.strictEqual(other.name, "옛 이름", "sheet 칸 없는 옛 링크는 구성이 다르면 저장본");
    assert.strictEqual(other.characters[0].ability, "옛");
    assert.strictEqual(other.characters[1].name, "새 임프", "공식 캐릭터는 언제나 최신");

    assert.deepStrictEqual(applyFreshSheet(payload, null, null), payload, "아무것도 못 받음");
    assert.strictEqual(applyFreshSheet(payload, null, json).characters[0].name, "옛 임프", "공식 자료만 못 받음");

    console.log("OK");

}).catch((error) => {
    console.error(error);
    process.exit(1);
});
