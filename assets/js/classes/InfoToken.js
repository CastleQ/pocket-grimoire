import {
    empty,
    identify,
    lookupOne
} from "../utils/elements.js";
import {
    markdown2html,
    striptags
} from "../utils/strings.js";

/**
 * Handles info tokens.
 */
export default class InfoToken {

    /**
     * The prefix for the ID of any info token dialog.
     * @type {String}
     */
    static get ID_PREFIX() {
        return "info-token-";
    }

    /**
     * Stores templates that all info tokens will refer to.
     *
     * @param {Object} templates
     *        A list of all templates that the info tokens will refer to.
     */
    static setTemplates(templates) {

        /**
         * A list of all templates that this info tokens will refer to.
         * @type {Object}
         */
        this.templates = templates;

    }

    /**
     * Stores holders that all info tokens will draw to.
     *
     * @param {Object} templates
     *        A list of all templates that the info tokens will refer to.
     */
    static setHolders(holders) {

        /**
         * A list of all holders that this info tokens will draw to.
         * @type {Object}
         */
        this.holders = holders;

    }

    /**
     * Converts the text into a unique ID.
     *
     * @param  {String} text
     *         Text to act as a prefix for the ID.
     * @return {String}
     *         Unique ID.
     */
    static makeId(text) {

        const lower = text.replace(/\W/g, "").toLowerCase();

        return identify({}, `${this.ID_PREFIX}${lower}-`);

    }

    /**
     * Interprets the given object to make sure it has the correct keys for the
     * data.
     *
     * @param  {Object} data
     *         Data to interpret.
     * @param  {String} [raw]
     *         The raw text to convert into markup (markdown).
     * @param  {String} markup
     *         Markup for the dialog box.
     * @param  {String} [id]
     *         ID for the dialog box. If ommitted, one will be generated - see
     *         {@link InfoToken.makeId}.
     * @param  {String} [colour="grey"]
     *         Colour of the button and dialog box.
     * @param  {Boolean} [custom=false]
     *         Whether or not the info token is custom-made.
     * @param  {Boolean} [characterSelect=false]
     *         Whether or not the dialog should show a slot for the storyteller
     *         to pick a character token to display.
     * @param  {String} [characterSelectSuffix=""]
     *         Optional text shown below the character slot (e.g. "입니다.").
     * @param  {String} [holder]
     *         Which holder the button goes in (see {@link InfoToken.setHolders}).
     *         Defaults to "custom" for custom tokens, otherwise "button".
     * @param  {String} [label]
     *         Text for the button. Defaults to the dialog text.
     * @return {Object}
     *         Interpretted data.
     */
    static interpret({ raw, markup, id, colour, custom, characterSelect, characterSelectSuffix, nameSelect, holder, label }) {

        if (raw && !markup) {
            markup = markdown2html(raw);
        }

        const text = striptags(markup);

        if (!id) {
            id = this.makeId(text);
        }

        const prefix = this.ID_PREFIX;

        if (!id.startsWith(prefix)) {
            id = `${prefix}${id}`;
        }

        return {
            raw,
            text,
            markup,
            id,
            colour: `var(--${colour || "grey"})`,
            custom: Boolean(custom),
            characterSelect: Boolean(characterSelect),
            characterSelectSuffix: characterSelectSuffix || "",
            nameSelect: Boolean(nameSelect),
            holder: holder || (custom ? "custom" : "button"),
            label: label || text
        };

    }

    /**
     * @param {Object} data
     *        Data for the info token.
     */
    constructor(data) {

        /**
         * Interpretted data - see {@link InfoToken.interpret}.
         * @type {Object}
         */
        this.data = this.constructor.interpret(data);

    }

    /**
     * A helper function for drawing all the elements.
     */
    draw() {

        this.drawTrigger();
        this.drawDialog();

    }

    /**
     * Draws the button and adds it to the correct holder.
     */
    drawTrigger() {

        const {
            label,
            id,
            colour
        } = this.data;
        const {
            holders,
            templates
        } = this.constructor;
        const holder = holders[this.data.holder];

        const trigger = templates.button.draw({
            ".js--info-token--button"(element) {

                element.textContent = label;
                element.style.setProperty("--bg-colour", colour);
                element.dataset.dialog = `#${id}`;

            }
        });

        holder.append(trigger);

        /**
         * The wrapper list item that holds the button that triggers
         * {@link InfoToken#dialog}.
         * @type {Element}
         */
        this.trigger = holder.lastElementChild;

    }

