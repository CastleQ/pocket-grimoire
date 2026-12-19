// 참가자용 마도서: 참가자 접시(또는 그 이름)를 누르면 접시 옆에 뜨는 말상자 메뉴.
//
// - 말상자는 접시에서 마도서 판 가운데 쪽(오른쪽 아래·왼쪽 아래·오른쪽 위·왼쪽 위 중 하나)에 놓인다.
//   접시에 가장 가까운 모서리(꼭지점)가 붙는 자리이고, 그 모서리만 각지게 해 말풍선처럼 보인다.
// - 나타날 때 그 꼭지점을 축으로 90° 돌아 들어온다(반원을 그리며 펼쳐지는 느낌).
// - 항목은 기존 접시 창(#character-show)의 버튼을 그대로 누른다. 그 창의 data-token 은
//   grimoire/characters.js 가 이 메뉴를 부르기 직전에 맞춰 둔다.
// ⚠️ 브라우저 코드: async/await 금지 (규약 C-8)
import Observer from "../classes/Observer.js";
import {
    lookupOne
} from "../utils/elements.js";

const tokenObserver = Observer.create("token");

const EDGE = 8; // 화면 가장자리 여유(px)

// 메뉴 항목(CastleQ가 정한 순서, 2026-12-08·12-19). 유령투표는 사망한 접시에만 나온다.
function menuItems(character) {

    const dead = character.getIsDead();

    return [
        { label: "캐릭터 변경", run: () => pressButton("#character-replace") },
        // 캐릭터가 올라간 접시만: 토큰 크게 보여주기(2026-12-19 되살림)
        !character.isEmpty() && { label: "자세히 보기", run: () => pressButton("#character-show-big") },
        { label: "사망표시", run: (token) => toggleDead(token, character) },
        { label: "선/악 변경", run: () => pressButton("#character-image-toggle") },
        dead && {
            label: character.getHasGhostVote() ? "유령투표 (남음)" : "유령투표 (사용함)",
            run: (token) => getPad().setGhostVoteForToken(token, !character.getHasGhostVote())
        },
        { label: "이름 변경", run: () => pressButton("#character-name") },
        { label: "위키보기", wiki: characterWiki(character) },
        // 맨 아래(CastleQ 2026-12-19). 참가자 이름까지 지워지므로 한 번 묻는다.
        { label: "토큰 제거", run: () => window.confirm("이 토큰을 제거할까요?") && pressButton("#character-remove") }
    ].filter(Boolean);

}

// 그 캐릭터의 위키 주소(grimoire/characters.js 가 창 버튼에 맞춰 둔 값). 빈 접시이거나
// 미공개 캐릭터(위키 첫 화면으로만 감)면 캐릭터 페이지가 없는 것으로 보고 빈 값.
function characterWiki(character) {

    const button = lookupOne("#character-show-token");

    if (character.isEmpty() || button.dataset.wikiUnreleased) {
        return "";
    }

    return button.dataset.wikiId || "";

}

function getPad() {
    return lookupOne(".js--pad").pad;
}

// 되살리면 유령투표가 돌아오는 게 규칙이라(Pad#toggleDead), 실수로 되살렸다가 다시 사망표시하면
// 쓴 유령투표가 되살아난다. 되살릴 때 쓴 상태였으면 표시해 두고, 다시 사망하면 되돌린다.
// shortcut: 표시는 화면(토큰 요소)에만 둬서 새로고침 사이에는 이어지지 않는다 — 필요하면 저장 칸에 넣는다.
function toggleDead(token, character) {

    const wasDead = character.getIsDead();

    if (wasDead) {
        token.dataset.ghostSpent = character.getHasGhostVote() ? "" : "1";
    }

    pressButton("#character-shroud-toggle");

    if (!wasDead && token.dataset.ghostSpent === "1" && character.getIsDead()) {
        getPad().setGhostVoteForToken(token, false);
    }

    if (!wasDead) {
        delete token.dataset.ghostSpent;
    }

}

