// 이미 퍼진 공유 링크(시트·참가자용 마도서)도 최신 시트 내용으로 보여 주기 위한 모음.
// 링크에는 만들 때의 시트가 통째로 저장돼 있으므로, 열 때 배포본의 최신 시트로 바꿔 끼운다.
// 점검: node tools/check-shared-sheet.js

const WAIT = 3000;

const normalise = (id) => String(id).replace(/[-_]/g, "").toLowerCase();

const toMap = (list) => new Map(
    (list || []).filter((item) => item?.id).map((item) => [normalise(item.id), item])
);

/**
 * 저장된 시트의 내장 시트 파일 이름. 직접 올린 시트면 빈 문자열.
 * sheet 칸이 없는 옛 링크(2026-12-28 전)는 key(주소 sheet-<키>.html 또는 시트 이름으로 찾은 키)를 쓴다.
 */
export function getSharedSheetFile(payload, key) {

    const file = typeof payload.sheet === "string" ? payload.sheet : `${key}.json`;

    // 링크 내용은 누구나 만들 수 있으므로 시트 폴더 안의 파일 이름만 통과시킨다.
    return /^[a-z0-9-]+\.json$/.test(file) ? file : "";

}

/**
 * 최신 자료로 바꾼 시트를 돌려준다. 공식 캐릭터는 official(characters.json)로,
 * 나머지와 _meta 는 json(내장 시트)으로 바꾼다. 캐릭터 구성이 다르면 json 은 쓰지 않는다.
 */
export function applyFreshSheet(payload, official, json) {

    const saved = toMap(payload.characters);
    const officials = toMap(official);
    const entries = (Array.isArray(json) ? json : [])
        .map((item) => (typeof item === "string" ? { id: item } : item));
    const meta = entries.find(({ id }) => id === "_meta");
    const fresh = toMap(entries.filter((item) => item !== meta));
    const isSame = Boolean(meta)
        && fresh.size === saved.size
        && [...fresh.keys()].every((id) => saved.has(id));

    // 최신본에 능력 글이 있으면 최신본을, 없으면(공식 자료를 못 받은 공식 캐릭터) 저장본을 쓴다.
    // 그림이 없는 캐릭터는 앱이 넣어 둔 유형 기본 그림을 그대로 쓴다.
    const freshen = (id, item) => (
        item.ability
        ? { ...item, image: item.image?.length ? item.image : saved.get(id).image }
        : saved.get(id)
    );
    const characters = [...(isSame ? fresh : saved)].map(([id, item]) => (
        officials.get(id) || (isSame ? freshen(id, item) : item)
    ));

    return isSame
        ? { ...payload, name: meta.name, meta, characters }
        : { ...payload, characters };

}

const getJSON = (path) => fetch(new URL(path, window.location.href).href, { cache: "no-cache" })
    .then((response) => (response.ok ? response.json() : null))
    .catch(() => null);

/**
 * 공유 링크에서 받은 시트를 최신 내용으로 바꾼다. 못 받거나 3초가 넘으면 저장된 그대로 돌려준다.
 *
 * @param {Object} payload
 *        장부에서 받은 시트.
 * @param {String|Promise<String>} key
 *        옛 링크용 시트 키. 모르면 빈 문자열.
 */
export function refreshSharedSheet(payload, key) {

    return Promise.race([
        Promise.resolve(key).then((sheetKey) => {

            const sheet = getSharedSheetFile(payload, sheetKey);

            return getJSON("data/characters.json").then((official) => {

                const officials = toMap(official);
                const isOfficialOnly = payload.characters.every(({ id }) => officials.has(normalise(id)));

                // 공식 3종은 시트 파일이 따로 없다.
                return (sheet && !isOfficialOnly ? getJSON("scripts/" + sheet) : Promise.resolve(null))
                    .then((json) => applyFreshSheet({ ...payload, sheet }, official, json));

            });

        }).catch(() => payload),
        new Promise((resolve) => window.setTimeout(() => resolve(payload), WAIT))
    ]);

}