    /**
     * Draws the dialog and adds it to the correct holder.
     */
    drawDialog() {

        const {
            markup,
            id,
            colour,
            custom,
            characterSelect,
            characterSelectSuffix,
            nameSelect
        } = this.data;
        const {
            holders,
            templates
        } = this.constructor;
        const holder = holders.dialog;

        const dialog = templates.dialog.draw({
            ".js--info-token--dialog"(element) {

                element.id = id;
                element.style.setProperty("--colour", colour);

            },
            ".js--info-token--dialog-text"(element) {
                element.innerHTML = markup;
            },
            ".js--info-token--character"(element) {
                element.hidden = !characterSelect;
            },
            ".js--info-token--names"(element) {
                element.hidden = !nameSelect;
            },
            ".js--info-token--character-suffix"(element) {
                element.textContent = characterSelectSuffix;
                element.hidden = !characterSelectSuffix;
            },
            ".js--info-token--actions"(element) {
                element.hidden = !custom;
            }
        });

        holder.append(dialog);

        /**
         * The dialog element for this info token.
         * @type {Element}
         */
        this.dialog = holder.lastElementChild;

    }

    /**
     * Exposes the button that lets the storyteller pick a character token to
     * show alongside this info token - only present when the token was
     * created with `characterSelect: true` (see {@link InfoToken.interpret}).
     *
     * @return {Element|null}
     *         The select button, or null if this token has no character slot.
     */
    getCharacterSelectButton() {
        return lookupOne(".js--info-token--character-select", this.dialog);
    }

    /**
     * Fills the character slot with the given character token, replacing
     * whatever was shown before.
     *
     * @param {Element|DocumentFragment} tokenElement
     *        A drawn character token - see `CharacterToken#drawToken`.
     */
    setCharacterToken(tokenElement) {
        this.setCharacterTokens([tokenElement]);
    }

    /**
     * 캐릭터 접시를 여러 개(최대 5) 채운다. 개수가 늘면 CSS 가 접시를 줄여 한 화면에 담는다.
     *
     * @param {Array.<Element|DocumentFragment>} tokenElements
     *        `CharacterToken#drawToken` 결과 목록.
     */
    setCharacterTokens(tokenElements) {

        const button = empty(this.getCharacterSelectButton());

        tokenElements.forEach((tokenElement) => {

            const plate = document.createElement("span");

            plate.className = "info-token__plate";
            plate.append(tokenElement);
            button.append(plate);

        });

        button.closest(".js--info-token--character").dataset.count = String(tokenElements.length);

    }

    getNamesButton() {
        return lookupOne(".js--info-token--names-select", this.dialog);
    }

    /**
     * 참가자 이름을 보여 준다. 비었으면 이야기꾼만 알아볼 작은 안내만 둔다.
     *
     * @param {Array.<String>} names
     *        보여 줄 이름.
     * @param {String} label
     *        비었을 때 안내에 쓸 말.
     */
    setNames(names, label) {

        const button = empty(this.getNamesButton());

        button.classList.toggle("is-empty", !names.length);
        button.classList.toggle("is-many", names.length > 1);

        if (!names.length) {
            button.textContent = `+ ${label}`;
            return;
        }

        // 한 줄에 2명까지만, 3명째부터는 아랫줄로 쌓는다.
        for (let i = 0; i < names.length; i += 2) {

            const row = document.createElement("span");

            row.className = "info-token__names-row";
            names.slice(i, i + 2).forEach((name) => {
                const item = document.createElement("span");
                item.textContent = name;
                row.append(item);
            });
            button.append(row);

        }

        // 긴 이름이 있어도 2명이 한 줄에 들어가도록, 가장 긴 줄의 글자 수로 글자 크기를 정한다.
        button.style.setProperty("--row-chars", Math.max(
            6,
            ...Array.from(button.children, (row) => row.textContent.length)
        ));

    }

    /**
     * Exposes a copy of {@link InfoToken#data}.
     *
     * @return {Object}
     *         A copy of the info token's data.
     */
    getData() {

        return {
            ...this.data
        };

    }

    /**
     * Exposes the "raw" key from {@link InfoToken#data}.
     *
     * @return {String}
     *         The raw markdown.
     */
    getRaw() {
        return this.data.raw;
    }

    /**
     * Exposes {@link InfoToken#trigger}
     *
     * @return {Element}
     *         Trigger element.
     */
    getTrigger() {
        return this.trigger;
    }

    /**
     * Exposes {@link InfoToken#dialog}
     *
     * @return {Element}
     *         Dialog element.
     */
    getDialog() {
        return this.dialog;
    }

    /**
     * Updates the contents of the info token based on the raw input given.
     *
     * @param {String} raw
     *        Markdown that should be updated.
     */
    updateRaw(raw) {

        const {
            data,
            dialog,
            trigger
        } = this;

        const markup = markdown2html(raw);
        const text = striptags(markup);

        data.raw = raw;
        data.text = text;
        data.label = text;
        lookupOne(".js--info-token--button", trigger).textContent = text;
        data.markup = markup;
        lookupOne(".js--info-token--dialog-text", dialog).innerHTML = markup;

    }

    /**
     * Removes the elements that were added to the DOM for this info token.
     */
    remove() {

        this.dialog.remove();
        this.trigger.remove();

    }

}