let current = null;

function close() {

    if (!current) {
        return;
    }

    current.remove();
    document.removeEventListener("keydown", onKey);
    current = null;

}

function onKey(event) {

    if (event.key === "Escape") {
        close();
    }

}

function pressButton(selector) {

    if (selector === "#character-name") {

        const input = lookupOne("#character-name-input");
        const token = lookupOne(lookupOne("#character-show").dataset.token);
        const nameTag = token.querySelector(".js--character--player-name");
        const name = window.prompt("참가자 이름", nameTag ? nameTag.textContent : "");

        if (name === null) {
            return;
        }

        input.value = name;

    }

    lookupOne(selector).click();

}

tokenObserver.on("plate-menu", ({ detail }) => {

    close();

    const { element, character } = detail;
    const plate = element.getBoundingClientRect();
    const board = lookupOne(".js--pad").getBoundingClientRect();
    const cx = plate.left + plate.width / 2;
    const cy = plate.top + plate.height / 2;

    // 판 가운데 쪽으로 편다: toRight/toDown 이 말상자가 놓일 방향.
    const toRight = board.left + board.width / 2 >= cx;
    const toDown = board.top + board.height / 2 >= cy;

    const layer = document.createElement("div");
    const box = document.createElement("div");

    layer.className = "plate-menu";
    layer.addEventListener("click", (event) => {
        if (event.target === layer) {
            close();
        }
    });

    box.className = "plate-menu__box";
    box.setAttribute("role", "menu");

    menuItems(character).forEach(({ label, run, wiki }) => {

        // 위키보기는 진짜 링크로 새 창을 연다(웨일 모바일 창에서 프로그램이 연 새 창은 깨짐).
        // 위키 페이지가 없으면 누를 수 없는 버튼으로 둔다.
        const item = document.createElement(wiki ? "a" : "button");

        item.className = "plate-menu__item";
        item.setAttribute("role", "menuitem");
        item.textContent = label;

        if (wiki) {
            item.href = wiki;
            item.target = "_blank";
            item.rel = "noopener";
            item.addEventListener("click", close);
        } else {
            item.type = "button";
            item.disabled = !run;
            item.addEventListener("click", () => {
                close();
                run(element);
            });
        }

        box.append(item);

    });

    layer.append(box);
    document.body.append(layer);

    // 붙을 꼭지점: 접시 둘레에서 말상자 쪽으로 45° 지점.
    const reach = plate.width * 0.36;
    const anchorX = cx + (toRight ? reach : -reach);
    const anchorY = cy + (toDown ? reach : -reach);
    const width = box.offsetWidth;
    const height = box.offsetHeight;

    let left = toRight ? anchorX : anchorX - width;
    let top = toDown ? anchorY : anchorY - height;

    // 화면 밖으로 나가면 안쪽으로 밀어 넣는다.
    left = Math.min(window.innerWidth - EDGE - width, Math.max(EDGE, left));
    top = Math.min(window.innerHeight - EDGE - height, Math.max(EDGE, top));

    box.style.left = left + "px";
    box.style.top = top + "px";
    // 회전 축 = 접시에 붙는 꼭지점, 그 모서리만 각지게(말풍선 꼬리 자리).
    box.dataset.corner = (toDown ? "top" : "bottom") + "-" + (toRight ? "left" : "right");
    // 판 가운데 쪽으로 쓸어내듯 돌아 들어온다(오른쪽 아래면 시계 반대 방향에서 등).
    box.style.setProperty("--swing", (toRight === toDown ? -90 : 90) + "deg");

    document.addEventListener("keydown", onKey);
    current = layer;

});

// 판을 끌거나 화면이 바뀌면 메뉴 자리가 어긋나므로 닫는다.
window.addEventListener("resize", close);
window.addEventListener("scroll", close, { passive: true });
