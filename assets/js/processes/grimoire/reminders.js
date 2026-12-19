import Observer from "../../classes/Observer.js";
import Dialog from "../../classes/Dialog.js";
import TokenStore from "../../classes/TokenStore.js";
import {
    empty,
    identify,
    lookup,
    lookupOne,
    lookupOneCached
} from "../../utils/elements.js";

const tokenObserver = Observer.create("token");
const pad = lookupOneCached(".js--pad").pad;
const reminderList = lookupOneCached("#reminder-list");
const reminderListDialog = Dialog.create(reminderList);

function getCoords(element) {
    return JSON.parse(element.dataset.coords || "null");
}

function addReminderQuick(target, tokenStore, coords) {

    const button = target?.closest("[data-reminder-id]");

    if (!button) {
        return;
    }

    const clone = tokenStore.getReminderClone(button.dataset.reminderId);
    const {
        token
    } = pad.addReminder(clone);

    if (coords) {
        pad.moveToken(token, coords.x, coords.y);
    }

    reminderListDialog.hide();

    return {
        token,
        reminder: clone
    };

}

function toggleReminder(target) {

    const button = target.closest("[data-reminder-id]");
    const checkbox = lookupOne(
        `.js--reminder-list--checkbox[value="${button?.dataset.reminderId}"]`
    );

    if (!button || !checkbox) {
        return;
    }

    checkbox.checked = !checkbox.checked;

}

