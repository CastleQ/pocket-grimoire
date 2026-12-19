import Observer from "./Observer.js";
import {
    clamp
} from "../utils/numbers.js";
import {
    noop,
    rafThrottle
} from "../utils/functions.js";

/**
 * Handles the tokens being draggable.
 */
export default class Tokens {

    /**
     * @param {Element} pad
     *        The pad that the tokens are dragged around within.
     * @param {Observer} observer
     *        An observer that triggers events at key times.
     */
    constructor(pad, observer) {

        /**
         * The pad that thte tokens are in.
         * @type {Element}
         */
        this.pad = pad;

        /**
         * An observer that triggers events at key times.
         * @type {Observer}
         */
        this.observer = observer;

        /**
         * 토큰 이동 잠금 플래그. true면 드래그가 시작되지 않는다.
         * (클릭으로 다이얼로그를 여는 동작은 그대로 유지된다.)
         * @type {Boolean}
         */
        this.isLocked = false;

        this.reset();
        this.updatePadDimensions();
        this.addListeners();

    }

    /**
     * Resets some key properties.
     */
    reset() {

        /**
         * The current z-index. By constantly increasing this, we can always put
         * the most recently touched token on the top, allowing reminders to sit
         * on top of characters, for example.
         * @type {Number}
         */
        this.zIndex = 0;

        /**
         * The handler to be executed when dragging a token or reminder.
         * @type {Function}
         */
        this.dragHandler = noop;

        /**
         * A flag for knowing whether the user intention is dragging or
         * clicking. This only seems to be neeed for the desktop.
         * @type {Boolean}
         */
        this.isDragging = false;

        /**
         * The horizontal offset for the token being dragged.
         * @type {Number}
         */
        this.xOffset = 0;

        /**
         * The vertical offset for the token being dragged.
         * @type {Number}
         */
        this.yOffset = 0;

    }

    /**
     * Updates the record of the dimensions of {@link Tokens#pad}.
     */
    updatePadDimensions() {

        const rect = this.pad.getBoundingClientRect();

        /**
         * The offset left of {@link Token#pad}.
         * @type {Number}
         */
        this.padLeft = rect.left;

        /**
         * The offset top of {@link Token#pad}.
         * @type {Number}
         */
        this.padTop = rect.top;

        /**
         * The width of {@link Token#pad}.
         * @type {Number}
         */
        this.padWidth = rect.width;

        /**
         * The height of {@link Token#pad}.
         * @type {Number}
         */
        this.padHeight = rect.height;

    }

    /**
     * Adds event listeners to key elements.
     */
    addListeners() {

        document.addEventListener("mousedown", this);
        document.addEventListener("touchstart", this);
        document.addEventListener("mouseup", this);
        document.addEventListener("touchend", this);
        document.addEventListener("click", this);
        document.addEventListener("contextmenu", this);
        window.addEventListener("resize", this);
        window.addEventListener("scroll", this);

        const styleObserver = new MutationObserver(() => {
            this.updatePadDimensions();
        });

        styleObserver.observe(this.pad, {
            attributes: true,
            attributeFilter: ["style"]
        });

    }

    /**
     * Set the zIndex value.
     *
     * @param {Number} zindex
     *        Z-index to set.
     */
    setZIndex(zIndex) {
        this.zIndex = zIndex;
    }

    /**
     * Exposes {@link Tokens#zIndex}.
     *
     * @return {Number}
     *         The current value of {@link Tokens#zIndex}.
     */
    getZIndex() {
        return this.zIndex;
    }

    /**
     * Increases {@link Tokens#zIndex} before returning it.
     *
     * @return {Number}
     *         The next value of {@link Tokens#zIndex}.
     */
    advanceZIndex() {

        this.zIndex += 1;

        return this.zIndex;

    }

