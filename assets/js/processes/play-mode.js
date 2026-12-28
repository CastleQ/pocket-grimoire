// 참가자용 마도서 깔기 (주소 ?play=…). 판별·저장 칸은 utils/play-mode.js.
//
// 처음 여는 링크면: 장부에서 시트를 받아 고르고 → 판 비율을 맞추고 →
// 참가자 이름이 적힌 빈 접시를 이야기꾼 마도서와 같은 자리에 놓는다.
// 이후 바뀌는 것은 평소처럼 참가자 저장 칸에 저장되고, 다시 열면 그대로 복원된다.
//
// ⚠️ 브라우저 코드: async/await 금지 (규약 C-8)
import TokenStore from "../classes/TokenStore.js";
import Observer from "../classes/Observer.js";
import {
    IS_PLAY_MODE,
    PLAY_TOKEN,
    PLAY_SEATS,
    PLAY_IS_NEW,
    markPlaySetupDone
} from "../utils/play-mode.js";
import {
    fetchSharedSheet,
    findSheetKey
} from "./setup/sheet-share.js";
import { refreshSharedSheet } from "../utils/shared-sheet.js";
import {
    storeSheetPayload
} from "./setup/character-sheet.js";
import {
    lookup,
    lookupOne
} from "../utils/elements.js";
import {
    isInAppBrowser,
    isKakaoTalk,
    openInExternalBrowser
} from "../utils/in-app.js";
import Dialog from "../classes/Dialog.js";

const gameObserver = Observer.create("game");

