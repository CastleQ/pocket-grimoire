// 참가자용 마도서 (주소 ?play=<시트 번호>&g=<자리 정보>)
//
// 이야기꾼이 [게임 내보내기]로 만든 링크를 참가자가 열면 같은 앱이 "참가자 모드"로 뜬다.
// - 저장 칸을 따로 쓴다(STORE_KEY). 그 폰에 있던 이야기꾼 마도서를 덮어쓰지 않기 위해서다.
// - 처음 여는 링크면 참가자 저장 칸을 비우고 processes/play-mode.js 가 새로 깐다.
//   같은 링크를 다시 열면(새로고침 등) 적어 둔 메모를 그대로 복원한다.
//
// ⚠️ 이 파일은 Store.create 를 부르는 모든 파일보다 먼저 평가돼야 한다.
//    그 파일들이 STORE_KEY 를 이 파일에서 가져오므로 import 순서상 자동으로 지켜진다.

const NAME_MAX = 20;
const SEAT_MAX = 30;
const PLAY_ID_KEY = "pg_play_id";

const params = new URLSearchParams(window.location.search);

export const PLAY_TOKEN = params.get("play") || "";
export const IS_PLAY_MODE = Boolean(PLAY_TOKEN);
export const STORE_KEY = IS_PLAY_MODE ? "pocket-grimoire-play" : "pocket-grimoire";

function clampFraction(value) {
    const number = Number(value);
    return Number.isFinite(number) ? Math.min(1, Math.max(0, number)) : 0;
}

// 링크의 자리 정보(g)는 주소가 짧도록 주소에서 바뀌지 않는 글자만 쓴다(2026-12-08, 옛 JSON은 7인 약 700자).
//   비율.자리들[.이름들]
//   - 비율: 판 세로/가로 × 100 을 36진수로
//   - 자리들: 접시마다 4글자 = 가로·세로 위치(0~999, 1/1000 단위)를 36진수 2글자씩
//   - 이름들: 이름이 하나라도 있을 때만, 줄바꿈으로 이은 이름을 UTF-8 → base64url
// 예전 링크의 JSON 형식({…})도 그대로 읽는다.

function toBase64Url(text) {

    let binary = "";

    new TextEncoder().encode(text).forEach((byte) => {
        binary += String.fromCharCode(byte);
    });

    return window.btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

}

function fromBase64Url(code) {

    const binary = window.atob(code.replace(/-/g, "+").replace(/_/g, "/"));

    return new TextDecoder().decode(Uint8Array.from(binary, (char) => char.charCodeAt(0)));

}

function pair(fraction) {
    return Math.round(clampFraction(fraction) * 999).toString(36).padStart(2, "0");
}

/**
 * 자리 정보를 링크용 짧은 글자로 만든다(grimoire/export.js).
 *
 * @param  {{r: Number, p: Array.<Array>}} data
 * @return {String}
 */
export function encodeSeats({ r, p }) {

    const ratio = Math.round(r * 100).toString(36);
    const spots = p.map(([, x, y]) => pair(x) + pair(y)).join("");
    const names = p.map(([name]) => String(name || "").replace(/\n/g, " "));

    return names.some(Boolean)
        ? ratio + "." + spots + "." + toBase64Url(names.join("\n"))
        : ratio + "." + spots;

}

// 짧은 형식을 옛 JSON과 같은 모양({ r, p })으로 푼다. 틀린 모양이면 null.
function decodeShort(raw) {

    const [ratio, spots = "", names] = raw.split(".");

    if (!/^[0-9a-z]+$/.test(ratio || "") || !/^[0-9a-z]*$/.test(spots) || spots.length % 4) {
        return null;
    }

    let nameList = [];

    if (names) {
        try {
            nameList = fromBase64Url(names).split("\n");
        } catch (ignore) {
            nameList = [];
        }
    }

    const p = [];

    for (let index = 0; index < spots.length; index += 4) {
        p.push([
            nameList[index / 4] || "",
            parseInt(spots.slice(index, index + 2), 36) / 999,
            parseInt(spots.slice(index + 2, index + 4), 36) / 999
        ]);
    }

    return { r: parseInt(ratio, 36) / 100, p };

}

/**
 * 링크의 자리 정보를 읽는다. 남이 만든 링크라 모양을 하나하나 검사한다.
 * 결과: { ratio: 판 세로/가로 비율, seats: [[이름, 가로 위치(0~1), 세로 위치(0~1)], …] }
 *
 * @param  {String} raw
 * @return {{ratio: Number, seats: Array.<Array>}}
 */
export function parseSeats(raw) {

    let data = null;

    try {
        data = String(raw || "").startsWith("{") ? JSON.parse(raw) : decodeShort(String(raw || ""));
    } catch (ignore) {
        data = null;
    }

    const ratio = Number(data && data.r);
    const list = (data && Array.isArray(data.p)) ? data.p.slice(0, SEAT_MAX) : [];

    return {
        ratio: (Number.isFinite(ratio) && ratio > 0.2 && ratio < 5) ? ratio : 0,
        seats: list
            .filter(Array.isArray)
            .map(([name, x, y]) => [
                String(name || "").trim().slice(0, NAME_MAX),
                clampFraction(x),
                clampFraction(y)
            ])
    };

}

export const PLAY_SEATS = IS_PLAY_MODE ? parseSeats(params.get("g")) : parseSeats("");

// 처음 여는 링크인지. 깔기에 성공했을 때만 markPlaySetupDone()으로 기록하므로,
// 도중에 실패하면 다음에 열 때 다시 깐다.
export let PLAY_IS_NEW = false;

if (IS_PLAY_MODE) {

    document.documentElement.classList.add("is-play-mode");

    try {

        if (window.localStorage.getItem(PLAY_ID_KEY) !== window.location.search) {
            window.localStorage.removeItem(STORE_KEY);
            PLAY_IS_NEW = true;
        }

    } catch (ignore) {
        PLAY_IS_NEW = true;
    }

}

export function markPlaySetupDone() {

    try {
        window.localStorage.setItem(PLAY_ID_KEY, window.location.search);
    } catch (ignore) {
        // 저장 공간을 못 쓰면 다음에 열 때 다시 깔 뿐이다.
    }

}