    /**
     * Works out the event being heard and executes the correct handler.
     *
     * @param {Event} e
     *        The event that has been heard.
     */
    handleEvent(e) {

        const target = e.target;
        const token = (
            typeof target.closest === "function"
            ? target.closest(".js--token--wrapper")
            : null
        );
        const scollHandler = rafThrottle((e) => this.onScroll(e));

        switch (e.type) {

        case "mousedown":
        case "touchstart":
            this.onMousedown(token, e);
            break;

        case "mouseup":
        case "touchend":
        case "contextmenu":
            this.onMouseup(e);
            break;

        case "click":
            this.onClick(token, e);
            break;

        case "resize":
            this.onResize(e);
            break;

        case "scroll":
            scollHandler(e);
            break;

        }

    }

    /**
     * 토큰 이동 잠금을 설정한다.
     *
     * @param {Boolean} state
     *        true면 잠금(드래그 불가), false면 해제.
     */
    setLocked(state) {
        this.isLocked = Boolean(state);
    }

    /**
     * 토큰 이동 잠금 상태를 반환한다.
     *
     * @return {Boolean}
     */
    getLocked() {
        return this.isLocked;
    }

    /**
     * Handles a mouse down or touch start event.
     *
     * @param {Element} token
     *        The token that has been touched.
     * @param {Event} e
     *        The event.
     */
    onMousedown(token, e) {

        if (!token) {
            return;
        }

        // 잠금 상태에서는 드래그를 시작하지 않는다 (클릭 동작은 유지).
        if (this.isLocked) {
            return;
        }

        this.startDrag(token, e);

        const zIndex = this.advanceZIndex();
        token.style.setProperty("--z-index", zIndex);

        this.observer.trigger("zindex", {
            zIndex,
            element: token
        });

    }

    /**
     * Handles a mouse up or touch end event.
     *
     * @param {Event} e
     *        The event.
     */
    onMouseup(e) {
        this.endDragging();
    }

    /**
     * Handles a click event.
     *
     * @param {Element} token
     *        The token that has been touched.
     * @param {Event} e
     *        The event.
     */
    onClick(token, e) {

        if (!token || this.isDragging) {
            return;
        }

        const type = token.closest("[data-token]");
        const tokenType = type.dataset.token;

        // character-click or reminder-click event.
        this.observer.trigger(`${tokenType}-click`, {
            element: type
        });

    }

    /**
     * Handles a resize event.
     *
     * @param {Event} e
     *        The event.
     */
    onResize(e) {
        this.updatePadDimensions();
    }

    /**
     * Handles a scroll event.
     *
     * @param {Event} e
     *        The event.
     */
    onScroll(e) {
        this.updatePadDimensions();
    }

    /**
     * Handles the dragging being started.
     *
     * @param {Element} element
     *        The token being dragged.
     * @param {Event} event
     *        The mouse down or touch start event.
     */
    startDrag(element, event) {

        // 잠금 상태에서는 드래그를 시작하지 않는다.
        if (this.isLocked) {
            return;
        }

        const {
            type,
            clientX,
            clientY,
            targetTouches
        } = event;
        const {
            left,
            top
        } = element.getBoundingClientRect();

        this.endDragging();
        this.dragHandler = (event) => this.dragObject(element, event);

        if (type === "mousedown") {

            this.xOffset = clientX - left + this.padLeft;
            this.yOffset = clientY - top + this.padTop;
            window.addEventListener("mousemove", this.dragHandler);

        } else if (type === "touchstart" && targetTouches.length) {

            this.xOffset = targetTouches[0].clientX - left + this.padLeft;
            this.yOffset = targetTouches[0].clientY - top + this.padTop;
            window.addEventListener("touchmove", this.dragHandler, {
                passive: false
            });

        }

    }

    /**
     * Moves a token being dragged.
     *
     * @param {Element} element
     *        The token being dragged.
     * @param {Event} event
     *        The mouse move or touch move event.
     */
    dragObject(element, event) {

        // 잠금 상태에서는 이동을 무시한다 (이중 안전장치).
        if (this.isLocked) {
            return;
        }

        event.preventDefault();

        const {
            type,
            clientX,
            clientY,
            targetTouches
        } = event;
        const {
            width,
            height
        } = element.getBoundingClientRect();
        let leftValue = 0;
        let topValue = 0;

        if (type === "mousemove") {

            leftValue = clientX - this.xOffset;
            topValue = clientY - this.yOffset;
            this.isDragging = true;

        } else if (type === "touchmove" && targetTouches.length) {

            leftValue = targetTouches[0].clientX - this.xOffset;
            topValue = targetTouches[0].clientY - this.yOffset;

        }

        this.moveTo(
            element,
            clamp(0, leftValue, this.padWidth - width),
            clamp(0, topValue, this.padHeight - height)
        );

    }

