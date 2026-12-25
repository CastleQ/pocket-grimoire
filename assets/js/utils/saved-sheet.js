// 저장된 마도서의 내장 시트를 최신 문구로 갱신하기 위한 판단 모음(processes/store.js).
// 점검: node tools/check-saved-sheet.js

const normalise = (id) => String(id).replace(/[-_]/g, "").toLowerCase();

const countReminders = ({ reminders, remindersGlobal }) => (
    (reminders || []).length + (remindersGlobal || []).length
);

/**
 * 저장된 시트의 내장 시트 파일 이름. 내장 시트가 아니면 빈 문자열.
 * sheet 칸이 생기기 전(2026-12-25)의 저장본은 마지막으로 고른 시나리오 라디오 값으로 짐작한다.
 */
export function getSavedSheetFile({ characters, inputs }) {

    if (!characters?.characters?.length) {
        return "";
    }

    if (typeof characters.sheet === "string") {
        return characters.sheet;
    }

    const edition = String(inputs?.["#select-edition-form input[name=\"edition\"]"] || "");

    return edition.startsWith("sheet:") ? edition.slice("sheet:".length) : "";

}

/**
 * 최신 시트로 바꿔도 되는지. 짐작한 저장본은 시트 이름까지 같아야 하고(직접 올린 시트 보호),
 * 판·속임수에 놓인 캐릭터나 알림 토큰이 사라지거나 어긋나면 바꾸지 않는다.
 */
export function canRefreshSheet({ characters, tokens, bluffs }, json) {

    const meta = json.find(({ id }) => id === "_meta");

    if (typeof characters.sheet !== "string" && characters.name !== meta?.name) {
        return false;
    }

    const toMap = (list) => new Map(
        list.filter((item) => item?.id).map((item) => [normalise(item.id), item])
    );
    const saved = toMap(characters.characters);
    const fresh = toMap(json);
    const bluffIds = bluffs?.groups
        ? bluffs.groups.flatMap(({ set }) => set)
        : Object.values(bluffs || {});

    return tokens.map(({ id }) => id).concat(bluffIds).filter(Boolean).every((id) => {

        const [characterId, reminderIndex] = normalise(id).split(":");
        const before = saved.get(characterId);
        const after = fresh.get(characterId);

        // 저장된 시트의 홈브류가 아니면(공식 캐릭터·기본 알림) 갱신과 무관하다.
        return !before || Boolean(after && (
            reminderIndex === undefined
            || countReminders(before) === countReminders(after)
        ));

    });

}
