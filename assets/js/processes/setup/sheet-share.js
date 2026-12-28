// 시트 링크 공유 (C-2)
//
// 시트 데이터를 Supabase 장부에 저장하고 짧은 링크를 받아 클립보드에 넣는다.
// 저장·조회는 모두 함수(RPC)를 통해서만 이루어지며, 테이블 직접 접근은
// RLS로 차단되어 있다.
//
// ⚠️ 이 파일은 브라우저에서 도는 코드다. 폴리필이 꺼져 있으므로
//    async / await 를 쓰지 않고 Promise 체인으로만 작성한다. (규약 C-8)

import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./supabase-config.js";
import { OFFICIAL_SHEETS } from "./select-edition.js";
import Dialog from "../../classes/Dialog.js";

const MAX_BYTES = 900000;   // 서버 상한 1MB보다 낮게 잡아 여유를 둔다
const MIN_BYTES = 20;
const RESET_DELAY = 5000;
const CLOSE_SECONDS = 3;   // 링크 복사 뒤 마도서로 돌아가기까지

let closeTimer = 0;

/**
 * 내장 시트면 링크 미리보기용 고정 페이지 키(tb·bmr·snv 또는 manifest 파일 이름)를 찾는다.
 * 페이지는 bake 때 tools/build-sheet-og.js 가 굽는다. 못 찾거나 실패하면 빈 문자열.
 */
export function findSheetKey(name) {

    const official = OFFICIAL_SHEETS.find((sheet) => sheet.name === name);

    if (official) {
        return Promise.resolve(official.value);
    }

    const base = (typeof URLS !== "undefined" && URLS.scriptsBase) || "/scripts/";

    return fetch(base + "manifest.json")
        .then((response) => response.json())
        .then((manifest) => {

            const groups = Object.keys(manifest).map((group) => manifest[group]);
            const sheet = [].concat(...groups).find((item) => item.name === name);

            return sheet ? sheet.file.replace(/\.json$/, "") : "";

        })
        .catch(() => "");

}

function sbHeaders() {
    return {
        "apikey": SUPABASE_ANON_KEY,
        "Authorization": "Bearer " + SUPABASE_ANON_KEY,
        "Content-Type": "application/json"
    };
}

/**
 * 장부에 시트를 저장하고 링크 번호(토큰)를 받아온다.
 */
export function saveSharedSheet(payload) {

    return fetch(SUPABASE_URL + "/rest/v1/rpc/save_shared_sheet", {
        method: "POST",
        headers: sbHeaders(),
        body: JSON.stringify({ p_json: payload })
    }).then(function (response) {

        if (!response.ok) {
            return response.text().then(function (text) {
                throw new Error("서버 응답 " + response.status + ": " + text);
            });
        }

        return response.json();

    }).then(function (token) {

        if (typeof token !== "string" || token.length < 10) {
            throw new Error("서버가 올바른 링크 번호를 주지 않았습니다.");
        }

        return token;

    });

}

/**
 * 장부에서 시트를 받아온다(참가자용 마도서가 쓴다). 시트 페이지 sheet.js 에도 같은 통로가 있다.
 */
export function fetchSharedSheet(token) {

    return fetch(SUPABASE_URL + "/rest/v1/rpc/get_shared_sheet", {
        method: "POST",
        headers: sbHeaders(),
        body: JSON.stringify({ p_token: token })
    }).then(function (response) {

        if (!response.ok) {
            throw new Error("서버 응답 " + response.status);
        }

        return response.json();

    });

}

/**
 * 예전 브라우저용 복사 수단. 성공하면 true.
 */
function legacyCopy(text) {

    const area = document.createElement("textarea");

    area.value = text;
    area.setAttribute("readonly", "readonly");
    area.style.position = "fixed";
    area.style.top = "-1000px";
    area.style.opacity = "0";
    document.body.append(area);
    area.select();
    area.setSelectionRange(0, text.length);

    let copied = false;

    try {
        copied = document.execCommand("copy");
    } catch (ignore) {
        copied = false;
    }

    area.remove();

    return copied;

}

/**
 * 클립보드에 넣는다. 실패해도 예외를 던지지 않고 false 를 돌려준다.
 */