    /**
     * 참가자용 마도서(processes/play-mode.js 가 insideOnly 를 켬)에서는 어떤 경우에도 토큰이 판 밖으로
     * 나가지 않게 자리를 붙잡는다. 토큰 상자 밖으로 삐져나오는 이름표·글자까지 포함한 크기로 잰다.
     *
     * @param  {Element} element
     * @param  {Number} left
     * @param  {Number} top
     * @return {{left: Number, top: Number}}
     */
    keepInside(element, left, top) {

        if (!this.insideOnly) {
            return { left, top };
        }

        const box = element.getBoundingClientRect();
        const parts = [box, ...Array.from(element.querySelectorAll("*"), (part) => part.getBoundingClientRect())]
            .filter(({ width, height }) => width && height);
        const minLeft = Math.min(...parts.map((part) => part.left));
        const minTop = Math.min(...parts.map((part) => part.top));
        const fullWidth = Math.max(...parts.map((part) => part.right)) - minLeft;
        const fullHeight = Math.max(...parts.map((part) => part.bottom)) - minTop;
        const before = { x: box.left - minLeft, y: box.top - minTop };

        return {
            left: clamp(before.x, Number(left) || 0, Math.max(before.x, this.pad.clientWidth - fullWidth + before.x)),
            top: clamp(before.y, Number(top) || 0, Math.max(before.y, this.pad.clientHeight - fullHeight + before.y))
        };

    }

    /**
     * Moves the given token element to the co-ordinates given.
     *
     * @param {Element} element
     *        Element to move.
     * @param {Number} left
     *        X co-ordinate.
     * @param {Number} top
     *        Y co-ordinate.
     * @param {Number} [zIndex=this.zIndex]
     *        Optional Z co-ordinate. If ommitted, it defaults to
     *        {@link Tokens#zIndex}.
     */
    moveTo(element, left, top, zIndex) {

        ({ left, top } = this.keepInside(element, left, top));

        element.style.setProperty("--left", left);
        element.style.setProperty("--top", top);

        if (typeof zIndex !== "number" || Number.isNaN(zIndex)) {
            zIndex = this.zIndex;
        }

        element.style.setProperty("--z-index", zIndex);

        this.observer.trigger("move", {
            element,
            left,
            top,
            zIndex
        });

    }

    /**
     * Exposes the co-ordinates for the given element.
     *
     * @param  {Element} element
     *         Element whose co-ordinates should be returned.
     * @return {coord}
     *         Co-ordinates for the element.
     */
    getPosition(element) {

        /**
         * @typedef  {Object} coord
         * @property {Number} x
         *           The left value in pixels.
         * @property {Number} y
         *           The top value in pixels.
         * @property {Number} z
         *           The z-index in pixels.
         */
        const coord = {
            x: Number(element.style.getPropertyValue("--left")) || 0,
            y: Number(element.style.getPropertyValue("--top")) || 0,
            z: Number(element.style.getPropertyValue("--z-index")) || 0
        };

        return coord;

    }

    /**
     * Handles the token dragging finishing.
     */
    endDragging() {

        if (this.dragHandler !== noop) {

            window.removeEventListener("mousemove", this.dragHandler);
            window.removeEventListener("touchmove", this.dragHandler, {
                passive: false
            });
            this.dragHandler = noop;

            // The order of events is mousedown -> mouseup -> click. This means
            // that we need to delay the resetting of `this.isDragging` so that
            // the handler attached to the click event listener doesn't trigger
            // after dragging. This only seems to be an issue on desktop, mobile
            // seems to be fine.
            window.requestAnimationFrame(() => this.isDragging = false);

        }

    }

}