TokenStore.ready((tokenStore) => {

    let isAddMultiple = false;

    // Add a reminder to the page if it's clicked from the list.
    lookupOneCached("#reminder-list__list").addEventListener("click", ({ target }) => {

        if (isAddMultiple) {
            toggleReminder(target);
        } else {

            const info = addReminderQuick(target, tokenStore, getCoords(reminderList));

            reminderListDialog.hide();
            openIfCustom(info);

        }

    });

    const multipleReminders = lookupOne("#multiple-reminders");
    const addAllReminders = lookupOne(".js--reminder-list--multiple");

    multipleReminders.addEventListener("change", () => {

        const isNowAddMultiple = multipleReminders.checked;

        isAddMultiple = isNowAddMultiple;
        addAllReminders.hidden = !isNowAddMultiple;

        if (!isNowAddMultiple) {

            lookup(".js--reminder-list--checkbox").forEach((checkbox) => {
                checkbox.checked = false;
            });

        }

    });

    addAllReminders.addEventListener("click", () => {

        const coords = getCoords(reminderList) || { x: 0, y: 0 };

        lookup(".js--reminder-list--checkbox:checked").forEach((checkbox) => {

            // TODO: replace this with a Positioner?
            coords.x += 15;
            coords.y += 15;
            addReminderQuick(
                lookupOne(`.js--reminder-list--button[data-reminder-id="${checkbox.value}"]`),
                tokenStore,
                coords
            );
            checkbox.checked = false;

        });

        reminderListDialog.hide();

    });

    const recentReminders = lookupOneCached("#character-show-reminders");

    // Add a reminder token to the page if the recently-added-reminder is clicked.
    recentReminders.addEventListener("click", ({ target }) => {

        const info = addReminderQuick(target, tokenStore, getCoords(recentReminders));

        Dialog.create(lookupOneCached("#character-show")).hide();
        openIfCustom(info);

    });

    const reminderDialog = Dialog.create(lookupOne("#reminder-show"));
    const reminderHolder = lookupOne("#reminder-show-token");

    const customEdit = lookupOneCached("#reminder-custom-edit");
    const customText = lookupOne("#reminder-custom-text");
    const customDone = lookupOneCached("#reminder-custom-done-wrapper");
    const nominateEdit = lookupOneCached("#reminder-nominate-edit");
    const nominateDay = lookupOne("#reminder-nominate-day");
    const nominateOrder = lookupOne("#reminder-nominate-order");

    // 리마인더 확인/편집창을 채워서 연다. 새로 추가한 직후에도, 판에 이미 놓인
    // 토큰을 클릭했을 때도 이 함수 하나로 처리한다.
    function openReminderShow(reminder, element) {

        empty(reminderHolder).append(reminder.drawToken());
        reminderHolder.dataset.token = `#${identify(element)}`;
        lookupOneCached("#reminder-show-orphan").hidden = (
            !element.classList.contains("is-orphan")
        );

        // 커스텀 알림이면 텍스트 편집창(및 [확인] 버튼)을 열고 현재 내용을 채운다.
        const isCustom = Boolean(reminder && reminder.data && reminder.data.isCustom);
        // 지명함은 글 대신 드롭다운 두 개(n낮 N번째)로 고른다.
        const isNominate = isCustom && Boolean(reminder.data.isNominate);
        customEdit.hidden = !isCustom || isNominate;
        nominateEdit.hidden = !isNominate;
        customDone.hidden = !isCustom;
        if (isNominate) {
            const [, day = "1", order = "1"] = (/^(\d+)낮 (\d+)번째$/).exec(reminder.data.text || "") || [];
            nominateDay.value = day;
            nominateOrder.value = order;
            if (!reminder.data.text) {
                setNominateText();
            }
        } else if (isCustom) {
            customText.value = reminder.data.text || "";
        }

        // 커스텀 알림은 이 창을 플레이어에게 그대로 보여 주기도 하므로(비밀 문구 등)
        // 뒤의 마도서가 비치지 않게 배경을 가린다. 일반 알림은 지금처럼 흐리게.
        reminderDialog.dialog.classList.toggle("dialog--hide-background", isCustom && !isNominate);
        reminderDialog.dialog.classList.toggle("dialog--blur-background", !isCustom || isNominate);

        reminderDialog.show();

    }

    // Populate the reminder dialog as a reminder is clicked.
    tokenObserver.on("reminder-click", ({ detail }) => {

        const {
            element
        } = detail;
        // 배치된 실제 인스턴스를 우선 사용한다 (커스텀 알림은 인스턴스별 텍스트 보유).
        const reminder = pad.getReminderByToken(element)
            || tokenStore.getReminder(element.dataset.reminder);

        openReminderShow(reminder, element);

    });

    // 커스텀 알림을 목록/최근 목록에서 추가하면, 빈 채로 두지 말고 바로
    // 편집창을 열어 이야기꾼이 곧장 내용을 적을 수 있게 한다.
    function openIfCustom(info) {

        if (info && info.reminder && info.reminder.data.isCustom) {
            openReminderShow(info.reminder, info.token);
        }

    }

    // [확인] 버튼: 편집창을 닫는다. 내용은 입력할 때마다 이미 저장되므로
    // 여기서 따로 저장하지 않는다. (예전 [추가] 버튼은 새 빈 토큰을 하나 더
    // 만들어, 확정 버튼으로 오인한 사용자에게 빈 토큰이 생기는 문제가 있었다.)
    lookupOne("#reminder-custom-done").addEventListener("click", () => {
        reminderDialog.hide();
    });

    // 커스텀 알림 텍스트 편집: 입력할 때마다 토큰·미리보기를 갱신하고 저장한다.
    customText.addEventListener("input", () => {

        const token = lookupOne(reminderHolder.dataset.token);

        if (!token) {
            return;
        }

        const reminder = pad.getReminderByToken(token);

        if (!reminder || !reminder.data.isCustom) {
            return;
        }

        // pad.setReminderText가 토큰 재렌더 + 저장 이벤트(reminder-text)까지 처리한다.
        pad.setReminderText(reminder, customText.value);
        empty(reminderHolder).append(reminder.drawToken());

    });

    // 지명함: 드롭다운을 바꿀 때마다 토큰 글("2낮 3번째")을 바꾸고 저장한다.
    function setNominateText() {

        const token = lookupOne(reminderHolder.dataset.token);
        const reminder = token && pad.getReminderByToken(token);

        if (!reminder || !reminder.data.isNominate) {
            return;
        }

        pad.setReminderText(reminder, nominateDay.value + "낮 " + nominateOrder.value + "번째");
        empty(reminderHolder).append(reminder.drawToken());

    }

    nominateDay.addEventListener("change", setNominateText);
    nominateOrder.addEventListener("change", setNominateText);

    // Remove a reminder when its "remove" button is clicked.
    lookupOne("#reminder-remove").addEventListener("click", () => {

        const token = lookupOne(reminderHolder.dataset.token);

        if (!token) {
            return;
        }

        const reminder = pad.getReminderByToken(token);
        const isCustom = Boolean(reminder && reminder.data && reminder.data.isCustom && !reminder.data.isNominate);

        if (isCustom && !window.confirm("커스텀 토큰을 정말로 제거하시겠습니까?")) {
            return;
        }

        pad.removeReminderByToken(token);
        reminderDialog.hide();

    });

    const counts = Object.create(null);
    const list = lookupOneCached("#reminder-list__list");

    // If a character is added to the grimoire, make sure that its reminders are
    // visible in the list.
    tokenObserver.on("character-add", ({ detail }) => {

        const {
            character
        } = detail;
        const characterId = character.getId();

        if (!counts[characterId]) {
            counts[characterId] = 0;
        }

        counts[characterId] += 1;

        character.getReminders().forEach((reminder) => {

            lookupOne(
                `[data-reminder-id="${reminder.getId()}"]`,
                list
            )?.classList.add("is-in-play");

        });

    });

    // If a character is removed from the grimoire, and there are no other
    // copies of that character in the grimoire, hide its reminders.
    tokenObserver.on("character-remove", ({ detail }) => {

        const {
            character
        } = detail;
        const characterId = character.getId();

        if (counts[characterId]) {
            counts[characterId] -= 1;
        }

        if (!counts[characterId]) {

            character.getReminders().forEach((reminder) => {

                lookupOne(
                    `[data-reminder-id="${reminder.getId()}"]`,
                    list
                )?.classList.remove("is-in-play");

            });

        }

    });

    lookupOne("#show-all-reminders").addEventListener("change", ({ target }) => {
        list.classList.toggle("is-show-all", target.checked);
    });

});

reminderListDialog.on(Dialog.HIDE, ({ target }) => {
    target.removeAttribute("data-coords");
});