export function copyLink(text) {

    if (navigator.clipboard && navigator.clipboard.writeText) {

        return navigator.clipboard.writeText(text).then(function () {
            return true;
        }).catch(function () {
            return legacyCopy(text);
        });

    }

    return Promise.resolve(legacyCopy(text));

}

/**
 * 결과를 화면에 보여준다. 글자는 textContent 로만 넣는다.
 */
export function showResult(container, message, link) {

    window.clearInterval(closeTimer);
    container.textContent = "";
    container.hidden = false;

    const text = document.createElement("p");

    text.textContent = message;
    container.append(text);

    if (!link) {
        return;
    }

    const field = document.createElement("input");

    field.type = "text";
    field.readOnly = true;
    field.value = link;
    field.style.width = "100%";
    field.addEventListener("focus", function () {
        field.select();
    });

    container.append(field);

}

/**
 * 링크 복사가 끝나면 숫자를 3→2→1 로 세고 시트 창을 닫아 마도서로 돌아간다.
 * 그 전에 사용자가 창을 닫으면 멈춘다.
 *
 * @param {Element} container
 *        안내 문구를 넣을 곳.
 */
function startCloseCountdown(container) {

    const dialog = container.closest("dialog") || document.querySelector("#qr-code-dialog");
    const line = document.createElement("p");
    const count = document.createElement("strong");
    let left = CLOSE_SECONDS;

    const show = () => {
        count.textContent = String(left);
        count.animate(
            [{ transform: "scale(1.6)", opacity: 0.3 }, { transform: "scale(1)", opacity: 1 }],
            { duration: 400, easing: "ease-out" }
        );
    };

    count.style.display = "inline-block";
    line.append(count, "초 뒤에 마도서로 돌아갑니다. X를 눌러서 닫으셔도 됩니다.");
    container.firstElementChild.after(line);
    show();

    // 창이 닫히면(자동이든 X든) 세기를 멈추고, 다시 열었을 때 남지 않게 문구도 지운다.
    const stop = () => {
        window.clearInterval(closeTimer);
        line.remove();
    };

    dialog.addEventListener(Dialog.HIDE, stop, { once: true });

    closeTimer = window.setInterval(() => {

        left -= 1;

        if (left > 0) {
            show();
            return;
        }

        stop();
        Dialog.create(dialog).hide();

    }, 1000);

}

/**
 * 공유 버튼을 켠다.
 *
 * @param {Function} getPayload 지금 시트 내용을 돌려주는 함수.
 */
export function initSheetShare(getPayload) {

    const button = document.querySelector("#share-sheet");
    const result = document.querySelector("#share-sheet-result");

    if (!button || !result) {
        return;
    }

    const label = button.querySelector(".button__text");
    const idle = label ? label.textContent : "";
    let timer = null;

    function setLabel(text) {

        if (label) {
            label.textContent = text;
        }

    }

    function restore() {

        window.clearTimeout(timer);

        timer = window.setTimeout(function () {
            setLabel(idle);
            button.disabled = false;
        }, RESET_DELAY);

    }

    button.addEventListener("click", function () {

        const payload = getPayload();
        const size = JSON.stringify(payload).length;

        if (size < MIN_BYTES) {
            showResult(result, "공유할 시트 내용이 없습니다.", "");
            return;
        }

        if (size > MAX_BYTES) {
            showResult(result, "시트가 너무 커서 공유할 수 없습니다.", "");
            return;
        }

        button.disabled = true;
        setLabel("링크 만드는 중…");
        result.hidden = true;

        Promise.all([
            saveSharedSheet(payload),
            findSheetKey(payload.name)
        ]).then(function ([token, key]) {

            const url = new URL(
                key ? "sheet-" + key + ".html" : "sheet.html",
                window.location.href
            );

            url.search = "";
            url.hash = "";
            url.searchParams.set("s", token);

            const link = url.toString();

            return copyLink(link).then(function (copied) {

                if (copied) {
                    setLabel("✅ 복사 완료");
                    showResult(result, "✅ 링크가 복사되었습니다", link);
                    startCloseCountdown(result);
                } else {
                    setLabel("링크 생성됨");
                    showResult(
                        result,
                        "아래 주소를 길게 눌러 복사해 주세요.",
                        link
                    );
                }

            });

        }).catch(function (error) {

            setLabel("실패");
            showResult(result, "공유에 실패했습니다: " + error.message, "");

        }).then(function () {

            restore();

        });

    });

}