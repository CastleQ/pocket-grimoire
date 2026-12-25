// assets/js/utils/saved-sheet.js 점검. 실행: node tools/check-saved-sheet.js
const assert = require("assert");
const fs = require("fs");
const path = require("path");

const source = fs.readFileSync(path.join(__dirname, "../assets/js/utils/saved-sheet.js"), "utf8");

import("data:text/javascript," + encodeURIComponent(source)).then(({ getSavedSheetFile, canRefreshSheet }) => {

    const list = [{ id: "ko_KR_a", reminders: ["1", "2"] }, { id: "b" }];
    const json = [{ id: "_meta", name: "N" }].concat(list);
    const data = (characters, tokens = [], bluffs = {}) => ({
        characters: { name: "N", characters: list, ...characters }, tokens, bluffs,
        inputs: { "#select-edition-form input[name=\"edition\"]": "sheet:x.json" }
    });

    assert.strictEqual(getSavedSheetFile(data({ sheet: "y.json" })), "y.json");
    assert.strictEqual(getSavedSheetFile(data({ sheet: "" })), "", "직접 올린 시트");
    assert.strictEqual(getSavedSheetFile(data()), "x.json", "옛 저장본");
    assert.strictEqual(getSavedSheetFile({ characters: {}, inputs: {} }), "", "빈 저장본");

    assert(canRefreshSheet(data({}, [{ id: "kokra" }, { id: "kokra:1" }, { id: "imp" }]), json));
    assert(!canRefreshSheet(data({ name: "다른 시트" }), json), "옛 저장본인데 이름이 다름");
    assert(canRefreshSheet(data({ name: "옛 이름", sheet: "x.json" }), json), "시트 이름이 바뀜");

    const fewer = [json[0], { id: "ko_KR_a", reminders: ["1"] }];
    assert(!canRefreshSheet(data({}, [{ id: "kokra:1" }]), fewer), "알림 토큰 수가 바뀜");
    assert(canRefreshSheet(data({}, [{ id: "kokra" }]), fewer));
    assert(!canRefreshSheet(data({}, [{ id: "b" }]), fewer), "놓인 캐릭터가 사라짐");
    assert(!canRefreshSheet(data({}, [], { index: 0, groups: [{ set: ["b"] }] }), fewer), "속임수 캐릭터가 사라짐");
    assert(canRefreshSheet(data(), fewer), "안 쓰는 캐릭터는 사라져도 됨");

    console.log("OK");

}).catch((error) => {
    console.error(error);
    process.exit(1);
});
