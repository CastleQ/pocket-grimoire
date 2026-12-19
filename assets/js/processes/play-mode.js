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
    fetchSharedSheet
} from "./setup/sheet-share.js";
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

// 판(마도서)을 쓰는 사람 화면 한 칸에 다 들어오게 맞춘다(세로/가로 비율은 이야기꾼 판 그대로).
// 토큰도 판 폭에 맞춰 줄이고(--token-fit, _token.scss), 판이 바뀌면 놓인 토큰 자리도 같은 비율로 옮긴다.
// 판 크기 조절 손잡이는 _play-mode.scss 에서 없앴다.
let padRatio = PLAY_SEATS.ratio;

function fitPadToScreen() {

    const padElement = lookupOne(".js--pad");
    const pad = padElement.pad;
    const old = pad.getPadDimensions();
    const room = padElement.parentElement.clientWidth;

    // 펼쳐지지 않은 마도서(크기 0)는 건드리지 않는다.
    if (!old.width || !room) {
        return;
    }

    // 비율이 없는 옛 링크는 처음 열린 판 비율을 그대로 쓴다.
    if (!padRatio) {
        padRatio = old.height / old.width;
    }

    const width = Math.min(room, (window.innerHeight - 16) / padRatio);
    const height = width * padRatio;
    // 기본 토큰 폭(_token.scss: clamp(70px, 100vw / 6, 150px))에 견준 배율. 판 폭의 1/6쯤, 작은 판은 1/5까지.
    const base = Math.min(150, Math.max(70, window.innerWidth / 6));
    const target = Math.min(150, Math.max(width / 6, Math.min(70, width / 5)));

    padElement.style.width = width < room ? width + "px" : "";
    padElement.style.height = height + "px";
    padElement.style.setProperty("--token-fit", target / base);
    pad.updateDimensions();

    // 판은 늘 "폭 × 비율 = 높이"라 높이만 견주면 된다(되살릴 때 폭은 저장돼 있지 않고 높이만 있음).
    const scale = height / old.height;

    if (Math.abs(scale - 1) > 0.001) {

        // 작은 판에서는 토큰이 판보다 덜 줄어들므로 판 밖으로 나가지 않게 붙잡는다.
        const size = pad.getTokenDimensions();

        lookup(".token--movable", padElement).forEach((token) => {
            const { x, y, z } = pad.getTokenPosition(token);
            pad.moveToken(
                token,
                Math.min(x * scale, Math.max(0, width - size.width)),
                Math.min(y * scale, Math.max(0, height - size.height)),
                z
            );
        });

    }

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

if (IS_PLAY_MODE) {

    // 웨일 "모바일 창"·화면 돌리기 등으로 폭이 바뀌면 다시 맞춘다.
    // 글자를 치는 중(화면 자판이 높이를 줄임)에는 맞추지 않는다.
    window.addEventListener("resize", () => {

        const active = document.activeElement;

        if (!active || !(/^(INPUT|TEXTAREA|SELECT)$/).test(active.tagName)) {
            fitPadToScreen();
        }

    });
    lookupOne("#grimoire").addEventListener("toggle", fitPadToScreen);

    // 다시 연 마도서: store.js 가 저장된 판을 되살린 뒤에 맞춘다.
    if (!PLAY_IS_NEW) {
        TokenStore.ready(() => window.setTimeout(fitPadToScreen));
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
            meta: payload.meta || null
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