// 남이 만든 링크의 그림 주소는 http(s)와 상대 경로만 받는다(sheet.js 의 safeImage 와 같은 기준).
function safeImage(value) {

    if (Array.isArray(value)) {
        return value.map(safeImage).filter(Boolean);
    }

    const source = String(value || "").trim();

    // 주소 맨 앞(첫 / 전)에 "xxx:" 가 있으면 http(s) 말고는 거른다(javascript:, data: 등).
    return ((/^https?:\/\//i).test(source) || !(/^[^/]*:/).test(source)) ? source : "";

}

function showStatus(message) {

    const status = lookupOne("#play-mode-status");

    status.textContent = message;
    status.hidden = !message;

}

// 판(마도서)을 쓰는 사람 화면 한 칸에 꽉 차게 맞춘다(폭 = 화면 폭, 높이 = 화면 높이). 여백을 남기지 않으려고
// 이야기꾼 판 비율은 버린다 — 자리는 "판 안 몇 % 지점"이라 비율이 달라도 둘레 배치는 유지된다(타원이 될 수 있음).
// 토큰 크기는 화면 폭이 아니라 판 크기로만 정한다(--play-token, _play-mode.scss).
// 판 크기 조절 손잡이는 _play-mode.scss 에서 없앴다.
//
// ⚠️ 화면이 바뀌면 브라우저가 판 폭을 먼저 바꿔 버리므로, "바뀌기 전 판 크기"는 재지 말고 지난번 맞춘 값을 쓴다.
// 그걸 재서 쓰던 첫 판은 화면이 늘었다 줄 때마다 토큰이 한쪽 끝에 몰려 배치가 무너졌다(2026-12-19).
let lastPad = null;
let lastViewportWidth = 0;

// 캐릭터 토큰 폭: 판의 짧은 변 1/6쯤(작은 판은 1/5, 70px 까지), 최대 150px.
function setTokenSize(padElement, width, height) {
    const side = Math.min(width, height);
    padElement.style.setProperty("--play-token", Math.min(150, Math.max(side / 6, Math.min(70, side / 5))) + "px");
}
// 다시 연 마도서는 store.js 가 저장된 판·토큰을 되살린 뒤에야 맞춘다(그 전에 맞추면 되살린 자리가 옛 판 기준으로 남음).
let canFit = PLAY_IS_NEW;

function fitPadToScreen() {

    const padElement = lookupOne(".js--pad");
    const pad = padElement.pad;
    const measured = padElement.getBoundingClientRect();

    // 펼쳐지지 않은 마도서(크기 0)는 건드리지 않는다.
    if (!canFit || !measured.width) {
        return;
    }

    const old = lastPad || measured;

    // 처음 맞출 때(되살린 판 포함)는 토큰이 아직 기본 크기라, 그 판에 맞던 크기로 먼저 돌려놓고 자리를 잰다.
    if (!lastPad) {
        setTokenSize(padElement, measured.width, measured.height);
    }

    // 옮기기 전 자리를 % 로 적어 둔다(토큰마다 크기가 달라 토큰 크기를 뺀 범위로 잰다).
    const tokens = lookup(".token--movable", padElement).map((token) => {
        const { x, y, z } = pad.getTokenPosition(token);
        const box = token.getBoundingClientRect();
        return {
            token,
            z,
            fx: x / Math.max(1, old.width - box.width),
            fy: y / Math.max(1, old.height - box.height)
        };
    });

    const height = Math.max(200, window.innerHeight - 16);

    padElement.style.height = height + "px";

    const { width } = padElement.getBoundingClientRect();
    setTokenSize(padElement, width, height);
    pad.updateDimensions();

    const clamp01 = (value) => Math.min(1, Math.max(0, value || 0));

    tokens.forEach(({ token, z, fx, fy }) => {
        const box = token.getBoundingClientRect();
        pad.moveToken(
            token,
            clamp01(fx) * Math.max(0, width - box.width),
            clamp01(fy) * Math.max(0, height - box.height),
            z
        );
    });

    lastPad = { width, height };
    lastViewportWidth = window.innerWidth;

}

function placeSeats(tokenStore) {

    const grimoire = lookupOne("#grimoire");
    const pad = lookupOne(".js--pad").pad;

    grimoire.open = true;
    fitPadToScreen();

    const { width, height } = pad.getPadDimensions();
    const size = pad.getTokenDimensions();

    PLAY_SEATS.seats.forEach(([name, x, y]) => {

        const { token, character } = pad.addCharacter(tokenStore.getEmptyCharacter());

        if (name) {
            pad.setPlayerName(character, name);
        }

        pad.moveToken(
            token,
            x * Math.max(0, width - size.width),
            y * Math.max(0, height - size.height),
            pad.tokens.advanceZIndex()
        );

    });

}

// 토큰 크기가 바뀌면(크기 막대·이름 변경·캐릭터 교체 등) 판 밖으로 삐져나갈 수 있어 다시 판 안으로 넣는다.
function keepAllInside() {

    const padElement = lookupOne(".js--pad");
    const pad = padElement.pad;

    lookup(".token--movable", padElement).forEach((token) => {
        const { x, y, z } = pad.getTokenPosition(token);
        const { left, top } = pad.tokens.keepInside(token, x, y);
        if (Math.abs(left - x) > 0.5 || Math.abs(top - y) > 0.5) {
            pad.moveToken(token, left, top, z);
        }
    });

}

if (IS_PLAY_MODE) {

    // 캐릭터 고르기 목록 맨 끝에 빈 접시(잘못 짐작해 올린 캐릭터를 다시 "모름"으로 되돌리게, 2026-12-19).
    // 목록은 grimoire/general.js 가 시트를 고를 때마다 새로 만든다 → 그 다음에 끼워 넣는다.
    gameObserver.on("characters-selected", () => TokenStore.ready((tokenStore) => {
        lookupOne("#character-list__list").append(tokenStore.getEmptyCharacter().drawList());
    }));

    // 어떤 경우에도 토큰이 판 밖으로 나가지 않게 한다(classes/Tokens.js keepInside).
    // 다시 연 마도서는 판 높이가 되살아나기 전에 토큰부터 놓이므로, 되살린 뒤에 켠다(아래 canFit 과 함께).
    lookupOne(".js--pad").pad.tokens.insideOnly = PLAY_IS_NEW;
    ["#token-size", "#reminder-size"].forEach((selector) => lookupOne(selector).addEventListener("input", keepAllInside));
    // 메뉴·창에서 무언가를 누른 뒤(그 일이 끝난 다음 차례에) 한 번 점검한다.
    document.addEventListener("click", () => window.setTimeout(keepAllInside));

    // 웨일 "모바일 창"·화면 돌리기 등으로 화면 폭이 바뀔 때만 다시 맞춘다.
    // 높이만 바뀌는 경우(스크롤할 때 주소창이 숨고 나타남, 화면 자판)는 무시한다 — 판이 제멋대로 커졌다 작아졌다 했다(2026-12-19).
    window.addEventListener("resize", () => {

        if (window.innerWidth !== lastViewportWidth) {
            fitPadToScreen();
        }

    });
    lookupOne("#grimoire").addEventListener("toggle", fitPadToScreen);

    // 다시 연 마도서: store.js 가 저장된 판을 되살린 뒤에 맞춘다.
    if (!PLAY_IS_NEW) {
        TokenStore.ready(() => window.setTimeout(() => {
            canFit = true;
            lookupOne(".js--pad").pad.tokens.insideOnly = true;
            fitPadToScreen();
        }));
    }

}

if (IS_PLAY_MODE) {

    // 앱 안 브라우저는 창을 나갔다 오면 메모(저장 공간)가 지워질 수 있다 → 시작할 때 외부 브라우저를 권한다.
    // [다른 브라우저로 열기]는 카카오톡만 되는 통로라, 다른 앱에서는 버튼을 숨기고 그림 안내만 남긴다.
    if (isInAppBrowser()) {
        lookupOne("#play-inapp-open-item").hidden = !isKakaoTalk();
        lookupOne("#play-inapp-open").addEventListener("click", () => openInExternalBrowser(window.location.href));
        Dialog.create(lookupOne("#play-inapp")).show();
    }

    // [캐릭터 시트]는 공유·QR 창 없이 새 탭으로 시트 화면을 연다.
    // 진짜 링크(a target=_blank)로 바꿔 브라우저가 직접 열게 한다. 프로그램이 대신 버튼을 눌러
    // window.open 하던 방식은 웨일 모바일 창에서 시트가 꾸밈 없이 깨져 나왔다.
    const sheetButton = lookupOne("#qr-code-button");
    const sheetLink = document.createElement("a");

    sheetLink.className = sheetButton.className;
    sheetLink.textContent = sheetButton.textContent;
    sheetLink.href = "sheet.html";
    sheetLink.target = "_blank";
    sheetLink.rel = "noopener";
    sheetLink.style.cssText = "display: block; text-align: center; text-decoration: none;";
    sheetLink.addEventListener("click", (event) => {

        if (!storeSheetPayload()) {
            event.preventDefault();
        }

    });
    // 원래 버튼은 setup/character-sheet.js 가 켜고 끄므로 지우지 않고 숨긴다.
    sheetButton.style.display = "none";
    sheetButton.after(sheetLink);

}

if (IS_PLAY_MODE && PLAY_IS_NEW) {

    showStatus("참가자용 마도서를 준비하는 중입니다…");

    TokenStore.ready((tokenStore) => fetchSharedSheet(PLAY_TOKEN).then((payload) => {

        if (!payload || !Array.isArray(payload.characters) || !payload.characters.length) {
            throw new Error("링크가 만료되었거나 올바르지 않습니다.");
        }

        return refreshSharedSheet(payload, findSheetKey(payload.name));

    }).then((payload) => {

        // 공식 캐릭터는 앱의 정발 데이터를, 그 밖(홈브류)은 링크의 데이터를 쓴다
        // (select-edition.js 의 홈브류 시트 처리와 같은 방식).
        const characters = payload.characters
            .filter((data) => data && data.id)
            .map((data) => (
                tokenStore.getOfficialCharacter(TokenStore.normaliseId(String(data.id)))
                || tokenStore.createCustomCharacter({
                    ...data,
                    image: safeImage(data.image)
                })
            ));

        gameObserver.trigger("characters-selected", {
            name: String(payload.name || ""),
            characters,
            game: null,
            meta: payload.meta || null,
            sheet: payload.sheet
        });

        placeSeats(tokenStore);
        gameObserver.trigger("tally-set", { count: PLAY_SEATS.seats.length });

        // 처음 켜 둘 설정(나중에 참가자가 바꿀 수 있음). "input"은 저장(store.js), "change"는 화면 반영용.
        // - 접시의 밤 순서 숫자: 참가자 메모에는 헷갈리기만 하므로 끔
        // - 밤 순서 [플레이중이 아닌 캐릭터 표시]: 켬 (접시에 올린 캐릭터는 플레이 중으로 따로 표시됨)
        [["#show-night-order", false], ["#show-all", true]].forEach(([selector, checked]) => {
            const input = lookupOne(selector);
            input.checked = checked;
            ["input", "change"].forEach((type) => input.dispatchEvent(new Event(type, { bubbles: true })));
        });

        markPlaySetupDone();
        showStatus("");

    })).catch((error) => {
        showStatus("참가자용 마도서를 불러오지 못했습니다: " + error.message);
    });

}
