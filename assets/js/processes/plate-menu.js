// 참가자용 마도서: 빈 접시(또는 그 이름)를 누르면 접시 둘레에 부채꼴로 펼쳐지는 메뉴.
//
// - 펼치는 방향: 접시에서 마도서 판 가운데 쪽. 판 가장자리 접시는 반원(180°),
//   모서리(가로·세로 가장자리에 함께 붙은) 접시는 사분원(90°).
// - 항목이 한 줄 둘레에 다 안 들어가면 바깥 둘레로 한 줄 더 놓는다.
// - 항목은 기존 접시 창(#character-show)의 버튼을 그대로 누른다. 그 창의 data-token 은
//   grimoire/characters.js 가 이 메뉴를 부르기 직전에 맞춰 둔다.
// ⚠️ 브라우저 코드: async/await 금지 (규약 C-8)
import Observer from "../classes/Observer.js";
import {
    lookupOne
} from "../utils/elements.js";

const tokenObserver = Observer.create("token");

const GAP = 8;          // 같은 둘레에서 이웃 항목 사이 빈틈(px). 항목 간격 = 가장 넓은 항목 폭 + GAP
const EDGE = 8;         // 화면 가장자리 여유(px)

// [보이는 글자, 누를 버튼, 쓸 수 있는지]
const ITEMS = [
    ["자세히", "#character-show-token"],
    ["사망", "#character-shroud-toggle"],
    ["회전", "#character-rotate"],
    ["선/악", "#character-image-toggle"],
    ["알림", "#character-reminder"],
    ["교체", "#character-replace"],
    ["유령 투표", "#character-ghost-vote", (character) => character.getIsDead() && character.getHasGhostVote()],
    ["이름", "#character-name"],
    ["제거", "#character-remove"]
];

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

// 둘레(반지름 radius) 가운데 span 범위 안에서, 항목이 마도서 판 안에 온전히 들어가는
// 가장 긴 이어진 각도 구간 [시작, 끝]. 없으면 null.
function insideArc(center, radius, direction, span, box) {

    const step = Math.PI / 90;
    let best = null;
    let run = null;

    for (let angle = direction - span / 2; angle <= direction + span / 2 + 1e-9; angle += step) {

        const x = center.x + Math.cos(angle) * radius;
        const y = center.y + Math.sin(angle) * radius;
        const inside = x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;

        if (inside) {
            run = run ? [run[0], angle] : [angle, angle];
            if (!best || run[1] - run[0] > best[1] - best[0]) {
                best = run;
            }
        } else {
            run = null;
        }

    }

    return best;

}

// 판 가운데 쪽(direction)을 중심으로 항목을 촘촘히 놓는다. 한 둘레의 판 안 구간에
// 다 안 들어가면 바깥 둘레로 넘긴다. 판 밖으로 나가는 자리는 쓰지 않는다.
function layout(count, center, direction, span, firstRadius, spacing, box) {

    // 둘레 사이도 항목 폭만큼 벌린다(옆으로 펼칠 때 안쪽·바깥 둘레 항목이 겹치지 않게).
    const ringGap = spacing;

    const spots = [];
    let radius = firstRadius;

    while (spots.length < count && radius < firstRadius + ringGap * 8) {

        const arc = insideArc(center, radius, direction, span, box);

        if (arc) {

            const room = arc[1] - arc[0];
            const step = spacing / radius;
            const take = Math.min(count - spots.length, Math.floor(room / step) + 1);
            const width = step * (take - 1);
            const middle = Math.min(arc[1] - width / 2, Math.max(arc[0] + width / 2, direction));

            for (let index = 0; index < take; index += 1) {
                spots.push({ angle: middle - width / 2 + step * index, radius });
            }

        }

        radius += ringGap;

    }

    // 판이 너무 작아 다 못 놓으면 남은 항목은 마지막 둘레 방향에 쌓는다(화면 가장자리 붙잡기로 보정).
    while (spots.length < count) {
        spots.push({ angle: direction, radius });
    }

    return spots;

}

function runItem(selector) {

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

    // 판 가운데 쪽으로 펼친다. 가로·세로 가장자리에 함께 붙어 있으면(모서리) 90°.
    const direction = Math.atan2(
        board.top + board.height / 2 - cy,
        board.left + board.width / 2 - cx
    );
    const nearSide = Math.min(cx - board.left, board.right - cx) < board.width * 0.25;
    const nearEnd = Math.min(cy - board.top, board.bottom - cy) < board.height * 0.2;
    const span = (nearSide && nearEnd) ? Math.PI / 2 : Math.PI;

    const menu = document.createElement("div");
    menu.className = "plate-menu";
    menu.addEventListener("click", (event) => {
        if (event.target === menu) {
            close();
        }
    });

    const buttons = ITEMS.map(([label, selector, usable]) => {

        const button = document.createElement("button");

        button.type = "button";
        button.className = "plate-menu__item";
        button.textContent = label;
        button.disabled = Boolean(usable) && !usable(character);
        button.addEventListener("click", () => {
            close();
            runItem(selector);
        });
        menu.append(button);

        return button;

    });

    // 먼저 붙여서 항목 실제 크기를 잰 뒤 자리를 정한다(글자 길이가 달라 겹치지 않게).
    document.body.append(menu);

    const widest = Math.max(...buttons.map((button) => button.offsetWidth));
    const tallest = Math.max(...buttons.map((button) => button.offsetHeight));
    // 항목 가운데가 들어가도 되는 범위 = 마도서 판에서 항목 반 폭·반 높이만큼 안쪽.
    const box = {
        left: board.left + widest / 2 + 2,
        right: board.right - widest / 2 - 2,
        top: board.top + tallest / 2 + 2,
        bottom: board.bottom - tallest / 2 - 2
    };
    const spots = layout(buttons.length, { x: cx, y: cy }, direction, span, plate.width / 2 + tallest, widest + GAP, box);

    buttons.forEach((button, index) => {

        const { angle, radius } = spots[index];
        const halfW = button.offsetWidth / 2 + EDGE;
        const halfH = button.offsetHeight / 2 + EDGE;
        // 화면 밖으로 잘리지 않게 항목 전체가 화면 안에 들어오도록 붙잡는다.
        const x = Math.min(window.innerWidth - halfW, Math.max(halfW, cx + Math.cos(angle) * radius));
        const y = Math.min(window.innerHeight - halfH, Math.max(halfH, cy + Math.sin(angle) * radius));

        // 접시 가운데에서 출발해 제자리로 펼쳐진다(순서대로 조금씩 늦게 → 부채를 펴는 느낌).
        button.style.setProperty("--from-x", (cx - x) + "px");
        button.style.setProperty("--from-y", (cy - y) + "px");
        button.style.setProperty("--delay", (index * 25) + "ms");
        button.style.left = x + "px";
        button.style.top = y + "px";

    });

    document.addEventListener("keydown", onKey);
    current = menu;

});

// 판을 끌거나 화면이 바뀌면 메뉴 자리가 어긋나므로 닫는다.
window.addEventListener("resize", close);
window.addEventListener("scroll", close, { passive: true });
